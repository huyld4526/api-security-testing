import express, { type ErrorRequestHandler } from 'express'
import type { Pool } from 'pg'
import { accessRoutes } from './access/routes.ts'
import { listAudit } from './audit.ts'
import { authRoutes } from './auth/routes.ts'
import { authenticate, requireRole } from './auth/session.ts'
import { clientRoutes } from './client/routes.ts'
import { explanationRoutes } from './explain/routes.ts'
import { kiwiRoutes } from './kiwi/routes.ts'
import { configuredProviders, type Provider } from './llm/providers.ts'
import { proposalRoutes } from './proposals/routes.ts'
import { reportRoutes } from './reports/routes.ts'
import { runRoutes } from './runs/routes.ts'
import { scopeRoutes } from './scopes/routes.ts'
import { specRoutes } from './specs/routes.ts'
import { targetRoutes } from './targets/routes.ts'
import { trafficRoutes } from './traffic/routes.ts'
import { userRoutes } from './users/routes.ts'

const onError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (error.status === 400 || error.status === 413) {
    res.status(error.status).json({ error: 'Invalid or oversized request.' })
    return
  }
  // The message only: request data may hold credentials.
  console.error('Request failed:', error instanceof Error ? error.message : 'unknown error')
  res.status(500).json({ error: 'Portal database operation failed.' })
}

export function createApp(pool: Pool, providers: Provider[] = configuredProviders()) {
  const app = express()
  app.disable('x-powered-by')
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (!['localhost','127.0.0.1','[::1]'].includes(req.hostname) || req.get('Sec-Fetch-Site') === 'cross-site') {
      res.status(403).json({ error: 'Only local Portal API requests are accepted.' })
      return
    }
    if (!['GET','HEAD','OPTIONS'].includes(req.method)) {
      // SameSite cookies ignore the port, and the vulnerable lab runs on this host too.
      const origin = req.get('Origin')
      if ((origin && URL.parse(origin)?.host !== req.get('Host')) || req.get('Sec-Fetch-Site') === 'same-site') {
        res.status(403).json({ error: 'Changes are only accepted from the Portal itself.' })
        return
      }
      if (!req.is('application/json')) { res.status(415).json({ error: 'Expected application/json.' }); return }
    }
    next()
  })
  // Descriptions of real APIs are large; only signed-in people may send that much.
  app.use('/api/specs', authenticate(pool), express.json({ limit: '8mb' }))
  // Imported collections, and files sent with a request.
  app.use('/api/client', authenticate(pool), express.json({ limit: '20mb' }), clientRoutes(pool))
  app.use('/api', express.json({ limit: '512kb' }))
  app.get('/api/health', async (_req, res) => {
    try {
      await pool.query('SELECT s.suite,c.rule_id,client_items.updated_at FROM scan_runs s,test_cases c,kiwi_execution_snapshots,sessions,test_proposals,finding_explanations,traffic_operations,access_profiles,access_accounts,client_items,client_secrets,client_history LIMIT 0')
      res.json({ ok: true })
    } catch {
      res.status(503).json({ error: 'PostgreSQL or the required migrations are unavailable.' })
    }
  })
  app.use('/api/auth', authRoutes(pool))
  app.use('/api', authenticate(pool))
  app.use('/api/scopes', scopeRoutes(pool))
  app.use('/api/runs', runRoutes(pool))
  app.use('/api/specs', specRoutes(pool))
  app.use('/api/targets', targetRoutes(pool))
  app.use('/api/access', accessRoutes(pool))
  app.use('/api/proposals', proposalRoutes(pool, providers))
  app.use('/api/users', requireRole('ADMIN'), userRoutes(pool))
  app.get('/api/audit', requireRole('ADMIN'), async (_req, res) => { res.json(await listAudit(pool)) })
  app.use('/api/traffic', trafficRoutes(pool))
  app.use('/api', reportRoutes(pool))
  app.use('/api', explanationRoutes(pool, providers))
  app.use('/api/kiwi', kiwiRoutes(pool))
  app.use('/api', (_req, res) => { res.status(404).json({ error: 'API route not found.' }) })
  app.use(onError)
  return app
}
