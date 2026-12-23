import { createHash, randomBytes } from 'node:crypto'
import type { CookieOptions, Request, RequestHandler, Response } from 'express'
import type { Pool, PoolClient } from 'pg'
import { hasRole, type Role } from '../../../shared/access.ts'

export type User = { id: string; email: string; display_name: string; role: Role }

const cookie = 'n52_session'
const lifetimeHours = 8
const digest = (token: string) => createHash('sha256').update(token).digest()
const cookieOptions = (req: Request): CookieOptions =>
  ({ httpOnly: true, sameSite: 'strict', secure: req.secure, path: '/api' })

function sessionToken(req: Request) {
  return /(?:^|;\s*)n52_session=([A-Za-z0-9_-]{43})(?:;|$)/.exec(req.get('Cookie') ?? '')?.[1]
}

export async function openSession(db: PoolClient, userId: string) {
  const token = randomBytes(32).toString('base64url')
  await db.query('DELETE FROM sessions WHERE expires_at <= now()')
  await db.query('INSERT INTO sessions (token_hash,user_id,expires_at) VALUES ($1,$2,now()+make_interval(hours => $3))',
    [digest(token), userId, lifetimeHours])
  return token
}

export function setSessionCookie(req: Request, res: Response, token: string) {
  res.cookie(cookie, token, { ...cookieOptions(req), maxAge: lifetimeHours * 3_600_000 })
}

export async function closeSession(pool: Pool, req: Request, res: Response) {
  await pool.query('DELETE FROM sessions WHERE token_hash=$1', [digest(sessionToken(req)!)])
  res.clearCookie(cookie, cookieOptions(req))
}

export const closeOtherSessions = (db: PoolClient, req: Request, userId: string) =>
  db.query('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2', [userId, digest(sessionToken(req)!)])

// Reads the account on every request, so a role change or deactivation applies at once.
export function authenticate(pool: Pool): RequestHandler {
  return async (req, res, next) => {
    const token = sessionToken(req)
    const user = token && (await pool.query<User>(`SELECT u.id,u.email,u.display_name,u.role
      FROM sessions s JOIN users u ON u.id=s.user_id
      WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active`, [digest(token)])).rows[0]
    if (!user) { res.status(401).json({ error: 'Sign in to continue.' }); return }
    res.locals.user = user
    next()
  }
}

export const currentUser = (res: Response) => res.locals.user as User

export function requireRole(needed: Role): RequestHandler {
  return (_req, res, next) => {
    if (hasRole(currentUser(res).role, needed)) next()
    else res.status(403).json({ error: `This action needs the ${needed} role.` })
  }
}
