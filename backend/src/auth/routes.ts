import { Router } from 'express'
import type { Pool } from 'pg'
import { credentialsSchema, passwordChangeSchema } from '../../../shared/access.ts'
import { audit, transaction } from '../audit.ts'
import { hashPassword, verifyPassword } from './password.ts'
import { authenticate, closeOtherSessions, closeSession, currentUser, openSession, setSessionCookie, type User } from './session.ts'

const maxAttempts = 5
const windowMs = 60_000

// Counts before checking the password, so parallel guesses are limited too.
function attemptLimiter() {
  const attempts = new Map<string, { count: number; until: number }>()
  return {
    allow(key: string) {
      const now = Date.now()
      if (attempts.size > 1000) for (const [k, entry] of attempts) if (entry.until <= now) attempts.delete(k)
      const entry = attempts.get(key)
      if (!entry || entry.until <= now) { attempts.set(key, { count: 1, until: now + windowMs }); return true }
      return ++entry.count <= maxAttempts
    },
    clear: (key: string) => attempts.delete(key),
  }
}

export function authRoutes(pool: Pool) {
  const limiter = attemptLimiter()
  const router = Router()
  const signedIn = authenticate(pool)
  const tooMany = 'Too many attempts. Wait a minute and try again.'

  router.post('/login', async (req, res) => {
    const input = credentialsSchema.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'Enter an email and a password.' })
    const { email, password } = input.data
    if (!limiter.allow(email)) return res.status(429).set('Retry-After', String(windowMs / 1000)).json({ error: tooMany })
    const [account] = (await pool.query<User & { password_hash: string | null; is_active: boolean }>(
      'SELECT id,email,display_name,role,password_hash,is_active FROM users WHERE lower(email)=$1', [email])).rows
    const valid = await verifyPassword(password, account?.password_hash ?? null)
    if (!valid || !account.is_active) {
      await audit(pool, null, 'auth.login_failed', 'USER', account?.id ?? null)
      return res.status(401).json({ error: 'The email or password is incorrect.' })
    }
    limiter.clear(email)
    const token = await transaction(pool, async db => {
      await audit(db, account.id, 'auth.login', 'USER', account.id)
      return openSession(db, account.id)
    })
    setSessionCookie(req, res, token)
    const { id, display_name, role } = account
    return res.json({ id, email: account.email, display_name, role } satisfies User)
  })
  router.get('/me', signedIn, (_req, res) => { res.json(currentUser(res)) })
  router.post('/logout', signedIn, async (req, res) => {
    await closeSession(pool, req, res)
    await audit(pool, currentUser(res).id, 'auth.logout', 'USER', currentUser(res).id)
    res.json({ ok: true })
  })
  router.post('/password', signedIn, async (req, res) => {
    const input = passwordChangeSchema.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'The new password needs 12 to 128 characters.' })
    const { id, email } = currentUser(res)
    if (!limiter.allow(email)) return res.status(429).json({ error: tooMany })
    const [{ password_hash }] = (await pool.query('SELECT password_hash FROM users WHERE id=$1', [id])).rows
    if (!await verifyPassword(input.data.current, password_hash)) return res.status(403).json({ error: 'The current password is incorrect.' })
    limiter.clear(email)
    const hash = await hashPassword(input.data.password)
    await transaction(pool, async db => {
      await db.query('UPDATE users SET password_hash=$2,updated_at=now() WHERE id=$1', [id, hash])
      await closeOtherSessions(db, req, id)
      await audit(db, id, 'user.password_changed', 'USER', id)
    })
    return res.json({ ok: true })
  })
  return router
}
