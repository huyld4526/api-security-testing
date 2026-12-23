import express, { type ErrorRequestHandler } from 'express'
import type { Pool } from 'pg'
import { kiwiRoutes } from './kiwi/routes.ts'
import { reportRoutes } from './reports/routes.ts'

const onError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error.status === 400 || error.status === 413) {
    res.status(error.status).json({ error: 'Invalid or oversized request.' })
    return
  }
  res.status(500).json({ error: 'Portal database operation failed.' })
}

export function createApp(pool: Pool) {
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
  app.use('/api', reportRoutes(pool))
  app.use('/api/kiwi', kiwiRoutes(pool))
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'API route not found.' }) })
  app.use(onError)
  return app
}
