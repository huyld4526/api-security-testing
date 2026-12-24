import { once } from 'node:events'
import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'

type Options = {
  target: URL
  routes: { method: string; path: string }[]
  maxRequests: number
  // Asked before every request, so revoking the scope or cancelling the run stops traffic at once.
  allowed: () => Promise<boolean>
}

export function labAddress(base: string) {
  const url = URL.parse(base)
  if (!url || url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return null
  return url.pathname === '/' && !url.search && !url.username && !url.password ? url : null
}

// Sits between the test tool and the target. A refused request gets no response at all:
// an HTTP error from here could be mistaken for the target denying access.
export async function openGateway({ target, routes, maxRequests, allowed }: Options) {
  const patterns = routes.map(({ method, path }) => ({ method, segments: path.split('/') }))
  const stats = { answered: 0, limited: false }
  let sent = 0

  function inScope(method: string, path: string) {
    if (!/^(?:\/[A-Za-z0-9._~-]*)+$/.test(path)) return false
    const segments = path.split('/')
    if (segments.some(part => part === '.' || part === '..')) return false
    return patterns.some(route => route.method === method && route.segments.length === segments.length &&
      route.segments.every((part, i) => part.startsWith('{') ? segments[i] !== '' : part === segments[i]))
  }

  async function forward(req: IncomingMessage, res: ServerResponse) {
    if (!inScope(req.method!, req.url!)) { req.socket.destroy(); return }
    if (sent >= maxRequests) { stats.limited = true; req.socket.destroy(); return }
    sent++
    if (!await allowed()) { req.socket.destroy(); return }
    const upstream = request({ hostname: target.hostname.replace(/^\[|\]$/g, ''), port: target.port || 80, method: req.method,
      path: req.url, headers: { ...req.headers, host: target.host, connection: 'close' }, agent: false, timeout: 10_000 }, answer => {
      stats.answered++
      res.writeHead(answer.statusCode!, { ...answer.headers, connection: 'close' })
      answer.on('error', () => res.destroy())
      answer.pipe(res)
    })
    upstream.on('timeout', () => upstream.destroy(new Error('timeout')))
    upstream.on('error', () => { req.socket.destroy() })
    req.pipe(upstream)
  }

  const server = createServer((req, res) => { forward(req, res).catch(() => req.socket.destroy()) })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    stats,
    close: async () => { const closed = once(server, 'close'); server.close(); server.closeAllConnections(); await closed },
  }
}
