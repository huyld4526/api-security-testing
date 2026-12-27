import { endpointTemplate, methods } from '../../../shared/report.ts'
import { SpecError } from '../../../shared/readOpenApi.ts'

export type Seen = { method: typeof methods[number]; path: string; calls: number; statuses: number[] }

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
// Numbers, UUIDs and long random strings name one object, not a route.
const identifier = /^(\d+|[0-9a-f]{8}-[0-9a-f-]{27,}|[0-9a-f]{16,}|[A-Za-z0-9_-]{32,})$/i
const asset = /\.(js|css|map|png|jpe?g|gif|svg|ico|woff2?|ttf|html)$/i

function template(path: string) {
  const parts = path.split('/').map(part => identifier.test(part) ? '{id}' : /^[A-Za-z0-9._~-]*$/.test(part) ? part : '{value}')
  let index = 0
  const result = parts.join('/').replace(/\{(id|value)\}/g, (_, name: string) => `{${name}${index++ || ''}}`)
  return endpointTemplate.safeParse(result).success ? result : null
}

// Accepts HAR 1.2 or the export of targets/mobile-demo/proxy-scripts. Only the method,
// path and status of each call are read; headers, bodies and query strings are dropped.
export function readTraffic(document: unknown): { operations: Seen[]; ignored: number } {
  const entries = isObject(document) && (Array.isArray(document.records) ? document.records
    : isObject(document.log) && Array.isArray(document.log.entries) ? document.log.entries : null)
  if (!entries) throw new SpecError('The file is neither a HAR file nor an export of the lab proxy.')
  const seen = new Map<string, Seen>()
  let ignored = 0
  for (const entry of entries) {
    const request = isObject(entry) && isObject(entry.request) ? entry.request : null
    const response = isObject(entry) && isObject(entry.response) ? entry.response : null
    const method = methods.find(name => name === String(request?.method).toUpperCase())
    const raw = typeof request?.url === 'string' ? URL.parse(request.url)?.pathname : typeof request?.path === 'string' ? request.path : undefined
    const status = Number(response?.status_code ?? response?.status)
    const path = raw && template(decodeURI(raw.split(/[?#]/)[0]).slice(0, 400))
    // Preflights are sent by the browser, not by the app.
    if (!method || method === 'OPTIONS' || !path || asset.test(path) || !Number.isInteger(status) || status < 100 || status > 599) { ignored++; continue }
    const key = `${method} ${path}`
    if (!seen.has(key)) {
      if (seen.size >= 500) throw new SpecError('The file calls more than 500 different operations.')
      seen.set(key, { method, path, calls: 0, statuses: [] })
    }
    const item = seen.get(key)!
    item.calls++
    if (!item.statuses.includes(status)) item.statuses.push(status)
  }
  if (!seen.size) throw new SpecError('The file holds no API calls.')
  return { operations: [...seen.values()], ignored }
}
