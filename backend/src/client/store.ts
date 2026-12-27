import type { Pool, PoolClient } from 'pg'
import type { z } from 'zod'
import { authWithoutSecrets, requestSchema, sharedSchema, withoutSecrets, type ApiRequest, type Collection, type collectionChangeSchema, type Environment, type environmentSchema, type HistoryEntry, type Item, type itemChangeSchema, type NewCollection, type NewItem, type Shared } from '../../../shared/client/model.ts'
import { open, seal } from '../access/vault.ts'
import { audit, transaction } from '../audit.ts'

const cleanShared = (definition: Shared): Shared => ({ ...definition, auth: authWithoutSecrets(definition.auth).auth })
const clean = (item: NewItem) => item.kind === 'request' ? withoutSecrets(item.definition).request : cleanShared(item.definition)

export async function listCollections(pool: Pool) {
  return (await pool.query(`SELECT c.id,c.name,c.revision,count(i.id) FILTER (WHERE i.kind='request')::int AS requests
    FROM client_collections c LEFT JOIN client_items i ON i.collection_id=c.id GROUP BY c.id ORDER BY lower(c.name),c.id`)).rows
}
export async function readCollection(pool: Pool, id: string): Promise<Collection | null> {
  const [collection] = (await pool.query<Omit<Collection, 'items'>>('SELECT id,name,revision,definition,variables FROM client_collections WHERE id=$1', [id])).rows
  if (!collection) return null
  const { rows: items } = await pool.query<Item>(`SELECT i.id,i.collection_id,i.parent_id,i.kind,i.name,i.revision,i.definition,u.display_name AS changed_by,i.updated_at AS changed_at
    FROM client_items i LEFT JOIN users u ON u.id=i.updated_by WHERE i.collection_id=$1 ORDER BY i.position,i.id`, [id])
  return { ...collection, items }
}

// Every saved request with the folders that lead to it, for finding one without opening any.
export async function listRequests(pool: Pool) {
  const { rows } = await pool.query<{ id: string; collection_id: string; parent_id: string | null; kind: string; name: string; collection: string; method: string; url: string }>(
    `SELECT i.id,i.collection_id,i.parent_id,i.kind,i.name,c.name AS collection,i.definition->>'method' AS method,i.definition->>'url' AS url
     FROM client_items i JOIN client_collections c ON c.id=i.collection_id ORDER BY lower(c.name),i.position,i.id`)
  const byId = new Map(rows.map(row => [row.id, row]))
  return rows.filter(row => row.kind === 'request').map(({ id, collection_id, parent_id, name, collection, method, url }) => {
    const folders: string[] = []
    for (let parent = byId.get(parent_id ?? ''); parent; parent = byId.get(parent.parent_id ?? '')) folders.unshift(parent.name)
    return { id, collection_id, name, method, url, path: [collection, ...folders].join(' / ') }
  })
}

async function insertItems(db: PoolClient, collection: string, parent: string | null, items: NewItem[], from = 0) {
  const rows: { id: string; parent_id: string | null; kind: string; name: string; position: number; definition: unknown }[] = []
  const add = (list: NewItem[], owner: string | null, offset: number) => list.forEach((item, index) => {
    const id = crypto.randomUUID()
    rows.push({ id, parent_id: owner, kind: item.kind, name: item.name, position: offset + index + 1, definition: clean(item) })
    if (item.kind === 'folder') add(item.items, id, 0)
  })
  add(items, parent, from)
  await db.query(`INSERT INTO client_items (id,collection_id,parent_id,kind,name,position,definition)
    SELECT id,$1,parent_id,kind,name,position,definition FROM jsonb_to_recordset($2::jsonb) AS i(id uuid,parent_id uuid,kind text,name text,position double precision,definition jsonb)`, [collection, JSON.stringify(rows)])
  return rows
}
export async function addCollection(pool: Pool, actor: string, input: NewCollection) {
  return transaction(pool, async db => {
    const [{ id }] = (await db.query<{ id: string }>('INSERT INTO client_collections (name,definition,variables,created_by) VALUES ($1,$2,$3,$4) RETURNING id',
      [input.name, cleanShared(input.definition), JSON.stringify(input.variables), actor])).rows
    const rows = await insertItems(db, id, null, input.items)
    await audit(db, actor, 'collection.added', 'COLLECTION', id, { items: rows.length })
    return id
  })
}
export async function changeCollection(pool: Pool, id: string, change: z.infer<typeof collectionChangeSchema>) {
  const { rowCount } = await pool.query('UPDATE client_collections SET name=$2,definition=$3,variables=$4,revision=revision+1 WHERE id=$1 AND revision=$5',
    [id, change.name, cleanShared(change.definition), JSON.stringify(change.variables), change.revision])
  return Boolean(rowCount)
}
export async function removeCollection(pool: Pool, actor: string, id: string) {
  return transaction(pool, async db => {
    const [gone] = (await db.query<{ name: string }>('DELETE FROM client_collections WHERE id=$1 RETURNING name', [id])).rows
    if (gone) await audit(db, actor, 'collection.removed', 'COLLECTION', id, { name: gone.name })
    return Boolean(gone)
  })
}

export async function addItem(pool: Pool, collection: string, parent: string | null, item: NewItem) {
  return transaction(pool, async db => {
    if (!(await db.query('SELECT 1 FROM client_collections WHERE id=$1 FOR UPDATE', [collection])).rowCount) return null
    if (parent && !(await db.query("SELECT 1 FROM client_items WHERE id=$1 AND collection_id=$2 AND kind='folder'", [parent, collection])).rowCount) return null
    const [{ last }] = (await db.query<{ last: number }>('SELECT coalesce(max(position),0) AS last FROM client_items WHERE collection_id=$1 AND parent_id IS NOT DISTINCT FROM $2', [collection, parent])).rows
    return (await insertItems(db, collection, parent, [item], last))[0].id
  })
}
export async function changeItem(pool: Pool, actor: string, id: string, change: z.infer<typeof itemChangeSchema>): Promise<Item | 'missing' | 'conflict' | 'invalid'> {
  const [item] = (await pool.query<{ kind: string }>('SELECT kind FROM client_items WHERE id=$1', [id])).rows
  if (!item) return 'missing'
  const parsed = item.kind === 'request' ? requestSchema.safeParse(change.definition) : sharedSchema.safeParse(change.definition)
  if (!parsed.success) return 'invalid'
  const definition = item.kind === 'request' ? withoutSecrets(parsed.data as ApiRequest).request : cleanShared(parsed.data as Shared)
  const [saved] = (await pool.query<Item>(`UPDATE client_items SET name=$2,definition=$3,revision=revision+1,updated_by=$5,updated_at=now() WHERE id=$1 AND revision=$4
    RETURNING id,collection_id,parent_id,kind,name,revision,definition`, [id, change.name, definition, change.revision, actor])).rows
  return saved ?? 'conflict'
}
// Puts an item into a folder, in front of another one or at the end.
export async function moveItem(pool: Pool, id: string, parent: string | null, before: string | null) {
  return transaction(pool, async db => {
    const [item] = (await db.query<{ collection_id: string }>('SELECT collection_id FROM client_items WHERE id=$1', [id])).rows
    if (!item) return 'missing'
    // One change of the tree at a time, so two people cannot build a circle together.
    await db.query('SELECT 1 FROM client_collections WHERE id=$1 FOR UPDATE', [item.collection_id])
    if (parent) {
      const { rows } = await db.query<{ id: string; kind: string }>(`WITH RECURSIVE up AS (SELECT id,parent_id,kind FROM client_items WHERE id=$1 AND collection_id=$2
        UNION ALL SELECT i.id,i.parent_id,i.kind FROM client_items i JOIN up ON i.id=up.parent_id) SELECT id,kind FROM up`, [parent, item.collection_id])
      if (rows[0]?.kind !== 'folder' || rows.some(row => row.id === id)) return 'invalid'
    }
    const { rows } = await db.query<{ id: string }>('SELECT id FROM client_items WHERE collection_id=$1 AND parent_id IS NOT DISTINCT FROM $2 AND id<>$3 ORDER BY position,id', [item.collection_id, parent, id])
    const order = rows.map(row => row.id)
    order.splice(before && order.includes(before) ? order.indexOf(before) : order.length, 0, id)
    await db.query(`UPDATE client_items i SET position=o.position,parent_id=CASE WHEN i.id=$2 THEN $3 ELSE i.parent_id END
      FROM unnest($1::uuid[]) WITH ORDINALITY AS o(id,position) WHERE i.id=o.id`, [order, id, parent])
    return 'done'
  })
}
export const removeItem = async (pool: Pool, id: string) => Boolean((await pool.query('DELETE FROM client_items WHERE id=$1', [id])).rowCount)

// ---- Environments

const owner = (environment: string, user: string, name: string) => `client:${environment}:${user}:${name}`
export async function listEnvironments(pool: Pool, user: string): Promise<Environment[]> {
  return (await pool.query<Environment>(`SELECT e.id,e.name,e.revision,e.variables,
    coalesce((SELECT jsonb_agg(s.name) FROM client_secrets s WHERE s.environment_id=e.id AND s.user_id=$1),'[]'::jsonb) AS filled
    FROM client_environments e ORDER BY lower(e.name),e.id`, [user])).rows
}
export async function saveEnvironment(pool: Pool, user: string, id: string | null, input: z.infer<typeof environmentSchema>): Promise<string | 'missing' | 'conflict'> {
  const variables = JSON.stringify(input.variables.map(item => item.secret ? { ...item, value: '' } : item))
  return transaction(pool, async db => {
    let environment = id
    if (!environment) {
      environment = (await db.query<{ id: string }>('INSERT INTO client_environments (name,variables,created_by) VALUES ($1,$2,$3) RETURNING id', [input.name, variables, user])).rows[0].id
      await audit(db, user, 'environment.added', 'ENVIRONMENT', environment)
    } else {
      const { rowCount } = await db.query('UPDATE client_environments SET name=$2,variables=$3,revision=revision+1 WHERE id=$1 AND revision=$4', [environment, input.name, variables, input.revision])
      if (!rowCount) return (await db.query('SELECT 1 FROM client_environments WHERE id=$1', [environment])).rowCount ? 'conflict' : 'missing'
    }
    const secret = input.variables.filter(item => item.secret).map(item => item.name)
    // A variable that is gone or no longer secret leaves nothing behind.
    await db.query('DELETE FROM client_secrets WHERE environment_id=$1 AND NOT name=ANY($2)', [environment, secret])
    for (const [name, value] of Object.entries(input.secrets)) {
      if (!secret.includes(name)) continue
      if (!value) { await db.query('DELETE FROM client_secrets WHERE environment_id=$1 AND user_id=$2 AND name=$3', [environment, user, name]); continue }
      await db.query(`INSERT INTO client_secrets (environment_id,user_id,name,secret) VALUES ($1,$2,$3,$4)
        ON CONFLICT (environment_id,user_id,name) DO UPDATE SET secret=excluded.secret`, [environment, user, name, seal(value, owner(environment, user, name))])
    }
    return environment
  })
}
export async function removeEnvironment(pool: Pool, actor: string, id: string) {
  return transaction(pool, async db => {
    const [gone] = (await db.query<{ name: string }>('DELETE FROM client_environments WHERE id=$1 RETURNING name', [id])).rows
    if (gone) await audit(db, actor, 'environment.removed', 'ENVIRONMENT', id, { name: gone.name })
    return Boolean(gone)
  })
}
export async function secretsOf(pool: Pool, user: string, environment: string | null) {
  if (!environment) return new Map<string, string>()
  const { rows } = await pool.query<{ name: string; secret: Buffer }>('SELECT name,secret FROM client_secrets WHERE environment_id=$1 AND user_id=$2', [environment, user])
  return new Map(rows.map(({ name, secret }) => [name, open(secret, owner(environment, user, name))]))
}

// ---- History

const kept = 300
export async function remember(pool: Pool, user: string, entry: { name: string; request: ApiRequest; status: number | null; time: number | null; problem: string | null }) {
  await pool.query('INSERT INTO client_history (user_id,name,request,status,duration,problem) VALUES ($1,$2,$3,$4,$5,$6)',
    [user, entry.name, withoutSecrets(entry.request).request, entry.status, entry.time, entry.problem])
  await pool.query(`DELETE FROM client_history WHERE user_id=$1 AND created_at<(SELECT created_at FROM client_history WHERE user_id=$1 ORDER BY created_at DESC OFFSET $2 LIMIT 1)`, [user, kept - 1])
}
export async function listHistory(pool: Pool, user: string): Promise<HistoryEntry[]> {
  return (await pool.query<HistoryEntry>(`SELECT id,name,request->>'method' AS method,request->>'url' AS url,status,duration AS time,problem,created_at,request
    FROM client_history WHERE user_id=$1 ORDER BY created_at DESC,id LIMIT 100`, [user])).rows
}
export const clearHistory = (pool: Pool, user: string) => pool.query('DELETE FROM client_history WHERE user_id=$1', [user])

// Who called which server, once a day: enough to answer questions without a line per request.
export async function noteServer(pool: Pool, user: string, origin: string) {
  await pool.query(`INSERT INTO audit_logs (actor_id,action,resource_type,metadata) SELECT $1,'client.server_called','REQUEST',jsonb_build_object('server',$2::text)
    WHERE NOT EXISTS (SELECT 1 FROM audit_logs WHERE actor_id=$1 AND action='client.server_called' AND metadata->>'server'=$2 AND created_at>=date_trunc('day',now()))`, [user, origin])
}
