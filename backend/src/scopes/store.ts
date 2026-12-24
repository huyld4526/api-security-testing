import type { Pool } from 'pg'
import type { ScopeRequest } from '../../../shared/access.ts'
import { audit, transaction } from '../audit.ts'

export type Decision = 'approve' | 'reject' | 'revoke'

const scopesQuery = `SELECT s.id,s.target_version_id,t.id AS target_id,t.name AS target_name,v.version_label,v.environment,s.base_url,
  s.purpose,s.routes,s.accounts,s.max_requests,s.valid_from,s.expires_at,s.requested_at,s.decided_at,s.decision_note,s.revoked_at,
  s.requested_by,r.display_name AS requested_by_name,d.display_name AS decided_by_name,k.display_name AS revoked_by_name,
  CASE WHEN s.status IN ('PENDING','APPROVED') AND s.expires_at<=now() THEN 'EXPIRED'
       WHEN s.status='APPROVED' AND s.valid_from>now() THEN 'SCHEDULED'
       WHEN s.status='APPROVED' AND s.base_url<>v.base_url THEN 'OUTDATED'
       WHEN s.status='APPROVED' THEN 'ACTIVE' ELSE s.status END AS state
  FROM scan_scopes s JOIN target_versions v ON v.id=s.target_version_id JOIN targets t ON t.id=v.target_id
  JOIN users r ON r.id=s.requested_by LEFT JOIN users d ON d.id=s.decided_by LEFT JOIN users k ON k.id=s.revoked_by`

export async function listScopes(pool: Pool) {
  return (await pool.query(`${scopesQuery} ORDER BY s.requested_at DESC,s.id LIMIT 200`)).rows
}

export async function requestScope(pool: Pool, actor: string, scope: ScopeRequest) {
  const id = await transaction(pool, async db => {
    // Copies the address, so changing it later invalidates the approval.
    const [row] = (await db.query<{ id: string }>(`INSERT INTO scan_scopes
      (target_version_id,base_url,purpose,routes,accounts,max_requests,valid_from,expires_at,requested_by)
      SELECT v.id,v.base_url,$2,$3,$4,$5,$6,$7,$8 FROM target_versions v JOIN targets t ON t.id=v.target_id
      WHERE v.id=$1 AND t.is_active RETURNING id`, [scope.target_version_id, scope.purpose, JSON.stringify(scope.routes),
      scope.accounts, scope.max_requests, scope.valid_from, scope.expires_at, actor])).rows
    if (row) await audit(db, actor, 'scope.requested', 'SCOPE', row.id)
    return row?.id
  })
  return id ? (await pool.query(`${scopesQuery} WHERE s.id=$1`, [id])).rows[0] : null
}

export async function decideScope(pool: Pool, actor: string, id: string, decision: Decision, note?: string) {
  const outcome = await transaction(pool, async db => {
    const [scope] = (await db.query<{ status: string; requested_by: string; expired: boolean }>(
      'SELECT status,requested_by,expires_at<=now() AS expired FROM scan_scopes WHERE id=$1 FOR UPDATE', [id])).rows
    if (!scope) return 'missing'
    if (scope.status !== (decision === 'revoke' ? 'APPROVED' : 'PENDING')) return 'state'
    if (decision === 'approve' && scope.expired) return 'state'
    if (decision === 'approve' && scope.requested_by === actor) return 'self'
    if (decision === 'revoke') {
      await db.query("UPDATE scan_scopes SET status='REVOKED',revoked_by=$2,revoked_at=now(),decision_note=coalesce($3,decision_note) WHERE id=$1",
        [id, actor, note ?? null])
    } else {
      await db.query('UPDATE scan_scopes SET status=$4,decided_by=$2,decided_at=now(),decision_note=$3 WHERE id=$1',
        [id, actor, note ?? null, decision === 'approve' ? 'APPROVED' : 'REJECTED'])
    }
    await audit(db, actor, { approve: 'scope.approved', reject: 'scope.rejected', revoke: 'scope.revoked' }[decision], 'SCOPE', id)
    return 'done'
  })
  return outcome === 'done' ? (await pool.query(`${scopesQuery} WHERE s.id=$1`, [id])).rows[0] : outcome
}
