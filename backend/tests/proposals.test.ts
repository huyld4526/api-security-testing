import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer, type RequestListener } from 'node:http'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import pg from 'pg'
import type { ApiOperation } from '../../shared/openapi.ts'
import { applicableCategories } from '../../shared/proposal.ts'
import type { Role } from '../../shared/access.ts'
import { createApp } from '../src/app.ts'
import { configuredProviders, LlmError, type Provider } from '../src/llm/providers.ts'
import { buildRequest, readAnswer, type Candidate } from '../src/llm/propose.ts'
import { failAbandonedBatches } from '../src/proposals/store.ts'
import { createUser } from '../src/users/store.ts'

const operation = (change: Partial<ApiOperation> = {}): ApiOperation => ({ method: 'GET', path: '/users/{id}', operation_id: 'secretName', auth: true,
  parameters: [{ name: 'id', in: 'path', type: 'integer', required: true }], body: [], ...change })
const candidate = (endpoint_id: string, item = operation()): Candidate => ({ endpoint_id, operation: item, categories: applicableCategories(item) })
const idea = (change = {}) => ({ operation: 1, category: 'API1_BOLA', severity: 'HIGH', title: 'Other users are denied', reason: 'The path names one user', expected: 'HTTP 403', ...change })

async function listen(handler: RequestListener) {
  const server = createServer(handler).listen(0, '127.0.0.1')
  await once(server, 'listening')
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => { server.close(); server.closeAllConnections() } }
}

test('answers outside what was asked are dropped', () => {
  const asked = [candidate('a'), candidate('b', operation({ path: '/health', auth: false, parameters: [] }))]
  const read = (proposals: unknown) => readAnswer(JSON.stringify({ proposals }), asked).map(item => `${item.endpoint_id} ${item.category}`)
  assert.deepEqual(read([idea(), idea({ category: 'AUTHN' }), idea({ category: 'API5_BFLA' })]), ['a API1_BOLA', 'a AUTHN'], 'two per operation')
  assert.deepEqual(read([idea({ operation: 2 }), idea({ operation: 3 }), idea({ operation: 0 }), idea({ category: 'RCE' }), idea({ severity: 'URGENT' }), idea({ title: '' }), null]), [])
  assert.equal(readAnswer(JSON.stringify({ proposals: [idea({ reason: 'x\u0000\n'.repeat(500) })] }), asked)[0].reason.length, 400)
  for (const text of ['sorry', '[]', '{"proposals":1}', 'null']) assert.throws(() => readAnswer(text, asked), LlmError, text)
})

test('the prompt contains the operations and nothing that identifies the target', () => {
  const { user, schema } = buildRequest([candidate('endpoint-uuid')], 'vi')
  assert.deepEqual(Object.keys(JSON.parse(user)[0]), ['operation', 'method', 'path', 'sign_in_required', 'parameters', 'body_fields', 'categories'])
  assert.ok(!user.includes('secretName') && !user.includes('endpoint-uuid'))
  assert.ok(JSON.stringify(schema).includes('API1_BOLA'))
})

test('local means this machine, and external providers need complete settings', async () => {
  assert.deepEqual(configuredProviders({}).map(item => [item.id, item.external]), [['local', false]])
  const cloud = { LLM_CLOUD_URL: 'https://unit.invalid/v1', LLM_CLOUD_MODEL: 'm', LLM_CLOUD_API_KEY: 'k' }
  assert.deepEqual(configuredProviders(cloud).map(item => [item.id, item.external]), [['local', false], ['cloud', true]])
  assert.throws(() => configuredProviders({ LLM_CLOUD_API_KEY: 'k' }), /together/)
  assert.throws(() => configuredProviders({ ...cloud, LLM_CLOUD_URL: 'http://unit.invalid/v1' }), /https/)
  const request = buildRequest([candidate('a')], 'en')
  const signal = AbortSignal.timeout(5000)
  for (const env of [{ LLM_LOCAL_URL: 'http://10.0.0.5:11434' }, { LLM_LOCAL_URL: 'https://127.0.0.1' }, { LLM_LOCAL_MODEL: 'big:cloud' }, { LLM_LOCAL_MODEL: 'big:120b-cloud' }]) {
    const [local] = configuredProviders(env)
    assert.ok(await local.problem(), JSON.stringify(env))
    await assert.rejects(local.complete(request, signal), LlmError)
  }
  let answer = { status: 200, body: JSON.stringify({ message: { content: 'text' } }), location: '' }
  const server = await listen((req, res) => {
    if (req.url === '/api/tags') return void res.end(JSON.stringify({ models: [{ name: 'here:latest' }, { name: 'far:latest', remote_host: 'https://unit.invalid' }] }))
    res.writeHead(answer.status, answer.location ? { location: answer.location } : {}).end(answer.body)
  })
  try {
    const local = (model: string) => configuredProviders({ LLM_LOCAL_URL: server.url, LLM_LOCAL_MODEL: model })[0]
    assert.equal(await local('here').problem(), null)
    assert.match((await local('far').problem())!, /remote host/)
    assert.match((await local('other').problem())!, /ollama pull other/)
    assert.equal(await local('here').complete(request, signal), 'text')
    for (const change of [{ status: 500 }, { body: 'x' }, { body: '{}' }, { status: 307, location: 'http://unit.invalid/' }]) {
      answer = { status: 200, body: '{}', location: '', ...change }
      await assert.rejects(local('here').complete(request, signal), LlmError, JSON.stringify(change))
    }
  } finally { server.close() }
})

const connectionString = process.env.N52_TEST_DATABASE_URL
test('suggestions are generated in the background, reviewed by people and never repeated', { skip: !connectionString }, async () => {
  if (!connectionString || !new URL(connectionString).pathname.endsWith('/n52_check')) throw new Error('Use a disposable n52_check database')
  const pool = new pg.Pool({ connectionString })
  const used: string[] = []
  let reply: (user: string, signal: AbortSignal) => Promise<string> = async user => JSON.stringify({ proposals:
    (JSON.parse(user) as { operation: number; categories: string[] }[]).map(item => idea({ operation: item.operation, category: item.categories[0] })) })
  let problem: string | null = null
  const provider = (id: string, external: boolean): Provider => ({ id, external, model: `${id}-model`, problem: async () => external ? null : problem,
    complete: ({ user }, signal) => { used.push(id); return reply(user, signal) } })
  const api = await listen(createApp(pool, [provider('local', false), provider('cloud', true)]))
  async function signIn(role: Role) {
    const account = { email: `${crypto.randomUUID()}@example.test`, password: 'correct horse battery' }
    await createUser(pool, null, { ...account, display_name: role, role })
    const send = (path: string, body?: unknown, cookie = '', method = body ? 'POST' : 'GET') => fetch(`${api.url}/api${path}`, { method,
      headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined })
    const cookie = (await send('/auth/login', account)).headers.get('Set-Cookie')!.split(';')[0]
    return (path: string, body?: unknown, method?: string) => send(path, body, cookie, method)
  }
  // A version of its own, so the test can run again on the same database.
  const [{ id: version }] = (await pool.query<{ id: string }>(`INSERT INTO target_versions (target_id,version_label,base_url,environment)
    VALUES ('10000000-0000-0000-0000-000000000002',$1,'http://127.0.0.1:3000','TEST') RETURNING id`, [crypto.randomUUID()])).rows
  type List = { batch: { id: string; status: string; error_message: string | null; operations_done: number }; proposals: { id: string; path: string; status: string }[] }
  try {
    const [viewer, analyst, admin] = [await signIn('VIEWER'), await signIn('ANALYST'), await signIn('ADMIN')]
    const list = async () => await (await viewer(`/proposals/${version}`)).json() as List
    const settled = async () => { for (;;) { const data = await list(); if (data.batch.status !== 'RUNNING') return data; await new Promise(done => setTimeout(done, 20)) } }
    const ask = (who: typeof viewer, change = {}) => who('/proposals', { target_version_id: version, provider: 'local', language: 'vi', ...change })
    assert.equal((await ask(analyst)).status, 422, 'no catalog yet')
    const paths = Object.fromEntries(Array.from({ length: 14 }, (_, i) => [`/items${i}/{id}`, { get: { security: [{ bearer: [] }] } }]))
    assert.equal((await analyst('/specs', { target_version_id: version, file_name: 'a.json', document: { openapi: '3.0.0', paths } })).status, 201)

    assert.equal((await ask(viewer)).status, 403)
    assert.equal((await ask(analyst, { provider: 'other' })).status, 400)
    assert.equal((await ask(analyst, { provider: 'cloud', confirm_external: true })).status, 403)
    assert.equal((await ask(admin, { provider: 'cloud' })).status, 400)
    problem = 'Ollama is not running on this machine.'
    const down = await ask(admin, { confirm_external: true })
    assert.deepEqual([down.status, await down.json()], [503, { error: problem }])
    assert.deepEqual(used, [], 'nothing is sent, and a failing local model never falls back to the external one')
    problem = null

    assert.equal((await ask(analyst)).status, 202)
    const first = await settled()
    assert.deepEqual([first.batch.status, first.batch.operations_done, first.proposals.length], ['COMPLETED', 12, 12])
    assert.equal((await analyst(`/proposals/${first.proposals[0].id}`, { status: 'REJECTED' }, 'PATCH')).status, 200)
    assert.equal((await viewer(`/proposals/${first.proposals[0].id}`, { status: 'ACCEPTED' }, 'PATCH')).status, 403)
    assert.equal((await admin('/proposals', { target_version_id: version, provider: 'cloud', language: 'en', confirm_external: true })).status, 202)
    const second = await settled()
    assert.equal(new Set(second.proposals.map(item => item.path)).size, 14, 'operations without suggestions come first')
    assert.equal(second.proposals.filter(item => item.status === 'REJECTED').length, 1)
    const { rows } = await pool.query("SELECT metadata FROM audit_logs WHERE action='proposals.requested' ORDER BY created_at DESC LIMIT 1")
    assert.deepEqual(rows[0].metadata, { provider: 'cloud', model: 'cloud-model', external: true, operations: 12 })

    const before = second.proposals.length
    reply = (_, signal) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new LlmError('stopped'))))
    const waiting = await (await ask(analyst)).json() as { id: string }
    assert.equal((await ask(analyst)).status, 409)
    assert.equal((await viewer(`/proposals/batches/${waiting.id}/cancel`, {})).status, 403)
    assert.equal((await analyst(`/proposals/batches/${waiting.id}/cancel`, {})).status, 200)
    assert.equal((await settled()).batch.status, 'CANCELLED')
    reply = async () => 'I cannot help with that.'
    await ask(analyst)
    const failed = await settled()
    assert.deepEqual([failed.batch.status, failed.batch.error_message, failed.proposals.length], ['FAILED', 'The model did not answer in the requested format.', before])
    await pool.query("INSERT INTO proposal_batches (target_version_id,provider,model,external,operations_total,requested_by) SELECT $1,'local','m',false,1,id FROM users LIMIT 1", [version])
    await failAbandonedBatches(pool)
    assert.equal((await list()).batch.status, 'FAILED')
  } finally {
    api.close()
    await pool.end()
  }
})
