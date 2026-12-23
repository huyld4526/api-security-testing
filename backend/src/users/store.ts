import type { Pool } from 'pg'
import type { NewUser, UserChange } from '../../../shared/access.ts'
import { audit, transaction } from '../audit.ts'
import { hashPassword } from '../auth/password.ts'

const columns = 'id,email,display_name,role,is_active,created_at'

export async function listUsers(pool: Pool) {
  return (await pool.query(`SELECT ${columns} FROM users ORDER BY is_active DESC,display_name,id`)).rows
}

export async function createUser(pool: Pool, actor: string | null, { email, display_name, role, password }: NewUser) {
  const hash = await hashPassword(password)
  return transaction(pool, async db => {
    const [user] = (await db.query<{ id: string }>(`INSERT INTO users (email,display_name,role,password_hash)
      VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING ${columns}`, [email, display_name, role, hash])).rows
    if (!user) return null
    await audit(db, actor, 'user.created', 'USER', user.id, { role })
    return user
  })
}

export async function changeUser(pool: Pool, actor: string | null, id: string, { role, is_active, password }: UserChange) {
  const hash = password && await hashPassword(password)
  return transaction(pool, async db => {
    const [user] = (await db.query(`UPDATE users SET role=coalesce($2,role),is_active=coalesce($3,is_active),
      password_hash=coalesce($4,password_hash),updated_at=now() WHERE id=$1 RETURNING ${columns}`,
      [id, role ?? null, is_active ?? null, hash ?? null])).rows
    if (!user) return null
    if (hash || is_active === false) await db.query('DELETE FROM sessions WHERE user_id=$1', [id])
    await audit(db, actor, 'user.changed', 'USER', id, { role, is_active, password_reset: Boolean(hash) })
    return user
  })
}
