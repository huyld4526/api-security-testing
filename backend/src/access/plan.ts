import { maxScopeRequests, maxScopeRoutes } from '../../../shared/access.ts'
import type { AccessPlan, AccessProfile, AccessTest, CheckKind, CheckedRoute as Route, Parameter, Skipped, Slot } from '../../../shared/apiAccess.ts'
import type { ApiOperation } from '../../../shared/openapi.ts'
import type { categories } from '../../../shared/report.ts'

const categoryOf: Record<CheckKind, typeof categories[number]> = { ownership: 'API1_BOLA', 'no-session': 'AUTHN', 'invalid-token': 'AUTHN', admin: 'API5_BFLA', 'secret-fields': 'API3_BOPLA' }
const steps: Record<CheckKind, number> = { ownership: 4, 'no-session': 2, 'invalid-token': 2, admin: 2, 'secret-fields': 1 }
const people = /^(?:users?|accounts?|customers?|members?|profiles?|clients?)$/i
const ownPage = /\/(?:me|profile|whoami|self|account|current)$/i
const administrative = /\/(?:admin|administration|internal|management|backoffice)(?:\/|$)/i

// "/orders/{id}" and "/users/{id}" both say "id", so vague names carry what they identify.
export function parameterKey(segments: string[], index: number) {
  const name = segments[index].slice(1, -1)
  const before = segments.slice(0, index).findLast(part => !part.startsWith('{'))
  return /^_?(?:id|uuid|guid|key|slug|name|code)$/i.test(name) && before ? `${before}.${name}` : name
}

// How the runner can learn the value of one path parameter for an account.
export type Source = { key: string; index: number; list?: string; own?: string }
export function sourcesOf(path: string, readable: Set<string>): Source[] {
  const segments = path.split('/')
  return segments.flatMap((part, index) => {
    if (!part.startsWith('{')) return []
    const list = segments.slice(0, index).join('/')
    const own = people.test(segments[index - 1] ?? '') ? [...readable].find(item => ownPage.test(item) && !item.includes('{')) : undefined
    return [{ key: parameterKey(segments, index), index, list: readable.has(list) ? list : undefined, own }]
  })
}
export const readablePaths = (operations: Pick<ApiOperation, 'method' | 'path' | 'parameters'>[]) =>
  new Set(operations.filter(item => item.method === 'GET' && !item.parameters.some(parameter => parameter.in === 'query' && parameter.required)).map(item => item.path))

// Turns the description of an API into checks. The same input always gives the same plan;
// no language model takes part, and only GET requests are ever planned.
export function accessPlan(operations: ApiOperation[], profile: AccessProfile | null): Omit<AccessPlan, 'profile'> {
  const readable = readablePaths(operations)
  const tests: AccessTest[] = []
  const skipped: Skipped[] = []
  const parameters = new Map<string, Parameter>()
  const reads = operations.filter(item => item.method === 'GET')
  const suggested = reads.filter(item => administrative.test(item.path)).map(item => `GET ${item.path}`)
  const admins = new Set(profile ? profile.admin_operations : suggested)
  const known = new Map(profile?.accounts.map(account => [account.slot, account.objects]))
  const login = profile?.auth.kind === 'login' ? profile.auth.path : null
  const used = new Set<string>()
  let total = 0

  // Lists that have to be read first, or the parameter nobody can fill in.
  function prepare(path: string, slot: Slot, query: string[]): { lists: Set<string> } | { missing: string } {
    const lists = new Set<string>()
    const objects = known.get(slot) ?? {}
    for (const name of query) if (!objects[name]) return { missing: name }
    for (const { key, list, own } of sourcesOf(path, readable)) {
      if (objects[key]) continue
      if (own) { lists.add(own); continue }
      if (!list || slot === 'admin') return { missing: key }
      const parent = prepare(list, slot, [])
      if ('missing' in parent) return parent
      for (const item of [...parent.lists, list]) lists.add(item)
    }
    return { lists }
  }

  for (const operation of operations) {
    const { method, path, auth } = operation
    const route: Route = { method, path }
    if (method === 'OPTIONS' || method === 'HEAD') continue
    if (method !== 'GET') { skipped.push({ ...route, reason: 'method' }); continue }
    const query = operation.parameters.filter(item => item.in === 'query' && item.required).map(item => item.name)
    const isAdmin = admins.has(`GET ${path}`)
    const sources = sourcesOf(path, readable)
    for (const { key, list, own } of sources) parameters.set(key, { key, path, automatic: parameters.get(key)?.automatic || (Boolean(list || own) && !isAdmin) })
    for (const key of query) parameters.set(key, { key, path, automatic: false })
    if (!known.has('user-a')) continue

    const reader: Slot = isAdmin ? 'admin' : 'user-a'
    if (!known.has(reader)) { skipped.push({ ...route, reason: 'admin' }); continue }
    const mine = prepare(path, reader, query)
    if ('missing' in mine) { skipped.push({ ...route, reason: 'parameter', detail: mine.missing }); continue }

    const add = (kind: CheckKind, slots: Slot[], lists: Set<string>) => {
      // Telling whose objects a list shows takes the lists of both ordinary accounts.
      const accounts = [...new Set([...slots, ...lists.size && known.has('user-b') ? ['user-a', 'user-b'] as const : []])]
      const routes: Route[] = [...login ? [{ method: 'POST' as const, path: login }] : [], ...[...lists].map(item => ({ method: 'GET' as const, path: item })), route]
      const requests = (login ? accounts.length : 0) + lists.size * 2 + steps[kind]
      const fresh = routes.map(item => `${item.method} ${item.path}`).filter(item => !used.has(item))
      if (used.size + fresh.length > maxScopeRoutes || total + requests > maxScopeRequests) return false
      for (const item of fresh) used.add(item)
      total += requests
      tests.push({ name: `GET ${path} ${kind}`, kind, path, query, reader, routes, accounts, requests,
        checks: [{ ...route, rule: `access-${kind}`, category: categoryOf[kind], severity: 'HIGH' }] })
      return true
    }
    let complete = add('secret-fields', [reader], mine.lists)
    // A description that says nothing about signing in is no reason to report open data.
    if (auth) {
      complete = add('no-session', [reader], mine.lists) && complete
      // Once per API, with the same account before and after the token is changed.
      if (!isAdmin && !tests.some(item => item.kind === 'invalid-token')) complete = add('invalid-token', [reader], mine.lists) && complete
    }
    if (isAdmin) complete = add('admin', ['admin', 'user-a'], mine.lists) && complete
    else if (sources.length) {
      const theirs = known.has('user-b') ? prepare(path, 'user-b', query) : null
      if (!theirs) skipped.push({ ...route, reason: 'account' })
      else if ('missing' in theirs) skipped.push({ ...route, reason: 'parameter', detail: theirs.missing })
      else complete = add('ownership', ['user-a', 'user-b'], new Set([...mine.lists, ...theirs.lists])) && complete
    }
    if (!complete) skipped.push({ ...route, reason: 'limit' })
  }
  return { tests, skipped, parameters: [...parameters.values()], readable: reads.map(item => `GET ${item.path}`), suggested_admin: suggested,
    login_paths: operations.filter(item => item.method === 'POST' && /login|signin|sign-in|token|auth|session/i.test(item.path) && !item.path.includes('{')).map(item => item.path),
    operations: operations.length, undeclared: operations.length > 0 && operations.every(item => !item.auth) }
}
