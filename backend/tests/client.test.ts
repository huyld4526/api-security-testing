import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import pg from 'pg'
import type { Role } from '../../shared/access.ts'
import { evaluate, valueAt } from '../../shared/client/checks.ts'
import { alreadyThere, backupSchema, isBackup, itemsOf, makeBackup } from '../../shared/client/backup.ts'
import { codeFor, fromOperations, languages, readCurl, readPostmanCollection, readPostmanEnvironment, withIds, writePostmanCollection } from '../../shared/client/convert.ts'
import { blankRequest, blankShared, newCollectionSchema, requestSchema, withoutSecrets, type ApiRequest, type ApiResponse, type Check, type NewCollection } from '../../shared/client/model.ts'
import { newSession, readRows, toJUnit, type ScriptInput } from '../../shared/client/run.ts'
import { buildWire } from '../../shared/client/wire.ts'
import { follow, readDrafts, writeDrafts, type Tab } from '../../frontend/src/pages/client/drafts.ts'
import { createApp } from '../src/app.ts'
import { cookiesFor, exchange, storeCookies } from '../src/client/exchange.ts'
import { runScript } from '../src/client/scripts.ts'
import { createUser } from '../src/users/store.ts'

process.env.N52_SECRET_KEY = 'ab'.repeat(32)
const request = (change: Partial<ApiRequest>): ApiRequest => ({ ...blankRequest(), ...change })
const pair = (key: string, value: string, enabled = true) => ({ key, value, enabled })
const read = async (req: IncomingMessage) => { const parts = []; for await (const part of req) parts.push(part as Buffer); return Buffer.concat(parts) }

// Answers with what it received, plus an OAuth 2.0 server and a few special pages.
async function startEcho() {
  let grants = 0
  const server = createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://unit.invalid')
    const body = await read(req)
    const json = (status: number, value: unknown, headers = {}) => res.writeHead(status, { 'Content-Type': 'application/json', ...headers }).end(JSON.stringify(value))
    switch (url.pathname) {
      case '/redirect': return res.writeHead(302, { Location: url.searchParams.get('to') ?? '/echo', 'Set-Cookie': 'hop=1; Path=/' }).end()
      case '/loop': return res.writeHead(302, { Location: '/loop' }).end()
      case '/gzip': return res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' }).end(gzipSync('{"zipped":true}'))
      case '/bomb': return res.writeHead(200, { 'Content-Type': 'text/plain', 'Content-Encoding': 'gzip' }).end(gzipSync(Buffer.alloc(30_000_000, 97)))
      case '/image': return res.writeHead(200, { 'Content-Type': 'image/png' }).end(Buffer.from([137, 80, 0, 255]))
      case '/login': return json(200, { data: { token: `session-${JSON.parse(body.toString()).user}` } }, { 'Set-Cookie': 'sid=abc; Path=/; HttpOnly' })
      case '/token': {
        const form = new URLSearchParams(body.toString())
        const good = form.get('grant_type') === 'authorization_code' ? form.get('code') === 'good' && Boolean(form.get('code_verifier')) : req.headers.authorization === `Basic ${Buffer.from('app:client-secret-1').toString('base64')}`
        return good ? json(200, { access_token: `granted-token-${++grants}`, token_type: 'bearer', expires_in: 3600 }) : json(401, { error: 'invalid_client' })
      }
      default: return json(200, { method: req.method, path: url.pathname, query: Object.fromEntries(url.searchParams), headers: req.headers, body: body.toString('latin1') })
    }
  }).listen(0, '127.0.0.1')
  await once(server, 'listening')
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => { server.close(); server.closeAllConnections() } }
}
const signal = new AbortController().signal
const send = (wanted: ApiRequest, variables: Record<string, string> = {}, cookies = []) => exchange(buildWire(wanted, wanted.auth, name => variables[name]), { redirects: wanted.redirects, cookies, resolve: async () => null, signal })
const echoed = (response: ApiResponse) => JSON.parse(response.body) as { method: string; query: Record<string, string>; headers: Record<string, string>; body: string }

test('variables, authorization and every kind of body reach the server as written', async () => {
  const echo = await startEcho()
  try {
    const variables = { base: echo.url, id: 'a b&c', nested: 'x-{{id}}', user: 'lan', pass: 'mật khẩu' }
    const one = await send(request({ url: '{{base}}/echo', params: [pair('q', '{{nested}}'), pair('off', '1', false)], headers: [pair('X-Id', '{{user}}')], auth: { type: 'basic', username: '{{user}}', password: '{{pass}}' } }), variables)
    const seen = echoed(one.response)
    assert.deepEqual([seen.query, seen.headers['x-id'], Buffer.from(seen.headers.authorization.slice(6), 'base64').toString()], [{ q: 'x-a b&c' }, 'lan', 'lan:mật khẩu'])
    assert.doesNotMatch(JSON.stringify(one.response.sent), /bGFu/, 'the credentials are not shown again')

    const post = async (body: ApiRequest['body']) => echoed((await send(request({ method: 'POST', url: '{{base}}/echo', body }), variables)).response)
    const sent = await post({ type: 'json', text: '{"name":"{{user}}"}' })
    assert.deepEqual([sent.headers['content-type'], sent.body], ['application/json', '{"name":"lan"}'])
    assert.equal((await post({ type: 'form', fields: [pair('a', '1 &2'), pair('b', '{{user}}')] })).body, 'a=1+%262&b=lan')
    assert.deepEqual(JSON.parse((await post({ type: 'graphql', query: '{ me { id } }', variables: '{"id": 1}' })).body), { query: '{ me { id } }', variables: { id: 1 } })
    const multipart = await post({ type: 'multipart', fields: [pair('note', 'x'), { ...pair('file', ''), file: { name: 'a".txt', type: 'text/plain', data: Buffer.from('content').toString('base64') } }] })
    assert.match(multipart.body, /name="note"\r\n\r\nx\r\n[\s\S]*filename="a%22\.txt"\r\nContent-Type: text\/plain\r\n\r\ncontent\r\n/)
    assert.throws(() => buildWire(request({ url: 'x', headers: [pair('A', 'b\r\nC: d')] }), { type: 'none' }, () => undefined), /line break/)
    assert.deepEqual(buildWire(request({ url: '{{nope}}/x' }), { type: 'none' }, () => undefined).missing, ['nope'])
  } finally { echo.close() }
})

test('redirects, cookies, compression and files behave like in a browser', async () => {
  const [echo, other] = [await startEcho(), await startEcho()]
  try {
    const followed = await send(request({ url: `${echo.url}/redirect`, auth: { type: 'bearer', token: 'keep-me' } }))
    assert.deepEqual([followed.response.redirects, echoed(followed.response).headers.authorization, echoed(followed.response).headers.cookie], [1, 'Bearer keep-me', 'hop=1'])
    const elsewhere = await send(request({ url: `${echo.url}/redirect?to=${encodeURIComponent(`${other.url}/echo`)}`, auth: { type: 'bearer', token: 'keep-me' } }))
    assert.equal(echoed(elsewhere.response).headers.authorization, undefined, 'credentials stay with their server')
    assert.equal((await send(request({ url: `${echo.url}/redirect`, redirects: false }))).response.status, 302)
    await assert.rejects(send(request({ url: `${echo.url}/loop` })), /more than 10/)
    assert.equal((await send(request({ url: `${echo.url}/gzip` }))).response.body, '{"zipped":true}')
    const bomb = (await send(request({ url: `${echo.url}/bomb` }))).response
    assert.deepEqual([bomb.truncated, bomb.size], [true, 5 * 1024 * 1024])
    const image = (await send(request({ url: `${echo.url}/image` }))).response
    assert.deepEqual([image.binary, image.body], [true, Buffer.from([137, 80, 0, 255]).toString('base64')])

    const site = new URL('https://shop.unit.test/account/login')
    const jar = storeCookies([], site, ['a=1', 'b=2; Domain=unit.test; Path=/; Secure', 'evil=1; Domain=other.test', 'top=1; Domain=test', 'old=1; Max-Age=0'])
    assert.equal(cookiesFor(jar, site), 'a=1; b=2')
    assert.equal(cookiesFor(jar, new URL('http://api.unit.test/')), '')
    assert.equal(cookiesFor(jar, new URL('https://api.unit.test/')), 'b=2')
  } finally { echo.close(); other.close() }
})

const answer = (body: unknown, status = 200): ApiResponse => ({ status, reason: 'OK', headers: [['Content-Type', 'application/json'], ['X-Id', '7']], body: JSON.stringify(body), binary: false, time: 120, size: 10, truncated: false, url: '', redirects: 0, sent: { method: 'GET', url: '', headers: [], body: '' } })
test('checks without code say what was expected and what came', () => {
  const body = { data: { items: [{ id: 5, tags: ['a', 'b'] }], total: 0, note: null } }
  const check = (source: Check['source'], path: string, op: Check['op'], value = '') => evaluate([{ source, path, op, value, enabled: true }], answer(body), text => text)[0].passed
  assert.equal(valueAt(body, '$.data.items[0].id'), 5)
  for (const [source, path, op, value, wanted] of [['status', '', 'equals', '200', true], ['status', '', 'less', '300', true], ['time', '', 'less', '100', false], ['header', 'x-id', 'equals', '7', true],
    ['body', 'data.total', 'equals', '0', true], ['body', 'data.total', 'exists', '', true], ['body', 'data.none', 'exists', '', false], ['body', 'data.none', 'not_equals', '1', false], ['body', 'data.items[0].tags', 'contains', 'b', true],
    ['body', 'data.items', 'equals', '[{"tags":["a","b"],"id":5}]', true], ['body', 'data.note', 'equals', 'null', true], ['text', '', 'matches', '"total":\\d', true], ['text', '', 'matches', '(', false], ['body', 'data.items', 'less', '9', false]] as const) {
    assert.equal(check(source, path, op, value), wanted, `${source} ${path} ${op} ${value}`)
  }
})

const script = (code: string, change: Partial<ScriptInput> = {}, reply: Parameters<typeof runScript>[1] = async () => ({ problem: 'offline' }), timeout?: number) => runScript({ script: code, event: 'test', request: request({ url: 'x' }), response: answer({ ok: true, list: [1, 2], user: { name: 'Lan' } }),
  scopes: { ...newSession({ env: '1' }).scopes, data: { row: 'r1' } }, info: { requestName: 'One', requestId: '', iteration: 0, iterationCount: 1 }, ...change }, reply, timeout)
test('scripts written for Postman run with the usual names', async () => {
  const output = await script(`
    pm.test('status', () => pm.response.to.have.status(200));
    pm.test('ok', () => { pm.response.to.be.ok; pm.response.to.not.be.error; pm.response.to.have.header('X-Id', '7'); pm.response.to.have.jsonBody('user.name', 'Lan'); });
    pm.test('expect', () => { const j = pm.response.json(); pm.expect(j.list).to.be.an('array').that.includes(2); pm.expect(j.list).to.have.lengthOf(2); pm.expect(j.list).to.have.length.above(1);
      pm.expect(j).to.have.property('ok', true); pm.expect(j).to.have.nested.property('user.name').that.equals('Lan'); pm.expect(j).to.eql({ user: { name: 'Lan' }, list: [1, 2], ok: true });
      pm.expect(j).to.include.keys('ok'); pm.expect(5).to.be.within(1, 9); pm.expect('abc').to.match(/b/).and.not.include('z'); pm.expect(null).to.be.null; pm.expect([]).to.be.empty; pm.expect(3).to.be.oneOf([1, 3]); });
    pm.test('fails', () => pm.expect(1).to.equal(2));
    pm.test('fails too', () => { pm.expect({ a: 1 }).to.have.property('b'); });
    pm.test('later', done => setTimeout(() => done(new Error('late')), 5));
    tests['old style'] = responseCode.code === 200;
    pm.environment.set('token', pm.response.json().user.name); pm.environment.unset('env'); pm.collectionVariables.set('n', 5);
    console.log('row', pm.iterationData.get('row'), pm.variables.replaceIn('{{token}}!'));
    pm.execution.setNextRequest('Two');`)
  assert.equal(output.error, null)
  assert.deepEqual(output.tests.filter(item => !item.passed).map(item => [item.name, item.detail]), [['fails', 'expected 1 to equal 2'], ['fails too', 'expected {"a":1} to have property b'], ['later', 'late']])
  assert.equal(output.tests.length, 7)
  assert.deepEqual([output.scopes.environment, output.scopes.collection, output.logs, output.next], [{ token: 'Lan' }, { n: '5' }, ['row r1 Lan!'], 'Two'])

  const prepared = await script(`pm.request.headers.upsert({ key: 'X-Sign', value: 's' }); pm.request.url = 'http://new'; pm.request.body.raw = '{"a":1}';
    pm.sendRequest('http://token', (error, response) => pm.environment.set('t', response.json().user.name));`, { event: 'prerequest', response: null }, async () => ({ response: answer({ user: { name: 'T' } }), cookies: [] }))
  assert.deepEqual([prepared.error, prepared.request.url, prepared.request.headers, prepared.request.body, prepared.scopes.environment.t], [null, 'http://new', [pair('X-Sign', 's')], { type: 'json', text: '{"a":1}' }, 'T'])
  assert.match((await script("require('lodash')")).error!, /not available/)
  assert.match((await script('while (true) {}', {}, undefined, 500)).error!, /too long/)
  assert.match((await script('process.exit()')).error!, /process is not defined/)
})

const postman = {
  info: { name: 'Shop', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' }, auth: { type: 'bearer', bearer: [{ key: 'token', value: 'literal-secret-1' }] },
  variable: [{ key: 'base', value: 'http://unit.invalid' }, { key: 'api_key', value: 'literal-secret-2' }],
  event: [{ listen: 'test', script: { exec: ["pm.test('shared', () => pm.response.to.have.status(200))"] } }],
  item: [{ name: 'Sign in', request: { method: 'POST', auth: { type: 'noauth' }, header: [{ key: 'X-API-Key', value: 'literal-secret-3' }, { key: 'Accept', value: 'application/json' }], url: '{{base}}/login', body: { mode: 'raw', raw: '{"user":"{{user}}"}', options: { raw: { language: 'json' } } } },
    event: [{ listen: 'test', script: { exec: "pm.environment.set('token', pm.response.json().data.token)" } }] },
  { name: 'Orders', item: [{ name: 'One', request: { method: 'GET', auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}' }] }, url: { raw: '{{base}}/orders/:id?full=1', host: ['{{base}}'], path: ['orders', ':id'], query: [{ key: 'full', value: '1' }, { key: 'x', value: '2', disabled: true }], variable: [{ key: 'id', value: '42' }] } } }] }],
}
test('a Postman collection survives the way in and out, without its saved credentials', () => {
  const { collection, dropped, skipped } = readPostmanCollection(postman)
  assert.deepEqual([dropped, skipped, newCollectionSchema.safeParse(collection).success], [3, 0, true])
  assert.doesNotMatch(JSON.stringify(collection), /literal-secret/)
  const [signIn, orders] = collection.items
  assert.ok(signIn.kind === 'request' && orders.kind === 'folder' && orders.items[0].kind === 'request')
  assert.deepEqual([signIn.definition.auth, signIn.definition.body, orders.items[0].definition.url, orders.items[0].definition.params], [{ type: 'none' }, { type: 'json', text: '{"user":"{{user}}"}' }, '{{base}}/orders/42', [pair('full', '1'), pair('x', '2', false)]])
  const again = readPostmanCollection(JSON.parse(JSON.stringify(writePostmanCollection(withIds(collection))))).collection
  assert.deepEqual(again, collection)

  const withChecks = withIds({ ...collection, items: [{ kind: 'request', name: 'x', definition: request({ url: 'u', checks: [{ source: 'body', path: 'data[0].id', op: 'equals', value: '5', enabled: true }], captures: [{ source: 'body', path: 'data[0].id', name: 'id', enabled: true }] }) }] })
  assert.match(JSON.stringify(writePostmanCollection(withChecks)), /pm\.test[\s\S]*pm\.environment\.set/)
  assert.deepEqual(readPostmanEnvironment({ name: 'Dev', values: [{ key: 'host', value: 'h' }, { key: 'password', value: 'p' }, { key: 'x', value: 'y', type: 'secret' }, { key: 'gone', value: '1', enabled: false }] }),
    { name: 'Dev', variables: [{ name: 'host', value: 'h', secret: false }, { name: 'password', value: '', secret: true }, { name: 'x', value: '', secret: true }], secrets: { password: 'p', x: 'y' } })
})

test('checks exported to Postman give the same verdict there', async () => {
  const checks: Check[] = [{ source: 'status', path: '', op: 'equals', value: '200', enabled: true }, { source: 'body', path: 'list[1]', op: 'greater', value: '5', enabled: true }, { source: 'header', path: 'x-id', op: 'exists', value: '', enabled: true }, { source: 'body', path: 'nope', op: 'missing', value: '', enabled: true }]
  const exported = JSON.parse(JSON.stringify(writePostmanCollection(withIds({ name: 'c', definition: blankShared(), variables: [], items: [{ kind: 'request', name: 'r', definition: request({ url: 'u', checks }) }] }))))
  const output = await script(exported.item[0].event[0].script.exec.join('\n'))
  assert.deepEqual(output.tests.map(item => item.passed), [true, false, true, true])
})

test('cURL commands are read and written, and code keeps secrets as variables', () => {
  const read = readCurl(`curl 'http://unit.invalid/a?x=1%202' -X PUT -H 'Content-Type: application/json' -H "Authorization: Bearer abc" --data-raw $'{"a":"it\\'s"}' --compressed`)
  assert.deepEqual([read.method, read.url, read.params, read.auth, read.body], ['PUT', 'http://unit.invalid/a', [pair('x', '1 2')], { type: 'bearer', token: 'abc' }, { type: 'json', text: '{"a":"it\'s"}' }])
  assert.deepEqual(readCurl('curl -u lan:pw -d a=1 -d b=2 \\\n  http://unit.invalid').body, { type: 'form', fields: [pair('a', '1'), pair('b', '2')] })
  assert.throws(() => readCurl('wget x'), /starts with/)
  const wanted = request({ method: 'POST', url: '{{base}}/a', params: [pair('q', "it's")], headers: [pair('Content-Type', 'application/json')], body: { type: 'json', text: '{"a":"it\'s"}' } })
  for (const language of languages) assert.match(codeFor(language, wanted, { type: 'bearer', token: '{{token}}' }, name => name === 'base' ? 'http://unit.invalid' : undefined), /\{\{token\}\}/, language)
  const curl = codeFor('cURL', wanted, { type: 'none' }, name => name === 'base' ? 'http://unit.invalid' : undefined)
  assert.deepEqual([readCurl(curl).params, readCurl(curl).body], [wanted.params, wanted.body])
  const { items } = fromOperations('Shop', 'http://unit.invalid', [{ method: 'POST', path: '/v1/orders/{id}', operation_id: null, auth: true, parameters: [{ name: 'full', in: 'query', type: 'boolean', required: false }], body: [{ name: 'total', type: 'integer', required: true }] }])
  assert.ok(items[0].kind === 'folder' && items[0].items[0].kind === 'request' && requestSchema.safeParse(items[0].items[0].definition).success)
})

test('typed credentials are dropped, variables stay', () => {
  const { request: saved, dropped } = withoutSecrets(request({ url: 'u', headers: [pair('Authorization', 'Bearer {{t}}'), pair('Cookie', 'sid=1'), pair('X-Other', 'v')], params: [pair('access_token', 'abc')], auth: { type: 'bearer', token: 'abc' } }))
  assert.deepEqual([dropped, saved.headers.map(item => item.value), saved.params[0].value, saved.auth], [3, ['Bearer {{t}}', '', 'v'], '', { type: 'bearer', token: '' }])
  assert.deepEqual(readRows('\ufeffname,note\r\nLan,"a, ""b"""\r\n\r\n', 'x.csv'), [{ name: 'Lan', note: 'a, "b"' }])
  assert.match(toJUnit('<x>', []), /name="&#60;x&#62;"/)
})

const cli = fileURLToPath(new URL('../src/client/cli.ts', import.meta.url))
const run = (args: string[], cwd: string, env = {}) => new Promise<{ code: number; output: string }>(done => execFile(process.execPath, [cli, ...args], { cwd, env: { ...process.env, INIT_CWD: cwd, ...env } }, (error, stdout, stderr) => done({ code: error ? Number(error.code) : 0, output: stdout + stderr })))
test('the command line runs a collection and fails the build when a check fails', async () => {
  const echo = await startEcho()
  const folder = await mkdtemp(join(tmpdir(), 'n52-client-'))
  try {
    await writeFile(join(folder, 'shop.json'), JSON.stringify(postman))
    await writeFile(join(folder, 'env.json'), JSON.stringify({ name: 'CI', values: [{ key: 'base', value: echo.url }] }))
    await writeFile(join(folder, 'rows.csv'), 'user\nlan\nminh\n')
    const good = await run(['shop.json', '-e', 'env.json', '-d', 'rows.csv', '--junit', 'report.xml'], folder)
    assert.equal(good.code, 0, good.output)
    assert.match(good.output, /4 requests, 0 failed\. 4 checks/)
    assert.equal((await readFile(join(folder, 'report.xml'), 'utf8')).match(/<testcase/g)!.length, 4)
    const failing = structuredClone(postman)
    failing.event[0].script.exec = ["pm.test('shared', () => pm.response.to.have.status(500))"]
    await writeFile(join(folder, 'bad.json'), JSON.stringify(failing))
    const bad = await run(['bad.json', '--var', `base=${echo.url}`, '--bail'], folder, { N52_VAR_user: 'lan' })
    assert.deepEqual([bad.code, /1 requests, 1 failed/.test(bad.output)], [1, true], bad.output)
    assert.equal((await run(['bad.json', '--var', 'base=http://127.0.0.1:1', '--var', 'user=x'], folder)).code, 1)
    assert.equal((await run(['missing.json'], folder)).code, 2)
  } finally { echo.close(); await rm(folder, { recursive: true }) }
})

// ---- With PostgreSQL

const connectionString = process.env.N52_TEST_DATABASE_URL
const options = { skip: !connectionString }
let pool: pg.Pool
let api: { url: string; close: () => void }
let echo: Awaited<ReturnType<typeof startEcho>>
before(async () => {
  if (!connectionString) return
  if (!new URL(connectionString).pathname.endsWith('/n52_check')) throw new Error('Use a disposable n52_check database')
  pool = new pg.Pool({ connectionString })
  const server = createServer(createApp(pool)).listen(0, '127.0.0.1')
  await once(server, 'listening')
  api = { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => { server.close(); server.closeAllConnections() } }
  echo = await startEcho()
})
after(async () => {
  if (!connectionString) return
  api.close()
  echo.close()
  await pool.end()
})
async function account(role: Role) {
  const password = 'correct horse battery'
  const email = `${crypto.randomUUID()}@example.test`
  await createUser(pool, null, { email, display_name: role, role, password })
  const call = (method: string, path: string, body?: unknown, cookie = '') => fetch(`${api.url}/api${path}`, { method,
    headers: { 'Content-Type': 'application/json', Origin: api.url, Cookie: cookie }, body: body === undefined ? undefined : JSON.stringify(body) })
  const cookie = (await call('POST', '/auth/login', { email, password })).headers.get('Set-Cookie')!.split(';')[0]
  return async (method: string, path: string, body?: unknown) => { const response = await call(method, `/client${path}`, body, cookie); return { status: response.status, body: await response.json() as any } }
}
const input = (wanted: ApiRequest, change = {}) => ({ request: wanted, variables: {}, environment_id: null, cookies: [], ...change })

test('collections are shared, ordered and protected against overwriting each other', options, async () => {
  const [viewer, analyst] = [await account('VIEWER'), await account('ANALYST')]
  const { collection } = readPostmanCollection(postman)
  assert.equal((await viewer('POST', '/collections', collection)).status, 403)
  const added = await analyst('POST', '/collections', { ...collection, definition: { ...collection.definition, auth: { type: 'bearer', token: 'literal-secret-9' } } } satisfies NewCollection)
  assert.equal(added.status, 201)
  const { id, items } = added.body
  assert.deepEqual(items.map((item: any) => item.name).sort(), ['One', 'Orders', 'Sign in'])
  const named = (name: string) => items.find((item: any) => item.name === name)
  assert.equal((await viewer('GET', `/collections/${id}`)).status, 200)

  const change = { name: 'Sign in 2', definition: { ...named('Sign in').definition, auth: { type: 'bearer', token: 'literal-secret-9' } }, revision: 1 }
  assert.deepEqual((await analyst('PUT', `/items/${named('Sign in').id}`, change)).body.definition.auth, { type: 'bearer', token: '' })
  assert.equal((await analyst('PUT', `/items/${named('Sign in').id}`, change)).status, 409)
  assert.equal((await analyst('PUT', `/items/${named('Orders').id}`, { ...change, name: 'x' })).status, 400, 'a folder is not a request')

  const folder = (await analyst('POST', `/collections/${id}/items`, { parent_id: named('Orders').id, item: { kind: 'folder', name: 'Inner', definition: blankShared(), items: [] } })).body.id
  assert.equal((await analyst('POST', `/items/${named('Orders').id}/move`, { parent_id: folder, before_id: null })).status, 400, 'no folder inside itself')
  assert.equal((await analyst('POST', `/items/${named('Sign in').id}/move`, { parent_id: named('Orders').id, before_id: named('One').id })).status, 200)
  const tree = (await analyst('GET', `/collections/${id}`)).body.items
  assert.deepEqual(tree.filter((item: any) => item.parent_id === named('Orders').id).map((item: any) => item.name), ['Sign in 2', 'One', 'Inner'])
  assert.equal((await analyst('DELETE', `/items/${named('Orders').id}`, {})).status, 200)
  assert.equal((await analyst('GET', `/collections/${id}`)).body.items.length, 0)
  assert.equal((await analyst('DELETE', `/collections/${id}`, {})).status, 200)
  assert.equal((await analyst('GET', `/collections/${id}`)).status, 404)
})

test('a backup puts collections back as they were, without secret values', options, async () => {
  const analyst = await account('ANALYST')
  const token = `{{token}}`
  const leaf = (name: string) => ({ kind: 'request' as const, name, definition: request({ url: `{{base}}/${name}`, headers: [pair('X-Trace', token)] }) })
  const original = (await analyst('POST', '/collections', { name: 'Backed up', variables: [{ name: 'key', value: 'kept-out-1', secret: true }, { name: 'base', value: 'http://x', secret: false }],
    items: [{ kind: 'folder', name: 'Outer', definition: blankShared(), items: [{ kind: 'folder', name: 'Inner', definition: blankShared(), items: [leaf('deep')] }, leaf('second')] }, leaf('first')] })).body
  const environment = (await analyst('POST', '/environments', { name: 'Staging', variables: [{ name: 'token', value: '', secret: true }], secrets: { token: 'kept-out-2' } })).body

  const file = JSON.stringify(makeBackup([original], [environment]))
  assert.doesNotMatch(file, /kept-out/)
  const backup = backupSchema.parse(JSON.parse(file))
  assert.ok(isBackup(JSON.parse(file)) && !isBackup(postman))
  assert.equal(backupSchema.safeParse({ ...backup, collections: [{ name: 'x', items: [{ kind: 'request' }] }] }).success, false)

  await analyst('DELETE', `/collections/${original.id}`, {})
  const restored = (await analyst('POST', '/collections', backup.collections[0])).body
  assert.deepEqual(itemsOf(restored, null), itemsOf(original, null), 'same folders, requests and order')
  assert.ok(alreadyThere(backup.collections[0], restored), 'an unchanged collection is not restored twice')
  assert.ok(!alreadyThere(backup.collections[0], { ...restored, items: restored.items.slice(1) }))
  await analyst('DELETE', `/collections/${restored.id}`, {})
  await analyst('DELETE', `/environments/${environment.id}`, {})
})

test('saved requests are found with their folders, and a newer version says who saved it', options, async () => {
  const [viewer, analyst] = [await account('VIEWER'), await account('ANALYST')]
  const added = (await analyst('POST', '/collections', { name: 'Shop', items: [{ kind: 'folder', name: 'Orders', definition: blankShared(), items: [
    { kind: 'folder', name: 'Paid', definition: blankShared(), items: [{ kind: 'request', name: 'List paid', definition: request({ url: '{{base}}/paid' }) }] }] }] })).body
  const found = (await viewer('GET', '/requests')).body.find((entry: any) => entry.collection_id === added.id)
  assert.deepEqual([found.name, found.method, found.url, found.path], ['List paid', 'GET', '{{base}}/paid', 'Shop / Orders / Paid'])

  assert.equal(added.items.find((item: any) => item.id === found.id).changed_by, null)
  await analyst('PUT', `/items/${found.id}`, { name: 'List paid', definition: request({ url: '{{base}}/paid?new' }), revision: 1 })
  const newer = (await viewer('GET', `/collections/${added.id}`)).body.items.find((item: any) => item.id === found.id)
  assert.deepEqual([newer.changed_by, newer.revision, Number.isNaN(Date.parse(newer.changed_at))], ['ANALYST', 2, false])
  await analyst('DELETE', `/collections/${added.id}`, {})
})

test('drafts from another window are taken over without undoing typed credentials', () => {
  const tab = (key: string, url: string, token = ''): Tab => ({ key, name: '', draft: request({ url, auth: { type: 'bearer', token } }), item: null, collection: null, revision: 0, saved: null })
  const mine = [tab('a', 'one', 'typed-secret'), tab('b', 'two')]
  const written = readDrafts(writeDrafts(mine, []))!.tabs
  assert.doesNotMatch(writeDrafts(mine, mine), /typed-secret/)
  assert.equal(follow(mine, written), mine, 'nothing differs, so nothing changes')
  const next = follow(mine, [written[0], { ...written[1], draft: { ...written[1].draft, url: 'edited' } }, tab('c', 'new')])
  assert.equal(next[0], mine[0])
  assert.deepEqual(next.map(entry => entry.draft.url), ['one', 'edited', 'new'])
  assert.deepEqual(follow(mine, [written[1]]).map(entry => entry.key), ['b'])
  assert.equal(readDrafts('not json'), null)
})

test('secrets are used for their owner only and never come back', options, async () => {
  const [viewer, lan, minh] = [await account('VIEWER'), await account('ANALYST'), await account('ANALYST')]
  const environment = { name: 'Test', variables: [{ name: 'base', value: echo.url, secret: false }, { name: 'token', value: 'typed-here-1', secret: true }], secrets: { token: 'hidden-value-1' } }
  const saved = await lan('POST', '/environments', environment)
  assert.equal(saved.status, 201)
  const { id } = saved.body
  assert.doesNotMatch(JSON.stringify(saved.body), /hidden-value-1|typed-here-1/)
  assert.deepEqual([saved.body.filled, (await minh('GET', '/environments')).body.find((item: any) => item.id === id).filled], [['token'], []])

  const wanted = request({ url: '{{base}}/echo', auth: { type: 'bearer', token: '{{token}}' } })
  const sending = input(wanted, { variables: { base: echo.url }, environment_id: id, remember: true, name: 'mine' })
  assert.equal((await viewer('POST', '/send', sending)).status, 403)
  const mine = (await lan('POST', '/send', sending)).body
  assert.equal(JSON.parse(mine.response.body).headers.authorization, 'Bearer hidden-value-1')
  assert.doesNotMatch(JSON.stringify(mine.response.sent), /hidden-value-1/)
  assert.deepEqual((await minh('POST', '/send', sending)).body.missing, ['token'])
  assert.deepEqual([(await lan('GET', '/history')).body.length, (await minh('GET', '/history')).body[0].status], [1, null])

  for (const { name } of (await pool.query<{ name: string }>("SELECT tablename AS name FROM pg_tables WHERE schemaname='public' AND tablename LIKE 'client_%' OR tablename='audit_logs'")).rows) {
    assert.doesNotMatch((await pool.query(`SELECT coalesce(string_agg(x::text,' '),'') AS text FROM ${name} x`)).rows[0].text, /hidden-value-1|typed-here-1|literal-secret/, name)
  }
  const second = await lan('PUT', `/environments/${id}`, { ...environment, variables: environment.variables.slice(0, 1), secrets: {}, revision: 1 })
  assert.deepEqual([second.status, second.body.filled], [200, []])
  assert.equal((await lan('PUT', `/environments/${id}`, { ...environment, revision: 1 })).status, 409)
  assert.equal((await lan('DELETE', `/environments/${id}`, {})).status, 200)
})

test('only permitted servers are called, and problems are explained', options, async () => {
  const analyst = await account('ANALYST')
  const problem = async (url: string, change: Partial<ApiRequest> = {}) => (await analyst('POST', '/send', input(request({ url, ...change })))).body.problem
  assert.match(await problem('http://169.254.169.254/latest'), /reserved/)
  assert.match(await problem('https://8.8.8.8/'), /on the Internet/)
  assert.match(await problem(`${echo.url}/redirect?to=http://169.254.169.254/`), /reserved/)
  assert.match(await problem('http://127.0.0.1:1/'), /Nothing answers/)
  assert.match(await problem('ftp://127.0.0.1/'), /Only http/)
  assert.match(await problem(''), /complete address/)
})

test('OAuth 2.0 tokens are fetched, reused and kept on the server', options, async () => {
  const analyst = await account('ANALYST')
  const auth = { type: 'oauth2' as const, grant: 'client_credentials' as const, token_url: `${echo.url}/token`, authorize_url: `${echo.url}/authorize`, client_id: 'app', client_secret: '{{cs}}', scope: 'read', username: '', password: '', client_auth: 'header' as const }
  const sending = (change = {}, secret = 'client-secret-1') => input(request({ url: `${echo.url}/echo`, auth: { ...auth, ...change } }), { variables: { cs: secret } })
  const [first, second] = [(await analyst('POST', '/send', sending())).body, (await analyst('POST', '/send', sending())).body]
  assert.match(JSON.parse(first.response.body).headers.authorization, /^Bearer granted-token-/)
  assert.equal(JSON.parse(second.response.body).headers.authorization, JSON.parse(first.response.body).headers.authorization)
  assert.match((await analyst('POST', '/send', sending({}, 'wrong'))).body.problem, /HTTP 401, invalid_client/)

  const code = { grant: 'authorization_code' as const, client_secret: '' }
  assert.match((await analyst('POST', '/send', sending(code))).body.problem, /Sign in/)
  const { url } = (await analyst('POST', '/oauth/start', { auth: { ...auth, ...code }, variables: {}, environment_id: null })).body
  const address = new URL(url)
  assert.deepEqual([address.searchParams.get('redirect_uri'), address.searchParams.get('code_challenge_method')], [`${api.url}/oauth-callback.html`, 'S256'])
  const state = address.searchParams.get('state')
  assert.match((await (await account('ANALYST'))('POST', '/oauth/finish', { state, code: 'good' })).body.problem, /no longer valid/, 'a sign-in belongs to one person')
  const again = new URL((await analyst('POST', '/oauth/start', { auth: { ...auth, ...code }, variables: {}, environment_id: null })).body.url).searchParams.get('state')
  assert.deepEqual((await analyst('POST', '/oauth/finish', { state: again, code: 'good' })).body, { ok: true })
  assert.match(JSON.parse((await analyst('POST', '/send', sending(code))).body.response.body).headers.authorization, /granted-token/)
})
