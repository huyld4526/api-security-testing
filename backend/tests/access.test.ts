import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import pg from 'pg'
import type { Role } from '../../shared/access.ts'
import { createApp } from '../src/app.ts'
import { createUser } from '../src/users/store.ts'

const connectionString = process.env.N52_TEST_DATABASE_URL
const options = { skip: !connectionString }
const v1 = '20000000-0000-0000-0000-000000000003'
const v2 = '20000000-0000-0000-0000-000000000004'
const source = '30000000-0000-0000-0000-000000000003'
const seededRun = '50000000-0000-0000-0000-000000000003'
const password = 'correct horse battery'
const report = { target_version_id: v1, checks: [{ rule_id: 'access-test', method: 'GET', endpoint: '/health',
  category: 'CORS', severity: 'LOW', result: 'PASS' }] }

let pool: pg.Pool
let base = ''
let close = () => {}

before(async () => {
  if (!connectionString) return
  if (!new URL(connectionString).pathname.endsWith('/n52_check')) throw new Error('Use a disposable n52_check database')
  pool = new pg.Pool({ connectionString })
  const server = createApp(pool).listen(0, '127.0.0.1')
  await once(server, 'listening')
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`
  close = () => { server.close(); server.closeAllConnections() }
})
after(async () => { close(); await pool?.end() })

function call(path: string, { cookie, body, method = body === undefined ? 'GET' : 'POST', headers }:
  { cookie?: string; body?: unknown; method?: string; headers?: Record<string, string> } = {}) {
  return fetch(base + path, { method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}), ...headers } })
}

async function account(role: Role) {
  const email = `${crypto.randomUUID()}@example.test`
  const user = await createUser(pool, null, { email, display_name: role, role, password })
  const response = await call('/auth/login', { body: { email, password } })
  assert.equal(response.status, 200)
  const header = response.headers.get('Set-Cookie')!
  return { id: user!.id, email, header, cookie: header.split(';')[0] }
}

const scope = (change = {}) => ({ target_version_id: v1, purpose: 'Regression check in the lab',
  routes: [{ method: 'GET', path: '/api/users/{user_id}' }], accounts: ['alice', 'bob'], max_requests: 20,
  valid_from: new Date(Date.now() - 60_000).toISOString(), expires_at: new Date(Date.now() + 3_600_000).toISOString(), ...change })
const queueRun = (scopeId: string | null, version = v1, status = 'PENDING') => pool.query<{ id: string }>(
  'INSERT INTO scan_runs (target_version_id,input_source_id,scope_id,status) VALUES ($1,$2,$3,$4) RETURNING id',
  [version, version === v1 ? source : '30000000-0000-0000-0000-000000000004', scopeId, status])

test('only health and sign-in work without a session', options, async () => {
  assert.equal((await call('/health')).status, 200)
  for (const path of ['/targets', '/scans', `/scans/${seededRun}`, `/kiwi/${seededRun}`, '/scopes', '/users', '/audit', '/auth/me', '/unknown']) {
    assert.equal((await call(path)).status, 401, path)
  }
  for (const path of ['/reports', '/scopes', '/users', `/kiwi/${seededRun}/push`, '/auth/logout', '/auth/password']) {
    assert.equal((await call(path, { body: {} })).status, 401, path)
  }
  assert.equal((await call('/targets', { cookie: `n52_session=${'a'.repeat(43)}` })).status, 401)
})

test('roles limit what each account can change', options, async () => {
  const [viewer, analyst, admin] = [await account('VIEWER'), await account('ANALYST'), await account('ADMIN')]
  const statuses = async (path: string, body?: unknown) =>
    Promise.all([viewer, analyst, admin].map(async ({ cookie }) => (await call(path, { cookie, body })).status))
  assert.deepEqual(await statuses('/targets'), [200, 200, 200])
  assert.deepEqual(await statuses('/scopes'), [200, 200, 200])
  assert.deepEqual(await statuses('/reports', report), [403, 201, 201])
  assert.deepEqual(await statuses('/scopes', {}), [403, 400, 400])
  assert.deepEqual(await statuses(`/scopes/${v1}/approve`, {}), [403, 403, 404])
  assert.deepEqual(await statuses('/users'), [403, 403, 200])
  assert.deepEqual(await statuses('/audit'), [403, 403, 200])
  assert.equal((await call(`/kiwi/${seededRun}/push`, { cookie: viewer.cookie, body: {} })).status, 403)
  assert.equal((await call(`/kiwi/${seededRun}/cases`, { cookie: analyst.cookie, body: {} })).status, 403)
  const [{ requested_by }] = (await pool.query('SELECT requested_by FROM scan_runs WHERE requested_by=$1', [analyst.id])).rows
  assert.equal(requested_by, analyst.id)
})

test('sign-in protects the session and limits guessing', options, async () => {
  const user = await account('VIEWER')
  assert.match(user.header, /HttpOnly/)
  assert.match(user.header, /SameSite=Strict/)
  const token = user.cookie.split('=')[1]
  const stored = (await pool.query('SELECT token_hash FROM sessions WHERE user_id=$1', [user.id])).rows
  assert.equal(stored.length, 1)
  assert.notEqual(stored[0].token_hash.toString('base64url'), token)

  const unknown = `${crypto.randomUUID()}@example.test`
  const wrong = await call('/auth/login', { body: { email: user.email, password: 'not the password' } })
  const missing = await call('/auth/login', { body: { email: unknown, password: 'not the password' } })
  assert.equal(wrong.status, 401)
  assert.deepEqual([missing.status, await missing.json()], [401, await wrong.json()])
  const guesses = await Promise.all(Array.from({ length: 6 }, () => call('/auth/login', { body: { email: unknown, password: 'guess' } })))
  assert.equal(guesses.filter(response => response.status === 429).length, 2)

  assert.equal((await call('/auth/logout', { cookie: user.cookie, body: {} })).status, 200)
  assert.equal((await call('/auth/me', { cookie: user.cookie })).status, 401)
  await pool.query("INSERT INTO sessions (token_hash,user_id,expires_at) VALUES (sha256('expired'),$1,now()-interval '1 second')", [user.id])
  await account('VIEWER')
  assert.equal((await pool.query('SELECT 1 FROM sessions WHERE user_id=$1', [user.id])).rowCount, 0)
})

test('changes from another origin or port are refused', options, async () => {
  const { cookie } = await account('ANALYST')
  const send = async (headers: Record<string, string>) => (await call('/reports', { cookie, body: report, headers })).status
  assert.equal(await send({ Origin: new URL(base).origin }), 201)
  assert.equal(await send({ Origin: 'http://127.0.0.1:8001' }), 403)
  assert.equal(await send({ Origin: 'null' }), 403)
  assert.equal(await send({ 'Sec-Fetch-Site': 'same-site' }), 403)
  assert.equal(await send({ 'Sec-Fetch-Site': 'cross-site' }), 403)
  assert.equal(await send({ 'Content-Type': 'text/plain' }), 415)
})

test('account changes apply to open sessions at once', options, async () => {
  const [admin, user] = [await account('ADMIN'), await account('ANALYST')]
  const patch = (id: string, body: unknown) => call(`/users/${id}`, { cookie: admin.cookie, body, method: 'PATCH' })
  assert.equal((await patch(user.id, { role: 'VIEWER' })).status, 200)
  assert.equal((await call('/reports', { cookie: user.cookie, body: report })).status, 403)
  assert.equal((await patch(user.id, { is_active: false })).status, 200)
  assert.equal((await call('/auth/me', { cookie: user.cookie })).status, 401)
  assert.equal((await call('/auth/login', { body: { email: user.email, password } })).status, 401)
  assert.equal((await patch(admin.id, { role: 'VIEWER' })).status, 409)
  assert.equal((await patch(user.id, {})).status, 400)
  const created = { email: user.email.toUpperCase(), display_name: 'Copy', role: 'VIEWER', password }
  assert.equal((await call('/users', { cookie: admin.cookie, body: created })).status, 409)
  assert.equal((await call('/users', { cookie: admin.cookie, body: { ...created, email: 'x@example.test', password: 'short' } })).status, 400)

  const other = (await call('/auth/login', { body: { email: admin.email, password } })).headers.get('Set-Cookie')!.split(';')[0]
  assert.equal((await call('/auth/password', { cookie: admin.cookie, body: { current: 'wrong', password: 'a new long password' } })).status, 403)
  assert.equal((await call('/auth/password', { cookie: admin.cookie, body: { current: password, password: 'a new long password' } })).status, 200)
  assert.equal((await call('/auth/me', { cookie: admin.cookie })).status, 200)
  assert.equal((await call('/auth/me', { cookie: other })).status, 401)
  assert.ok(!JSON.stringify(await (await call('/users', { cookie: admin.cookie })).json()).includes('scrypt'))
})

test('a run needs a scope approved by someone else that is still active', options, async () => {
  const [analyst, admin, second] = [await account('ANALYST'), await account('ADMIN'), await account('ADMIN')]
  const request = async (who: { cookie: string }, change = {}) => {
    const response = await call('/scopes', { cookie: who.cookie, body: scope(change) })
    assert.equal(response.status, 201)
    return await response.json() as { id: string; state: string; base_url: string }
  }
  const decide = async (who: { cookie: string }, id: string, decision: string) =>
    call(`/scopes/${id}/${decision}`, { cookie: who.cookie, body: {} })

  await assert.rejects(queueRun(null), /No active approved scope/)
  const wanted = await request(analyst)
  assert.deepEqual([wanted.state, wanted.base_url], ['PENDING', 'http://127.0.0.1:8001'])
  await assert.rejects(queueRun(wanted.id), /No active approved scope/)
  assert.equal((await decide(analyst, wanted.id, 'approve')).status, 403)
  assert.equal((await decide(admin, wanted.id, 'revoke')).status, 409)
  const approved = await decide(admin, wanted.id, 'approve')
  assert.equal((await approved.json()).state, 'ACTIVE')
  assert.equal((await decide(admin, wanted.id, 'approve')).status, 409)
  await assert.rejects(queueRun(wanted.id, v2), /No active approved scope/)
  const [run] = (await queueRun(wanted.id)).rows

  // Neither the approved content nor the scope of a queued run can be swapped.
  await assert.rejects(pool.query("UPDATE scan_scopes SET max_requests=256 WHERE id=$1", [wanted.id]), /cannot be edited/)
  await assert.rejects(pool.query('UPDATE scan_runs SET scope_id=NULL WHERE id=$1', [run.id]), /cannot change/)

  assert.equal((await decide(admin, wanted.id, 'revoke')).status, 200)
  await assert.rejects(queueRun(wanted.id), /No active approved scope/)
  await assert.rejects(pool.query("UPDATE scan_runs SET status='RUNNING',started_at=now() WHERE id=$1", [run.id]), /No active approved scope/)
  await pool.query("UPDATE scan_runs SET status='CANCELLED' WHERE id=$1", [run.id])

  const own = await request(admin)
  assert.equal((await decide(admin, own.id, 'approve')).status, 403)
  await assert.rejects(pool.query("UPDATE scan_scopes SET status='APPROVED',decided_by=requested_by,decided_at=now() WHERE id=$1", [own.id]), /check constraint/)
  assert.equal((await decide(second, own.id, 'approve')).status, 200)

  const later = await request(analyst, { valid_from: new Date(Date.now() + 60_000).toISOString() })
  assert.equal((await (await decide(admin, later.id, 'approve')).json()).state, 'SCHEDULED')
  await assert.rejects(queueRun(later.id), /No active approved scope/)

  const [expired] = (await pool.query<{ id: string }>(`INSERT INTO scan_scopes (target_version_id,base_url,purpose,routes,max_requests,valid_from,expires_at,requested_by)
    VALUES ($1,'http://127.0.0.1:8001','expired','[{}]',1,now()-interval '2 hours',now()-interval '1 hour',$2) RETURNING id`, [v1, analyst.id])).rows
  assert.equal((await decide(admin, expired.id, 'approve')).status, 409)
  await pool.query("UPDATE scan_scopes SET status='APPROVED',decided_by=$2,decided_at=now() WHERE id=$1", [expired.id, admin.id])
  await assert.rejects(queueRun(expired.id), /No active approved scope/)

  // Moving the target to another address invalidates the approval.
  const moved = await request(analyst, { target_version_id: v2 })
  await decide(admin, moved.id, 'approve')
  await pool.query("UPDATE target_versions SET base_url='http://127.0.0.1:9999' WHERE id=$1", [v2])
  try { await assert.rejects(queueRun(moved.id, v2), /No active approved scope/) }
  finally { await pool.query("UPDATE target_versions SET base_url='http://127.0.0.1:8002' WHERE id=$1", [v2]) }

  for (const change of [{ expires_at: scope().valid_from }, { expires_at: new Date(Date.now() + 40 * 86_400_000).toISOString() },
    { max_requests: 2001 }, { routes: [] }, { routes: [{ method: 'GET', path: 'https://unit.invalid/' }] }, { accounts: ['alice:secret'] }]) {
    assert.equal((await call('/scopes', { cookie: analyst.cookie, body: scope(change) })).status, 400, JSON.stringify(change))
  }
  const actions = (await pool.query('SELECT action FROM audit_logs WHERE resource_id=$1 ORDER BY created_at', [wanted.id])).rows.map(row => row.action)
  assert.deepEqual(actions, ['scope.requested', 'scope.approved', 'scope.revoked'])
})

test('the application account cannot rewrite the audit trail', options, async () => {
  const db = await pool.connect()
  try {
    await db.query('BEGIN; SET LOCAL ROLE n52_app')
    await db.query("INSERT INTO audit_logs (action,resource_type) VALUES ('test','USER')")
    for (const statement of ['UPDATE audit_logs SET action=action', 'DELETE FROM audit_logs', 'DELETE FROM scan_scopes', 'SELECT 1 FROM schema_migrations']) {
      await db.query('SAVEPOINT s')
      await assert.rejects(db.query(statement), /permission denied/, statement)
      await db.query('ROLLBACK TO s')
    }
  } finally {
    await db.query('ROLLBACK')
    db.release()
  }
})
