import express from 'express'
import type { ErrorRequestHandler } from 'express'
import pg from 'pg'
import { importReport, listRuns, listTargets, reportSchema, runDetails, scanId } from './reports.ts'
import { kiwiCaseMapping, kiwiStatus, pullKiwi, pushKiwi } from './kiwi.ts'

const { DATABASE_URL } = process.env
if (!DATABASE_URL) throw new Error('Set DATABASE_URL in .env; see .env.example.')
const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 8, connectionTimeoutMillis: 3000, statement_timeout: 10000 })
pool.on('error', () => console.error('Idle PostgreSQL connection failed.'))
const app = express()
app.disable('x-powered-by')
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store')
  if (!['localhost','127.0.0.1','[::1]'].includes(req.hostname) || req.get('Sec-Fetch-Site') === 'cross-site') {
    res.status(403).json({ error: 'Only local Portal API requests are accepted.' })
    return
  }
  next()
})
app.use('/api', express.json({ limit: '512kb' }))
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT s.source_run_id,c.rule_id FROM scan_runs s,test_cases c,kiwi_execution_snapshots LIMIT 0')
    res.json({ ok: true })
  } catch {
    res.status(503).json({ error: 'PostgreSQL or the required migrations are unavailable.' })
  }
})
app.get('/api/targets', async (_req, res) => { res.json(await listTargets(pool)) })
app.get('/api/scans', async (_req, res) => { res.json(await listRuns(pool)) })
app.get('/api/scans/:id', async (req, res) => {
  const id = scanId.safeParse(req.params.id)
  if (!id.success) return res.status(400).json({ error: 'Invalid run ID.' })
  const item = await runDetails(pool,id.data)
  return item ? res.json(item) : res.status(404).json({ error: 'Run not found.' })
})
app.post('/api/reports', async (req, res) => {
  if (!req.is('application/json')) return res.status(415).json({ error: 'Expected application/json.' })
  const report = reportSchema.safeParse(req.body)
  if (!report.success) return res.status(400).json({ error: 'Invalid normalized report or duplicate checks.' })
  const imported = await importReport(pool,report.data)
  if (!imported) return res.status(404).json({ error: 'Active target version not found.' })
  if (imported === 'conflict') return res.status(409).json({ error: 'This source run ID already has a different report for this version.' })
  return res.status(imported.created ? 201 : 200).json(await runDetails(pool,imported.id))
})
app.get('/api/kiwi/:id', kiwiRoute(kiwiStatus))
app.get('/api/kiwi/:id/case-mapping', kiwiRoute(kiwiCaseMapping))
app.post('/api/kiwi/:id/push', kiwiRoute(pushKiwi))
app.post('/api/kiwi/:id/pull', kiwiRoute(pullKiwi))

function kiwiRoute(action: (pool: pg.Pool, id: string) => Promise<unknown>) {
  const route: express.RequestHandler<{ id: string }> = async (req, res) => {
    if (req.method === 'POST' && !req.is('application/json')) {
      res.status(415).json({ error: 'Expected application/json.' })
      return
    }
    const id = scanId.safeParse(req.params.id)
    if (!id.success) { res.status(400).json({ error: 'Invalid run ID.' }); return }
    if (!(await pool.query('SELECT 1 FROM scan_runs WHERE id=$1', [id.data])).rowCount) {
      res.status(404).json({ error: 'Run not found.' }); return
    }
    try {
      res.json(await action(pool,id.data))
    } catch {
      res.status(502).json({ error: 'Kiwi operation failed. Check the configured instance, permitted plan and sync log.' })
    }
  }
  return route
}

app.use('/api', (_req, res) => { res.status(404).json({ error: 'API route not found.' }) })
const onError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error.status === 400 || error.status === 413) {
    res.status(error.status).json({ error: 'Invalid or oversized request.' })
    return
  }
  res.status(500).json({ error: 'Portal database operation failed.' })
}
app.use(onError)
const port = Number(process.env.N52_API_PORT ?? 8000)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('N52_API_PORT must be a valid TCP port.')
const server = app.listen(port, '127.0.0.1', () => console.log(`N5.2 API at http://127.0.0.1:${port}/api`))
for (const signal of ['SIGINT','SIGTERM'] as const) {
  process.once(signal, () => { server.close(() => { void pool.end() }) })
}
