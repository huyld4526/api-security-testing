import { createHash } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import type { ApiOperation } from '../../../shared/openapi.ts'
import { audit, transaction } from '../audit.ts'

export type ApiDescription = { format: 'OPENAPI_SPEC' | 'POSTMAN_COLLECTION'; operations: ApiOperation[] }
const isDescription = "input_format IN ('OPENAPI_SPEC','POSTMAN_COLLECTION') AND source_type='FILE'"

export async function saveSpec(pool: Pool, actor: string, versionId: string, fileName: string, document: unknown,
  { format, operations }: ApiDescription) {
  const content = JSON.stringify(document)
  const hash = createHash('sha256').update(content).digest('hex')
  return transaction(pool, async db => {
    // The lock keeps two imports for one version in a clear order.
    const { rowCount } = await db.query(`SELECT 1 FROM target_versions v JOIN targets t ON t.id=v.target_id
      WHERE v.id=$1 AND t.is_active FOR NO KEY UPDATE OF v`, [versionId])
    if (!rowCount) return 'missing'
    const [latest] = (await db.query<{ content_hash: string }>(`SELECT content_hash FROM input_sources
      WHERE target_version_id=$1 AND ${isDescription} ORDER BY created_at DESC,id LIMIT 1`, [versionId])).rows
    if (latest?.content_hash === hash) return 'unchanged'
    const [source] = (await db.query<{ id: string }>(`INSERT INTO input_sources
      (target_version_id,input_format,source_type,file_name,file_size,content_hash,created_at)
      VALUES ($1,$5,'FILE',$2,$3,$4,clock_timestamp()) RETURNING id`, [versionId, fileName, Buffer.byteLength(content), hash, format])).rows
    await db.query(`WITH incoming AS (
        SELECT method,path,operation_id,jsonb_build_object('auth',auth,'parameters',parameters,'body',body) AS metadata
        FROM jsonb_to_recordset($3::jsonb) AS i(method text,path text,operation_id text,auth boolean,parameters jsonb,body jsonb)
      ), saved AS (
        INSERT INTO endpoints (target_version_id,method,path_template,operation_id,metadata)
        SELECT $1::uuid,method,path,operation_id,metadata FROM incoming ORDER BY method,path
        ON CONFLICT (target_version_id,method,path_template) DO UPDATE SET operation_id=excluded.operation_id,metadata=excluded.metadata
        RETURNING id
      ) INSERT INTO input_source_endpoints (input_source_id,endpoint_id,target_version_id) SELECT $2::uuid,id,$1::uuid FROM saved`,
    [versionId, source.id, JSON.stringify(operations)])
    await audit(db, actor, 'spec.imported', 'SPEC', source.id, { operations: operations.length })
    return 'created'
  })
}

export async function latestSpec(pool: Pool | PoolClient, versionId: string) {
  const [source] = (await pool.query<{ id: string; file_name: string; created_at: Date }>(`SELECT id,file_name,created_at FROM input_sources
    WHERE target_version_id=$1 AND ${isDescription} ORDER BY created_at DESC,id LIMIT 1`, [versionId])).rows
  if (!source) return { source: null, operations: [] }
  const { rows } = await pool.query<{ method: string; path: string; operation_id: string | null; metadata: object }>(`SELECT
    e.method,e.path_template AS path,e.operation_id,e.metadata FROM input_source_endpoints l JOIN endpoints e ON e.id=l.endpoint_id
    WHERE l.input_source_id=$1 ORDER BY e.path_template,e.method`, [source.id])
  return { source, operations: rows.map(({ metadata, ...operation }) => ({ ...operation, ...metadata })) }
}
