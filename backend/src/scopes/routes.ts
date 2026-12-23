import { Router } from 'express'
import type { Pool } from 'pg'
import { z } from 'zod'
import { scopeDecisionSchema, scopeRequestSchema } from '../../../shared/access.ts'
import { currentUser, requireRole } from '../auth/session.ts'
import { decideScope, listScopes, requestScope, type Decision } from './store.ts'

export function scopeRoutes(pool: Pool) {
  const router = Router()
  router.get('/', async (_req, res) => { res.json(await listScopes(pool)) })
  router.post('/', requireRole('ANALYST'), async (req, res) => {
    const input = scopeRequestSchema.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: `Invalid scope request: ${input.error.issues[0].path.join('.') || 'format'}.` })
    const scope = await requestScope(pool, currentUser(res).id, input.data)
    return scope ? res.status(201).json(scope) : res.status(404).json({ error: 'Active target version not found.' })
  })
  for (const decision of ['approve', 'reject', 'revoke'] satisfies Decision[]) {
    router.post(`/:id/${decision}`, requireRole('ADMIN'), async (req, res) => {
      const id = z.guid().safeParse(req.params.id)
      const input = scopeDecisionSchema.safeParse(req.body)
      if (!id.success || !input.success) return res.status(400).json({ error: 'Invalid scope decision.' })
      const scope = await decideScope(pool, currentUser(res).id, id.data, decision, input.data.note)
      switch (scope) {
        case 'missing': return res.status(404).json({ error: 'Scope not found.' })
        case 'self': return res.status(403).json({ error: 'Another administrator must approve your request.' })
        case 'state': return res.status(409).json({ error: 'The scope has already been decided or has expired. Reload the list.' })
        default: return res.json(scope)
      }
    })
  }
  return router
}
