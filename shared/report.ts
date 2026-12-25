import { z } from 'zod'

export const categories = ['API1_BOLA', 'API3_BOPLA', 'API5_BFLA', 'AUTHN', 'API4_RATE_LIMITING', 'API8_MISCONFIGURATION', 'SECURITY_HEADERS', 'INPUT_VALIDATION', 'ERROR_HANDLING', 'TLS', 'CORS', 'LOGGING'] as const
export const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'TRACE'] as const
export const severities = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const
export const results = ['PASS', 'FAIL', 'ERROR', 'SKIPPED'] as const
export const observations = ['ALLOWED', 'DENIED', 'PRESENT', 'ABSENT', 'REDACTED', 'EXPOSED', 'VALID', 'INVALID', 'RATE_LIMITED', 'NOT_RATE_LIMITED', 'LOGGED', 'NOT_LOGGED'] as const

export const instant = z.iso.datetime({ offset: true }).refine(value => Number.isFinite(Date.parse(value)))
const segment = /^(?:[A-Za-z0-9._~-]+|\{[A-Za-z_][A-Za-z0-9_]*\})$/
export const endpointTemplate = z.string().max(200).refine(path => path === '/' || (
  // A trailing slash is a different route for some frameworks, so it is kept.
  path.startsWith('/') && path.slice(1).replace(/\/$/, '').split('/').every(part => segment.test(part) && part !== '.' && part !== '..')
))
const check = z.strictObject({
  rule_id: z.string().max(64).regex(/^[a-z][a-z0-9_-]*$/),
  method: z.enum(methods),
  endpoint: endpointTemplate,
  category: z.enum(categories), severity: z.enum(severities), result: z.enum(results),
  status_code: z.int().min(100).max(599).optional(),
  evidence: z.strictObject({
    actor: z.enum(['USER_A', 'USER_B', 'SYSTEM']),
    expected: z.enum(observations), observed: z.enum(observations),
  }).optional(),
})
export type ReportCheck = z.infer<typeof check>
export const importSchema = z.strictObject({
  target_version_id: z.guid().optional(),
  run: z.strictObject({
    source_run_id: z.string().max(96).regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/),
    started_at: instant, finished_at: instant,
  }).refine(run => Date.parse(run.finished_at) >= Date.parse(run.started_at)).optional(),
  checks: z.array(check).min(1).max(1000),
})
export type ReportInput = z.infer<typeof importSchema>
