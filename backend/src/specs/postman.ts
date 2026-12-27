import type { ApiOperation } from '../../../shared/openapi.ts'
import { endpointTemplate, methods } from '../../../shared/report.ts'
import { SpecError } from '../../../shared/readOpenApi.ts'

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)
const list = (value: unknown): Json[] => Array.isArray(value) ? value.filter(isObject) : []
const enabled = (value: unknown) => list(value).filter(item => item.disabled !== true)
const text = (value: unknown, limit: number) => typeof value === 'string' ? value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, limit) : ''

export const isPostman = (document: unknown) =>
  isObject(document) && isObject(document.info) && /getpostman\.com|postman\.com/.test(String(document.info.schema)) && Array.isArray(document.item)

// Saved requests carry real IDs where a description has a parameter.
function segment(part: string) {
  const name = /^:(.+)$/.exec(part)?.[1] ?? /^\{\{(.+)\}\}$/.exec(part)?.[1]
  if (name) return `{${name.replace(/\W/g, '_').replace(/^(?=\d)/, '_')}}`
  return /^\d+$/.test(part) || /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(part) || /^[0-9a-f]{24}$/i.test(part) ? '{id}' : part
}

function pathOf(url: unknown) {
  if (isObject(url) && Array.isArray(url.path)) {
    return url.path.map(part => typeof part === 'string' ? part : isObject(part) ? String(part.value ?? '') : '').filter(Boolean)
  }
  const raw = isObject(url) ? url.raw : url
  if (typeof raw !== 'string') return null
  return raw.replace(/[?#].*$/, '').replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').split('/').slice(1).filter(Boolean)
}

// Keeps names only, like the OpenAPI reader: saved tokens, bodies and answers are left behind.
export function readPostman(document: unknown): ApiOperation[] {
  const operations = new Map<string, ApiOperation>()
  const signsIn = (auth: unknown, inherited: boolean) => isObject(auth) ? auth.type !== 'noauth' : inherited

  function visit(items: Json[], inherited: boolean, depth: number) {
    if (depth > 20) return
    for (const item of items) {
      const auth = signsIn(item.auth, inherited)
      if (Array.isArray(item.item)) { visit(list(item.item), auth, depth + 1); continue }
      const request = isObject(item.request) ? item.request : { url: item.request, method: 'GET' }
      const method = methods.find(name => name === String(request.method ?? 'GET').toUpperCase())
      const parts = pathOf(request.url)
      if (!method || !parts) continue
      const path = `/${parts.map(segment).join('/')}`
      if (!endpointTemplate.safeParse(path).success) throw new SpecError(`Unsupported path: ${text(path, 120)}`)
      const credential = enabled(request.header).some(header => /^(?:authorization|cookie|x-api-key)$/i.test(String(header.key)))
      const key = `${method} ${path.replace(/\{[^}]+\}/g, '{}')}`
      const known = operations.get(key)
      // The same operation is often saved several times, for example once per case.
      if (known) { known.auth ||= credential || signsIn(request.auth, auth); continue }
      if (operations.size >= 1000) throw new SpecError('The file has more than 1000 operations.')
      operations.set(key, { method, path, operation_id: text(item.name, 120) || null, auth: credential || signsIn(request.auth, auth),
        parameters: [
          ...[...path.matchAll(/\{([^}]+)\}/g)].map(([, name]) => ({ name, in: 'path', type: 'any', required: true })),
          ...(isObject(request.url) ? enabled(request.url.query) : []).filter(item => text(item.key, 64)).slice(0, 100).map(item => ({ name: text(item.key, 64), in: 'query', type: 'any', required: false })),
        ],
        body: bodyFields(request.body) })
    }
  }
  if (isObject(document)) visit(list(document.item), signsIn(document.auth, false), 0)
  if (!operations.size) throw new SpecError('The file does not describe any operation.')
  return [...operations.values()]
}

function bodyFields(body: unknown): ApiOperation['body'] {
  if (!isObject(body)) return []
  let names: string[] = []
  if (body.mode === 'raw' && typeof body.raw === 'string') {
    try {
      const value: unknown = JSON.parse(body.raw)
      names = isObject(value) ? Object.keys(value) : []
    } catch { /* a template with variables, or not JSON */ }
  } else names = enabled(body[String(body.mode)]).map(item => String(item.key))
  return names.map(name => text(name, 64)).filter(Boolean).slice(0, 100).map(name => ({ name, type: 'any', required: false }))
}
