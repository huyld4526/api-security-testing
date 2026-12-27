import { z } from 'zod'
import { endpointTemplate, instant, methods } from './report.ts'

// Ordered: each role includes the permissions of the ones before it.
export const roles = ['VIEWER', 'ANALYST', 'ADMIN'] as const
export type Role = typeof roles[number]
export const hasRole = (role: Role, needed: Role) => roles.indexOf(role) >= roles.indexOf(needed)

const email = z.string().trim().toLowerCase().max(254).pipe(z.email())
export const newPassword = z.string().min(12).max(128)
export const credentialsSchema = z.strictObject({ email, password: z.string().min(1).max(128) })
export const passwordChangeSchema = z.strictObject({ current: z.string().min(1).max(128), password: newPassword })
export const newUserSchema = z.strictObject({
  email, display_name: z.string().trim().min(1).max(80), role: z.enum(roles), password: newPassword,
})
export type NewUser = z.infer<typeof newUserSchema>
export const userChangeSchema = z.strictObject({
  role: z.enum(roles).optional(), is_active: z.boolean().optional(), password: newPassword.optional(),
}).refine(change => Object.values(change).some(value => value !== undefined))
export type UserChange = z.infer<typeof userChangeSchema>

const unique = (items: string[]) => new Set(items).size === items.length
export const maxScopeDays = 30
// The database checks the same limits; see 010_own_apis.sql.
export const maxScopeRoutes = 300
export const maxScopeRequests = 2000
export const scopeRequestSchema = z.strictObject({
  target_version_id: z.guid(),
  purpose: z.string().trim().min(10).max(500),
  routes: z.array(z.strictObject({ method: z.enum(methods), path: endpointTemplate })).min(1).max(maxScopeRoutes)
    .refine(routes => unique(routes.map(route => `${route.method} ${route.path}`))),
  // Names only. Credentials are kept apart; see shared/apiAccess.ts.
  accounts: z.array(z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/)).max(10).refine(unique),
  max_requests: z.int().min(1).max(maxScopeRequests),
  valid_from: instant, expires_at: instant,
}).refine(({ valid_from, expires_at }) => {
  const length = Date.parse(expires_at) - Date.parse(valid_from)
  return length > 0 && length <= maxScopeDays * 86_400_000 && Date.parse(expires_at) > Date.now()
}, { path: ['expires_at'] })
export type ScopeRequest = z.infer<typeof scopeRequestSchema>
export const scopeDecisionSchema = z.strictObject({ note: z.string().trim().max(500).optional() })
