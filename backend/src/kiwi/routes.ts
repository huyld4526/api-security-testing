import { Router, type RequestHandler } from 'express'
import type { Pool } from 'pg'
import { scanId } from '../reports/schema.ts'
import { kiwiCaseMapping, kiwiStatus, pullKiwi, pushKiwi } from './sync.ts'

export function kiwiRoutes(pool: Pool) {
  function route(action: (pool: Pool, id: string) => Promise<unknown>): RequestHandler<{ id: string }> {
    return async (req, res) => {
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
  }
  const router = Router()
  router.get('/:id', route(kiwiStatus))
  router.get('/:id/case-mapping', route(kiwiCaseMapping))
  router.post('/:id/push', route(pushKiwi))
  router.post('/:id/pull', route(pullKiwi))
  return router
}
