import type { Pool } from 'pg'
import type { z } from 'zod'
import { coveredTests, mobileSuite } from '../../../shared/suite.ts'
import { audit, transaction } from '../audit.ts'
import { saveChecks } from '../reports/store.ts'
import { isCheckViolation } from '../runs/store.ts'
import { labAddress, openGateway } from './gateway.ts'
import { judgeSuite, type evidenceSchema } from './judge.ts'

// Carries a message that is safe to store and show in the Portal.
export class RunError extends Error {}

export type SuiteRunner = (input: { version: string; url: string; tests: { name: string }[]; signal: AbortSignal }) =>
  Promise<z.infer<typeof evidenceSchema>>
type Run = {
  id: string; suite: string | null; target_version_id: string; input_source_id: string; version_label: string
  base_url: string; routes: { method: string; path: string }[]; accounts: string[]; max_requests: number
}

async function fail(pool: Pool, id: string, message: string) {
  await transaction(pool, async db => {
    // A run cancelled in the meantime stays cancelled.
    const { rowCount } = await db.query(`UPDATE scan_runs SET status='FAILED',error_message=$2,
      finished_at=CASE WHEN started_at IS NOT NULL THEN now() END WHERE id=$1 AND status IN ('PENDING','RUNNING')`, [id, message])
    if (rowCount) await audit(db, null, 'run.failed', 'SCAN_RUN', id)
  })
}

// Only safe while holding the runner lock: no other runner can own these runs.
export async function failAbandonedRuns(pool: Pool) {
  const { rows } = await pool.query<{ id: string }>("SELECT id FROM scan_runs WHERE status='RUNNING'")
  for (const { id } of rows) await fail(pool, id, 'The runner stopped before this run finished.')
}

async function start(pool: Pool, id: string) {
  try {
    return (await pool.query<Run>(`UPDATE scan_runs r SET status='RUNNING',started_at=now()
      FROM scan_scopes s JOIN target_versions v ON v.id=s.target_version_id
      WHERE r.id=$1 AND r.status='PENDING' AND s.id=r.scope_id
      RETURNING r.id,r.suite,r.target_version_id,r.input_source_id,v.version_label,s.base_url,s.routes,s.accounts,s.max_requests`, [id])).rows[0]
  } catch (error) {
    if (!isCheckViolation(error)) throw error
    await fail(pool, id, 'The scope expired or was revoked before the run started.')
  }
}

async function execute(pool: Pool, run: Run, runSuite: SuiteRunner, signal: AbortSignal) {
  const target = labAddress(run.base_url)
  if (!target) throw new RunError('The runner only tests lab targets on this machine (http://127.0.0.1).')
  if (run.suite !== mobileSuite.id) throw new RunError('This runner does not know the requested test suite.')
  const allowed = async () => Boolean((await pool.query(`SELECT 1 FROM scan_runs r JOIN scan_scopes s ON s.id=r.scope_id
    WHERE r.id=$1 AND r.status='RUNNING' AND s.status='APPROVED' AND s.expires_at>now()`, [run.id])).rowCount)
  const tests = coveredTests(run)
  const gateway = await openGateway({ target, routes: run.routes, maxRequests: run.max_requests, allowed })
  let evidence
  try { evidence = await runSuite({ version: run.version_label, url: gateway.url, tests, signal }) }
  finally { await gateway.close() }
  if (!await allowed()) throw new RunError('The scope expired or was revoked during the run. Its results were discarded.')
  if (gateway.stats.limited) throw new RunError('The run reached the request limit of its scope.')
  if (!gateway.stats.answered) throw new RunError('The target did not answer. Start the lab with "npm run lab:up".')
  const checks = judgeSuite(evidence, tests)
  await transaction(pool, async db => {
    const { rowCount } = await db.query("UPDATE scan_runs SET status='COMPLETED',finished_at=now() WHERE id=$1 AND status='RUNNING'", [run.id])
    if (!rowCount) return
    await saveChecks(db, run, checks, 'Observed by the Portal runner')
    await audit(db, null, 'run.completed', 'SCAN_RUN', run.id, { checks: checks.length })
  })
}

// Runs the oldest queued request. Returns its ID, or null when the queue is empty.
export async function runNext(pool: Pool, runSuite: SuiteRunner, signal: AbortSignal) {
  const [next] = (await pool.query<{ id: string }>("SELECT id FROM scan_runs WHERE status='PENDING' ORDER BY created_at,id LIMIT 1")).rows
  if (!next) return null
  const run = await start(pool, next.id)
  if (run) {
    try {
      await execute(pool, run, runSuite, signal)
    } catch (error) {
      if (!(error instanceof RunError)) console.error(error)
      await fail(pool, run.id, error instanceof RunError ? error.message : "The runner failed. See the runner's console.")
    }
  }
  return next.id
}
