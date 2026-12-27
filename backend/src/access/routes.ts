import { Router } from 'express'
import type { Pool } from 'pg'
import { z } from 'zod'
import { accessInputSchema } from '../../../shared/apiAccess.ts'
import { currentUser, requireRole } from '../auth/session.ts'
import { SecretError } from './vault.ts'
import { planFor, saveProfile } from './store.ts'

export function accessRoutes(pool: Pool) {
  const router = Router()
  router.get('/:versionId', async (req, res) => {
    const id = z.guid().safeParse(req.params.versionId)
    return id.success ? res.json(await planFor(pool, id.data)) : res.status(400).json({ error: 'Invalid target version ID.' })
  })
  router.put('/:versionId', requireRole('ANALYST'), async (req, res) => {
    const id = z.guid().safeParse(req.params.versionId)
    const input = accessInputSchema.safeParse(req.body)
    if (!id.success) return res.status(400).json({ error: 'Invalid target version ID.' })
    // The message names the field only, never what was typed.
    if (!input.success) return res.status(400).json({ error: `Check the test accounts: ${input.error.issues[0].path.join('.') || 'format'}.` })
    try {
      const outcome = await saveProfile(pool, currentUser(res).id, id.data, input.data)
      if (outcome === 'missing') return res.status(404).json({ error: 'Active target version not found.' })
      if (outcome === 'secret') return res.status(422).json({ error: 'Enter the token or password of every test account.' })
    } catch (error) {
      if (error instanceof SecretError) return res.status(422).json({ error: error.message })
      throw error
    }
    return res.json(await planFor(pool, id.data))
  })
  return router
}
