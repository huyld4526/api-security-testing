import type { ReportCheck } from './report.ts'
import type { ApiOperation } from './openapi.ts'

// Local labels only: a ZAP report may contain credentials even in free-text fields.
const rules: Record<string, [ReportCheck['category'], string, string]> = {
  '10010': ['SECURITY_HEADERS', 'Cookie without HttpOnly', 'Cookie thiếu HttpOnly'],
  '10011': ['SECURITY_HEADERS', 'Cookie without Secure', 'Cookie thiếu Secure'],
  '10017': ['API8_MISCONFIGURATION', 'Cross-domain script inclusion', 'Nạp JavaScript từ nguồn khác'],
  '10019': ['SECURITY_HEADERS', 'Content-Type', 'Header Content-Type'],
  '10020': ['SECURITY_HEADERS', 'Anti-clickjacking headers', 'Header chống clickjacking'],
  '10021': ['SECURITY_HEADERS', 'X-Content-Type-Options', 'Header X-Content-Type-Options'],
  '10023': ['ERROR_HANDLING', 'Debug error messages', 'Thông báo lỗi chứa dữ liệu gỡ lỗi'],
  '10033': ['API8_MISCONFIGURATION', 'Directory browsing', 'Liệt kê thư mục'],
  '10035': ['SECURITY_HEADERS', 'Strict-Transport-Security', 'Header Strict-Transport-Security'],
  '10036': ['API8_MISCONFIGURATION', 'Server header disclosure', 'Lộ thông tin qua header Server'],
  '10037': ['API8_MISCONFIGURATION', 'X-Powered-By disclosure', 'Lộ thông tin qua X-Powered-By'],
  '10038': ['SECURITY_HEADERS', 'Content-Security-Policy header', 'Header Content-Security-Policy'],
  '10040': ['TLS', 'Mixed content', 'Nội dung trộn HTTP và HTTPS'],
  '10054': ['SECURITY_HEADERS', 'Cookie SameSite', 'Thuộc tính SameSite của cookie'],
  '10055': ['SECURITY_HEADERS', 'Content-Security-Policy directives', 'Chỉ thị Content-Security-Policy'],
  '10056': ['API8_MISCONFIGURATION', 'Debug token disclosure', 'Lộ token gỡ lỗi'],
  '10063': ['SECURITY_HEADERS', 'Permissions Policy', 'Chính sách Permissions Policy'],
  '10098': ['CORS', 'Cross-domain configuration', 'Cấu hình truy cập khác nguồn'],
  '10105': ['AUTHN', 'Weak authentication', 'Xác thực yếu'],
  '10106': ['TLS', 'HTTP only', 'Chỉ hỗ trợ HTTP'],
  '10205': ['TLS', 'HTTPS configuration', 'Cấu hình HTTPS'],
  '40012': ['INPUT_VALIDATION', 'Reflected XSS', 'XSS phản chiếu'],
  '40018': ['INPUT_VALIDATION', 'SQL injection', 'SQL injection'],
  '40040': ['CORS', 'CORS headers', 'Header CORS'],
}

export function zapLabel(id: string | null | undefined, t: (en: string, vi: string) => string) {
  const match = /^zap-(\d+)(?:-\d+)?$/.exec(id ?? '')
  const rule = match && rules[match[1]]
  return rule ? `ZAP ${id!.slice(4)} · ${t(rule[1], rule[2])}` : null
}

type Route = Pick<ApiOperation, 'method' | 'path'>
type Alert = { check: ReportCheck; count: number; confidence: number }
export type ZapPreview = {
  alerts: Alert[]; outside: number; unmatched: number; unsupported: number; informational: number
}
const object = (item: unknown): item is Record<string, unknown> => typeof item === 'object' && item !== null && !Array.isArray(item)
const code = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value) : ''
const levels = ['LOW', 'MEDIUM', 'HIGH'] as const

// Match only documented operations. Never fall back to saving a URL from the file.
function catalog(base: URL, operations: Route[]) {
  const prefix = base.pathname.replace(/\/+$/, '')
  const routes = new Map<string, { route: Route; parts: string[] }[]>()
  for (const route of operations) {
    const path = route.path === prefix || route.path.startsWith(prefix + '/') ? route.path : prefix + route.path
    const parts = path.split('/')
    const key = `${route.method}:${parts.length}`
    const bucket = routes.get(key) ?? []
    bucket.push({ route, parts })
    routes.set(key, bucket)
  }
  return (method: string, pathname: string) => {
    const segments = pathname.split('/')
    let match: Route | undefined
    let ambiguous = false
    for (const { route, parts } of routes.get(`${method}:${segments.length}`) ?? []) {
      let exact = true
      if (!parts.every((part, i) => {
        if (!part.startsWith('{')) return part === segments[i]
        exact = false
        return segments[i] !== ''
      })) continue
      if (exact) return route
      if (match) ambiguous = true
      match = route
    }
    return ambiguous ? undefined : match
  }
}

export function previewZap(document: unknown, baseUrl: string, operations: Route[]): ZapPreview | 'format' | 'limit' {
  if (!object(document) || !Array.isArray(document.site)) return 'format'
  const base = new URL(baseUrl)
  const lookup = catalog(base, operations)
  const grouped = new Map<string, Alert>()
  const preview: ZapPreview = { alerts: [], outside: 0, unmatched: 0, unsupported: 0, informational: 0 }
  const url = (value: unknown) => {
    if (typeof value !== 'string' || !/^https?:\/\//i.test(value) || /[\\\s]|%2f|%5c|(?:^|\/)(?:\.|%2e){1,2}(?:\/|$|[?#])/i.test(value.split(/[?#]/, 1)[0])) return null
    const parsed = URL.parse(value)
    return parsed && !parsed.username && !parsed.password && parsed.origin === base.origin ? parsed : null
  }
  for (const site of document.site) {
    if (!object(site) || !Array.isArray(site.alerts) || typeof site['@name'] !== 'string') return 'format'
    const sameSite = url(site['@name'])
    for (const alert of site.alerts) {
      if (!object(alert) || !Array.isArray(alert.instances)) return 'format'
      const plugin = code(alert.pluginid)
      const ref = code(alert.alertRef ?? alert.pluginid)
      const risk = code(alert.riskcode)
      const confidence = code(alert.confidence)
      if (!/^\d{1,8}$/.test(plugin) || !/^\d+(?:-\d{1,8})?$/.test(ref) || ref.split('-')[0] !== plugin || !/^[0-3]$/.test(risk) || !/^[0-4]$/.test(confidence)) return 'format'
      if (!alert.instances.length) { preview.unmatched++; continue }
      for (const instance of alert.instances) {
        if (!object(instance) || typeof instance.method !== 'string' || typeof instance.uri !== 'string') return 'format'
        const address = sameSite && url(instance.uri)
        if (!address) { preview.outside++; continue }
        if (risk === '0' || confidence === '0') { preview.informational++; continue }
        const rule = rules[plugin]
        if (!rule) { preview.unsupported++; continue }
        const route = lookup(instance.method.toUpperCase(), address.pathname)
        if (!route) { preview.unmatched++; continue }
        const key = `${ref}:${route.method}:${route.path.replace(/\{[^}]+\}/g, '{}')}`
        const existing = grouped.get(key)
        const severity = levels[Number(risk) - 1]
        if (existing) {
          existing.count++
          existing.confidence = Math.min(existing.confidence, Number(confidence))
          if (levels.indexOf(existing.check.severity as typeof severity) < Number(risk) - 1) existing.check.severity = severity
        } else {
          if (grouped.size >= 1000) return 'limit'
          grouped.set(key, { count: 1, confidence: Number(confidence), check: {
            rule_id: `zap-${ref}`, category: rule[0], method: route.method, endpoint: route.path, severity, result: 'ERROR',
          } })
        }
      }
    }
  }
  preview.alerts = [...grouped.values()]
  return preview
}
