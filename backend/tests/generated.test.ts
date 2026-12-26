import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import pg from 'pg'
import { generatedSuiteId } from '../../shared/suite.ts'
import { judge } from '../src/generated/execute.ts'
import { generatedPlan } from '../src/generated/plan.ts'
import { runNext } from '../src/runner/run.ts'
import { requestRun } from '../src/runs/store.ts'
import { decideScope, requestScope } from '../src/scopes/store.ts'
import { createUser } from '../src/users/store.ts'

const answer = (status?: number, body: unknown = {}) => ({ status, body })

test('a refusal counts only with a working control, and silence never counts', () => {
  const deny = { kind: 'deny' as const, denials: [403] }
  const result = (attempt: ReturnType<typeof answer>, control = answer(200)) => judge(deny, { control, attempt }).result
  assert.deepEqual([result(answer(403)), result(answer(200)), result(answer(500)), result(answer(undefined)), result(answer(403), answer(500))],
    ['PASS', 'FAIL', 'ERROR', 'ERROR', 'ERROR'])
  const expose = { kind: 'expose' as const, fields: ['password'] }
  assert.deepEqual([[{ id: 1 }], [{ id: 1 }, { password: 'x' }], 'text'].map(body => judge(expose, { control: answer(200, body) }).result), ['PASS', 'FAIL', 'ERROR'])
  const assign = { kind: 'assign' as const, values: { role: 'admin' } }
  const stored = (status: number, role: string) => judge(assign, { attempt: answer(status), verify: answer(200, { role }) }).result
  assert.deepEqual([stored(200, 'admin'), stored(200, 'user'), stored(422, 'user'), stored(500, 'user')], ['FAIL', 'PASS', 'PASS', 'ERROR'])
  assert.equal(judge(assign, { attempt: answer(422), verify: answer(401) }).result, 'ERROR')
})

const connectionString = process.env.N52_TEST_DATABASE_URL
test('accepted suggestions become requests inside the scope, on the lab the profile describes', { skip: !connectionString }, async () => {
  if (!connectionString || !new URL(connectionString).pathname.endsWith('/n52_check')) throw new Error('Use a disposable n52_check database')
  const pool = new pg.Pool({ connectionString })
  const seen: { line: string; token?: string; body: string }[] = []
  // A lab that protects profiles but not orders.
  const lab = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const token = req.headers.authorization?.replace('Bearer ', '')
    seen.push({ line: `${req.method} ${req.url}`, token, body })
    const reply = (status: number, value: unknown = {}) => res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(value))
    if (req.url === '/api/login') return reply(200, { access_token: `token-${JSON.parse(body).username}` })
    if (!token) return reply(401)
    if (req.url === '/api/users/2' && token === 'token-alice') return reply(403)
    return reply(200, { id: 1 })
  }).listen(0, '127.0.0.1')
  await once(lab, 'listening')
  const base = `http://127.0.0.1:${(lab.address() as AddressInfo).port}`
  const version = '20000000-0000-0000-0000-000000000003'
  try {
    const user = async (role: 'ADMIN' | 'ANALYST') => (await createUser(pool, null, { email: `${crypto.randomUUID()}@example.test`, display_name: role, role, password: 'correct horse battery' }))!.id
    const [analyst, admin] = [await user('ANALYST'), await user('ADMIN')]
    await pool.query('UPDATE target_versions SET base_url=$2 WHERE id=$1', [version, base])
    await pool.query('DELETE FROM test_proposals')
    const [batch] = (await pool.query(`INSERT INTO proposal_batches (target_version_id,provider,model,external,operations_total,status,finished_at,requested_by)
      VALUES ($1,'local','m',false,1,'COMPLETED',now(),$2) RETURNING id`, [version, analyst])).rows
    const suggest = async (method: string, path: string, category: string, status = 'ACCEPTED') => {
      const [endpoint] = (await pool.query(`INSERT INTO endpoints (target_version_id,method,path_template,metadata) VALUES ($1,$2,$3,'{"auth":true,"parameters":[],"body":[]}')
        ON CONFLICT (target_version_id,method,path_template) DO UPDATE SET metadata=excluded.metadata RETURNING id`, [version, method, path])).rows
      await pool.query(`INSERT INTO test_proposals (batch_id,target_version_id,endpoint_id,category,severity,title,reason,expected,status,decided_by,decided_at)
        VALUES ($1,$2,$3,$4,'HIGH','title','reason','expected',$5,CASE WHEN $5='PROPOSED' THEN NULL ELSE $6::uuid END,CASE WHEN $5='PROPOSED' THEN NULL ELSE now() END)`,
      [batch.id, version, endpoint.id, category, status, admin])
    }
    await suggest('GET', '/api/users/{user_id}', 'API1_BOLA')
    await suggest('GET', '/api/orders/{order_id}', 'API1_BOLA')
    await suggest('PATCH', '/api/users/{user_id}', 'API1_BOLA')
    await suggest('GET', '/api/users/{user_id}', 'API5_BFLA')
    await suggest('DELETE', '/api/users/{user_id}', 'API1_BOLA')
    await suggest('GET', '/api/orders/{order_id}', 'API4_RATE_LIMITING')
    await suggest('GET', '/api/admin/users', 'API5_BFLA', 'PROPOSED')
    await suggest('GET', '/api/orders/{order_id}', 'AUTHN', 'REJECTED')

    const plan = await generatedPlan(pool, version)
    assert.deepEqual(plan.tests.map(item => item.name), ['GET /api/orders/{order_id} API1_BOLA', 'GET /api/users/{user_id} API1_BOLA', 'PATCH /api/users/{user_id} API1_BOLA'])
    assert.deepEqual(plan.skipped.map(item => `${item.method} ${item.category}`).sort(), ['DELETE API1_BOLA', 'GET API4_RATE_LIMITING', 'GET API5_BFLA'])
    const update = plan.tests[2].steps.find(step => step.use === 'attempt')!
    assert.deepEqual([update.account, update.path, update.body], ['alice', '/api/users/2', '{"email":"bob@example.test"}'], 'the victim keeps its own values')

    // The scope leaves out the orders route, so that case is reported as skipped and never sent.
    const scope = await requestScope(pool, analyst, { target_version_id: version, purpose: 'AI cases in the lab', accounts: ['alice'], max_requests: 6,
      routes: [{ method: 'POST', path: '/api/login' }, { method: 'GET', path: '/api/users/{user_id}' }, { method: 'PATCH', path: '/api/users/{user_id}' }],
      valid_from: new Date(Date.now() - 60_000).toISOString(), expires_at: new Date(Date.now() + 3_600_000).toISOString() })
    await decideScope(pool, admin, scope.id, 'approve')
    const run = await requestRun(pool, analyst, scope.id, generatedSuiteId)
    assert.ok(typeof run !== 'string', String(run))
    await runNext(pool, () => assert.fail('generated cases do not use an external tool'), new AbortController().signal)
    const { rows } = await pool.query(`SELECT s.status,e.method,e.path_template AS path,f.result FROM findings f JOIN scan_runs s ON s.id=f.scan_run_id
      JOIN endpoints e ON e.id=f.endpoint_id WHERE f.scan_run_id=$1 ORDER BY e.path_template,e.method`, [run.id])
    assert.deepEqual(rows.map(row => `${row.status} ${row.method} ${row.path} ${row.result}`), ['COMPLETED GET /api/orders/{order_id} SKIPPED',
      'COMPLETED GET /api/users/{user_id} PASS', 'COMPLETED PATCH /api/users/{user_id} PASS'])
    assert.equal(seen.length, 6)
    assert.ok(seen.every(request => !request.line.includes('/orders')))
  } finally {
    await pool.query("UPDATE target_versions SET base_url='http://127.0.0.1:8001' WHERE id=$1", [version])
    await pool.query('DELETE FROM test_proposals')
    lab.close()
    lab.closeAllConnections()
    await pool.end()
  }
})
