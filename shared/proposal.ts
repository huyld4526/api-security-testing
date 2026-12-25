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
export const proposalDecisionSchema = z.strictObject({ status: z.enum(['ACCEPTED', 'REJECTED']) })

type Category = typeof categories[number]
// Categories that make sense per operation. CORS, headers, TLS and logging concern the whole service.
export function applicableCategories({ auth, path, parameters, body }: ApiOperation): Category[] {
  const input = parameters.length + body.length > 0
  const credentials = body.some(field => /pass|otp|token|code/i.test(field.name))
  return [
    ...(auth && (path.includes('{') || input) ? ['API1_BOLA'] as const : []),
    ...(auth ? ['API3_BOPLA', 'API5_BFLA', 'AUTHN'] as const : credentials ? ['AUTHN'] as const : []),
    ...(input ? ['INPUT_VALIDATION', 'ERROR_HANDLING'] as const : []),
    'API4_RATE_LIMITING',
  ]
}
