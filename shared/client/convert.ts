import type { ApiOperation } from '../openapi.ts'
import { authWithoutSecrets, blankRequest, blankShared, httpMethods, secretName, withoutSecrets, type ApiRequest, type Check, type Collection, type Item, type NewCollection, type NewItem, type OAuth, type Pair, type RequestAuth, type RequestBody, type Variable } from './model.ts'
import { buildWire, type Lookup } from './wire.ts'

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const list = (value: unknown): Json[] => Array.isArray(value) ? value.filter(isObject) : []
const word = (value: unknown) => typeof value === 'string' ? value : value === undefined || value === null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)
const title = (value: unknown, other: string) => word(value).replace(/[\x00-\x1f]/g, ' ').trim().slice(0, 200) || other
const words = (value: unknown) => isObject(value) ? word(value.content) : word(value)
export class ConvertError extends Error {}

export const isPostmanCollection = (value: unknown) => isObject(value) && isObject(value.info) && Array.isArray(value.item)
export const isPostmanEnvironment = (value: unknown) => isObject(value) && Array.isArray(value.values) && typeof value.name === 'string'

// ---- Postman

const pairs = (value: unknown): Pair[] => list(value).slice(0, 500).map(item => ({ key: word(item.key).slice(0, 1000), value: word(item.value).slice(0, 20_000), enabled: item.disabled !== true,
  ...words(item.description) && { note: words(item.description).slice(0, 500) } }))

function readAuth(value: unknown, inherited: RequestAuth): RequestAuth {
  if (!isObject(value)) return inherited
  const type = word(value.type)
  const source = value[type]
  // Version 2.1 uses a list of key and value, 2.0 a plain object.
  const get = (name: string) => Array.isArray(source) ? word(list(source).find(item => item.key === name)?.value) : isObject(source) ? word(source[name]) : ''
  switch (type) {
    case 'noauth': return { type: 'none' }
    case 'bearer': return { type: 'bearer', token: get('token') }
    case 'basic': return { type: 'basic', username: get('username'), password: get('password') }
    case 'apikey': return { type: 'apikey', name: get('key'), value: get('value'), in: get('in') === 'query' ? 'query' : 'header' }
    case 'oauth2': return { type: 'oauth2', grant: /password/.test(get('grant_type')) ? 'password' : /client/.test(get('grant_type')) ? 'client_credentials' : 'authorization_code',
      token_url: get('accessTokenUrl'), authorize_url: get('authUrl'), client_id: get('clientId'), client_secret: get('clientSecret'), scope: get('scope'), username: get('username'), password: get('password'),
      client_auth: get('client_authentication') === 'body' ? 'body' : 'header' }
    default: return inherited
  }
}
function readBody(value: unknown): RequestBody {
  if (!isObject(value) || value.disabled === true) return { type: 'none' }
  switch (value.mode) {
    case 'raw': {
      const raw = word(value.raw)
      const options = isObject(value.options) && isObject(value.options.raw) ? word(value.options.raw.language) : ''
      if (options === 'json' || (!options && /^\s*[[{]/.test(raw))) return { type: 'json', text: raw }
      return { type: 'text', text: raw, media: { xml: 'application/xml', html: 'text/html', javascript: 'application/javascript' }[options] ?? 'text/plain' }
    }
    case 'urlencoded': return { type: 'form', fields: pairs(value.urlencoded) }
    case 'formdata': return { type: 'multipart', fields: list(value.formdata).slice(0, 200).map((item, index) => item.type === 'file'
      ? { key: word(item.key), value: '', enabled: item.disabled !== true, file: { name: word(Array.isArray(item.src) ? item.src[0] : item.src).split(/[\\/]/).at(-1) || 'file', type: word(item.contentType) } }
      : pairs(value.formdata)[index]) }
    case 'graphql': return isObject(value.graphql) ? { type: 'graphql', query: word(value.graphql.query), variables: word(value.graphql.variables) } : { type: 'none' }
    default: return { type: 'none' }
  }
}
const scriptOf = (events: unknown, name: string) => list(events).filter(item => item.listen === name && isObject(item.script) && item.disabled !== true)
  .map(item => { const { exec } = item.script as Json; return Array.isArray(exec) ? exec.map(word).join('\n') : word(exec) }).join('\n')

function splitUrl(raw: string): { url: string; params: Pair[] } {
  const at = raw.indexOf('?')
  if (at < 0) return { url: raw, params: [] }
  const plain = (value: string) => { try { return decodeURIComponent(value.replaceAll('+', ' ')) } catch { return value } }
  return { url: raw.slice(0, at), params: raw.slice(at + 1).split('#')[0].split('&').filter(Boolean).map(item => {
    const sign = item.indexOf('=')
    return { key: plain(sign < 0 ? item : item.slice(0, sign)), value: sign < 0 ? '' : plain(item.slice(sign + 1)), enabled: true }
  }) }
}
export { splitUrl }

function readUrl(value: unknown): { url: string; params: Pair[] } {
  if (typeof value === 'string') return splitUrl(value)
  if (!isObject(value)) return { url: '', params: [] }
  const parts = (item: unknown, sign: string) => Array.isArray(item) ? item.map(part => word(isObject(part) ? part.value : part)).join(sign) : word(item)
  const raw = word(value.raw) || `${value.protocol ? `${word(value.protocol)}://` : ''}${parts(value.host, '.')}${value.port ? `:${word(value.port)}` : ''}/${parts(value.path, '/')}`
  const read = splitUrl(raw)
  // Path variables are written ":id"; here every variable is written the same way.
  const known = new Map(list(value.variable).map(item => [word(item.key ?? item.id), word(item.value)]))
  const url = read.url.replace(/(?<=\/):([\w-]+)/g, (_, name: string) => known.get(name) || `{{${name}}}`)
  return { url, params: Array.isArray(value.query) ? pairs(value.query) : read.params }
}

export type Imported = { collection: NewCollection; dropped: number; skipped: number }
export function readPostmanCollection(document: unknown): Imported {
  if (!isPostmanCollection(document) || !isObject(document) || !isObject(document.info)) throw new ConvertError('This is not a Postman collection.')
  let dropped = 0
  let skipped = 0
  const shared = (source: Json, inherited: RequestAuth) => {
    const read = authWithoutSecrets(readAuth(source.auth, inherited))
    dropped += read.dropped
    return { ...blankShared(), auth: read.auth, before: scriptOf(source.event, 'prerequest'), after: scriptOf(source.event, 'test'), docs: words(source.description).slice(0, 50_000) }
  }
  const visit = (items: Json[], depth: number): NewItem[] => items.flatMap((item): NewItem[] => {
    if (Array.isArray(item.item)) {
      if (depth > 20) { skipped++; return [] }
      return [{ kind: 'folder', name: title(item.name, 'Folder'), definition: shared(item, { type: 'inherit' }), items: visit(list(item.item), depth + 1) }]
    }
    const source = isObject(item.request) ? item.request : { url: item.request, method: 'GET' }
    const method = httpMethods.find(name => name === word(source.method || 'GET').toUpperCase())
    if (!method || !source.url) { skipped++; return [] }
    const { request, dropped: count } = withoutSecrets({ ...blankRequest(), method, ...readUrl(source.url), headers: pairs(source.header), auth: readAuth(source.auth, { type: 'inherit' }),
      body: readBody(source.body), before: scriptOf(item.event, 'prerequest'), after: scriptOf(item.event, 'test'), docs: words(source.description).slice(0, 50_000),
      redirects: !(isObject(item.protocolProfileBehavior) && item.protocolProfileBehavior.followRedirects === false) })
    dropped += count
    return [{ kind: 'request', name: title(item.name, `${method} ${request.url}`), definition: request }]
  })
  const variables = readVariables(document.variable)
  dropped += variables.filter(item => item.secret && item.value).length
  return { collection: { name: title(document.info.name, 'Postman'), definition: shared(document, { type: 'none' }),
    variables: variables.map(item => ({ ...item, value: item.secret ? '' : item.value, secret: false })), items: visit(list(document.item), 0) }, get dropped() { return dropped }, get skipped() { return skipped } }
}
function readVariables(value: unknown): Variable[] {
  const found = list(value).filter(item => item.disabled !== true && item.enabled !== false).map(item => ({ name: word(item.key ?? item.id).replace(/[{}\x00-\x1f]/g, '').replace(/^\$+/, '').trim().slice(0, 100),
    value: word(item.value).slice(0, 20_000), secret: item.type === 'secret' || secretName(word(item.key)) })).filter(item => item.name)
  return [...new Map(found.map(item => [item.name, item])).values()].slice(0, 500)
}
export function readPostmanEnvironment(document: unknown): { name: string; variables: Variable[]; secrets: Record<string, string> } {
  if (!isPostmanEnvironment(document) || !isObject(document)) throw new ConvertError('This is not a Postman environment.')
  const variables = readVariables(document.values)
  return { name: title(document.name, 'Postman'), variables: variables.map(item => item.secret ? { ...item, value: '' } : item),
    secrets: Object.fromEntries(variables.filter(item => item.secret && item.value).map(item => [item.name, item.value])) }
}

const writeAuth = (auth: RequestAuth) => {
  if (auth.type === 'inherit') return undefined
  if (auth.type === 'none') return { type: 'noauth' }
  const values = auth.type === 'bearer' ? { token: auth.token } : auth.type === 'basic' ? { username: auth.username, password: auth.password }
    : auth.type === 'apikey' ? { key: auth.name, value: auth.value, in: auth.in } : writeOAuth(auth)
  return { type: auth.type, [auth.type]: Object.entries(values).map(([key, value]) => ({ key, value, type: 'string' })) }
}
const writeOAuth = (auth: OAuth) => ({ grant_type: { client_credentials: 'client_credentials', password: 'password_credentials', authorization_code: 'authorization_code_with_pkce' }[auth.grant],
  accessTokenUrl: auth.token_url, authUrl: auth.authorize_url, clientId: auth.client_id, clientSecret: auth.client_secret, scope: auth.scope, username: auth.username, password: auth.password, client_authentication: auth.client_auth })
const writePairs = (items: Pair[]) => items.map(({ key, value, enabled, note }) => ({ key, value, ...!enabled && { disabled: true }, ...note && { description: note } }))

// Checks and captures made without code become the script Postman would need.
export function checksAsScript(request: Pick<ApiRequest, 'checks' | 'captures'>): string {
  const quote = (value: string) => JSON.stringify(value)
  const at = (path: string) => (path.trim().replace(/^\$\.?/, '').match(/[^.[\]"']+/g) ?? []).map(part => `?.[${quote(part)}]`).join('')
  const lines = request.checks.filter(check => check.enabled).map(check => {
    const actual = { status: 'pm.response.code', time: 'pm.response.responseTime', text: 'pm.response.text()', header: `pm.response.headers.get(${quote(check.path)})`, body: `pm.response.json()${at(check.path)}` }[check.source]
    const wanted = `pm.variables.replaceIn(${quote(check.value)})`
    const verify = ({ equals: `pm.expect(String(value)).to.equal(${wanted})`, not_equals: `pm.expect(String(value)).to.not.equal(${wanted})`, less: `pm.expect(Number(value)).to.be.below(Number(${wanted}))`,
      greater: `pm.expect(Number(value)).to.be.above(Number(${wanted}))`, contains: `pm.expect(typeof value === "string" ? value : JSON.stringify(value)).to.include(${wanted})`,
      matches: `pm.expect(String(value)).to.match(new RegExp(${wanted}))`, exists: 'pm.expect(value).to.not.equal(undefined)', missing: 'pm.expect(value).to.equal(undefined)' } satisfies Record<Check['op'], string>)[check.op]
    return `pm.test(${quote([check.source, check.path, check.op, check.value].filter(Boolean).join(' '))}, () => { const value = ${actual}; ${verify}; });`
  })
  const captures = request.captures.filter(item => item.enabled).map(item => `pm.environment.set(${quote(item.name)}, ${item.source === 'header' ? `pm.response.headers.get(${quote(item.path)})` : `pm.response.json()${at(item.path)}`});`)
  return [...lines, ...captures].join('\n')
}

export function writePostmanCollection(collection: Pick<Collection, 'name' | 'definition' | 'variables' | 'items'>) {
  const events = (before: string, after: string) => [['prerequest', before], ['test', after]].filter(([, code]) => code.trim()).map(([listen, code]) => ({ listen, script: { type: 'text/javascript', exec: code.split('\n') } }))
  const body = (value: RequestBody) => value.type === 'none' ? undefined : value.type === 'json' ? { mode: 'raw', raw: value.text, options: { raw: { language: 'json' } } }
    : value.type === 'text' ? { mode: 'raw', raw: value.text, options: { raw: { language: /xml/.test(value.media) ? 'xml' : /html/.test(value.media) ? 'html' : 'text' } } }
    : value.type === 'form' ? { mode: 'urlencoded', urlencoded: writePairs(value.fields) } : value.type === 'graphql' ? { mode: 'graphql', graphql: { query: value.query, variables: value.variables } }
    : { mode: 'formdata', formdata: value.fields.map(item => ({ key: item.key, ...item.file ? { type: 'file', src: item.file.name } : { type: 'text', value: item.value }, ...!item.enabled && { disabled: true } })) }
  const write = (parent: string | null): unknown[] => collection.items.filter(item => item.parent_id === parent).map(item => {
    if (item.kind === 'folder') return { name: item.name, ...item.definition.docs && { description: item.definition.docs }, auth: writeAuth(item.definition.auth), event: events(item.definition.before, item.definition.after), item: write(item.id) }
    const { request } = withoutSecrets(item.definition)
    const query = request.params.filter(param => param.enabled).map(param => `${param.key}=${param.value}`).join('&')
    const address = request.url.replace(/^[a-z]+:\/\//i, '').split('/')
    return { name: item.name, event: events(request.before, [checksAsScript(request), request.after].filter(Boolean).join('\n')),
      request: { method: request.method, header: writePairs(request.headers), auth: writeAuth(request.auth), body: body(request.body), ...request.docs && { description: request.docs },
        url: { raw: request.url + (query && `?${query}`), ...request.url.includes('://') && { protocol: request.url.split('://')[0] }, host: [address[0]], path: address.slice(1), query: writePairs(request.params) } },
      ...!request.redirects && { protocolProfileBehavior: { followRedirects: false } } }
  })
  return { info: { name: collection.name, description: collection.definition.docs, schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
    auth: writeAuth(authWithoutSecrets(collection.definition.auth).auth), event: events(collection.definition.before, collection.definition.after),
    variable: collection.variables.map(({ name, value }) => ({ key: name, value })), item: write(null) }
}
export const writePostmanEnvironment = ({ name, variables }: { name: string; variables: Variable[] }) => ({ name, _postman_variable_scope: 'environment',
  values: variables.map(item => ({ key: item.name, value: item.secret ? '' : item.value, type: item.secret ? 'secret' : 'default', enabled: true })) })

// Gives a parsed collection IDs, so the command line can run it without a database.
export function withIds(source: NewCollection): Collection {
  const items: Item[] = []
  const add = (list: NewItem[], parent: string | null) => { for (const item of list) {
    const id = crypto.randomUUID()
    const base = { id, collection_id: '', parent_id: parent, name: item.name, revision: 1 }
    items.push(item.kind === 'folder' ? { ...base, kind: 'folder', definition: item.definition } : { ...base, kind: 'request', definition: item.definition })
    if (item.kind === 'folder') add(item.items, id)
  } }
  add(source.items, null)
  return { id: '', name: source.name, revision: 1, definition: source.definition, variables: source.variables, items }
}

// ---- OpenAPI

const examples: Record<string, unknown> = { integer: 1, number: 1, boolean: true, array: [], object: {} }
export function fromOperations(name: string, baseUrl: string, operations: ApiOperation[]): NewCollection {
  const folders = new Map<string, NewItem[]>()
  for (const operation of operations) {
    const method = httpMethods.find(item => item === operation.method)
    if (!method) continue
    const parts = operation.path.split('/').filter(Boolean)
    const group = parts.find(part => !part.startsWith('{') && !/^(?:api|v\d+)$/i.test(part)) ?? name
    const request: ApiRequest = { ...blankRequest(), method, url: `{{baseUrl}}${operation.path.replace(/\{([^}]+)\}/g, '{{$1}}')}`,
      params: operation.parameters.filter(item => item.in === 'query').map(item => ({ key: item.name, value: '', enabled: item.required })),
      headers: operation.parameters.filter(item => item.in === 'header').map(item => ({ key: item.name, value: '', enabled: item.required })),
      auth: operation.auth ? { type: 'inherit' } : { type: 'none' },
      body: operation.body.length ? { type: 'json', text: JSON.stringify(Object.fromEntries(operation.body.map(item => [item.name, examples[item.type] ?? ''])), null, 2) } : { type: 'none' } }
    folders.set(group, [...folders.get(group) ?? [], { kind: 'request', name: `${method} ${operation.path}`.slice(0, 200), definition: request }])
  }
  return { name: name.slice(0, 200) || 'OpenAPI', definition: { ...blankShared(), auth: { type: 'bearer', token: '{{token}}' } }, variables: [{ name: 'baseUrl', value: baseUrl, secret: false }],
    items: [...folders].map(([folder, items]) => ({ kind: 'folder', name: folder.slice(0, 200), definition: blankShared(), items })) }
}

// ---- cURL and code

function shellWords(text: string) {
  const found: string[] = []
  let current: string | null = null
  for (let at = 0; at < text.length; at++) {
    const char = text[at]
    if (/\s/.test(char)) { if (current !== null) { found.push(current); current = null } continue }
    current ??= ''
    if (char === "'") { const end = text.indexOf("'", at + 1); if (end < 0) throw new ConvertError('A quote in the cURL command is not closed.'); current += text.slice(at + 1, end); at = end }
    else if (char === '$' && text[at + 1] === "'") {
      for (at += 2; at < text.length && text[at] !== "'"; at++) {
        if (text[at] !== '\\') { current += text[at]; continue }
        const code = text[++at]
        if (code === 'u') { current += String.fromCharCode(parseInt(text.slice(at + 1, at + 5), 16)); at += 4 } else current += { n: '\n', r: '\r', t: '\t' }[code] ?? code
      }
    } else if (char === '"') {
      for (at++; at < text.length && text[at] !== '"'; at++) current += text[at] === '\\' && '"\\$`'.includes(text[at + 1]) ? text[++at] : text[at]
    } else if (char === '\\' || (char === '^' && /[\r\n"&|<>%^]/.test(text[at + 1] ?? ''))) { at++; if (text[at] === '\r') at++; if (text[at] === '\n') { if (current === '') current = null } else current += text[at] ?? '' }
    else current += char
  }
  if (current !== null) found.push(current)
  return found
}
export function readCurl(command: string): ApiRequest {
  const [name, ...args] = shellWords(command.trim())
  if (!/^curl(?:\.exe)?$/i.test(name ?? '')) throw new ConvertError('Paste a command that starts with "curl".')
  const request = blankRequest()
  request.redirects = false
  request.auth = { type: 'none' }
  const data: string[] = []
  const fields: Extract<RequestBody, { type: 'multipart' }>['fields'] = []
  let method = ''
  let inUrl = false
  const ignored = /^(?:-o|--output|-m|--max-time|--connect-timeout|--retry|-w|--write-out|-c|--cookie-jar|--cacert|--cert|--key|-x|--proxy|--resolve|--ciphers)$/
  for (let at = 0; at < args.length; at++) {
    let arg = args[at]
    let joined: string | undefined
    if (/^--[\w-]+=/.test(arg)) { joined = arg.slice(arg.indexOf('=') + 1); arg = arg.slice(0, arg.indexOf('=')) }
    else if (/^-[XHdFubAe]./.test(arg)) { joined = arg.slice(2); arg = arg.slice(0, 2) }
    const next = () => joined ?? args[++at] ?? ''
    const header = (key: string, value: string) => request.headers.push({ key, value, enabled: true })
    if (arg === '-X' || arg === '--request') method = next().toUpperCase()
    else if (arg === '-H' || arg === '--header') { const line = next(); const sign = line.indexOf(':'); if (sign > 0) header(line.slice(0, sign).trim(), line.slice(sign + 1).trim()) }
    else if (['-d', '--data', '--data-raw', '--data-binary', '--data-ascii'].includes(arg)) data.push(next())
    else if (arg === '--data-urlencode') { const value = next(); const sign = value.indexOf('='); data.push(sign < 0 ? encodeURIComponent(value) : `${value.slice(0, sign + 1)}${encodeURIComponent(value.slice(sign + 1))}`) }
    else if (arg === '--json') { data.push(next()); header('Content-Type', 'application/json') }
    else if (arg === '-F' || arg === '--form' || arg === '--form-string') {
      const value = next(); const sign = value.indexOf('=')
      const content = value.slice(sign + 1)
      fields.push(content.startsWith('@') && arg !== '--form-string' ? { key: value.slice(0, sign), value: '', enabled: true, file: { name: content.slice(1).split(';')[0].split(/[\\/]/).at(-1)!, type: '' } } : { key: value.slice(0, sign), value: content, enabled: true })
    } else if (arg === '-u' || arg === '--user') { const [username, ...rest] = next().split(':'); request.auth = { type: 'basic', username, password: rest.join(':') } }
    else if (arg === '-b' || arg === '--cookie') header('Cookie', next())
    else if (arg === '-A' || arg === '--user-agent') header('User-Agent', next())
    else if (arg === '-e' || arg === '--referer') header('Referer', next())
    else if (arg === '-I' || arg === '--head') method = 'HEAD'
    else if (arg === '-L' || arg === '--location') request.redirects = true
    else if (arg === '-G' || arg === '--get') inUrl = true
    else if (arg === '--url') request.url = next()
    else if (ignored.test(arg)) next()
    else if (!arg.startsWith('-')) request.url = arg
  }
  Object.assign(request, splitUrl(request.url))
  if (!request.url) throw new ConvertError('The cURL command has no address.')
  const joined = data.join('&')
  const type = request.headers.find(item => item.key.toLowerCase() === 'content-type')?.value ?? ''
  if (inUrl) request.params.push(...splitUrl(`?${joined}`).params)
  else if (fields.length) request.body = { type: 'multipart', fields }
  else if (data.length) request.body = /json/i.test(type) || (!type && /^\s*[[{]/.test(joined)) ? { type: 'json', text: joined } : !type || /urlencoded/i.test(type) ? { type: 'form', fields: splitUrl(`?${joined}`).params } : { type: 'text', text: joined, media: type }
  const wanted = httpMethods.find(item => item === method)
  if (method && !wanted) throw new ConvertError(`The method ${method} is not supported.`)
  request.method = wanted ?? (!inUrl && (data.length || fields.length) ? 'POST' : 'GET')
  const bearer = request.headers.find(item => item.key.toLowerCase() === 'authorization' && /^Bearer\s/i.test(item.value))
  if (bearer) { request.auth = { type: 'bearer', token: bearer.value.replace(/^Bearer\s+/i, '') }; request.headers = request.headers.filter(item => item !== bearer) }
  return request
}

export const languages = ['cURL', 'JavaScript', 'Python', 'C#', 'Java'] as const
// Variables without a value stay as {{name}}, so a secret is never copied by accident.
export function codeFor(language: typeof languages[number], request: ApiRequest, auth: RequestAuth, lookup: Lookup): string {
  const files = request.body.type === 'multipart' ? request.body.fields.filter(item => item.enabled) : null
  const wire = buildWire({ ...request, body: files ? { type: 'none' } : request.body }, auth, lookup, '{{access_token}}')
  const { method, headers } = wire
  const url = wire.url.replaceAll('%7B%7B', '{{').replaceAll('%7D%7D', '}}')
  const body = wire.preview
  const quote = (value: string) => JSON.stringify(value)
  const shell = (value: string) => `'${value.replaceAll("'", `'\\''`)}'`
  switch (language) {
    case 'cURL': return [`curl -X ${method} ${shell(url)}`, ...request.redirects ? ['-L'] : [], ...headers.map(([key, value]) => `-H ${shell(`${key}: ${value}`)}`),
      ...files ? files.map(item => `-F ${shell(`${item.key}=${item.file ? `@${item.file.name}` : item.value}`)}`) : body ? [`--data-raw ${shell(body)}`] : []].join(' \\\n  ')
    case 'JavaScript': return `${files ? `const body = new FormData();\n${files.map(item => `body.append(${quote(item.key)}, ${item.file ? 'fileInput.files[0]' : quote(item.value)});`).join('\n')}\n\n` : ''}const response = await fetch(${quote(url)}, {
  method: ${quote(method)},${headers.length ? `\n  headers: ${JSON.stringify(Object.fromEntries(headers), null, 2).replaceAll('\n', '\n  ')},` : ''}${files ? '\n  body,' : body ? `\n  body: ${quote(body)},` : ''}
});
console.log(response.status, await response.text());`
    case 'Python': return `import requests

response = requests.request(
    ${quote(method)},
    ${quote(url)},${headers.length ? `\n    headers={${headers.map(([key, value]) => `${quote(key)}: ${quote(value)}`).join(', ')}},` : ''}${files ? `\n    files={${files.map(item => `${quote(item.key)}: ${item.file ? `open(${quote(item.file.name)}, "rb")` : `(None, ${quote(item.value)})`}`).join(', ')}},` : body ? `\n    data=${quote(body)}.encode(),` : ''}
    allow_redirects=${request.redirects ? 'True' : 'False'},
)
print(response.status_code, response.text)`
    case 'C#': return `using var client = new HttpClient();
using var request = new HttpRequestMessage(new HttpMethod(${quote(method)}), ${quote(url)});
${headers.filter(([key]) => !/^content-type$/i.test(key)).map(([key, value]) => `request.Headers.TryAddWithoutValidation(${quote(key)}, ${quote(value)});\n`).join('')}${files
  ? `var form = new MultipartFormDataContent();\n${files.map(item => `form.Add(${item.file ? `new ByteArrayContent(File.ReadAllBytes(${quote(item.file.name)})), ${quote(item.key)}, ${quote(item.file.name)}` : `new StringContent(${quote(item.value)}), ${quote(item.key)}`});\n`).join('')}request.Content = form;\n`
  : body ? `request.Content = new StringContent(${quote(body)}, System.Text.Encoding.UTF8, ${quote(headers.find(([key]) => /^content-type$/i.test(key))?.[1].split(';')[0] ?? 'text/plain')});\n` : ''}var response = await client.SendAsync(request);
Console.WriteLine($"{(int)response.StatusCode} {await response.Content.ReadAsStringAsync()}");`
    case 'Java': return files ? '// java.net.http has no multipart support. Use a library such as OkHttp for this request.' : `var request = java.net.http.HttpRequest.newBuilder(java.net.URI.create(${quote(url)}))
${headers.map(([key, value]) => `    .header(${quote(key)}, ${quote(value)})\n`).join('')}    .method(${quote(method)}, ${body ? `java.net.http.HttpRequest.BodyPublishers.ofString(${quote(body)})` : 'java.net.http.HttpRequest.BodyPublishers.noBody()'})
    .build();
var response = java.net.http.HttpClient.newHttpClient().send(request, java.net.http.HttpResponse.BodyHandlers.ofString());
System.out.println(response.statusCode() + " " + response.body());`
  }
}
