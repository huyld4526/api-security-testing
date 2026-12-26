import { once } from 'node:events'
import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http'
import type { AddressInfo } from 'node:net'
import { RunError, type Evidence, type SuiteRunner } from './run.ts'

type Route = { method: string; path: string }
type Options = {
  target: URL
  routes: Route[]
  maxRequests: number
  // Asked before every request, so revoking the scope or cancelling the run stops traffic at once.
  allowed: () => Promise<boolean>
}

export function labAddress(base: string) {
  const url = URL.parse(base)
  if (!url || url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) return null
  return url.pathname === '/' && !url.search && !url.username && !url.password ? url : null
}

export function routeMatcher(routes: Route[]) {
  const patterns = routes.map(({ method, path }) => ({ method, segments: path.split('/') }))
  return (method: string, path: string) => {
    if (!/^(?:\/[A-Za-z0-9._~-]*)+$/.test(path)) return false
    const segments = path.split('/')
    if (segments.some(part => part === '.' || part === '..')) return false
    return patterns.some(route => route.method === method && route.segments.length === segments.length &&
      route.segments.every((part, i) => part.startsWith('{') ? segments[i] !== '' : part === segments[i]))
  }
}

// Sits between the test tool and the target. A refused request gets no response at all:
// an HTTP error from here could be mistaken for the target denying access.
export async function openGateway({ target, routes, maxRequests, allowed }: Options) {
  const inScope = routeMatcher(routes)
  const stats = { answered: 0, limited: false }
  let sent = 0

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

export type Tool = (input: { version: string; url: string; tests: readonly { name: string }[]; signal: AbortSignal }) => Promise<Evidence>

// For tools that test the running lab: they only learn the gateway's address.
export const throughGateway = (tool: Tool): SuiteRunner => async ({ run, tests, allowed, signal }) =>
  withGateway(run, allowed, url => tool({ version: run.version_label, url, tests, signal }))

// Gives the work the only address it may send to, limited to what the scope approves.
export async function withGateway<T>(run: { base_url: string; routes: Route[]; max_requests: number }, allowed: () => Promise<boolean>,
  work: (url: string) => Promise<T>) {
  const target = labAddress(run.base_url)
  if (!target) throw new RunError('The runner only tests lab targets on this machine (http://127.0.0.1).')
  const gateway = await openGateway({ target, routes: run.routes, maxRequests: run.max_requests, allowed })
  let outcome
  try { outcome = await work(gateway.url) }
  finally { await gateway.close() }
  if (gateway.stats.limited) throw new RunError('The run reached the request limit of its scope.')
  if (!gateway.stats.answered && await allowed()) throw new RunError('The target did not answer. Start the lab with "npm run lab:up".')
  return outcome
}
