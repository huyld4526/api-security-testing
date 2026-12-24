import { Router, type RequestHandler } from 'express'
import type { Pool } from 'pg'
import { audit } from '../audit.ts'
import { currentUser, requireRole } from '../auth/session.ts'
import { scanId } from '../reports/schema.ts'
import { kiwiCaseMapping, kiwiStatus, pullKiwi, pushKiwi } from './sync.ts'

export function kiwiRoutes(pool: Pool) {
  function route(action: (pool: Pool, id: string) => Promise<unknown>): RequestHandler<{ id: string }> {
    return async (req, res) => {
      const id = scanId.safeParse(req.params.id)
      if (!id.success) { res.status(400).json({ error: 'Invalid run ID.' }); return }
      if (!(await pool.query("SELECT 1 FROM scan_runs WHERE id=$1 AND status='COMPLETED'", [id.data])).rowCount) {
        res.status(404).json({ error: 'Run not found.' }); return
      }
      try {
        const status = await action(pool,id.data)
        if (req.method === 'POST') await audit(pool, currentUser(res).id, `kiwi.${req.path.split('/').pop()}`, 'SCAN_RUN', id.data)
        res.json(status)
      } catch {
        res.status(502).json({ error: 'Kiwi operation failed. Check the configured instance, permitted plan and sync log.' })
      }
    }
  }
  const router = Router()
  router.get('/:id', route(kiwiStatus))
  router.get('/:id/case-mapping', route(kiwiCaseMapping))
  router.post('/:id/push', requireRole('ANALYST'), route(pushKiwi))
  router.post('/:id/pull', requireRole('ANALYST'), route(pullKiwi))
  return router
}
