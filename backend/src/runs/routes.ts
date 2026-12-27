import { Router } from 'express'
import type { Pool } from 'pg'
import { z } from 'zod'
import { hasRole } from '../../../shared/access.ts'
import { accessSuiteId, generatedSuiteId, suites } from '../../../shared/suite.ts'
import { generatedPlan } from '../generated/plan.ts'
import { currentUser, requireRole } from '../auth/session.ts'
import { cancelRun, listTestRuns, requestRun } from './store.ts'

const requestSchema = z.strictObject({ scope_id: z.guid(), suite: z.enum([...suites.map(suite => suite.id), generatedSuiteId, accessSuiteId]) })

export function runRoutes(pool: Pool) {
  const router = Router()
  router.get('/', async (_req, res) => { res.json(await listTestRuns(pool)) })
  // What the accepted suggestions would run; passwords of the lab profile stay on the server.
  router.get('/generated/:versionId', async (req, res) => {
    const id = z.guid().safeParse(req.params.versionId)
    if (!id.success) return res.status(400).json({ error: 'Invalid target version ID.' })
    const { tests, skipped } = await generatedPlan(pool, id.data)
    return res.json({ skipped, tests: tests.map(({ name, routes, accounts, requests, checks }) => ({ name, routes, accounts, requests, checks })) })
  })
  router.post('/', requireRole('ANALYST'), async (req, res) => {
    const input = requestSchema.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'Choose an approved scope and a test suite.' })
    const run = await requestRun(pool, currentUser(res).id, input.data.scope_id, input.data.suite)
    switch (run) {
      case 'missing': return res.status(404).json({ error: 'Scope not found.' })
      case 'unsupported': return res.status(422).json({ error: 'This test suite does not fit the target version.' })
      case 'uncovered': return res.status(422).json({ error: 'The scope does not cover any test of the suite.' })
      case 'limit': return res.status(422).json({ error: 'The request limit of the scope is lower than the tests need.' })
      case 'inactive': return res.status(409).json({ error: 'The scope is not approved, has expired or was revoked.' })
      case 'busy': return res.status(409).json({ error: 'This target version already has a run in progress.' })
      default: return res.status(201).json(run)
    }
  })
  router.post('/:id/cancel', requireRole('ANALYST'), async (req, res) => {
    const id = z.guid().safeParse(req.params.id)
    if (!id.success) return res.status(400).json({ error: 'Invalid run ID.' })
    const user = currentUser(res)
    const run = await cancelRun(pool, { id: user.id, admin: hasRole(user.role, 'ADMIN') }, id.data)
    switch (run) {
      case 'missing': return res.status(404).json({ error: 'Run not found.' })
      case 'forbidden': return res.status(403).json({ error: 'Only the requester or an administrator can cancel this run.' })
      case 'state': return res.status(409).json({ error: 'The run has already finished.' })
      default: return res.json(run)
    }
  })
  return router
}
