import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { after, before, test } from 'node:test'
import pg from 'pg'
import type { AccessProfile, AccessTest, Skipped, Slot } from '../../shared/apiAccess.ts'
import type { Role } from '../../shared/access.ts'
import { accessSuiteId, requestsNeeded } from '../../shared/suite.ts'
import { accessSession, compare, secretFields, type Answer } from '../src/access/execute.ts'
import { accessPlan, readablePaths } from '../src/access/plan.ts'
import { open, seal, SecretError } from '../src/access/vault.ts'
import { createApp } from '../src/app.ts'
import { openGateway } from '../src/runner/gateway.ts'
import { runNext } from '../src/runner/run.ts'
import { readOpenApi } from '../../shared/readOpenApi.ts'
import { readPostman } from '../src/specs/postman.ts'
import { AddressError, resolveTarget } from '../src/targets/address.ts'
import { createUser } from '../src/users/store.ts'
import { shopDescription, startShop } from './fixtures/shop.ts'

process.env.N52_SECRET_KEY = 'ab'.repeat(32)
const login = { kind: 'login', path: '/v1/login', username_field: 'username', password_field: 'password', token_field: 'data.access_token' } as const
const shopProfile: AccessProfile = { auth: login, admin_operations: ['GET /v1/admin/stats', 'GET /v1/admin/audit'],
  accounts: [{ slot: 'user-a', username: 'lan', objects: {} }, { slot: 'user-b', username: 'minh', objects: {} }, { slot: 'admin', username: 'root', objects: {} }] }
const shopSecrets = new Map<Slot, string>([['user-a', 'lan-password'], ['user-b', 'minh-password'], ['admin', 'root-password']])
const signal = new AbortController().signal

async function verdicts(base: string, profile = shopProfile, secrets = shopSecrets) {
  const operations = readOpenApi(shopDescription)
  const { tests } = accessPlan(operations, profile)
  const check = accessSession({ base, profile, secrets, readable: readablePaths(operations), signal })
  const found: Record<string, string> = {}
  for (const item of tests) {
    const answer = await check(item)
    found[`${item.kind} ${item.path}`] = `${answer.result} ${answer.note?.slice(5)}`
  }
  return { tests, found }
}

test('verdicts follow the content of the answers, not the status code', async () => {
  const shop = await startShop()
  try {
    const { tests, found } = await verdicts(shop.url)
    const expected: Record<string, string> = {
      'ownership /v1/orders/{order_id}': 'FAIL leaked', 'ownership /v1/invoices/{id}': 'PASS refused',
      // 200 with an error message, and 200 with the caller's own data: nothing leaked.
      'ownership /v1/notes/{id}': 'PASS other-content', 'ownership /v1/carts/{id}': 'PASS other-content',
      'invalid-token /v1/me': 'PASS refused',
      'ownership /v1/users/{user_id}': 'PASS refused',
      // Everybody sees the same products, so nobody owns them.
      'ownership /v1/products/{id}': 'SKIPPED shared', 'secret-fields /v1/products/{id}': 'PASS clean',
      'admin /v1/admin/stats': 'FAIL admin-open', 'admin /v1/admin/audit': 'PASS other-content',
      'no-session /v1/exports': 'FAIL open-access', 'no-session /v1/orders': 'PASS refused',
      'secret-fields /v1/users/{user_id}': 'FAIL secret-fields', 'secret-fields /v1/orders': 'PASS clean',
    }
    for (const [name, verdict] of Object.entries(expected)) assert.equal(found[name], verdict, name)
    assert.deepEqual(Object.entries(found).filter(([, verdict]) => verdict.startsWith('FAIL')).map(([name]) => name).sort(),
      Object.entries(expected).filter(([, verdict]) => verdict.startsWith('FAIL')).map(([name]) => name).sort(), 'no other failure is reported')
    // Reading only, each question once, and never more than the approval was asked for.
    assert.deepEqual([...new Set(shop.calls.filter(call => !call.startsWith('GET ')))], ['POST /v1/login'])
    assert.equal(shop.calls.filter(call => call === 'POST /v1/login').length, 3)
    assert.ok(shop.calls.length <= requestsNeeded(tests))
  } finally { shop.close() }
})

test('accounts that do not work never produce a pass or a finding', async () => {
  const shop = await startShop()
  try {
    const wrong = await verdicts(shop.url, shopProfile, new Map([...shopSecrets, ['user-a', 'wrong']]))
    assert.equal(wrong.found['ownership /v1/orders/{order_id}'], 'ERROR login-failed')
    const expired = { ...shopProfile, auth: { kind: 'bearer' as const } }
    const { found } = await verdicts(shop.url, expired, new Map([['user-a', 'expired-token'], ['user-b', 'expired-token'], ['admin', 'expired-token']]))
    // /v1/exports answers everybody; the rest cannot be judged.
    for (const [name, verdict] of Object.entries(found)) if (!name.endsWith('/exports')) assert.match(verdict, /^ERROR/, name)
  } finally { shop.close() }
})

test('answers are compared by what only the owner should see', () => {
  const answer = (body: unknown): Answer => ({ status: 200, body, text: JSON.stringify(body) })
  const owner = answer({ id: 2, owner: 'minh', total: 20, currency: 'VND' })
  const own = answer({ id: 1, owner: 'lan', total: 10, currency: 'VND' })
  assert.equal(compare(owner, owner, own), 'same')
  assert.equal(compare(owner, own, own), 'other')
  assert.equal(compare(owner, answer({ id: 2, owner: null }), own), 'part')
  assert.equal(compare(own, own, own), 'generic')
  assert.equal(compare(answer([]), answer([]), null), 'empty')
  assert.equal(compare(answer([{ id: 1, updated_at: 'now' }]), answer([{ id: 1, updated_at: 'later' }]), null), 'same')
  assert.equal(compare({ status: 200, body: null, text: '<p>Minh</p>' }, { status: 200, body: null, text: '<p>Sign in</p>' }, null), 'other')
  assert.deepEqual(secretFields({ user: { password: '***', passwordHash: 'x1', password_changed: 'no', items: [{ secret_key: 'k' }] }, pin: null, jwt_secret: 'k1', has_password: true, shipping: 'a' }),
    ['user.passwordHash', 'user.items[].secret_key', 'jwt_secret'])
})

test('the plan says what it leaves out and stays inside the limits', () => {
  const operations = readOpenApi(shopDescription)
  const { skipped, parameters, suggested_admin } = accessPlan(operations, shopProfile)
  const reason = (path: string, list: Skipped[] = skipped) => list.filter(item => item.path === path).map(item => `${item.method} ${item.reason} ${item.detail ?? ''}`.trim())
  assert.deepEqual(reason('/v1/orders'), ['POST method'])
  assert.deepEqual(reason('/v1/coupons/{code}'), ['GET parameter coupons.code'])
  assert.deepEqual(suggested_admin.toSorted(), ['GET /v1/admin/audit', 'GET /v1/admin/stats'])
  assert.deepEqual(parameters.filter(item => !item.automatic).map(item => item.key), ['coupons.code'])
  const alone = accessPlan(operations, { ...shopProfile, accounts: shopProfile.accounts.slice(0, 1) })
  assert.deepEqual(reason('/v1/orders/{order_id}', alone.skipped), ['GET account'])
  assert.deepEqual(reason('/v1/admin/stats', alone.skipped), ['GET admin'])
  assert.deepEqual(accessPlan(operations, null).tests, [])

  const many = accessPlan(readOpenApi({ openapi: '3.0.0', security: [{ k: [] }], paths: Object.fromEntries(Array.from({ length: 900 }, (_, i) => [`/r${i}`, { get: {} }])) }), { ...shopProfile, admin_operations: [] })
  assert.ok(requestsNeeded(many.tests) <= 2000)
  assert.ok(new Set(many.tests.flatMap((item: AccessTest) => item.routes.map(route => route.path))).size <= 300)
  assert.ok(many.skipped.some(item => item.reason === 'limit'))
})

test('a Postman collection becomes operations without its saved values', () => {
  const url = (path: string[], query: object[] = []) => ({ raw: `{{baseUrl}}/${path.join('/')}`, host: ['{{baseUrl}}'], path, query })
  const operations = readPostman({ info: { schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' }, auth: { type: 'bearer', bearer: [{ key: 'token', value: 'saved-secret' }] },
    item: [{ name: 'Orders', item: [
      { name: 'One order', request: { method: 'GET', url: url(['orders', '1002'], [{ key: 'expand', value: 'x' }, { key: 'off', disabled: true }]) } },
      { name: 'Same again', request: { method: 'GET', url: url(['orders', ':orderId']) } },
      { name: 'Create', request: { method: 'POST', url: url(['orders']), body: { mode: 'raw', raw: '{"total": 5, "card": "4111"}' } } }] },
    { name: 'Health', request: { auth: { type: 'noauth' }, method: 'GET', url: 'https://shop.invalid/health?x=1' } }] })
  assert.deepEqual(operations.map(item => [item.method, item.path, item.auth]), [['GET', '/orders/{id}', true], ['POST', '/orders', true], ['GET', '/health', false]])
  assert.deepEqual(operations[1].body.map(item => item.name), ['total', 'card'])
  assert.doesNotMatch(JSON.stringify(operations), /saved-secret|4111|1002/)
})

test('credentials only open with their key and for their account', () => {
  const sealed = seal('token-123', 'v1:user-a')
  assert.equal(open(sealed, 'v1:user-a'), 'token-123')
  assert.equal(sealed.includes('token-123'), false)
  assert.throws(() => open(sealed, 'v1:user-b'), SecretError)
  assert.throws(() => open(sealed, 'v1:user-a', { N52_SECRET_KEY: 'cd'.repeat(32) }), SecretError)
  assert.throws(() => seal('x', 'y', {}), SecretError)
})

test('only permitted addresses are tested', async () => {
  for (const address of ['ftp://127.0.0.1', 'http://user:pass@127.0.0.1/', 'http://127.0.0.1/?a=1', 'http://169.254.169.254/', 'http://[::ffff:169.254.169.254]/',
    'http://0.0.0.0:80', 'https://8.8.8.8/', 'http://2852039166/']) await assert.rejects(resolveTarget(address, {}), AddressError, address)
  await assert.rejects(resolveTarget('http://8.8.8.8/', { N52_ALLOWED_HOSTS: '8.8.8.8' }), /https/)
  assert.equal((await resolveTarget('https://8.8.8.8/v1', { N52_ALLOWED_HOSTS: 'x.test, 8.8.8.8' })).pin.address, '8.8.8.8')
  assert.equal((await resolveTarget('http://192.168.1.20:3000', {})).pin.family, 4)
})

test('the gateway connects to the address that was checked and adds the prefix once', async () => {
  const seen: string[] = []
  const server = createServer((req, res) => { seen.push(`${req.headers.host} ${req.url}`); res.end('{}') }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address() as AddressInfo
  // The name does not exist; only the pinned address can answer.
  const gateway = await openGateway({ target: new URL(`http://api.unit.invalid:${port}/v1`), pin: { address: '127.0.0.1', family: 4 }, query: true,
    routes: [{ method: 'GET', path: '/orders' }, { method: 'GET', path: '/v1/orders' }], maxRequests: 9, allowed: async () => true })
  try {
    for (const path of ['/orders?page=1', '/v1/orders']) assert.equal((await fetch(gateway.url + path)).status, 200)
    assert.deepEqual(seen, [`api.unit.invalid:${port} /v1/orders?page=1`, `api.unit.invalid:${port} /v1/orders`])
    await assert.rejects(fetch(`${gateway.url}/admin?x=/orders`))
  } finally { await gateway.close(); server.close(); server.closeAllConnections() }
})

const connectionString = process.env.N52_TEST_DATABASE_URL
const options = { skip: !connectionString }
let pool: pg.Pool
let api: { url: string; close: () => void }
let shop: Awaited<ReturnType<typeof startShop>>
before(async () => {
  if (!connectionString) return
  if (!new URL(connectionString).pathname.endsWith('/n52_check')) throw new Error('Use a disposable n52_check database')
  pool = new pg.Pool({ connectionString })
  const server = createServer(createApp(pool)).listen(0, '127.0.0.1')
  await once(server, 'listening')
  api = { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => { server.close(); server.closeAllConnections() } }
  shop = await startShop()
})
after(async () => {
  if (!connectionString) return
  api.close()
  shop.close()
  await pool.end()
})

async function account(role: Role) {
  const password = 'correct horse battery'
  const email = `${crypto.randomUUID()}@example.test`
  await createUser(pool, null, { email, display_name: role, role, password })
  const send = (method: string, path: string, body?: unknown, cookie = '') => fetch(`${api.url}/api${path}`, { method,
    headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: body === undefined ? undefined : JSON.stringify(body) })
  const cookie = (await send('POST', '/auth/login', { email, password })).headers.get('Set-Cookie')!.split(';')[0]
  return async (method: string, path: string, body?: unknown) => {
    const response = await send(method, path, body, cookie)
    return { status: response.status, body: await response.json() as any }
  }
}

test('an API is added, described, given accounts, approved and tested from start to finish', options, async () => {
  const [viewer, analyst, admin] = [await account('VIEWER'), await account('ANALYST'), await account('ADMIN')]
  const name = `Shop ${crypto.randomUUID()}`
  const wanted = { name, version_label: 'v1', environment: 'TEST', base_url: shop.url, authorized: true }
  assert.equal((await viewer('POST', '/targets', wanted)).status, 403)
  assert.equal((await analyst('POST', '/targets', { ...wanted, authorized: false })).status, 400)
  assert.equal((await analyst('POST', '/targets', { ...wanted, base_url: 'http://169.254.169.254/' })).status, 422)
  const added = await analyst('POST', '/targets', wanted)
  assert.equal(added.status, 201)
  assert.equal((await analyst('POST', '/targets', wanted)).status, 409)
  const { id, target_id } = added.body
  assert.equal((await analyst('POST', '/targets', { ...wanted, name: undefined, target_id, version_label: 'v2' })).status, 201)

  assert.equal((await analyst('POST', '/specs', { target_version_id: id, file_name: 'shop.json', document: { ...shopDescription, 'x-large': 'x'.repeat(2_000_000) } })).status, 201)
  const profile = { auth: login, admin_operations: shopProfile.admin_operations,
    accounts: shopProfile.accounts.map(item => ({ ...item, secret: shopSecrets.get(item.slot) })) }
  assert.equal((await viewer('PUT', `/access/${id}`, profile)).status, 403)
  assert.equal((await analyst('PUT', `/access/${id}`, { ...profile, accounts: shopProfile.accounts })).status, 422, 'the first time needs every password')
  const saved = await analyst('PUT', `/access/${id}`, profile)
  assert.equal(saved.status, 200)
  assert.equal((await analyst('PUT', `/access/${id}`, { ...profile, accounts: shopProfile.accounts })).status, 200, 'later the stored one stays')
  assert.deepEqual((await viewer('GET', `/access/${id}`)).body.profile, shopProfile)

  const { tests } = saved.body as { tests: AccessTest[] }
  const routes = [...new Map(tests.flatMap(item => item.routes).map(route => [`${route.method} ${route.path}`, route])).values()]
  const scope = await analyst('POST', '/scopes', { target_version_id: id, purpose: 'Regression check of an added API', routes, accounts: ['user-a', 'user-b', 'admin'],
    max_requests: requestsNeeded(tests), valid_from: new Date(Date.now() - 60_000).toISOString(), expires_at: new Date(Date.now() + 3_600_000).toISOString() })
  assert.equal(scope.status, 201)
  const run = { scope_id: scope.body.id, suite: accessSuiteId }
  assert.equal((await analyst('POST', '/runs', run)).status, 409, 'nothing runs before the approval')
  assert.equal((await admin('POST', `/scopes/${scope.body.id}/approve`, {})).status, 200)
  const queued = await analyst('POST', '/runs', run)
  assert.equal(queued.status, 201)
  const unused = async (): Promise<never> => { throw new Error('the lab tools are not used') }
  assert.equal(await runNext(pool, unused, signal), queued.body.id)
  const report = await viewer('GET', `/scans/${queued.body.id}`)
  assert.equal(report.status, 200, JSON.stringify((await analyst('GET', '/runs')).body.runs[0]))
  assert.deepEqual([report.body.total, report.body.failed], [tests.length, 4])
  const leak = report.body.findings.find((item: any) => item.rule_id === 'access-ownership' && item.result === 'FAIL')
  assert.deepEqual([leak.endpoint, leak.description, leak.evidence[0].request.split('\n')[0]], ['/v1/orders/{order_id}', 'note:leaked', 'GET /v1/orders/orders-201'])

  // The secrets are in no table and no answer.
  const { rows: tables } = await pool.query<{ name: string }>("SELECT quote_ident(tablename) AS name FROM pg_tables WHERE schemaname='public' AND tablename<>'schema_migrations'")
  for (const { name: table } of tables) {
    const { rows } = await pool.query<{ text: string }>(`SELECT coalesce(string_agg(x::text,' '),'') AS text FROM ${table} x`)
    assert.doesNotMatch(rows[0].text, /lan-password|minh-password|token-of-/, table)
    assert.equal(rows[0].text.includes(Buffer.from('lan-password').toString('hex')), false, table)
  }

  // A new address needs new approval and new credentials.
  assert.equal((await analyst('PATCH', `/targets/versions/${id}`, { base_url: `${shop.url}/other` })).status, 200)
  assert.equal((await analyst('GET', `/access/${id}`)).body.profile.accounts.length, 0)
  assert.equal((await analyst('POST', '/runs', run)).status >= 409, true)
  assert.equal((await analyst('POST', `/targets/${target_id}/archive`, {})).status, 403)
  assert.equal((await admin('POST', `/targets/${target_id}/archive`, {})).status, 200)
  assert.equal((await analyst('GET', '/targets')).body.some((item: any) => item.id === target_id), false)
})
