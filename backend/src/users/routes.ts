import { Router } from 'express'
import type { Pool } from 'pg'
import { z } from 'zod'
import { newUserSchema, userChangeSchema } from '../../../shared/access.ts'
import { currentUser } from '../auth/session.ts'
import { changeUser, createUser, listUsers } from './store.ts'

export function userRoutes(pool: Pool) {
  const router = Router()
  router.get('/', async (_req, res) => { res.json(await listUsers(pool)) })
  router.post('/', async (req, res) => {
    const input = newUserSchema.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'Check the email, name, role and a password of 12 to 128 characters.' })
    const user = await createUser(pool, currentUser(res).id, input.data)
    return user ? res.status(201).json(user) : res.status(409).json({ error: 'This email already has an account.' })
  })
  router.patch('/:id', async (req, res) => {
    const id = z.guid().safeParse(req.params.id)
    const input = userChangeSchema.safeParse(req.body)
    if (!id.success || !input.success) return res.status(400).json({ error: 'Invalid account change.' })
    // Keeps at least one working administrator, and routes password changes through /auth/password.
    if (id.data === currentUser(res).id) return res.status(409).json({ error: 'Ask another administrator to change your account.' })
    const user = await changeUser(pool, currentUser(res).id, id.data, input.data)
    return user ? res.json(user) : res.status(404).json({ error: 'Account not found.' })
  })
  return router
}
