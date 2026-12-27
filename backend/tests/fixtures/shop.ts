// A small API that is not part of the lab. Some routes are wrong on purpose, others only
// look wrong when a scanner trusts the status code. "node backend/tests/fixtures/shop.ts 8090"
// starts it for a try-out in the Portal; every request is a harmless in-memory answer.
import { once } from 'node:events'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { fileURLToPath } from 'node:url'

type Person = { id: number; name: string; role: string }
const people: Record<string, Person & { password: string }> = {
  lan: { id: 1, name: 'Lan', role: 'user', password: 'lan-password' },
  minh: { id: 2, name: 'Minh', role: 'user', password: 'minh-password' },
  root: { id: 9, name: 'Root', role: 'admin', password: 'root-password' },
}
const tokens = new Map(Object.values(people).map(person => [`token-of-${person.name.toLowerCase()}-0123456789`, person]))
const owned = (kind: string) => [1, 2].map(user => ({ id: `${kind}-${user}01`, owner: user, total: user * 1000, address: `${user} Nguyen Hue`, created_at: new Date().toISOString() }))

const secured = { security: [{ bearer: [] }] }
const get = { get: secured }
const one = (name: string) => ({ parameters: [{ name, in: 'path', required: true, schema: { type: 'string' } }], get: secured })
export const shopDescription = {
  openapi: '3.0.3', info: { title: 'Shop', version: '1' }, servers: [{ url: 'https://shop.invalid/v1' }],
  paths: {
    '/login': { post: { requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { username: { type: 'string' }, password: { type: 'string' } } } } } } } },
    '/me': get, '/orders': { get: secured, post: secured }, '/orders/{order_id}': one('order_id'),
    '/invoices': get, '/invoices/{id}': one('id'), '/notes': get, '/notes/{id}': one('id'), '/carts': get, '/carts/{id}': one('id'),
    '/users/{user_id}': one('user_id'), '/products': get, '/products/{id}': one('id'), '/coupons/{code}': one('code'),
    '/admin/stats': get, '/admin/audit': get, '/exports': get,
  },
}

export async function startShop(port = 0) {
  const calls: string[] = []
  const server = createServer((req, res) => {
    const url = new URL(req.url!, 'http://shop.invalid')
    calls.push(`${req.method} ${url.pathname}`)
    const send = (status: number, body: unknown) => { res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify(body)) }
    if (req.method === 'POST' && url.pathname === '/v1/login') {
      let text = ''
      req.on('data', part => { text += part }).on('end', () => {
        const { username, password } = JSON.parse(text)
        const person = people[username]
        if (person?.password !== password) return send(200, { error: 'wrong password' })
        send(200, { data: { access_token: `token-of-${username}-0123456789` } })
      })
      return
    }
    if (req.method !== 'GET') return send(500, { error: 'only reading is expected' })
    const [, , kind, id] = url.pathname.split('/')
    if (kind === 'exports') return send(200, [{ id: 7, customer: 'Lan', phone: 'hidden' }]) // Forgot to ask who is calling.
    const person = tokens.get((req.headers.authorization ?? '').replace('Bearer ', ''))
    if (!person) return send(401, { error: 'sign in first' })
    switch (kind) {
      case 'me': return send(200, { user: { id: person.id, name: person.name } })
      case 'users': return Number(id) === person.id ? send(200, { id: person.id, name: person.name, password_hash: '$2b$10$abcdef' }) : send(404, { error: 'not found' })
      case 'products': return send(200, id ? { id, name: `Product ${id}` } : [{ id: 'p-1', name: 'Tea' }, { id: 'p-2', name: 'Rice' }])
      case 'admin': return id === 'audit' && person.role !== 'admin' ? send(200, { data: [], message: 'administrators only' })
        : send(200, id === 'audit' ? { data: [{ id: 5, action: 'login' }], message: '' } : { revenue: 125000, customers: 2 }) // stats: no role check.
      case 'orders': case 'invoices': case 'notes': case 'carts': {
        const all = owned(kind)
        const mine = all.filter(item => item.owner === person.id)
        if (!id) return send(200, { data: mine })
        const item = all.find(entry => entry.id === id)
        if (!item) return send(404, { error: 'not found' })
        if (kind === 'orders') return send(200, item) // No ownership check.
        if (item.owner === person.id) return send(200, item)
        return kind === 'invoices' ? send(403, { error: 'forbidden' }) : kind === 'notes' ? send(200, { error: 'this note is not yours' }) : send(200, mine[0])
      }
      default: return send(404, { error: 'not found' })
    }
  }).listen(port, '127.0.0.1')
  await once(server, 'listening')
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, calls, close: () => { server.close(); server.closeAllConnections() } }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--description') console.log(JSON.stringify(shopDescription, null, 2))
  else console.log(`Shop API: ${(await startShop(Number(process.argv[2] ?? 8090))).url}`)
}
