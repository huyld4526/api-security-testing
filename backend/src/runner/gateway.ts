import { once } from 'node:events'
import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from 'node:http'
import { request as httpsRequest } from 'node:https'
import type { AddressInfo, LookupFunction } from 'node:net'
import type { Target } from '../targets/address.ts'
import { RunError, type Evidence, type SuiteRunner } from './run.ts'

type Route = { method: string; path: string }
type Options = {
  target: URL
  // The address the name stood for when the run began. Without it the name is looked up.
  pin?: Target['pin']
  // The lab's tools never send a query; only requests built by the Portal may.
  query?: boolean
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
    if (!/^(?:\/[A-Za-z0-9._~@-]*)+$/.test(path)) return false
    const segments = path.split('/')
    if (segments.some(part => part === '.' || part === '..')) return false
    return patterns.some(route => route.method === method && route.segments.length === segments.length &&
      route.segments.every((part, i) => part.startsWith('{') ? segments[i] !== '' : part === segments[i]))
  }
}

// Sits between the test tool and the target. A refused request gets no response at all:
// an HTTP error from here could be mistaken for the target denying access.
export async function openGateway({ target, pin, query, routes, maxRequests, allowed }: Options) {
  const inScope = routeMatcher(routes)
  const stats = { answered: 0, limited: false, problem: '' }
  const secure = target.protocol === 'https:'
  const send = secure ? httpsRequest : httpRequest
  // "https://host/v1" together with a description that already says "/v1/users" means one "/v1".
  const prefix = target.pathname.replace(/\/+$/, '')
  const full = (path: string) => prefix && path !== prefix && !path.startsWith(`${prefix}/`) ? prefix + path : path
  const lookup: LookupFunction | undefined = pin && ((_host, options, done) => { if (options.all) done(null, [pin]); else done(null, pin.address, pin.family) })
  let sent = 0

  async function forward(req: IncomingMessage, res: ServerResponse) {
    const [path, search] = query && /^[^?]*(?:\?[A-Za-z0-9._~%=&+-]*)?$/.test(req.url!) ? req.url!.split('?') : [req.url!]
    if (!inScope(req.method!, path)) { req.socket.destroy(); return }
    if (sent >= maxRequests) { stats.limited = true; req.socket.destroy(); return }
    sent++
    if (!await allowed()) { req.socket.destroy(); return }
    const upstream = send({ hostname: target.hostname.replace(/^\[|\]$/g, ''), port: target.port || (secure ? 443 : 80), method: req.method, lookup,
      path: full(path) + (search === undefined ? '' : `?${search}`), headers: { ...req.headers, host: target.host, connection: 'close' }, agent: false, timeout: 10_000 }, answer => {
      stats.answered++
      res.writeHead(answer.statusCode!, { ...answer.headers, connection: 'close' })
      answer.on('error', () => res.destroy())
      answer.pipe(res)
    })
    upstream.on('timeout', () => upstream.destroy(new Error('timeout')))
    upstream.on('error', (error: NodeJS.ErrnoException) => { stats.problem ||= error.code ?? ''; req.socket.destroy() })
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
  work: (url: string) => Promise<T>, own?: Target) {
  const target = own?.url ?? labAddress(run.base_url)
  if (!target) throw new RunError('The runner only tests lab targets on this machine (http://127.0.0.1).')
  const gateway = await openGateway({ target, pin: own?.pin, query: Boolean(own), routes: run.routes, maxRequests: run.max_requests, allowed })
  let outcome
  try { outcome = await work(gateway.url) }
  finally { await gateway.close() }
  if (gateway.stats.limited) throw new RunError('The run reached the request limit of its scope.')
  if (!gateway.stats.answered && await allowed()) {
    if (!own) throw new RunError('The target did not answer. Start the lab with "npm run lab:up".')
    throw new RunError(/CERT|SELF_SIGNED|UNABLE_TO|ALTNAME/.test(gateway.stats.problem) ? 'The certificate of the API is not trusted. Add its authority with NODE_EXTRA_CA_CERTS in .env.'
      : 'The API did not answer. Check its address and that it is running.')
  }
  return outcome
}
