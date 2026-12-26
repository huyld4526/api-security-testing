import assert from 'node:assert/strict'
import { test } from 'node:test'
import pg from 'pg'
import { reportSchema } from '../src/reports/schema.ts'
import { importReport, listRuns, listTargets, runDetails, versionStatus } from '../src/reports/store.ts'

const v1 = '20000000-0000-0000-0000-000000000003'
const v2 = '20000000-0000-0000-0000-000000000004'
const sample = {
  target_version_id: v1,
  checks: [{ rule_id: 'response-header-policy', method: 'GET', endpoint: '/fixtures/{id}',
    category: 'SECURITY_HEADERS', severity: 'LOW', result: 'FAIL', status_code: 200 }],
}

test('normalized report accepts only outcomes and canonical endpoint templates', () => {
  assert.ok(reportSchema.safeParse(sample).success)
  for (const endpoint of ['https://unit.invalid', '//unit.invalid', '/sample?key=test', '/sample#x', '/a/../b']) {
    assert.equal(reportSchema.safeParse({ ...sample, checks: [{ ...sample.checks[0], endpoint }] }).success, false)
  }
  assert.equal(reportSchema.safeParse({ ...sample, checks: [{ ...sample.checks[0], request: { Authorization: 'test' } }] }).success, false)
  assert.equal(reportSchema.safeParse({ ...sample, checks: [{ ...sample.checks[0], status_code: 600 }] }).success, false)
  assert.equal(reportSchema.safeParse({ ...sample, checks: [{ ...sample.checks[0], result: 'RETRY' }] }).success, false)
  assert.equal(reportSchema.safeParse({ ...sample, checks: [sample.checks[0], { ...sample.checks[0], endpoint: '/fixtures/{other}' }] }).success, false)
  assert.equal(reportSchema.safeParse({ ...sample, checks: [{ ...sample.checks[0], evidence: { actor: 'USER_A', expected: 'DENIED', observed: 'raw response' } }] }).success, false)
  assert.equal(reportSchema.safeParse({ ...sample, run: { source_run_id: 'ci:1', started_at: '2026-01-02T00:00:00Z', finished_at: '2026-01-01T00:00:00Z' } }).success, false)
})

const connectionString = process.env.N52_TEST_DATABASE_URL

test('PostgreSQL persists and returns historical reports with stable fingerprints and safe evidence', { skip: !connectionString }, async () => {
  if (!connectionString || !new URL(connectionString).pathname.endsWith('/n52_check')) throw new Error('Use a disposable n52_check database')
  const pool = new pg.Pool({ connectionString })
  try {
    assert.equal((await listTargets(pool)).length, 3)
    assert.equal(await importReport(pool, reportSchema.parse({ ...sample, target_version_id: '20000000-0000-0000-0000-000000000099' }), null), null)
    const before = await importReport(pool, reportSchema.parse(sample), null)
    const after = await importReport(pool, reportSchema.parse({ ...sample, target_version_id: v2,
      checks: [{ ...sample.checks[0], endpoint: '/fixtures/{other}', result: 'PASS', status_code: 204 },
        { ...sample.checks[0], rule_id: 'not-tested', result: 'SKIPPED', status_code: undefined }] }), null)
    assert.ok(before && before !== 'conflict' && after && after !== 'conflict')
    const baseline = await runDetails(pool,before.id)
    const comparison = await runDetails(pool,after.id)
    assert.ok(baseline && comparison)
    assert.equal(baseline.source,'imported')
    assert.equal(baseline.failed,1)
    assert.equal(comparison.passed,1)
    assert.equal(comparison.failed,0)
    assert.equal(comparison.total,2)
    const fixed = comparison.findings.find(item => item.result === 'PASS')
    assert.equal(baseline.findings[0].fingerprint,fixed?.fingerprint)
    assert.deepEqual(fixed?.evidence,[{ actor: 'SYSTEM', request: '', response: 'HTTP 204' }])
    assert.equal(comparison.findings.find(item => item.result === 'SKIPPED')?.evidence.length,0)
    assert.ok((await listRuns(pool)).some(run => run.id === before.id))
    // The current state keeps the last conclusive outcome, and a real PASS replaces an older FAIL.
    const state = async (result: 'ERROR' | 'PASS') => {
      const saved = await importReport(pool, reportSchema.parse({ ...sample, checks: [{ ...sample.checks[0], result }] }), null)
      assert.ok(saved && saved !== 'conflict')
      return (await versionStatus(pool, v1)).filter(item => item.endpoint === '/fixtures/{id}' && item.category === 'SECURITY_HEADERS').map(item => item.result)
    }
    assert.deepEqual(await state('ERROR'), ['FAIL'])
    assert.deepEqual(await state('PASS'), ['PASS'])
    const run = { source_run_id: crypto.randomUUID(), started_at: '2026-01-01T02:00:00Z', finished_at: '2026-01-01T02:01:00Z' }
    const input = reportSchema.parse({ ...sample, run, checks: ['TLS','CORS','INPUT_VALIDATION','ERROR_HANDLING','LOGGING'].map(category => ({
      ...sample.checks[0], category, evidence: { actor: 'USER_A', expected: 'PRESENT', observed: 'ABSENT' },
    })) })
    const imports = await Promise.all([importReport(pool,input, null), importReport(pool,input, null)])
    const [first, retry] = imports
    assert.ok(first && first !== 'conflict' && retry && retry !== 'conflict')
    assert.equal(first.id,retry.id)
    assert.notEqual(first.created,retry.created)
    const stored = await runDetails(pool,first.id)
    assert.equal(stored?.source_run_id,run.source_run_id)
    assert.equal(stored?.finished_at?.toISOString(),'2026-01-01T02:01:00.000Z')
    assert.equal(stored?.findings.length,5)
    assert.equal(stored?.findings[0].rule_id,'response-header-policy')
    assert.deepEqual(stored?.findings[0].evidence,[{ actor: 'USER_A', request: '', response: 'HTTP 200 · ABSENT' }])
    assert.equal(await importReport(pool,{ ...input, checks: input.checks.slice(1) }, null), 'conflict')
    const other = await importReport(pool,{ ...input, target_version_id: v2 }, null)
    assert.ok(other && other !== 'conflict' && other.id !== first.id)
    assert.equal(await runDetails(pool,'20000000-0000-0000-0000-000000000099'), null)
  } finally {
    await pool.end()
  }
})
