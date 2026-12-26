import { z } from 'zod'
import type { ApiOperation } from './openapi.ts'
import type { categories } from './report.ts'

export const proposalRequestSchema = z.strictObject({
  target_version_id: z.guid(),
  provider: z.string().min(1).max(40),
  language: z.enum(['vi', 'en']),
  // Required when the provider runs outside this machine.
  confirm_external: z.boolean().optional(),
})
export const explanationRequestSchema = proposalRequestSchema.omit({ target_version_id: true })
export const proposalDecisionSchema = z.strictObject({ status: z.enum(['ACCEPTED', 'REJECTED']) })

type Category = typeof categories[number]
// Categories that make sense per operation, so a model is not asked for ideas nobody
// could test. CORS, headers, TLS and logging concern the whole service.
export function applicableCategories({ auth, method, path, parameters, body }: ApiOperation): Category[] {
  const credentials = body.some(field => /pass|otp|token|code/i.test(field.name))
  const signIn = credentials && /login|signin|sign-in|token|otp|verify/i.test(path)
  return [
    ...(auth && (path.includes('{') || parameters.length + body.length > 0) ? ['API1_BOLA'] as const : []),
    ...(auth ? ['API3_BOPLA', 'AUTHN'] as const : signIn ? ['AUTHN'] as const : []),
    // Functions reserved for a role: named like one, or destructive.
    ...(auth && (method === 'DELETE' || /admin|manage|internal/i.test(path)) ? ['API5_BFLA'] as const : []),
    ...(body.length ? ['INPUT_VALIDATION', 'ERROR_HANDLING'] as const : []),
    ...(credentials ? ['API4_RATE_LIMITING'] as const : []),
  ]
}
