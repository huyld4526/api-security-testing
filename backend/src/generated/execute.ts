import type { ReportCheck } from '../../../shared/report.ts'
import type { GeneratedTest, Rule, Step } from './plan.ts'
import type { LabProfile } from './profile.ts'

type Answer = { status?: number; body: unknown }
type Verdict = Pick<ReportCheck, 'result' | 'status_code'> & { evidence?: ReportCheck['evidence'] }
const maxBody = 256 * 1024

const ok = (answer?: Answer) => answer?.status !== undefined && answer.status >= 200 && answer.status < 300
const fieldsOf = (body: unknown): Record<string, unknown>[] =>
  (Array.isArray(body) ? body : [body]).filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)

export function judge(rule: Rule, answers: Partial<Record<Step['use'], Answer>>): Verdict {
  const { control, attempt, verify } = answers
  const decided = (result: 'PASS' | 'FAIL', answer: Answer, expected: 'DENIED' | 'REDACTED', observed: 'DENIED' | 'ALLOWED' | 'EXPOSED' | 'REDACTED'): Verdict =>
    ({ result, status_code: answer.status, evidence: { actor: 'USER_A', expected, observed } })
  const undecided = (answer?: Answer): Verdict => ({ result: 'ERROR', status_code: answer?.status })

  if (rule.kind === 'expose') {
    const items = fieldsOf(control?.body)
    if (!ok(control) || !items.length) return undecided(control)
    const exposed = items.some(item => rule.fields.some(name => item[name] !== undefined))
    return decided(exposed ? 'FAIL' : 'PASS', control!, 'REDACTED', exposed ? 'EXPOSED' : 'REDACTED')
  }
  if (rule.kind === 'assign') {
    const [stored] = fieldsOf(verify?.body)
    if (!ok(verify) || !stored || attempt?.status === undefined) return undecided(attempt)
    if (Object.entries(rule.values).some(([name, value]) => stored[name] === value)) return decided('FAIL', attempt, 'DENIED', 'ALLOWED')
    // Refused outright, or accepted with the privileged fields ignored.
    return ok(attempt) || [400, 403, 422].includes(attempt.status) ? decided('PASS', attempt, 'DENIED', 'DENIED') : undecided(attempt)
  }
  if (ok(attempt)) return decided('FAIL', attempt!, 'DENIED', 'ALLOWED')
  // A refusal only counts when the legitimate request worked; otherwise the target may be broken.
  return attempt?.status !== undefined && rule.denials.includes(attempt.status) && ok(control)
    ? decided('PASS', attempt, 'DENIED', 'DENIED') : undecided(attempt)
}

export async function executeTest(base: string, test: GeneratedTest, profile: LabProfile, signal: AbortSignal): Promise<ReportCheck> {
  async function send(method: string, path: string, body?: string, token?: string): Promise<Answer> {
    try {
      const response = await fetch(base + path, { method, body, redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
        headers: { ...(body === undefined ? {} : { 'Content-Type': 'application/json' }), ...(token ? { Authorization: `Bearer ${token}` } : {}) } })
      const text = await response.text()
      let parsed: unknown = null
      if (text.length <= maxBody) try { parsed = JSON.parse(text) } catch { /* not JSON */ }
      return { status: response.status, body: parsed }
    } catch {
      // Refused by the gateway, or the target did not answer: never counted as a denial.
      return { body: null }
    }
  }
  const tokens = new Map<string, string>()
  const { login } = profile
  for (const account of test.accounts) {
    const answer = await send('POST', login.path, JSON.stringify({ [login.username_field]: account, [login.password_field]: profile.accounts[account].password }))
    const [fields] = fieldsOf(answer.body)
    const token = fields?.[login.token_field]
    if (ok(answer) && typeof token === 'string') tokens.set(account, token)
  }
  const [{ rule, method, path, category, severity }] = test.checks
  const check = { rule_id: rule, method, endpoint: path, category, severity }
  if (tokens.size !== test.accounts.length) return { ...check, result: 'ERROR' }
  const answers: Partial<Record<Step['use'], Answer>> = {}
  for (const step of test.steps) answers[step.use] = await send(step.method, step.path, step.body, step.account ? tokens.get(step.account) : undefined)
  return { ...check, ...judge(test.rule, answers) }
}

export const skippedCheck = ({ checks: [{ rule, method, path, category, severity }] }: Pick<GeneratedTest, 'checks'>): ReportCheck =>
  ({ rule_id: rule, method, endpoint: path, category, severity, result: 'SKIPPED' })
