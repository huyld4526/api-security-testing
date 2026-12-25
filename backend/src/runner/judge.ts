import { z } from 'zod'
import type { CheckId, Suite } from '../../../shared/suite.ts'
import type { observations, ReportCheck } from '../../../shared/report.ts'

// The part of targets/mobile-demo/tests/conftest.py's evidence file that verdicts depend on.
export const evidenceSchema = z.object({
  tests: z.array(z.object({
    test_id: z.string(),
    actual_result: z.object({ responses: z.array(z.object({
      method: z.string(), endpoint: z.string(), response_status: z.int(),
      allow_origin: z.string().nullable(), response_body: z.unknown(),
    })) }),
  })),
})
type Call = z.infer<typeof evidenceSchema>['tests'][number]['actual_result']['responses'][number]
type Observation = typeof observations[number]
type Verdict = { result: 'PASS' | 'FAIL' | 'ERROR'; status?: number; observed?: Observation }
type Judge = { actor: 'USER_A' | 'USER_B' | 'SYSTEM'; expected: Observation; verdict: (calls: Call[]) => Verdict }

const ok = (call?: Call) => call !== undefined && call.response_status >= 200 && call.response_status < 300
const field = (call: Call | undefined, name: string) =>
  call?.response_body && typeof call.response_body === 'object' ? (call.response_body as Record<string, unknown>)[name] : undefined
const find = (calls: Call[], method: string, endpoint: string) =>
  calls.filter(call => call.method === method && call.endpoint === endpoint)
const undecided = (call?: Call): Verdict => ({ result: 'ERROR', status: call?.response_status })

// "Denied" only counts when the matching legitimate request worked; otherwise the
// target may simply be broken.
function mustDeny(attempt: Call | undefined, denials: number[], legitimate: boolean): Verdict {
  if (ok(attempt)) return { result: 'FAIL', status: attempt!.response_status, observed: 'ALLOWED' }
  if (attempt && denials.includes(attempt.response_status) && legitimate) {
    return { result: 'PASS', status: attempt.response_status, observed: 'DENIED' }
  }
  return undecided(attempt)
}

// pytest's own pass/fail is not a verdict: on v1 a test passes when the planted flaw is
// still there. Each judge reads what the target answered, in the order the test asked.
const judges: Record<CheckId, Judge> = {
  'bola-profile': { actor: 'USER_A', expected: 'DENIED', verdict: calls =>
    mustDeny(find(calls, 'GET', '/api/users/2')[0], [403, 404], ok(find(calls, 'GET', '/api/users/1')[0])) },
  'bola-order': { actor: 'USER_A', expected: 'DENIED', verdict: calls =>
    mustDeny(find(calls, 'GET', '/api/orders/1002')[0], [403, 404], ok(find(calls, 'GET', '/api/orders/1001')[0])) },
  // The engine has to finish within 90 seconds, so its collection relies on the own profile
  // it has already read instead of sending one more update.
  'bola-update': { actor: 'USER_A', expected: 'DENIED', verdict: calls =>
    mustDeny(find(calls, 'PATCH', '/api/users/2')[0], [403, 404],
      [...find(calls, 'PATCH', '/api/users/1'), ...find(calls, 'GET', '/api/users/1')].some(ok)) },
  jwt: { actor: 'USER_A', expected: 'DENIED', verdict: calls => {
    const [session, fresh, expired, forged] = find(calls, 'GET', '/api/users/1')
    // The fresh token proves that the test signs with the target's key.
    if (!ok(session) || !ok(fresh)) return undecided(fresh)
    const first = mustDeny(expired, [401, 403], true)
    return first.result === 'PASS' ? mustDeny(forged, [401, 403], true) : first
  } },
  bfla: { actor: 'USER_A', expected: 'DENIED', verdict: calls => {
    const [user, admin] = find(calls, 'GET', '/api/admin/users')
    return mustDeny(user, [403, 404], ok(admin))
  } },
  // One session has one account, so the control is that account's own profile.
  'bfla-session': { actor: 'USER_A', expected: 'DENIED', verdict: calls =>
    mustDeny(find(calls, 'GET', '/api/admin/users')[0], [403], ok(find(calls, 'GET', '/api/users/1')[0])) },
  'mass-assignment': { actor: 'USER_B', expected: 'DENIED', verdict: calls => {
    const [change] = find(calls, 'PATCH', '/api/users/2')
    const [after] = find(calls, 'GET', '/api/users/2')
    if (!ok(change)) return mustDeny(change, [400, 403, 422], ok(after) && field(after, 'role') === 'user')
    const role = field(after, 'role') ?? field(change, 'role')
    if (role === 'admin') return { result: 'FAIL', status: change.response_status, observed: 'ALLOWED' }
    return role === 'user' ? { result: 'PASS', status: change.response_status, observed: 'DENIED' } : undecided(change)
  } },
  'input-register': { actor: 'SYSTEM', expected: 'DENIED', verdict: calls => {
    const [weak, valid] = find(calls, 'POST', '/api/register')
    return mustDeny(weak, [400, 422], ok(valid))
  } },
  'input-email': { actor: 'USER_A', expected: 'DENIED', verdict: calls => {
    const [malformed, valid] = find(calls, 'PATCH', '/api/users/1')
    return mustDeny(malformed, [400, 422], ok(valid))
  } },
  'property-exposure': { actor: 'USER_A', expected: 'REDACTED', verdict: calls => {
    const [profile] = find(calls, 'GET', '/api/users/1')
    if (!ok(profile) || field(profile, 'id') === undefined) return undecided(profile)
    const exposed = ['password', 'is_admin'].some(name => field(profile, name) !== undefined)
    return { result: exposed ? 'FAIL' : 'PASS', status: profile.response_status, observed: exposed ? 'EXPOSED' : 'REDACTED' }
  } },
  'debug-config': { actor: 'SYSTEM', expected: 'DENIED', verdict: calls =>
    mustDeny(find(calls, 'GET', '/debug/config')[0], [401, 403, 404], true) },
  'cors-origin': { actor: 'SYSTEM', expected: 'ABSENT', verdict: calls => {
    const [listed, unlisted] = find(calls, 'GET', '/health')
    const open = [listed, unlisted].find(call => call?.allow_origin === '*') ?? (unlisted?.allow_origin ? unlisted : undefined)
    if (ok(open)) return { result: 'FAIL', status: open!.response_status, observed: 'PRESENT' }
    return ok(listed) && listed.allow_origin && ok(unlisted)
      ? { result: 'PASS', status: unlisted.response_status, observed: 'ABSENT' } : undecided(unlisted)
  } },
  'cors-preflight': { actor: 'SYSTEM', expected: 'VALID', verdict: calls => {
    const [preflight] = find(calls, 'OPTIONS', '/api/login')
    if (!preflight || preflight.response_status >= 500) return undecided(preflight)
    const valid = ok(preflight) && preflight.allow_origin === 'http://localhost:5173'
    return { result: valid ? 'PASS' : 'FAIL', status: preflight.response_status, observed: valid ? 'VALID' : 'INVALID' }
  } },
}

export function judgeSuite(suite: Suite, evidence: z.infer<typeof evidenceSchema>, executed: { name: string }[]): ReportCheck[] {
  const names = new Set(executed.map(test => test.name))
  return suite.tests.flatMap(test => {
    const calls = evidence.tests.find(item => item.test_id === test.name)?.actual_result.responses ?? []
    return test.checks.map(({ id, rule, method, path, category, severity }): ReportCheck => {
      const check = { rule_id: rule, method, endpoint: path, category, severity }
      if (!names.has(test.name)) return { ...check, result: 'SKIPPED' }
      const { actor, expected, verdict } = judges[id]
      const { result, status, observed } = verdict(calls)
      return { ...check, result, status_code: status, evidence: observed && { actor, expected, observed } }
    })
  })
}
