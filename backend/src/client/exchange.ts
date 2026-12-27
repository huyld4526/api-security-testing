import { request as httpRequest, type IncomingMessage } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { once } from 'node:events'
import type { LookupFunction } from 'node:net'
import { createBrotliDecompress, createGunzip, createInflate } from 'node:zlib'
import type { ApiResponse, Cookie } from '../../../shared/client/model.ts'
import { maskedRequest, RequestProblem, type Wire } from '../../../shared/client/wire.ts'
import type { Target } from '../targets/address.ts'

const maxBody = 5 * 1024 * 1024
// Decides whether an address may be called and what it stands for. Asked again for every redirect.
export type Resolve = (url: URL) => Promise<Pick<Target, 'pin'> | null>

// ---- Cookies

const defaultPath = (path: string) => path.lastIndexOf('/') > 0 ? path.slice(0, path.lastIndexOf('/')) : '/'
export function storeCookies(jar: Cookie[], url: URL, lines: string[]): Cookie[] {
  let all = jar
  for (const line of lines) {
    const [first, ...rest] = line.split(';')
    const sign = first.indexOf('=')
    if (sign < 1) continue
    const options = new Map(rest.map(item => { const at = item.indexOf('='); return at < 0 ? [item.trim().toLowerCase(), ''] : [item.slice(0, at).trim().toLowerCase(), item.slice(at + 1).trim()] }))
    const wanted = (options.get('domain') ?? '').replace(/^\./, '').toLowerCase()
    // A server may only set cookies for itself and its own parent domains.
    if (wanted && wanted !== url.hostname && !(url.hostname.endsWith(`.${wanted}`) && wanted.includes('.'))) continue
    const age = options.has('max-age') ? Date.now() + Number(options.get('max-age')) * 1000 : Date.parse(options.get('expires') ?? '')
    const path = options.get('path')
    const cookie: Cookie = { name: first.slice(0, sign).trim(), value: first.slice(sign + 1).trim(), domain: wanted || url.hostname, host_only: !wanted,
      path: path?.startsWith('/') ? path : defaultPath(url.pathname), secure: options.has('secure'), expires: Number.isFinite(age) ? age : null }
    all = all.filter(item => item.name !== cookie.name || item.domain !== cookie.domain || item.path !== cookie.path)
    if (cookie.expires === null || cookie.expires > Date.now()) all = [...all, cookie].slice(-500)
  }
  return all
}
export const cookiesFor = (jar: Cookie[], url: URL) => jar.filter(item => (item.host_only ? item.domain === url.hostname : url.hostname === item.domain || url.hostname.endsWith(`.${item.domain}`)) &&
  (url.pathname === item.path || url.pathname.startsWith(item.path.endsWith('/') ? item.path : `${item.path}/`)) &&
  (!item.secure || url.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(url.hostname)) && (item.expires === null || item.expires > Date.now()))
  .map(item => `${item.name}=${item.value}`).join('; ')

// ---- Sending

async function readBody(answer: IncomingMessage) {
  const kind = String(answer.headers['content-encoding'] ?? '').toLowerCase()
  const decoder = /gzip/.test(kind) ? createGunzip() : kind === 'br' ? createBrotliDecompress() : kind === 'deflate' ? createInflate() : null
  if (decoder) answer.on('error', error => decoder.destroy(error))
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of decoder ? answer.pipe(decoder) : answer) {
    chunks.push(chunk as Buffer)
    size += (chunk as Buffer).length
    // Enough to look at. Also ends a small file that unpacks into a huge one.
    if (size > maxBody) { answer.destroy(); return { bytes: Buffer.concat(chunks).subarray(0, maxBody), truncated: true } }
  }
  return { bytes: Buffer.concat(chunks), truncated: false }
}
function isText(type: string, bytes: Buffer) {
  if (/^(?:image\/(?!svg)|audio|video|font)|application\/(?:pdf|zip|gzip|octet-stream|vnd\.(?!api|.*(?:json|xml)))/i.test(type)) return false
  return !bytes.subarray(0, 8000).includes(0)
}

async function roundTrip(url: URL, method: string, headers: [string, string][], body: Uint8Array | null, resolve: Resolve, signal: AbortSignal) {
  if (!['http:', 'https:'].includes(url.protocol)) throw new RequestProblem('Only http:// and https:// addresses can be called.')
  const pin = (await resolve(url))?.pin
  const lookup: LookupFunction | undefined = pin && ((_host, options, done) => { if (options.all) done(null, [pin]); else done(null, pin.address, pin.family) })
  const grouped: Record<string, string[]> = {}
  for (const [key, value] of headers) (grouped[key] ??= []).push(value)
  const request = (url.protocol === 'https:' ? httpsRequest : httpRequest)({ hostname: url.hostname.replace(/^\[|\]$/g, ''), port: url.port || undefined, path: url.pathname + url.search, method,
    headers: grouped, agent: false, signal, ...lookup && { lookup } })
  request.end(body ?? undefined)
  const [answer] = await once(request, 'response') as [IncomingMessage]
  return answer
}

const messages: [RegExp, string][] = [
  [/ECONNREFUSED/, 'Nothing answers at this address. Is the API running, and is the port right?'],
  [/ENOTFOUND|EAI_AGAIN/, 'The name of the server was not found.'],
  [/CERT|SELF_SIGNED|UNABLE_TO|ALTNAME/, 'The certificate of the API is not trusted. Add its authority with NODE_EXTRA_CA_CERTS in .env.'],
  [/EPROTO|SSL/, 'The server does not speak HTTPS on this port. Try http://.'],
  [/ECONNRESET|ECONNABORTED|EPIPE|HPE_/, 'The server closed the connection without a valid answer.'],
]
export function problemOf(error: unknown): string | null {
  if (error instanceof RequestProblem) return error.message
  if (!(error instanceof Error)) return null
  if (error.name === 'TimeoutError' || (error.cause instanceof Error && error.cause.name === 'TimeoutError')) return 'The API did not answer in time.'
  if (error.name === 'AbortError') return 'The request was stopped.'
  const errors = error instanceof AggregateError ? error.errors : [error]
  const code = errors.map(item => (item as NodeJS.ErrnoException).code ?? '').join(' ')
  return code.trim() ? messages.find(([pattern]) => pattern.test(code))?.[1] ?? `The request failed (${code.trim().split(' ')[0]}).` : null
}

export async function exchange(wire: Wire, options: { redirects: boolean; cookies: Cookie[]; resolve: Resolve; secrets?: string[]; signal: AbortSignal; timeout?: number }): Promise<{ response: ApiResponse; cookies: Cookie[] }> {
  const first = URL.parse(wire.url)
  if (!first?.hostname) throw new RequestProblem('This is not a complete address.')
  let url: URL = first
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(options.timeout ?? 60_000)])
  let { method, body } = wire
  let headers = [...wire.headers]
  if (url.username) { headers.push(['Authorization', `Basic ${Buffer.from(`${decodeURIComponent(url.username)}:${decodeURIComponent(url.password)}`).toString('base64')}`]); url.username = url.password = '' }
  let cookies = options.cookies
  let sent = wire.headers
  const started = performance.now()
  for (let hop = 0; ; hop++) {
    const mine = headers.filter(([key]) => key.toLowerCase() === 'cookie').map(([, value]) => value)
    const stored = cookiesFor(cookies, url)
    const has = (name: string) => headers.some(([key]) => key.toLowerCase() === name)
    const line: [string, string][] = [...headers.filter(([key]) => !/^(?:cookie|content-length|connection|transfer-encoding)$/i.test(key)),
      ...stored || mine.length ? [['Cookie', [...mine, stored].filter(Boolean).join('; ')] as [string, string]] : [],
      ...has('accept') ? [] : [['Accept', '*/*'] as [string, string]], ...has('user-agent') ? [] : [['User-Agent', 'N52-Portal'] as [string, string]],
      ...has('accept-encoding') ? [] : [['Accept-Encoding', 'gzip, deflate, br'] as [string, string]],
      ...body || !['GET', 'HEAD', 'OPTIONS'].includes(method) ? [['Content-Length', String(body?.length ?? 0)] as [string, string]] : []]
    if (!hop) sent = line
    const answer = await roundTrip(url, method, line, body, options.resolve, signal)
    const status = answer.statusCode!
    cookies = storeCookies(cookies, url, answer.headers['set-cookie'] ?? [])
    const next: URL | null = options.redirects && [301, 302, 303, 307, 308].includes(status) && answer.headers.location ? URL.parse(answer.headers.location, url.href) : null
    if (next) {
      answer.destroy()
      if (hop >= 10) throw new RequestProblem('The API redirected more than 10 times.')
      if (status === 303 || (status <= 302 && method === 'POST')) { method = method === 'HEAD' ? 'HEAD' : 'GET'; body = null; headers = headers.filter(([key]) => !/^content-/i.test(key)) }
      // Credentials belong to the server they were written for.
      if (next.origin !== url.origin) headers = headers.filter(([key]) => !/^(?:authorization|cookie|proxy-authorization|x-api-key|api-key|x-auth-token|x-access-token|host)$/i.test(key))
      url = next
      continue
    }
    const { bytes, truncated } = await readBody(answer)
    const list: [string, string][] = []
    for (let at = 0; at < answer.rawHeaders.length; at += 2) list.push([answer.rawHeaders[at], answer.rawHeaders[at + 1]])
    const text = isText(String(answer.headers['content-type'] ?? ''), bytes)
    return { cookies, response: { status, reason: answer.statusMessage ?? '', headers: list, body: text ? bytes.toString('utf8') : bytes.toString('base64'), binary: !text,
      time: Math.round(performance.now() - started), size: bytes.length, truncated, url: url.href, redirects: hop, sent: maskedRequest({ ...wire, headers: sent }, options.secrets ?? []) } }
  }
}
