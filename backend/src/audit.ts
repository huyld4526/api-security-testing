import type { Pool, PoolClient } from 'pg'

type Resource = 'USER' | 'SCOPE' | 'SCAN_RUN' | 'SPEC' | 'PROPOSAL' | 'TARGET' | 'COLLECTION' | 'ENVIRONMENT'

// Metadata must never contain credentials, tokens or what someone typed into a sign-in form.
export async function audit(db: Pool | PoolClient, actor: string | null, action: string,
  resource: Resource, id: string | null, metadata: Record<string, unknown> = {}) {
  await db.query('INSERT INTO audit_logs (actor_id,action,resource_type,resource_id,metadata) VALUES ($1,$2,$3,$4,$5)',
    [actor, action, resource, id, metadata])
}

export async function listAudit(pool: Pool) {
  return (await pool.query(`SELECT a.id,a.action,a.resource_type,a.resource_id,a.metadata,a.created_at,u.display_name AS actor
    FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_id ORDER BY a.created_at DESC,a.id LIMIT 200`)).rows
}

export async function transaction<T>(pool: Pool, work: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const result = await work(db)
    await db.query('COMMIT')
    return result
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  } finally {
    db.release()
  }
}
