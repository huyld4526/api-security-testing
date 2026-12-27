import { createHash } from 'node:crypto'
import { Router } from 'express'
import type { Pool } from 'pg'
import { z } from 'zod'
import { specImportSchema, type ApiOperation } from '../../../shared/openapi.ts'
import { audit, transaction } from '../audit.ts'
import { currentUser, requireRole } from '../auth/session.ts'
import { SpecError } from '../../../shared/readOpenApi.ts'
import { latestSpec } from '../specs/store.ts'
import { readTraffic, type Seen } from './parse.ts'

// Parameter names differ between a recording and a specification; positions do not.
function matches(observed: string, documented: string) {
  const a = observed.split('/'), b = documented.split('/')
  return a.length === b.length && b.every((part, i) => part.startsWith('{') ? a[i] !== '' : part === a[i])
}

export async function trafficReport(pool: Pool, versionId: string) {
  const [source] = (await pool.query<{ id: string; file_name: string; created_at: Date }>(`SELECT id,file_name,created_at FROM input_sources
    WHERE target_version_id=$1 AND input_format='PROXY_HAR_TRAFFIC' ORDER BY created_at DESC,id LIMIT 1`, [versionId])).rows
  if (!source) return { source: null, operations: [], unused: [], documented: false }
  const { rows } = await pool.query<Seen>('SELECT method,path,calls,statuses FROM traffic_operations WHERE input_source_id=$1 ORDER BY path,method', [source.id])
  const spec = (await latestSpec(pool, versionId)).operations as unknown as ApiOperation[]
  const used = new Set<ApiOperation>()
  const operations = rows.map(row => {
    const known = spec.find(item => item.method === row.method && matches(row.path, item.path))
    if (known) used.add(known)
    return { ...row, path: known?.path ?? row.path, documented: Boolean(known) }
  })
  return { source, operations, documented: spec.length > 0,
    unused: spec.filter(item => !used.has(item)).map(({ method, path }) => ({ method, path })) }
}

export function trafficRoutes(pool: Pool) {
  const router = Router()
  router.get('/:versionId', async (req, res) => {
    const id = z.guid().safeParse(req.params.versionId)
    return id.success ? res.json(await trafficReport(pool, id.data)) : res.status(400).json({ error: 'Invalid target version ID.' })
  })
  router.post('/', requireRole('ANALYST'), async (req, res) => {
    const input = specImportSchema.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'Choose a target version and a traffic file in JSON.' })
    const { target_version_id, file_name, document } = input.data
    let traffic: ReturnType<typeof readTraffic>
    try { traffic = readTraffic(document) } catch (error) {
      if (error instanceof SpecError || error instanceof URIError) return res.status(422).json({ error: error instanceof SpecError ? error.message : 'The file holds an invalid path.' })
      throw error
    }
    const content = JSON.stringify(document)
    const found = await transaction(pool, async db => {
      const { rowCount } = await db.query(`SELECT 1 FROM target_versions v JOIN targets t ON t.id=v.target_id
        WHERE v.id=$1 AND t.is_active FOR NO KEY UPDATE OF v`, [target_version_id])
      if (!rowCount) return false
      const [source] = (await db.query<{ id: string }>(`INSERT INTO input_sources (target_version_id,input_format,source_type,file_name,file_size,content_hash,created_at)
        VALUES ($1,'PROXY_HAR_TRAFFIC','FILE',$2,$3,$4,clock_timestamp()) RETURNING id`,
      [target_version_id, file_name, Buffer.byteLength(content), createHash('sha256').update(content).digest('hex')])).rows
      await db.query(`INSERT INTO traffic_operations (input_source_id,method,path,calls,statuses)
        SELECT $1,i.* FROM jsonb_to_recordset($2::jsonb) AS i(method text,path text,calls integer,statuses integer[])`, [source.id, JSON.stringify(traffic.operations)])
      await audit(db, currentUser(res).id, 'traffic.imported', 'SPEC', source.id, { operations: traffic.operations.length, ignored: traffic.ignored })
      return true
    })
    return found ? res.status(201).json(await trafficReport(pool, target_version_id)) : res.status(404).json({ error: 'Active target version not found.' })
  })
  return router
}
