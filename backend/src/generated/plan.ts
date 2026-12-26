import { randomUUID } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import type { ApiOperation } from '../../../shared/openapi.ts'
import type { categories, methods, severities } from '../../../shared/report.ts'
import { labProfile, type LabProfile } from './profile.ts'

type Category = typeof categories[number]
type Method = typeof methods[number]
type Route = { method: Method; path: string }
export type Step = { use: 'control' | 'attempt' | 'verify'; account: string | null; method: Method; path: string; body?: string }
// How the answers are read. Denials are the status codes that count as refusing.
export type Rule =
  | { kind: 'deny'; denials: number[] }
  | { kind: 'expose'; fields: string[] }
  | { kind: 'assign'; values: Record<string, string | number | boolean> }
export type GeneratedTest = {
  name: string; routes: Route[]; accounts: string[]; requests: number
  checks: [Route & { rule: string; category: Category; severity: typeof severities[number] }]
  rule: Rule; steps: Step[]
}
export type Skipped = Route & { category: Category; reason: string }
type Accepted = Route & { category: Category; severity: typeof severities[number]; metadata: Pick<ApiOperation, 'auth' | 'parameters' | 'body'> }

class Unsupported extends Error {}
const need: (condition: unknown, reason: string) => asserts condition = (condition, reason) => {
  if (!condition) throw new Unsupported(reason)
}

// Turns one approved idea into fixed requests. A model never writes any part of them.
function build(item: Accepted, profile: LabProfile, routes: Set<string>): Omit<GeneratedTest, 'name' | 'checks'> {
  const { method, path, category, metadata } = item
  const key = `${method} ${path}`
  const { actor, other, admin, login } = profile
  const unique = randomUUID().slice(0, 8)
  // An operation reserved for administrators only answers properly to one.
  const caller = admin && profile.admin_operations.includes(key) ? admin : actor
  need(method === 'GET' || method === 'POST' || method === 'PATCH' || method === 'PUT', `${method} requests change or destroy data and are not automated.`)

  function at(owner: string) {
    return path.replace(/\{([^}]+)\}/g, (_, param: string) => {
      const value = profile.accounts[owner].params[param]
      need(value, `The lab profile has no ${param} for account ${owner}.`)
      return value
    })
  }
  function body(source: LabProfile['bodies'], owner: string) {
    if (method === 'GET') return undefined
    const template = source[key]
    need(template, `The lab profile has no example body for ${key}.`)
    return JSON.stringify(template).replaceAll('{{account}}', owner).replaceAll('{{unique}}', unique)
      .replaceAll('{{password}}', () => JSON.stringify(profile.accounts[owner].password).slice(1, -1))
  }
  const signedIn = metadata.auth ? caller : null
  const step = (use: Step['use'], account: string | null, owner: string, change: Partial<Step> = {}): Step =>
    ({ use, account, method, path: at(owner), ...change, body: 'body' in change ? change.body : body(profile.bodies, owner) })
  function finish(rule: Rule, steps: Step[]) {
    const accounts = [...new Set(steps.flatMap(item => item.account ?? []))]
    const used: Route[] = [...accounts.length ? [{ method: 'POST' as const, path: login.path }] : [],
      { method, path }, ...steps.some(item => item.use === 'verify') ? [{ method: 'GET' as const, path }] : []]
    // Each account signs in once per test.
    return { rule, steps, accounts, requests: accounts.length + steps.length,
      routes: [...new Map(used.map(route => [`${route.method} ${route.path}`, route])).values()] }
  }

  switch (category) {
    case 'API1_BOLA':
      need(metadata.auth && path.includes('{'), 'Only signed-in operations that name an object can be checked for ownership.')
      // The victim's own values are sent, so a vulnerable lab is not altered.
      return finish({ kind: 'deny', denials: [403, 404] }, [step('control', actor, actor), step('attempt', actor, other)])
    case 'AUTHN':
      if (path === login.path) {
        const valid = { [login.username_field]: actor, [login.password_field]: profile.accounts[actor].password }
        return finish({ kind: 'deny', denials: [401, 403] }, [step('control', null, actor, { body: JSON.stringify(valid) }),
          step('attempt', null, actor, { body: JSON.stringify({ ...valid, [login.password_field]: `wrong-${unique}` }) })])
      }
      need(metadata.auth, 'The operation does not require sign-in.')
      return finish({ kind: 'deny', denials: [401, 403] }, [step('control', caller, actor), step('attempt', null, actor)])
    case 'API5_BFLA':
      need(admin && profile.admin_operations.includes(key), 'The lab profile does not list this operation as reserved for administrators.')
      return finish({ kind: 'deny', denials: [403, 404] }, [step('control', admin, admin), step('attempt', actor, admin)])
    case 'API3_BOPLA': {
      need(metadata.auth, 'The operation does not require sign-in.')
      if (method === 'GET') return finish({ kind: 'expose', fields: profile.sensitive_fields }, [step('control', caller, actor)])
      need(routes.has(`GET ${path}`) && path.includes('{'), 'Reading the object back needs a GET operation on the same path.')
      // The second ordinary account is changed, so the actor keeps its normal role.
      const values = profile.privileged_values
      return finish({ kind: 'assign', values }, [step('attempt', other, other, { body: JSON.stringify(values) }),
        step('verify', other, other, { method: 'GET', body: undefined })])
    }
    case 'INPUT_VALIDATION':
      need(method !== 'GET', 'Only operations with a body are checked for input validation.')
      // Sign-in may answer unusable input the same way as wrong credentials.
      return finish({ kind: 'deny', denials: path === login.path ? [400, 401, 422] : [400, 422] }, [step('control', signedIn, actor),
        step('attempt', signedIn, actor, { body: body(profile.invalid_bodies, actor) })])
    case 'ERROR_HANDLING':
      need(method !== 'GET', 'Only operations with a body are sent a malformed one.')
      return finish({ kind: 'deny', denials: [400, 415, 422] }, [step('control', signedIn, actor),
        step('attempt', signedIn, actor, { body: '{"broken":' })])
    default:
      throw new Unsupported('This category is not automated yet; test it by hand.')
  }
}

// The accepted suggestions of every version of the target, so both versions get the same cases.
export async function generatedPlan(db: Pool | PoolClient, versionId: string) {
  // One after another: the caller may pass a single connection.
  const { rows: [version] } = await db.query<{ target_id: string }>('SELECT target_id FROM target_versions WHERE id=$1', [versionId])
  const { rows: accepted } = await db.query<Accepted>(`SELECT DISTINCT ON (e.method,e.path_template,p.category) e.method,e.path_template AS path,e.metadata,p.category,p.severity
      FROM test_proposals p JOIN endpoints e ON e.id=p.endpoint_id JOIN target_versions v ON v.id=p.target_version_id
      WHERE p.status='ACCEPTED' AND v.target_id=(SELECT target_id FROM target_versions WHERE id=$1)
      ORDER BY e.method,e.path_template,p.category,p.decided_at DESC`, [versionId])
  const { rows: known } = await db.query<{ key: string }>(`SELECT DISTINCT e.method||' '||e.path_template AS key FROM endpoints e JOIN target_versions v ON v.id=e.target_version_id
      WHERE v.target_id=(SELECT target_id FROM target_versions WHERE id=$1)`, [versionId])
  const profile = version ? await labProfile(version.target_id) : null
  const routes = new Set(known.map(row => row.key))
  const tests: GeneratedTest[] = []
  const skipped: Skipped[] = []
  for (const item of accepted) {
    const { method, path, category, severity } = item
    try {
      need(profile, 'This target has no lab profile (targets/<name>/lab-profile.json).')
      const rule = `ai-${category.toLowerCase()}`
      tests.push({ name: `${method} ${path} ${category}`, checks: [{ method, path, rule, category, severity }], ...build(item, profile, routes) })
    } catch (error) {
      if (!(error instanceof Unsupported)) throw error
      skipped.push({ method, path, category, reason: error.message })
    }
  }
  return { tests, skipped, profile }
}
