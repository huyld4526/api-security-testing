import { createHash } from 'node:crypto'
import { z } from 'zod'
import { importSchema, type ReportCheck } from '../../../shared/report.ts'

export const scanId = z.guid()

export function fingerprint({ rule_id, method, endpoint, category }: ReportCheck) {
  // Normalize parameter names, not paths: a renamed placeholder is still the same route.
  return createHash('sha256').update(JSON.stringify([method, endpoint.replace(/\{[^}]+\}/g, '{}'), category, rule_id])).digest('hex')
}
export const reportSchema = importSchema.required({ target_version_id: true })
  .refine(report => new Set(report.checks.map(fingerprint)).size === report.checks.length, 'Duplicate checks')

export const guidance: Record<ReportCheck['category'], [string, string]> = {
  API1_BOLA: ['Enforce object-level authorization', 'Check object ownership or explicit grants server-side.'],
  API3_BOPLA: ['Enforce property-level authorization', 'Return and accept only the properties each role may read or change.'],
  API5_BFLA: ['Enforce function-level authorization', 'Check the required permissions server-side for each operation.'],
  AUTHN: ['Enforce authentication policy', 'Validate authentication and credential expiry server-side.'],
  API4_RATE_LIMITING: ['Enforce resource consumption limits', 'Apply quotas and verify handling when clients exceed them.'],
  API8_MISCONFIGURATION: ['Remove unsafe configuration', 'Disable debug features and configuration endpoints outside development.'],
  SECURITY_HEADERS: ['Apply the required response headers', 'Enforce the response header policy appropriate to each route.'],
  INPUT_VALIDATION: ['Validate input', 'Validate input types and constraints on the server.'],
  ERROR_HANDLING: ['Handle errors safely', 'Return generic errors without internal details.'],
  TLS: ['Require secure transport', 'Use HTTPS with a valid certificate.'],
  CORS: ['Enforce origin policy', 'Allow only the origins required by the application.'],
  LOGGING: ['Enforce audit logging policy', 'Record required events without sensitive values.'],
}
