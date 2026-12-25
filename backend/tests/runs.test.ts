import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import pg from 'pg'
import { readFile } from 'node:fs/promises'
import { findSuite, suites, suiteScope } from '../../shared/suite.ts'
import type { Role } from '../../shared/access.ts'
import { createApp } from '../src/app.ts'
import { labAddress, openGateway, routeMatcher, throughGateway } from '../src/runner/gateway.ts'
import { judgeSuite } from '../src/runner/judge.ts'
import { failAbandonedRuns, runNext, type Evidence } from '../src/runner/run.ts'
import { createUser } from '../src/users/store.ts'

const pytestSuite = findSuite('mobile-security-matrix')!
const newmanSuite = findSuite('mobile-newman-access')!
const call = (method: string, endpoint: string, response_status: number, response_body: unknown = {}, allow_origin: string | null = null) =>
  ({ method, endpoint, response_status, response_body, allow_origin })
const evidence = (tests: Record<string, ReturnType<typeof call>[]>): Evidence =>
  ({ tests: Object.entries(tests).map(([test_id, responses]) => ({ test_id, actual_result: { responses } })) })

// The answers each lab version gives, in the order the suite asks.
function lab(vulnerable: boolean) {
  const denied = vulnerable ? 200 : 403
  const rejected = vulnerable ? 200 : 422
  const alice = vulnerable ? { id: 1, role: 'user', is_admin: false, password: '<redacted>' } : { id: 1, role: 'user' }
  return {
    test_bola_profile_and_order_access: [call('GET', '/api/users/2', denied), call('GET', '/api/orders/1002', denied),
      call('GET', '/api/users/1', 200, alice), call('GET', '/api/orders/1001', 200)],
    test_bola_profile_update: [call('PATCH', '/api/users/2', denied), call('PATCH', '/api/users/1', 200)],
    test_broken_authentication_and_jwt_validation: [call('GET', '/api/users/1', 200), call('GET', '/api/users/1', 200),
      call('GET', '/api/users/1', vulnerable ? 200 : 401), call('GET', '/api/users/1', 401)],
    test_function_level_authorization: [call('GET', '/api/admin/users', denied), call('GET', '/api/admin/users', 200)],
    test_mass_assignment: [call('PATCH', '/api/users/2', rejected), call('GET', '/api/users/2', 200, { role: vulnerable ? 'admin' : 'user' })],
    test_improper_input_validation: [call('POST', '/api/register', vulnerable ? 201 : 422), call('POST', '/api/register', 201),
      call('PATCH', '/api/users/1', rejected), call('PATCH', '/api/users/1', 200)],
    test_sensitive_property_exposure: [call('GET', '/api/users/1', 200, alice)],
    test_debug_configuration_disclosure: [call('GET', '/debug/config', vulnerable ? 200 : 404)],
    test_cors_allows_only_the_local_client_origins: [call('GET', '/health', 200, {}, 'http://127.0.0.1:5173'), call('GET', '/health', 200)],
    test_cors_preflight_for_login_contract: [call('OPTIONS', '/api/login', 200, null, 'http://localhost:5173')],
  }
}
const outcome = (tests: Record<string, ReturnType<typeof call>[]>, executed: { name: string }[] = [...pytestSuite.tests]) =>
  judgeSuite(pytestSuite, evidence(tests), executed).map(check => check.result)
const cors = ['PASS', 'PASS']

test('verdicts follow what the target answered, not whether pytest passed', () => {
  assert.deepEqual(outcome(lab(true)), [...Array(10).fill('FAIL'), ...cors])
  assert.deepEqual(outcome(lab(false)), [...Array(10).fill('PASS'), ...cors])
  assert.deepEqual(outcome({}), Array(12).fill('ERROR'))
  assert.deepEqual(outcome(lab(false), []), Array(12).fill('SKIPPED'))
})

test('a target that is broken or misconfigured never passes', () => {
  const one = (name: keyof ReturnType<typeof lab>, calls: ReturnType<typeof call>[]) => outcome({ [name]: calls }, [{ name }]).filter(result => result !== 'SKIPPED')
  // Everything is refused, including what the account may do.
  assert.deepEqual(one('test_bola_profile_and_order_access', [call('GET', '/api/users/2', 403), call('GET', '/api/orders/1002', 403),
    call('GET', '/api/users/1', 403), call('GET', '/api/orders/1001', 500)]), ['ERROR', 'ERROR'])
  assert.deepEqual(one('test_bola_profile_update', [call('PATCH', '/api/users/2', 403), call('PATCH', '/api/users/1', 403)]), ['ERROR'])
  // The suite signs with another key, so a rejected expired token proves nothing.
  assert.deepEqual(one('test_broken_authentication_and_jwt_validation', [call('GET', '/api/users/1', 200), call('GET', '/api/users/1', 401)]), ['ERROR'])
  assert.deepEqual(one('test_broken_authentication_and_jwt_validation', [call('GET', '/api/users/1', 200), call('GET', '/api/users/1', 200),
    call('GET', '/api/users/1', 401), call('GET', '/api/users/1', 200)]), ['FAIL'])
  assert.deepEqual(one('test_function_level_authorization', [call('GET', '/api/admin/users', 403)]), ['ERROR'])
  assert.deepEqual(one('test_mass_assignment', [call('PATCH', '/api/users/2', 500), call('GET', '/api/users/2', 200, { role: 'user' })]), ['ERROR'])
  assert.deepEqual(one('test_improper_input_validation', [call('POST', '/api/register', 409)]), ['ERROR', 'ERROR'])
  assert.deepEqual(one('test_cors_allows_only_the_local_client_origins', [call('GET', '/health', 200, {}, '*')]), ['FAIL'])
})

test('Newman runs reach the same verdicts from status codes alone', () => {
  const answers = (denied: number, rejected: number, debug: number) => evidence({
    'object-access': [call('GET', '/api/users/1', 200, null), call('GET', '/api/users/2', denied, null), call('GET', '/api/orders/1001', 200, null), call('GET', '/api/orders/1002', denied, null), call('PATCH', '/api/users/2', denied, null)],
    'function-access': [call('GET', '/api/users/1', 200, null), call('GET', '/api/admin/users', denied, null)],
    'input-validation': [call('POST', '/api/register', rejected, null), call('POST', '/api/register', 201, null), call('PATCH', '/api/users/1', rejected, null), call('PATCH', '/api/users/1', 200, null)],
    'debug-configuration': [call('GET', '/debug/config', debug, null)],
  })
  const outcomes = (tests: Evidence) => judgeSuite(newmanSuite, tests, [...newmanSuite.tests]).map(check => check.result)
  assert.deepEqual(outcomes(answers(200, 200, 200)), Array(7).fill('FAIL'))
  assert.deepEqual(outcomes(answers(403, 422, 404)), Array(7).fill('PASS'))
  // An expired session is refused everywhere, which says nothing about access control.
  assert.deepEqual(outcomes(answers(401, 422, 404)).slice(0, 4), Array(4).fill('ERROR'))
})

test('the Postman collection stays inside what the Portal shows and approves', async () => {
  const { item } = JSON.parse(await readFile(new URL('../../targets/mobile-demo/postman/mobile-access.postman_collection.json', import.meta.url), 'utf8'))
  assert.deepEqual(item.map((folder: { name: string }) => folder.name), newmanSuite.tests.map(suite => suite.name))
  for (const [index, suite] of newmanSuite.tests.entries()) {
    const inScope = routeMatcher(suite.routes)
    assert.equal(item[index].item.length, suite.requests)
    for (const { request } of item[index].item) assert.ok(inScope(request.method, request.url.replace('{{url}}', '')), request.url)
  }
})

async function listen(handler: Parameters<typeof createServer>[1]) {
  const server = createServer(handler).listen(0, '127.0.0.1')
  await once(server, 'listening')
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => { server.close(); server.closeAllConnections() } }
}

test('the gateway forwards only approved requests and never answers for the target', async () => {
  const seen: string[] = []
  const target = await listen((req, res) => { seen.push(`${req.method} ${req.url}`); res.writeHead(403).end('target') })
  let open = true
  const gateway = await openGateway({ target: labAddress(target.url)!, maxRequests: 3, allowed: async () => open,
    routes: [{ method: 'GET', path: '/api/users/{user_id}' }, { method: 'GET', path: '/health' }] })
  try {
    const response = await fetch(`${gateway.url}/api/users/2`)
    assert.deepEqual([response.status, await response.text()], [403, 'target'])
    const refused = (path: string, init?: RequestInit) => assert.rejects(fetch(gateway.url + path, init), TypeError, path)
    for (const path of ['/api/orders/1', '/api/users', '/api/users/', '/api/users/2/keys', '/api/users/2?role=admin', '/api/users/%2e%2e', '/api/users/a%2Fb']) await refused(path)
    await refused('/health', { method: 'POST' })
    open = false
    await refused('/health')
    open = true
    assert.equal((await fetch(`${gateway.url}/health`)).status, 403)
    assert.equal(gateway.stats.limited, false)
    await refused('/health')
    assert.equal(gateway.stats.limited, true)
    assert.deepEqual(seen, ['GET /api/users/2', 'GET /health'])
  } finally {
    await gateway.close()
    target.close()
  }
  for (const address of ['https://127.0.0.1:8001', 'http://10.0.0.5', 'http://127.0.0.1.unit.invalid', 'http://user:pw@127.0.0.1', 'http://127.0.0.1:8001/api', 'x']) {
    assert.equal(labAddress(address), null, address)
  }
})

const connectionString = process.env.N52_TEST_DATABASE_URL
const options = { skip: !connectionString }
const v1 = '20000000-0000-0000-0000-000000000003'
const password = 'correct horse battery'
let pool: pg.Pool
let api: Awaited<ReturnType<typeof listen>>
let target: Awaited<ReturnType<typeof listen>>

before(async () => {
  if (!connectionString) return
  if (!new URL(connectionString).pathname.endsWith('/n52_check')) throw new Error('Use a disposable n52_check database')
  pool = new pg.Pool({ connectionString })
  api = await listen(createApp(pool))
  target = await listen((_req, res) => { res.writeHead(200).end('{}') })
  await pool.query('UPDATE target_versions SET base_url=$2 WHERE id=$1', [v1, target.url])
})
after(async () => {
  if (!connectionString) return
  await pool.query("UPDATE target_versions SET base_url='http://127.0.0.1:8001' WHERE id=$1", [v1])
  api.close()
  target.close()
  await pool.end()
})

async function account(role: Role) {
  const email = `${crypto.randomUUID()}@example.test`
  const user = await createUser(pool, null, { email, display_name: role, role, password })
  const send = (path: string, body?: unknown, cookie = '') => fetch(`${api.url}/api${path}`, { method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body === undefined ? undefined : JSON.stringify(body) })
  const cookie = (await send('/auth/login', { email, password })).headers.get('Set-Cookie')!.split(';')[0]
  return { id: user!.id, send: (path: string, body?: unknown) => send(path, body, cookie) }
}
type Account = Awaited<ReturnType<typeof account>>

const wholeSuite = { routes: suiteScope.routes.map(line => { const [method, path] = line.split(' '); return { method, path } }),
  accounts: suiteScope.accounts, max_requests: suiteScope.max_requests }
async function scope(analyst: Account, admin: Account, change = {}) {
  const requested = await analyst.send('/scopes', { target_version_id: v1, purpose: 'Regression check in the lab', ...wholeSuite,
    valid_from: new Date(Date.now() - 60_000).toISOString(), expires_at: new Date(Date.now() + 3_600_000).toISOString(), ...change })
  assert.equal(requested.status, 201)
  const { id } = await requested.json() as { id: string }
  assert.equal((await admin.send(`/scopes/${id}/approve`, {})).status, 200)
  return id
}
const queue = async (who: Account, scope_id: string, suite = pytestSuite.id) => {
  const response = await who.send('/runs', { scope_id, suite })
  assert.equal(response.status, 201)
  return (await response.json() as { id: string }).id
}
const state = async (id: string) => (await pool.query(`SELECT status,error_message,
  (SELECT count(*)::int FROM findings WHERE scan_run_id=$1) AS findings FROM scan_runs WHERE id=$1`, [id])).rows[0]
const signal = new AbortController().signal
const suite = (vulnerable: boolean, during = async () => {}) => throughGateway(async ({ url, tests }) => {
  assert.equal((await fetch(`${url}/health`)).status, 200)
  await during()
  const answers = lab(vulnerable)
  return evidence(Object.fromEntries(tests.map(({ name }) => [name, answers[name as keyof typeof answers]])))
})

test('a queued run is executed inside its scope and becomes a report', options, async () => {
  const [viewer, analyst, admin] = [await account('VIEWER'), await account('ANALYST'), await account('ADMIN')]
  const scopeId = await scope(analyst, admin)
  assert.equal((await viewer.send('/runs', { scope_id: scopeId, suite: pytestSuite.id })).status, 403)
  const id = await queue(analyst, scopeId)
  assert.equal((await analyst.send('/runs', { scope_id: scopeId, suite: newmanSuite.id })).status, 409, 'one run per target version')
  assert.equal((await analyst.send('/runs', { scope_id: scopeId, suite: 'unknown' })).status, 400)
  assert.equal((await analyst.send(`/scans/${id}`)).status, 404, 'an unfinished run is not a report')
  assert.equal(await runNext(pool, suite(true), signal), id)
  const report = await (await viewer.send(`/scans/${id}`)).json() as { source: string; total: number; failed: number; findings: { rule_id: string; result: string }[] }
  assert.deepEqual([report.source, report.total, report.failed], ['executed', 12, 10])
  const listed = await (await viewer.send('/runs')).json() as { runner_online: boolean; runs: { id: string; status: string; failed: number }[] }
  const run = listed.runs.find(item => item.id === id)!
  assert.deepEqual([listed.runner_online, run.status, run.failed], [false, 'COMPLETED', 10])
  assert.equal(await runNext(pool, suite(true), signal), null)
  assert.equal((await analyst.send(`/runs/${id}/cancel`, {})).status, 409)

  // Outside the scope means skipped, not passed.
  const partial = await queue(analyst, await scope(analyst, admin, { routes: [{ method: 'GET', path: '/health' }, { method: 'GET', path: '/debug/config' }], accounts: [], max_requests: 3 }))
  await runNext(pool, suite(false), signal)
  const { rows } = await pool.query('SELECT result,count(*)::int AS n FROM findings WHERE scan_run_id=$1 GROUP BY result ORDER BY result', [partial])
  assert.deepEqual(rows, [{ result: 'PASS', n: 2 }, { result: 'SKIPPED', n: 10 }])
})

test('unsuitable scopes are refused before anything is queued', options, async () => {
  const [analyst, admin] = [await account('ANALYST'), await account('ADMIN')]
  const status = async (scope_id: string, suite = pytestSuite.id) => (await analyst.send('/runs', { scope_id, suite })).status
  assert.equal(await status(await scope(analyst, admin, { routes: [{ method: 'GET', path: '/other' }] })), 422)
  assert.equal(await status(await scope(analyst, admin, { max_requests: suiteScope.max_requests - 1 })), 422)
  assert.equal(await status(await scope(analyst, admin, { target_version_id: '20000000-0000-0000-0000-000000000001' })), 422)
  assert.equal(await status(v1), 404)
  assert.equal(await status('x'), 400)
  for (const { id } of suites) assert.equal(await status(await scope(analyst, admin, { max_requests: 1 }), id), 422, id)
  const revoked = await scope(analyst, admin)
  await admin.send(`/scopes/${revoked}/revoke`, {})
  assert.equal(await status(revoked), 409)
  assert.equal((await pool.query("SELECT 1 FROM scan_runs WHERE status='PENDING'")).rowCount, 0)
})

test('revoking, cancelling or losing the target never leaves a report', options, async () => {
  const [analyst, other, admin] = [await account('ANALYST'), await account('ANALYST'), await account('ADMIN')]
  const early = await scope(analyst, admin)
  const waiting = await queue(analyst, early)
  await admin.send(`/scopes/${early}/revoke`, {})
  await runNext(pool, () => assert.fail('must not start'), signal)
  assert.deepEqual([(await state(waiting)).status, (await state(waiting)).findings], ['FAILED', 0])

  const during = await scope(analyst, admin)
  const revoked = await queue(analyst, during)
  await runNext(pool, suite(false, async () => { await admin.send(`/scopes/${during}/revoke`, {}) }), signal)
  assert.match((await state(revoked)).error_message, /revoked during the run/)
  assert.equal((await state(revoked)).findings, 0)

  const lasting = await scope(analyst, admin)
  const cancelled = await queue(analyst, lasting)
  assert.equal((await other.send(`/runs/${cancelled}/cancel`, {})).status, 403)
  await runNext(pool, throughGateway(async input => {
    assert.equal((await analyst.send(`/runs/${cancelled}/cancel`, {})).status, 200)
    await assert.rejects(fetch(`${input.url}/health`), TypeError)
    return evidence(lab(false))
  }), signal)
  assert.deepEqual(await state(cancelled), { status: 'CANCELLED', error_message: null, findings: 0 })

  const silent = await queue(analyst, lasting)
  await runNext(pool, throughGateway(async () => evidence({})), signal)
  assert.match((await state(silent)).error_message, /did not answer/)

  const crashed = await queue(analyst, lasting)
  await pool.query("UPDATE scan_runs SET status='RUNNING',started_at=now() WHERE id=$1", [crashed])
  await failAbandonedRuns(pool)
  assert.equal((await state(crashed)).status, 'FAILED')
})
