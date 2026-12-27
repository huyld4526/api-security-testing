import assert from 'node:assert/strict'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import type { AddressInfo } from 'node:net'
import { test } from 'node:test'
import pg from 'pg'
import { checksFor, needsOwnershipCheck } from '../../shared/openapi.ts'
import type { Role } from '../../shared/access.ts'
import { createApp } from '../src/app.ts'
import { readOpenApi } from '../../shared/readOpenApi.ts'
import { createUser } from '../src/users/store.ts'

const load = async (path: string) => JSON.parse(await readFile(new URL(`../../targets/${path}`, import.meta.url), 'utf8'))
const spec = (paths: object, rest = {}) => ({ openapi: '3.0.0', paths, ...rest })
const mobileV2 = { target_id: '10000000-0000-0000-0000-000000000003', version_label: 'v2' }

test('the specifications in this repository are read completely', async () => {
  const mobile = readOpenApi(await load('mobile-demo/backend-v2-patched/openapi.json'))
  assert.equal(mobile.length, 7)
  const update = mobile.find(item => item.method === 'PATCH')!
  assert.deepEqual([update.path, update.auth, update.parameters.map(item => item.name), update.body.map(item => `${item.name}:${item.type}`)],
    ['/api/users/{user_id}', true, ['user_id'], ['email:string', 'role:string', 'is_admin:boolean']])
  assert.equal(mobile.find(item => item.path === '/api/login')!.auth, false)
  // Every operation that names an object has an ownership check; removing one brings the hint back.
  assert.deepEqual(mobile.filter(item => needsOwnershipCheck(item, checksFor(mobileV2, item))), [])
  assert.deepEqual(mobile.filter(item => needsOwnershipCheck(item, [])).map(item => `${item.method} ${item.path}`).sort(),
    ['GET /api/orders/{order_id}', 'GET /api/users/{user_id}', 'PATCH /api/users/{user_id}'])

  const crapi = readOpenApi(await load('crapi/openapi-spec.json'))
  assert.equal(crapi.length, 44)
  assert.ok(crapi.some(item => item.path === '/workshop/api/mechanic/'))
  assert.ok(readOpenApi(await load('juice-shop/swagger.json'))[0].path.startsWith('/b2b/v2/'), 'the server path is part of the route')
})

test('only names and types are kept, and odd files are refused', () => {
  const [item] = readOpenApi(spec({ '/users/{user-id}': {
    parameters: [{ name: 'user-id', in: 'path', required: true, schema: { type: 'string', example: 'SECRET-1' } }],
    post: { description: 'SECRET-2', requestBody: { content: { 'application/json': { example: { a: 'SECRET-3' }, schema: { $ref: '#/components/schemas/Loop' } } } } },
  } }, { security: [{ bearer: [] }], components: { schemas: { Loop: { allOf: [{ $ref: '#/components/schemas/Loop' }],
    properties: { pin: { type: 'integer', default: 'SECRET-4' }, other: { $ref: 'https://unit.invalid/x.json' } } } } } }))
  assert.deepEqual(item, { method: 'POST', path: '/users/{user_id}', operation_id: null, auth: true,
    parameters: [{ name: 'user-id', in: 'path', type: 'string', required: true }],
    body: [{ name: 'pin', type: 'integer', required: false }, { name: 'other', type: 'any', required: false }] })
  const get = { get: {} }
  assert.equal(readOpenApi(spec({ '/open': { get: { security: [] } } }, { security: [{ bearer: [] }] }))[0].auth, false)
  assert.equal(readOpenApi(spec({ '/a': get }, { servers: [{ url: 'https://unit.invalid/{stage}/', variables: { stage: { default: 'v3' } } }] }))[0].path, '/v3/a')
  for (const [document, message] of [[{ swagger: '2.0', paths: {} }, /Swagger 2.0/], [{ openapi: '3.0.0' }, /with paths/], [[], /not an OpenAPI/],
    [spec({}), /any operation/], [spec({ '/a/../b': get }), /Unsupported path/], [spec({ '/a b': get }), /Unsupported path/],
    [spec({ '/a/{x}': get, '/a/{y}': get }), /more than once/]] as const) assert.throws(() => readOpenApi(document), message)
})

const connectionString = process.env.N52_TEST_DATABASE_URL
test('imports replace the catalog of one version and keep unchanged files once', { skip: !connectionString }, async () => {
  if (!connectionString || !new URL(connectionString).pathname.endsWith('/n52_check')) throw new Error('Use a disposable n52_check database')
  const pool = new pg.Pool({ connectionString })
  const server = createApp(pool).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`
  const send = (path: string, body?: unknown, cookie = '') => fetch(base + path, { method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body ? JSON.stringify(body) : undefined })
  async function signIn(role: Role) {
    const account = { email: `${crypto.randomUUID()}@example.test`, password: 'correct horse battery' }
    await createUser(pool, null, { ...account, display_name: role, role })
    return (await send('/auth/login', account)).headers.get('Set-Cookie')!.split(';')[0]
  }
  try {
    const [viewer, analyst] = [await signIn('VIEWER'), await signIn('ANALYST')]
    const version = '20000000-0000-0000-0000-000000000004'
    const post = (document: unknown, cookie = analyst, change = {}) => send('/specs', { target_version_id: version, file_name: 'openapi.json', document, ...change }, cookie)
    const paths = async (id = version) => (await (await send(`/specs/${id}`, undefined, viewer)).json() as { operations: { path: string }[] }).operations.map(item => item.path)
    assert.equal((await send(`/specs/${version}`)).status, 401)
    const first = spec({ '/one': { get: {} }, '/two': { get: {} } }, { info: { title: crypto.randomUUID() } })
    assert.equal((await post(first, viewer)).status, 403)
    assert.equal((await post(first)).status, 201)
    assert.equal((await post(first)).status, 200)
    assert.deepEqual(await paths(), ['/one', '/two'])
    assert.equal((await post(spec({ '/two': { get: { security: [{ bearer: [] }] } } }))).status, 201)
    const { operations: [two] } = await (await send(`/specs/${version}`, undefined, viewer)).json() as { operations: { path: string; auth: boolean }[] }
    assert.deepEqual([await paths(), two.auth], [['/two'], true])
    assert.deepEqual(await paths('20000000-0000-0000-0000-000000000001'), [], 'other versions are unaffected')
    assert.equal((await post({ swagger: '2.0' })).status, 422)
    assert.equal((await post(first, analyst, { target_version_id: '20000000-0000-0000-0000-000000000099' })).status, 404)
    assert.equal((await post(first, analyst, { file_name: '../x' })).status, 400)
  } finally {
    server.close()
    server.closeAllConnections()
    await pool.end()
  }
})
