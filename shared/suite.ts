import type { categories, methods, severities } from './report.ts'

type Route = { method: typeof methods[number]; path: string }
type Check = Route & { id: string; rule: string; category: typeof categories[number]; severity: typeof severities[number] }
type SuiteTest<Item = Check> = {
  name: string
  // Everything the test sends. It only runs when the scope covers all of it.
  routes: Route[]; accounts: string[]; requests: number
  checks: readonly Item[]
}

const login: Route = { method: 'POST', path: '/api/login' }
const register: Route = { method: 'POST', path: '/api/register' }
const profile: Route = { method: 'GET', path: '/api/users/{user_id}' }
const updateProfile: Route = { method: 'PATCH', path: '/api/users/{user_id}' }
const order: Route = { method: 'GET', path: '/api/orders/{order_id}' }
const adminUsers: Route = { method: 'GET', path: '/api/admin/users' }
const debug: Route = { method: 'GET', path: '/debug/config' }
const health: Route = { method: 'GET', path: '/health' }
const preflight: Route = { method: 'OPTIONS', path: '/api/login' }

// The tests of targets/mobile-demo/tests/test_security_matrix.py that talk to a running target.
// Rule names follow the IDs in kpi-evaluation/ground-truth. Changing a rule, route or
// category changes the fingerprint and breaks comparison with earlier runs.
const tests = [
  { name: 'test_bola_profile_and_order_access', routes: [login, profile, order], accounts: ['alice'], requests: 5, checks: [
    { id: 'bola-profile', rule: 'mob-bola-001', ...profile, category: 'API1_BOLA', severity: 'HIGH' },
    { id: 'bola-order', rule: 'mob-bola-001', ...order, category: 'API1_BOLA', severity: 'HIGH' }] },
  { name: 'test_broken_authentication_and_jwt_validation', routes: [login, register, profile], accounts: ['alice'], requests: 6, checks: [
    { id: 'jwt', rule: 'mob-auth-001', ...profile, category: 'AUTHN', severity: 'HIGH' }] },
  { name: 'test_function_level_authorization', routes: [login, adminUsers], accounts: ['alice', 'admin'], requests: 4, checks: [
    { id: 'bfla', rule: 'mob-bfla-001', ...adminUsers, category: 'API5_BFLA', severity: 'HIGH' }] },
  { name: 'test_mass_assignment', routes: [login, updateProfile, profile], accounts: ['bob'], requests: 3, checks: [
    { id: 'mass-assignment', rule: 'mob-mass-001', ...updateProfile, category: 'API3_BOPLA', severity: 'HIGH' }] },
  { name: 'test_improper_input_validation', routes: [login, register, updateProfile], accounts: ['alice'], requests: 5, checks: [
    { id: 'input-register', rule: 'mob-input-001', ...register, category: 'INPUT_VALIDATION', severity: 'MEDIUM' },
    { id: 'input-email', rule: 'mob-input-001', ...updateProfile, category: 'INPUT_VALIDATION', severity: 'MEDIUM' }] },
  { name: 'test_sensitive_property_exposure', routes: [login, profile], accounts: ['alice'], requests: 2, checks: [
    { id: 'property-exposure', rule: 'mob-property-001', ...profile, category: 'API3_BOPLA', severity: 'HIGH' }] },
  { name: 'test_debug_configuration_disclosure', routes: [debug], accounts: [], requests: 1, checks: [
    { id: 'debug-config', rule: 'mob-debug-001', ...debug, category: 'API8_MISCONFIGURATION', severity: 'HIGH' }] },
  { name: 'test_cors_allows_only_the_local_client_origins', routes: [health], accounts: [], requests: 2, checks: [
    { id: 'cors-origin', rule: 'ctrl-cors-local-origin', ...health, category: 'CORS', severity: 'LOW' }] },
  { name: 'test_cors_preflight_for_login_contract', routes: [preflight], accounts: [], requests: 1, checks: [
    { id: 'cors-preflight', rule: 'ctrl-cors-preflight', ...preflight, category: 'CORS', severity: 'LOW' }] },
] as const satisfies SuiteTest[]

export type CheckId = typeof tests[number]['checks'][number]['id']
export const mobileSuite = {
  id: 'mobile-security-matrix',
  // The Mobile Backend target from database/seed.sql.
  target_id: '10000000-0000-0000-0000-000000000003',
  versions: ['v1', 'v2'],
  tests: tests as readonly SuiteTest<Omit<Check, 'id'> & { id: CheckId }>[],
}

const routeKey = ({ method, path }: { method: string; path: string }) => `${method} ${path.replace(/\{[^}]+\}/g, '{}')}`

export function coveredTests(scope: { routes: { method: string; path: string }[]; accounts: string[] }) {
  const allowed = new Set(scope.routes.map(routeKey))
  return mobileSuite.tests.filter(test =>
    test.routes.every(route => allowed.has(routeKey(route))) && test.accounts.every(name => scope.accounts.includes(name)))
}
export const requestsNeeded = (tests: readonly { requests: number }[]) => tests.reduce((sum, test) => sum + test.requests, 0)

// What a scope must contain to run the whole suite.
export const suiteScope = {
  routes: [...new Set(mobileSuite.tests.flatMap(test => test.routes.map(route => `${route.method} ${route.path}`)))],
  accounts: [...new Set(mobileSuite.tests.flatMap(test => test.accounts))],
  max_requests: requestsNeeded(tests),
}
