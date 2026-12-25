import { Router } from 'express'
import type { Pool } from 'pg'
import { z } from 'zod'
import { hasRole } from '../../../shared/access.ts'
import { proposalDecisionSchema, proposalRequestSchema } from '../../../shared/proposal.ts'
import { currentUser, requireRole } from '../auth/session.ts'
import type { Provider } from '../llm/providers.ts'
import { cancelBatch, decideProposal, listProposals, startBatch } from './store.ts'

export function proposalRoutes(pool: Pool, providers: Provider[]) {
  const router = Router()
  router.get('/providers', async (_req, res) => {
    res.json(await Promise.all(providers.map(async ({ id, external, model, problem }) => ({ id, external, model, problem: await problem() }))))
  })
  router.get('/:versionId', async (req, res) => {
    const id = z.guid().safeParse(req.params.versionId)
    return id.success ? res.json(await listProposals(pool, id.data)) : res.status(400).json({ error: 'Invalid target version ID.' })
  })
  router.post('/', requireRole('ANALYST'), async (req, res) => {
    const input = proposalRequestSchema.safeParse(req.body)
    const provider = input.success && providers.find(item => item.id === input.data.provider)
    if (!input.success || !provider) return res.status(400).json({ error: 'Choose a target version and a configured provider.' })
    const user = currentUser(res)
    if (provider.external && !hasRole(user.role, 'ADMIN')) return res.status(403).json({ error: 'Only an administrator can send API details to an external provider.' })
    if (provider.external && !input.data.confirm_external) return res.status(400).json({ error: 'Confirm that API details may leave this machine.' })
    // A provider that is down is reported. Another one is never tried in its place.
    const problem = await provider.problem()
    if (problem) return res.status(503).json({ error: problem })
    const outcome = await startBatch(pool, user.id, input.data.target_version_id, provider, input.data.language)
    if (outcome === 'empty') return res.status(422).json({ error: 'There is nothing new to suggest. Import an OpenAPI file first, or everything is already covered.' })
    if (outcome === 'busy') return res.status(409).json({ error: 'Another batch is already being generated.' })
    return res.status(202).json(outcome.batch)
  })
  router.post('/batches/:id/cancel', requireRole('ANALYST'), async (req, res) => {
    const id = z.guid().safeParse(req.params.id)
    if (!id.success) return res.status(400).json({ error: 'Invalid batch ID.' })
    return await cancelBatch(pool, currentUser(res).id, id.data) ? res.json({ ok: true }) : res.status(409).json({ error: 'The batch is not running.' })
  })
  router.patch('/:id', requireRole('ANALYST'), async (req, res) => {
    const id = z.guid().safeParse(req.params.id)
    const input = proposalDecisionSchema.safeParse(req.body)
    if (!id.success || !input.success) return res.status(400).json({ error: 'Invalid decision.' })
    const proposal = await decideProposal(pool, currentUser(res).id, id.data, input.data.status)
    return proposal ? res.json(proposal) : res.status(404).json({ error: 'Suggestion not found.' })
  })
  return router
}
