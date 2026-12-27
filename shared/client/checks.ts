import type { ApiResponse, Capture, Check } from './model.ts'

export type Outcome = { name: string; passed: boolean; detail: string }

// "data.items[0].id", also "$.data" and "[0].id". Undefined when the path does not exist.
export function valueAt(body: unknown, path: string): unknown {
  const parts = path.trim().replace(/^\$\.?/, '').match(/[^.[\]]+|\[(?:\d+|"[^"]*"|'[^']*')\]/g) ?? []
  return parts.reduce<unknown>((value, part) => {
    const key = part.startsWith('[') ? part.slice(1, -1).replace(/^["']|["']$/g, '') : part
    return typeof value === 'object' && value !== null && Object.hasOwn(value, key) ? (value as Record<string, unknown>)[key] : undefined
  }, body)
}
export function jsonOf(response: Pick<ApiResponse, 'body' | 'binary'>): unknown {
  if (response.binary) return undefined
  try { return JSON.parse(response.body) } catch { return undefined }
}
export const headerOf = (response: Pick<ApiResponse, 'headers'>, name: string) =>
  response.headers.filter(([key]) => key.toLowerCase() === name.trim().toLowerCase()).map(([, value]) => value).join(', ') || undefined
const show = (value: unknown) => (typeof value === 'string' ? value : JSON.stringify(value) ?? '–').slice(0, 200)

export function describeCheck({ source, path, op, value }: Pick<Check, 'source' | 'path' | 'op' | 'value'>) {
  const subject = { status: 'status', time: 'time', header: path, body: path || 'body', text: 'text' }[source]
  const sign = { equals: '=', not_equals: '≠', less: '<', greater: '>', contains: 'contains', matches: 'matches', exists: 'exists', missing: 'is missing' }[op]
  return [subject, sign, op === 'exists' || op === 'missing' ? '' : value].filter(Boolean).join(' ')
}

export function evaluate(checks: Check[], response: ApiResponse, put: (text: string) => string): Outcome[] {
  const body = checks.some(check => check.source === 'body') ? jsonOf(response) : undefined
  return checks.filter(check => check.enabled).map(check => {
    const actual = { status: () => response.status, time: () => response.time, header: () => headerOf(response, check.path),
      body: () => valueAt(body, check.path), text: () => response.body }[check.source]()
    const wanted = put(check.value)
    const word = typeof actual === 'string' ? actual : JSON.stringify(actual)
    let passed = false
    switch (check.op) {
      case 'exists': passed = actual !== undefined; break
      case 'missing': passed = actual === undefined; break
      case 'equals': passed = actual !== undefined && (word === wanted || sameJson(actual, wanted)); break
      case 'not_equals': passed = actual !== undefined && word !== wanted && !sameJson(actual, wanted); break
      case 'less': passed = isNumber(actual) && isNumber(wanted) && Number(actual) < Number(wanted); break
      case 'greater': passed = isNumber(actual) && isNumber(wanted) && Number(actual) > Number(wanted); break
      case 'contains': passed = actual !== undefined && (Array.isArray(actual) ? actual.some(item => show(item) === wanted) : word!.includes(wanted)); break
      case 'matches': try { passed = actual !== undefined && new RegExp(wanted).test(word!.slice(0, 100_000)) } catch { passed = false } break
    }
    return { name: describeCheck({ ...check, value: wanted }), passed, detail: passed ? '' : show(actual) }
  })
}
const isNumber = (value: unknown) => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value))
function sameJson(actual: unknown, wanted: string) {
  if (typeof actual === 'string') return false
  try { return canonical(actual) === canonical(JSON.parse(wanted)) } catch { return false }
}
const canonical = (value: unknown): string => JSON.stringify(value, (_, item) => typeof item === 'object' && item !== null && !Array.isArray(item)
  ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a < b ? -1 : 1)) : item)

export function capture(captures: Capture[], response: ApiResponse): Record<string, string> {
  const body = jsonOf(response)
  return Object.fromEntries(captures.filter(item => item.enabled && item.name.trim()).flatMap(item => {
    const value = item.source === 'header' ? headerOf(response, item.path) : valueAt(body, item.path)
    return value === undefined ? [] : [[item.name.trim(), typeof value === 'string' ? value : JSON.stringify(value)]]
  }))
}
