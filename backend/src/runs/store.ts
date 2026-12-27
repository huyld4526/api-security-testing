import pg, { type Pool } from 'pg'
import { accessSuiteId, coveredTests, generatedSuiteId, requestsNeeded, suitesFor } from '../../../shared/suite.ts'
import { planFor } from '../access/store.ts'
import { audit, transaction } from '../audit.ts'
import { generatedPlan } from '../generated/plan.ts'

// The runner holds this session lock while it is alive, so there is one runner per
// database and the Portal can tell whether it is up.
export const runnerLock = [52, 1]
export const isCheckViolation = (error: unknown) => error instanceof pg.DatabaseError && error.code === '23514'

const runsQuery = `SELECT s.id,s.suite,s.status,s.error_message,s.created_at,s.started_at,s.finished_at,s.requested_by,
  u.display_name AS requested_by_name,t.name AS target_name,v.version_label,c.purpose,
  count(f.id)::int AS total,count(*) FILTER (WHERE f.result='PASS')::int AS passed,
  count(*) FILTER (WHERE f.result='FAIL')::int AS failed
  FROM scan_runs s JOIN target_versions v ON v.id=s.target_version_id JOIN targets t ON t.id=v.target_id
  JOIN scan_scopes c ON c.id=s.scope_id LEFT JOIN users u ON u.id=s.requested_by LEFT JOIN findings f ON f.scan_run_id=s.id
  WHERE s.suite IS NOT NULL`
const grouping = 'GROUP BY s.id,u.id,t.id,v.id,c.id'

export async function listTestRuns(pool: Pool) {
  const [{ rows: runs }, { rows: [runner] }] = await Promise.all([
    pool.query(`${runsQuery} ${grouping} ORDER BY s.created_at DESC,s.id LIMIT 100`),
    pool.query<{ online: boolean }>(`SELECT EXISTS (SELECT FROM pg_locks WHERE locktype='advisory' AND granted AND objsubid=2
      AND classid=$1::int::oid AND objid=$2::int::oid
      AND database=(SELECT oid FROM pg_database WHERE datname=current_database())) AS online`, runnerLock),
  ])
  return { runner_online: runner.online, runs }
}

export async function requestRun(pool: Pool, actor: string, scopeId: string, suiteId: string) {
  try {
    const outcome = await transaction(pool, async db => {
      const [scope] = (await db.query<{ target_version_id: string; target_id: string; version_label: string;
        routes: { method: string; path: string }[]; accounts: string[]; max_requests: number }>(`SELECT s.target_version_id,
        v.target_id,v.version_label,s.routes,s.accounts,s.max_requests
        FROM scan_scopes s JOIN target_versions v ON v.id=s.target_version_id WHERE s.id=$1`, [scopeId])).rows
      if (!scope) return 'missing'
      const suite: { id: string; tests: readonly { routes: { method: string; path: string }[]; accounts: string[]; requests: number }[] } | undefined =
        suiteId === generatedSuiteId ? { id: generatedSuiteId, ...await generatedPlan(db, scope.target_version_id) }
        : suiteId === accessSuiteId ? { id: accessSuiteId, ...await planFor(db, scope.target_version_id) }
        : suitesFor(scope).find(item => item.id === suiteId)
      if (!suite) return 'unsupported'
      const tests = coveredTests(suite, scope)
      if (!tests.length) return 'uncovered'
      if (requestsNeeded(tests) > scope.max_requests) return 'limit'
      const [source] = (await db.query<{ id: string }>(`INSERT INTO input_sources (target_version_id,input_format,source_type)
        VALUES ($1,'TEST_SUITE','SUITE') RETURNING id`, [scope.target_version_id])).rows
      const [run] = (await db.query<{ id: string }>(`INSERT INTO scan_runs (target_version_id,input_source_id,scope_id,suite,requested_by)
        VALUES ($1,$2,$3,$4,$5) RETURNING id`, [scope.target_version_id, source.id, scopeId, suite.id, actor])).rows
      await audit(db, actor, 'run.requested', 'SCAN_RUN', run.id)
      return run
    })
    return typeof outcome === 'string' ? outcome : (await pool.query(`${runsQuery} AND s.id=$1 ${grouping}`, [outcome.id])).rows[0]
  } catch (error) {
    if (isCheckViolation(error)) return 'inactive'
    if (error instanceof pg.DatabaseError && error.constraint === 'scan_runs_active_idx') return 'busy'
    throw error
  }
}

export async function cancelRun(pool: Pool, actor: { id: string; admin: boolean }, id: string) {
  const outcome = await transaction(pool, async db => {
    const [run] = (await db.query<{ status: string; requested_by: string | null }>(
      'SELECT status,requested_by FROM scan_runs WHERE id=$1 AND suite IS NOT NULL FOR UPDATE', [id])).rows
    if (!run) return 'missing'
    if (!actor.admin && run.requested_by !== actor.id) return 'forbidden'
    if (run.status !== 'PENDING' && run.status !== 'RUNNING') return 'state'
    await db.query("UPDATE scan_runs SET status='CANCELLED',finished_at=CASE WHEN started_at IS NOT NULL THEN now() END WHERE id=$1", [id])
    await audit(db, actor.id, 'run.cancelled', 'SCAN_RUN', id)
    return 'done'
  })
  return outcome === 'done' ? (await pool.query(`${runsQuery} AND s.id=$1 ${grouping}`, [id])).rows[0] : outcome
}
