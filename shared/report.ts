import { z } from 'zod'

export const categories = ['API1_BOLA', 'API5_BFLA', 'AUTHN', 'API4_RATE_LIMITING', 'SECURITY_HEADERS', 'INPUT_VALIDATION', 'ERROR_HANDLING', 'TLS', 'CORS', 'LOGGING'] as const
export const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS', 'TRACE'] as const
export const severities = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFORMATIONAL'] as const
export const results = ['PASS', 'FAIL', 'ERROR', 'SKIPPED', 'ALERT'] as const
export const observations = ['ALLOWED', 'DENIED', 'PRESENT', 'ABSENT', 'REDACTED', 'EXPOSED', 'VALID', 'INVALID', 'RATE_LIMITED', 'NOT_RATE_LIMITED', 'LOGGED', 'NOT_LOGGED'] as const

const instant = z.iso.datetime({ offset: true }).refine(value => Number.isFinite(Date.parse(value)))
const segment = /^(?:[A-Za-z0-9._~-]+|\{[A-Za-z_][A-Za-z0-9_]*\})$/
const check = z.strictObject({
  rule_id: z.string().max(64).regex(/^[a-z][a-z0-9_-]*$/),
  method: z.enum(methods),
  endpoint: z.string().max(200).refine(path => path === '/' || (
    path.startsWith('/') && path.slice(1).split('/').every(part => segment.test(part) && part !== '.' && part !== '..')
  )),
  category: z.enum(categories), severity: z.enum(severities), result: z.enum(results),
  status_code: z.int().min(100).max(599).optional(),
  evidence: z.strictObject({
    actor: z.enum(['USER_A', 'USER_B', 'SYSTEM']),
    expected: z.enum(observations), observed: z.enum(observations),
  }).optional(),
})
export type ReportCheck = z.infer<typeof check>
// Keep the original field order for the Portal's digest of legacy imports.
const provenance = {
  source_run_id: z.string().max(96).regex(/^[a-zA-Z0-9][a-zA-Z0-9._:-]*$/),
  started_at: instant, finished_at: instant,
}
const completed = {
  ...provenance,
  engine_version: z.string().max(64).regex(/^[0-9][a-zA-Z0-9._+-]*$/),
  status: z.literal('COMPLETED'),
}
const runSchema = z.union([
  z.strictObject({ ...provenance, engine: z.never().optional() }),
  z.strictObject({ ...completed, engine: z.enum(['NEWMAN', 'SCHEMATHESIS']) }),
  z.strictObject({
    ...completed, engine: z.literal('ZAP'), alert_count: z.int().min(0).max(1000),
    verified: z.literal(true).optional(),
  }),
]).refine(run => Date.parse(run.finished_at) >= Date.parse(run.started_at))

export const importSchema = z.strictObject({
  target_version_id: z.guid().optional(),
  run: runSchema.optional(),
  checks: z.array(check).max(1000),
}).refine(({ run, checks, target_version_id }) => {
  if (run?.engine === 'ZAP') {
    // "verified" is an attestation from the trusted caller. JSON validation
    // alone cannot establish who performed a scan.
    return (checks.length > 0 || (!!target_version_id && run.verified === true)) &&
      run.alert_count === checks.length &&
      checks.every(item => item.result === 'ALERT')
  }
  return checks.length > 0 && checks.every(item => item.result !== 'ALERT')
}, { path: ['checks'], message: 'Checks do not match the reported engine, outcome or alert count.' })
export type ReportInput = z.infer<typeof importSchema>
