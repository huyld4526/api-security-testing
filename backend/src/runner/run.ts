import type { Pool } from 'pg'
import type { z } from 'zod'
import type { ApiOperation } from '../../../shared/openapi.ts'
import { accessSuiteId, coveredTests, findSuite, generatedSuiteId, type Suite } from '../../../shared/suite.ts'
import type { ReportCheck } from '../../../shared/report.ts'
import { accessSession } from '../access/execute.ts'
import { readablePaths } from '../access/plan.ts'
import { SecretError } from '../access/vault.ts'
import { planFor, readSecrets } from '../access/store.ts'
import { audit, transaction } from '../audit.ts'
import { executeTest, skippedCheck } from '../generated/execute.ts'
import { generatedPlan } from '../generated/plan.ts'
import { saveChecks, type StoredCheck } from '../reports/store.ts'
import { latestSpec } from '../specs/store.ts'
import { AddressError, resolveTarget } from '../targets/address.ts'
import { isCheckViolation } from '../runs/store.ts'
import { withGateway } from './gateway.ts'
import { judgeSuite, type evidenceSchema } from './judge.ts'

// Carries a message that is safe to store and show in the Portal.
export class RunError extends Error {}

export type Evidence = z.infer<typeof evidenceSchema>
type Run = {
  id: string; suite: string | null; target_version_id: string; input_source_id: string; version_label: string
  scope_id: string; base_url: string; routes: { method: string; path: string }[]; accounts: string[]; max_requests: number
  valid_from: Date; expires_at: Date
}
// A runner may only send what the scope of the run approves, and must stop when allowed() turns false.
export type SuiteRunner = (input: { suite: Suite; run: Run; tests: Suite['tests']; allowed: () => Promise<boolean>
  signal: AbortSignal }) => Promise<Evidence>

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
      RETURNING r.id,r.suite,r.target_version_id,r.input_source_id,v.version_label,
        s.id AS scope_id,s.base_url,s.routes,s.accounts,s.max_requests,s.valid_from,s.expires_at`, [id])).rows[0]
  } catch (error) {
    if (!isCheckViolation(error)) throw error
    await fail(pool, id, 'The scope expired or was revoked before the run started.')
  }
}

// The cases people accepted from the model's suggestions, built into requests when the run starts.
async function executeGenerated(pool: Pool, run: Run, allowed: () => Promise<boolean>, signal: AbortSignal) {
  const plan = await generatedPlan(pool, run.target_version_id)
  const { profile } = plan
  const tests = coveredTests(plan, run)
  if (!profile || !tests.length) throw new RunError('No accepted case fits the scope of this run.')
  return withGateway(run, allowed, async url => {
    const checks: ReportCheck[] = []
    for (const test of plan.tests) checks.push(tests.includes(test) ? await executeTest(url, test, profile, signal) : skippedCheck(test))
    if (signal.aborted) throw new RunError('The runner was stopped during this run.')
    return checks
  })
}

// Checks an API that someone added, with its own test accounts.
async function executeAccess(pool: Pool, run: Run, allowed: () => Promise<boolean>, signal: AbortSignal) {
  const plan = await planFor(pool, run.target_version_id)
  const { profile } = plan
  const tests = coveredTests(plan, run)
  if (!profile || !tests.length) throw new RunError('No check fits the scope of this run. Check the test accounts.')
  try {
    const secrets = await readSecrets(pool, run.target_version_id)
    const target = await resolveTarget(run.base_url)
    const readable = readablePaths((await latestSpec(pool, run.target_version_id)).operations as ApiOperation[])
    return await withGateway(run, allowed, async base => {
      const check = accessSession({ base, profile, secrets, readable, signal })
      const checks: StoredCheck[] = []
      // One at a time: a system under test should not notice the load.
      for (const test of plan.tests) checks.push(tests.includes(test) ? await check(test) : skippedCheck(test))
      if (signal.aborted) throw new RunError('The runner was stopped during this run.')
      return checks
    }, target)
  } catch (error) {
    if (error instanceof SecretError || error instanceof AddressError) throw new RunError(error.message)
    throw error
  }
}

async function executeSuite(run: Run, runSuite: SuiteRunner, allowed: () => Promise<boolean>, signal: AbortSignal) {
  const suite = findSuite(run.suite)
  if (!suite) throw new RunError('This runner does not know the requested test suite.')
  const tests = coveredTests(suite, run)
  return judgeSuite(suite, await runSuite({ suite, run, tests, allowed, signal }), tests)
}

async function execute(pool: Pool, run: Run, runSuite: SuiteRunner, signal: AbortSignal) {
  const allowed = async () => Boolean((await pool.query(`SELECT 1 FROM scan_runs r JOIN scan_scopes s ON s.id=r.scope_id
    WHERE r.id=$1 AND r.status='RUNNING' AND s.status='APPROVED' AND s.expires_at>now()`, [run.id])).rowCount)
  const checks = run.suite === generatedSuiteId ? await executeGenerated(pool, run, allowed, signal)
    : run.suite === accessSuiteId ? await executeAccess(pool, run, allowed, signal)
    : await executeSuite(run, runSuite, allowed, signal)
  if (!await allowed()) throw new RunError('The scope expired or was revoked during the run. Its results were discarded.')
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
