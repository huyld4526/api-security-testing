import type { ApiRequest, RequestAuth, SentRequest } from './model.ts'

export type Lookup = (name: string) => string | undefined
export type Wire = { method: string; url: string; headers: [string, string][]; body: Uint8Array | null; missing: string[]; preview: string }

const random = (max: number) => Math.floor(Math.random() * max)
const generated: Record<string, () => string> = {
  $guid: () => crypto.randomUUID(), $randomUUID: () => crypto.randomUUID(), $timestamp: () => String(Math.floor(Date.now() / 1000)),
  $isoTimestamp: () => new Date().toISOString(), $randomInt: () => String(random(1001)), $randomBoolean: () => String(random(2) === 1),
  $randomEmail: () => `user${random(1e9)}@example.test`, $randomFirstName: () => ['An', 'Bình', 'Chi', 'Dũng', 'Hà', 'Lan', 'Minh', 'Nga'][random(8)],
  $randomAlphaNumeric: () => random(36).toString(36), $randomPhoneNumber: () => `09${String(random(1e8)).padStart(8, '0')}`,
}

// Replaces {{name}}. A value may use other variables; unknown names stay visible and are reported.
export function fill(text: string, lookup: Lookup, missing: Set<string>, depth = 0): string {
  return text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (whole, name: string) => {
    const value = lookup(name) ?? generated[name]?.()
    if (value === undefined) { missing.add(name); return whole }
    return depth < 10 && value.includes('{{') ? fill(value, lookup, missing, depth + 1) : value
  })
}

const encodeBase64 = (text: string) => btoa(String.fromCharCode(...new TextEncoder().encode(text)))
export const decodeBase64 = (data: string) => Uint8Array.from(atob(data), char => char.charCodeAt(0))
const has = (headers: [string, string][], name: string) => headers.some(([key]) => key.toLowerCase() === name)

// Turns a saved request into what goes over the wire. `token` comes from the OAuth 2.0 server.
export function buildWire(request: ApiRequest, auth: RequestAuth, lookup: Lookup, token?: string): Wire {
  const missing = new Set<string>()
  const put = (text: string) => fill(text, lookup, missing)
  const used = <T extends { key: string; enabled: boolean }>(list: T[]) => list.filter(item => item.enabled && item.key.trim())
  const headers = used(request.headers).map(item => [put(item.key).trim(), put(item.value)] as [string, string])
  const query = used(request.params).map(item => [put(item.key), put(item.value)])
  switch (auth.type) {
    case 'bearer': if (auth.token) headers.push(['Authorization', `Bearer ${put(auth.token).replace(/^Bearer\s+/i, '')}`]); break
    case 'basic': headers.push(['Authorization', `Basic ${encodeBase64(`${put(auth.username)}:${put(auth.password)}`)}`]); break
    case 'apikey': if (auth.name) { if (auth.in === 'query') query.push([put(auth.name), put(auth.value)]); else headers.push([put(auth.name), put(auth.value)]) } break
    case 'oauth2': if (token) headers.push(['Authorization', `Bearer ${token}`]); break
  }

  let url = put(request.url.trim())
  if (url && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url) && !url.startsWith('{{')) url = `http://${url}`
  const [address, fragment] = url.split('#')
  const search = query.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join('&')
  url = address + (search && (address.includes('?') ? '&' : '?') + search) + (fragment === undefined ? '' : `#${fragment}`)

  const { body } = request
  let content: Uint8Array | null = null
  let preview = ''
  const plain = (text: string, type: string) => {
    preview = text
    content = new TextEncoder().encode(text)
    if (!has(headers, 'content-type')) headers.push(['Content-Type', type])
  }
  switch (body.type) {
    case 'json': plain(put(body.text), 'application/json'); break
    case 'text': plain(put(body.text), body.media || 'text/plain'); break
    case 'form': plain(new URLSearchParams(used(body.fields).map(item => [put(item.key), put(item.value)])).toString(), 'application/x-www-form-urlencoded'); break
    case 'graphql': {
      let variables: unknown = {}
      const text = put(body.variables).trim()
      if (text) try { variables = JSON.parse(text) } catch { throw new RequestProblem('The GraphQL variables are not valid JSON.') }
      plain(JSON.stringify({ query: put(body.query), variables }), 'application/json')
      break
    }
    case 'multipart': {
      const boundary = `n52-${crypto.randomUUID()}`
      const quoted = (value: string) => value.replace(/["\r\n]/g, char => encodeURIComponent(char))
      const encoder = new TextEncoder()
      const chunks: Uint8Array[] = []
      for (const item of used(body.fields)) {
        if (item.file && item.file.data === undefined) throw new RequestProblem(`Choose the file for "${item.key}" again.`)
        const head = `--${boundary}\r\nContent-Disposition: form-data; name="${quoted(put(item.key))}"${item.file ? `; filename="${quoted(item.file.name)}"\r\nContent-Type: ${item.file.type.replace(/[\r\n]/g, '') || 'application/octet-stream'}` : ''}\r\n\r\n`
        const value = item.file ? decodeBase64(item.file.data!) : encoder.encode(put(item.value))
        preview += head + (item.file ? `<${item.file.name}, ${value.length} bytes>` : put(item.value)) + '\r\n'
        chunks.push(encoder.encode(head), value, encoder.encode('\r\n'))
      }
      chunks.push(encoder.encode(`--${boundary}--\r\n`))
      const joined = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0))
      let at = 0
      for (const chunk of chunks) { joined.set(chunk, at); at += chunk.length }
      content = joined
      const others = headers.filter(([key]) => key.toLowerCase() !== 'content-type')
      headers.splice(0, headers.length, ...others, ['Content-Type', `multipart/form-data; boundary=${boundary}`])
    }
  }
  for (const [key, value] of headers) {
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(key)) throw new RequestProblem(`"${key}" is not a valid header name.`)
    if (/[\r\n\0]/.test(value)) throw new RequestProblem(`The value of the header "${key}" contains a line break.`)
  }
  return { method: request.method, url, headers, body: content, missing: [...missing], preview }
}

// Says what to change in the request; safe to show.
export class RequestProblem extends Error {}

export const maskedRequest = ({ method, url, headers, preview }: Pick<Wire, 'method' | 'url' | 'headers' | 'preview'>, secrets: string[]): SentRequest => {
  const known = secrets.filter(value => value.length >= 3).flatMap(value => [value, encodeURIComponent(value)]).sort((a, b) => b.length - a.length)
  const hide = (text: string) => known.reduce((result, value) => result.replaceAll(value, '••••••'), text)
  return { method, url: hide(url), body: hide(preview.slice(0, 100_000)),
    headers: headers.map(([key, value]) => [key, /^(?:proxy-)?authorization$/i.test(key) ? value.replace(/^(\S+\s+)?.+$/s, (_, scheme: string = '') => `${scheme}••••••`) : hide(value)]) }
}
