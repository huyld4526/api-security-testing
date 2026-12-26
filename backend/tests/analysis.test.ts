import assert from 'node:assert/strict'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import pg from 'pg'
import type { Role } from '../../shared/access.ts'
import { createApp } from '../src/app.ts'
import { buildExplanation, readExplanation } from '../src/llm/explain.ts'
import { LlmError, type Provider } from '../src/llm/providers.ts'
import { toHtml } from '../src/reports/export.ts'
import { readTraffic } from '../src/traffic/parse.ts'
import { createUser } from '../src/users/store.ts'

test('an explanation is bounded and complete or rejected', () => {
  const good = { explanation: 'e'.repeat(900), impact: 'i\u0000', steps: ['a', '', 'b', 'c', 'd', 'e'] }
  assert.deepEqual(readExplanation(JSON.stringify(good)), { explanation: 'e'.repeat(600), impact: 'i', steps: ['a', 'b', 'c', 'd'] })
  for (const text of ['no', 'null', '{}', JSON.stringify({ ...good, steps: [] }), JSON.stringify({ ...good, impact: 1 })]) assert.throws(() => readExplanation(text), LlmError, text)
  const sent = buildExplanation({ method: 'GET', path: '/a', category: 'AUTHN', result: 'FAIL', expected: 'DENIED', actual: 'ALLOWED', status: 'HTTP 200' }, 'vi')
  assert.deepEqual(Object.keys(JSON.parse(sent.user)), ['method', 'path', 'category', 'result', 'expected', 'actual', 'status'])
})

test('the printable report escapes everything it shows', () => {
  const hostile = '<script>alert(1)</script>'
  const html = toHtml({ id: 'x', target_name: hostile, version_label: '"v', created_at: new Date(), finished_at: null, findings: [{ result: 'FAIL', method: 'GET', endpoint: hostile,
    category: 'AUTHN', severity: 'HIGH', title: hostile, actual_result: hostile, remediation: hostile, evidence: [],
    explanation: { explanation: hostile, impact: hostile, steps: [hostile], model: hostile, external: false } }] } as never, 'vi')
  assert.ok(!html.includes('<script'), 'no live markup')
  assert.ok(html.includes('&#60;script&#62;'))
})

test('recorded traffic is reduced to routes and status codes', () => {
  const har = { log: { entries: [
    { request: { method: 'get', url: 'http://lab.invalid/api/users/17?token=SECRET', headers: [{ name: 'Authorization', value: 'SECRET' }] }, response: { status: 200 } },
    { request: { method: 'GET', url: 'http://lab.invalid/api/users/18' }, response: { status: 403 } },
    { request: { method: 'OPTIONS', url: 'http://lab.invalid/api/users/1' }, response: { status: 204 } },
    { request: { method: 'GET', url: 'http://lab.invalid/app.js' }, response: { status: 200 } },
    { request: { method: 'POST', url: 'http://lab.invalid/api/a/a@b.invalid/x/550e8400-e29b-41d4-a716-446655440000' }, response: { status: 201 } },
  ] } }
  const { operations, ignored } = readTraffic(har)
  assert.deepEqual(operations, [{ method: 'GET', path: '/api/users/{id}', calls: 2, statuses: [200, 403] }, { method: 'POST', path: '/api/a/{value}/x/{id1}', calls: 1, statuses: [201] }])
  assert.equal(ignored, 2)
  assert.ok(!JSON.stringify(operations).includes('SECRET'))
  assert.deepEqual(readTraffic({ records: [{ request: { method: 'GET', path: '/debug/config' }, response: { status_code: 200 } }] }).operations[0].path, '/debug/config')
  for (const document of [{}, { records: [] }, { records: [{}] }, [], null]) assert.throws(() => readTraffic(document), Error, JSON.stringify(document))
})

const connectionString = process.env.N52_TEST_DATABASE_URL
test('failures can be explained and exported, and app traffic is compared with the specification', { skip: !connectionString }, async () => {
  if (!connectionString || !new URL(connectionString).pathname.endsWith('/n52_check')) throw new Error('Use a disposable n52_check database')
  const pool = new pg.Pool({ connectionString })
  const prompts: string[] = []
  const model = (id: string, external: boolean): Provider => ({ id, external, model: `${id}-model`, problem: async () => null,
    complete: async ({ user }) => { prompts.push(user); return JSON.stringify({ explanation: 'Why', impact: 'Risk', steps: ['Fix it'] }) } })
  const server = createApp(pool, [model('local', false), model('cloud', true)]).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`
  async function signIn(role: Role) {
    const account = { email: `${crypto.randomUUID()}@example.test`, password: 'correct horse battery' }
    await createUser(pool, null, { ...account, display_name: role, role })
    const send = (path: string, body?: unknown, cookie = '') => fetch(base + path, { method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined })
    const cookie = (await send('/auth/login', account)).headers.get('Set-Cookie')!.split(';')[0]
    return (path: string, body?: unknown) => send(path, body, cookie)
  }
  try {
    const [viewer, analyst] = [await signIn('VIEWER'), await signIn('ANALYST')]
    const [{ id: version }] = (await pool.query<{ id: string }>(`INSERT INTO target_versions (target_id,version_label,base_url,environment)
      VALUES ('10000000-0000-0000-0000-000000000002',$1,'http://127.0.0.1:3000','TEST') RETURNING id`, [crypto.randomUUID()])).rows
    const check = (rule_id: string, result: string) => ({ rule_id, method: 'GET', endpoint: '/items/{id}', category: 'AUTHN', severity: 'HIGH', result })
    const report = await (await analyst('/reports', { target_version_id: version, checks: [check('a', 'FAIL'), check('b', 'PASS')] })).json() as { id: string; findings: { id: string; result: string }[] }
    const failed = report.findings.find(item => item.result === 'FAIL')!, passed = report.findings.find(item => item.result === 'PASS')!
    const explain = (who: typeof viewer, finding: string, change = {}) => who(`/scans/${report.id}/findings/${finding}/explain`, { provider: 'local', language: 'vi', ...change })
    assert.equal((await explain(viewer, failed.id)).status, 403)
    assert.equal((await explain(analyst, failed.id, { provider: 'cloud', confirm_external: true })).status, 403)
    assert.equal((await explain(analyst, passed.id)).status, 404)
    assert.equal(prompts.length, 0)
    const explained = await (await explain(analyst, failed.id)).json() as { findings: { id: string; result: string; explanation: { steps: string[] } | null }[] }
    const now = explained.findings.find(item => item.id === failed.id)!
    assert.deepEqual([now.result, now.explanation?.steps], ['FAIL', ['Fix it']])
    assert.ok(!prompts[0].includes(report.id) && !prompts[0].includes('127.0.0.1'))

    assert.equal((await fetch(`${base}/scans/${report.id}/export?format=html`)).status, 401)
    const page = await viewer(`/scans/${report.id}/export?format=html&lang=en`)
    assert.match(page.headers.get('Content-Disposition')!, /^attachment/)
    assert.match(await page.text(), /AI explanation/)
    const sarif = await (await viewer(`/scans/${report.id}/export?format=sarif`)).json() as { version: string; runs: { results: { kind: string; level: string }[] }[] }
    assert.deepEqual([sarif.version, sarif.runs[0].results.map(item => `${item.kind}/${item.level}`).sort()], ['2.1.0', ['fail/error', 'pass/none']])
    assert.equal((await viewer(`/scans/${report.id}/export?format=pdf`)).status, 400)

    const document = { records: [['/items/7', 200], ['/admin/debug', 200]].map(([path, status]) => ({ request: { method: 'GET', path }, response: { status_code: status } })) }
    const upload = (who: typeof viewer) => who('/traffic', { target_version_id: version, file_name: 'traffic.json', document })
    assert.equal((await upload(viewer)).status, 403)
    assert.equal((await analyst('/specs', { target_version_id: version, file_name: 'a.json', document: { openapi: '3.0.0', paths: { '/items/{item_id}': { get: {} }, '/other': { get: {} } } } })).status, 201)
    const traffic = await (await upload(analyst)).json() as { operations: { path: string; documented: boolean }[]; unused: { path: string }[] }
    assert.deepEqual(traffic.operations.map(item => `${item.path} ${item.documented}`), ['/admin/debug false', '/items/{item_id} true'])
    assert.deepEqual(traffic.unused.map(item => item.path), ['/other'])
  } finally {
    server.close()
    server.closeAllConnections()
    await pool.end()
  }
})
