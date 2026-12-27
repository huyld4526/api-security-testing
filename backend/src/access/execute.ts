import type { AccessProfile, AccessTest, Note, Slot } from '../../../shared/apiAccess.ts'
import type { StoredCheck } from '../reports/store.ts'
import { sourcesOf } from './plan.ts'

export type Answer = { status?: number; body: unknown; text: string }
type Verdict = { result: 'PASS' | 'FAIL' | 'ERROR'; note: Note; answer?: Answer; detail?: string }
const maxBody = 1024 * 1024
const unusable: Answer = { body: null, text: '' }

const ok = (answer: Answer) => answer.status !== undefined && answer.status >= 200 && answer.status < 300
// Some APIs hide what exists behind 404 or send people to a sign-in page.
const refused = (answer: Answer) => [301, 302, 303, 307, 308, 401, 403, 404].includes(answer.status ?? 0)
const changing = /time|date|expires|nonce|trace|request_?id|_at$|[a-z]At$/i
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

// The content of an answer as "path=value", without order and without values that change on every call.
export function contentOf({ body, text }: Answer): Set<string> {
  if (body === null || typeof body !== 'object') return new Set(text.trim() ? [`text=${text.trim()}`] : [])
  const found = new Set<string>()
  const visit = (value: unknown, path: string, depth: number) => {
    if (found.size >= 5000 || depth > 12) return
    if (Array.isArray(value)) for (const item of value) visit(item, `${path}[]`, depth + 1)
    else if (isObject(value)) for (const [name, item] of Object.entries(value)) { if (!changing.test(name)) visit(item, `${path}.${name}`, depth + 1) }
    else if (value !== null && value !== '' && typeof value !== 'boolean') found.add(`${path}=${value}`)
  }
  visit(body, '', 0)
  return found
}

// Did the second answer carry the protected data of the first? A success code alone says nothing:
// many APIs answer 200 with an error message, or with the caller's own data.
export function compare(protectedAnswer: Answer, attempt: Answer, ordinary: Answer | null): 'same' | 'part' | 'other' | 'generic' | 'empty' {
  const content = contentOf(protectedAnswer)
  if (!content.size) return 'empty'
  const common = ordinary ? contentOf(ordinary) : new Set<string>()
  const telling = [...content].filter(item => !common.has(item))
  if (!telling.length) return 'generic'
  const received = contentOf(attempt)
  const share = telling.filter(item => received.has(item)).length / telling.length
  return share >= .5 ? 'same' : share > 0 ? 'part' : 'other'
}

// Matched without separators: password_hash, jwtSecret and "Private-Key" are the same idea.
const secretName = /^(?:pass|passwd|pwd|salt|cvv|cvc|otp|pin)$|(?:password|passwd|passphrase)(?:hash|digest|salt)?$|(?:secret|secretkey|privatekey|signingkey|encryptionkey|passhash)$/
export function secretFields(body: unknown): string[] {
  const found = new Set<string>()
  const visit = (value: unknown, path: string, depth: number) => {
    if (depth > 12) return
    if (Array.isArray(value)) { for (const item of value.slice(0, 200)) visit(item, `${path}[]`, depth + 1); return }
    if (!isObject(value)) return
    for (const [name, item] of Object.entries(value)) {
      const here = path ? `${path}.${name}` : name
      const shown = (typeof item === 'string' && item !== '' && !/^[*•xX.]+$|redacted|hidden|masked/i.test(item)) || typeof item === 'number'
      if (shown && secretName.test(name.toLowerCase().replace(/[^a-z0-9]/g, ''))) found.add(here)
      visit(item, here, depth + 1)
    }
  }
  visit(body, '', 0)
  return [...found].slice(0, 20)
}

// What only the wrong caller's answer can tell. `before` is the rightful caller's answer.
function judgeAttempt(before: Answer, attempt: Answer, ordinary: Answer | null, broken: Note): Verdict {
  if (!ok(before)) return { result: 'ERROR', note: 'control-failed', answer: before }
  if (refused(attempt)) return { result: 'PASS', note: 'refused', answer: attempt }
  if (!ok(attempt)) return { result: 'ERROR', note: 'unexpected', answer: attempt }
  switch (compare(before, attempt, ordinary)) {
    case 'same': return { result: 'FAIL', note: broken, answer: attempt }
    case 'other': return { result: 'PASS', note: 'other-content', answer: attempt }
    case 'part': return { result: 'ERROR', note: 'partial', answer: attempt }
    case 'generic': return { result: 'ERROR', note: 'generic', answer: attempt }
    case 'empty': return { result: 'ERROR', note: 'empty', answer: attempt }
  }
}

// `shared`: there are objects, but both accounts list the same ones.
class NoObject extends Error {
  readonly shared: boolean
  constructor(shared = false) { super(); this.shared = shared }
}
class NoLogin extends Error {}

// One run against one API. Every request is a GET, apart from signing in, and the same
// question is asked once however many checks need the answer.
export function accessSession({ base, profile, secrets, readable, signal }: { base: string; profile: AccessProfile; secrets: Map<Slot, string>; readable: Set<string>; signal: AbortSignal }) {
  const { auth } = profile
  const answers = new Map<string, Promise<Answer>>()
  const headers = new Map<Slot, Promise<Record<string, string>>>()
  const accounts = new Map(profile.accounts.map(account => [account.slot, account]))

  async function send(path: string, init: RequestInit): Promise<Answer> {
    try {
      const response = await fetch(base + path, { ...init, redirect: 'manual', signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]) })
      const text = await response.text()
      if (text.length > maxBody) return { status: response.status, body: null, text: '' }
      let body: unknown = null
      try { body = JSON.parse(text) } catch { /* compared as text */ }
      return { status: response.status, body, text }
    } catch {
      return unusable
    }
  }

  async function signIn(slot: Slot): Promise<Record<string, string>> {
    const secret = secrets.get(slot)
    if (!secret) throw new NoLogin()
    if (auth.kind === 'header') return { [auth.name]: secret }
    if (auth.kind === 'bearer') return { Authorization: `Bearer ${secret.replace(/^Bearer\s+/i, '')}` }
    const answer = await send(auth.path, { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ [auth.username_field]: accounts.get(slot)?.username, [auth.password_field]: secret }) })
    const token = auth.token_field.split('.').reduce<unknown>((value, name) => isObject(value) ? value[name] : undefined, answer.body)
    if (!ok(answer) || typeof token !== 'string') throw new NoLogin()
    return { Authorization: `Bearer ${token}` }
  }
  function credentials(slot: Slot) {
    if (!headers.has(slot)) headers.set(slot, signIn(slot))
    return headers.get(slot)!
  }

  // Changes the token just enough that a server which checks it must refuse.
  const spoil = (value: string) => {
    const at = Math.max(0, value.length - 6)
    return value.slice(0, at) + [...value.slice(at)].map(char => char === 'A' ? 'B' : 'A').join('')
  }
  function get(caller: Slot | 'nobody' | 'invalid', path: string) {
    const key = `${caller} ${path}`
    if (!answers.has(key)) answers.set(key, (async () => {
      const own = caller === 'nobody' ? {} : await credentials(caller === 'invalid' ? 'user-a' : caller)
      const sent = caller === 'invalid' ? Object.fromEntries(Object.entries(own).map(([name, value]) => [name, spoil(value)])) : own
      return send(path, { headers: { Accept: 'application/json', ...sent } })
    })())
    return answers.get(key)!
  }

  // Lists come as an array or wrapped: { "data": [...] }, { "result": { "items": [...] } }.
  function items(body: unknown, depth = 0): Record<string, unknown>[] {
    if (Array.isArray(body)) return body.filter(isObject)
    if (!isObject(body) || depth > 2) return []
    for (const value of Object.values(body)) {
      const found = items(value, depth + 1)
      if (found.length) return found
    }
    return []
  }
  function idOf(item: Record<string, unknown>, name: string) {
    const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '')
    const entries = Object.entries(item)
    const value = (entries.find(([key]) => plain(key) === plain(name)) ?? entries.find(([key]) => /^_?(?:id|uuid|guid)$/i.test(key)))?.[1]
    return (typeof value === 'string' || typeof value === 'number') && /^[A-Za-z0-9._~@-]{1,200}$/.test(String(value)) ? String(value) : null
  }
  const other = (slot: Slot): Slot | null => slot === 'user-a' ? 'user-b' : slot === 'user-b' ? 'user-a' : null

  // The path with the values of an account: entered by hand, from its own profile page, or
  // from the first entry of its list that the other account does not see. Checks that are
  // not about ownership also take a shared entry.
  async function fill(path: string, query: string[], slot: Slot, exclusive = true): Promise<string> {
    const objects = accounts.get(slot)?.objects ?? {}
    const segments = path.split('/')
    for (const { key, index, list, own } of sourcesOf(path, readable)) {
      const name = segments[index].slice(1, -1)
      let value: string | null = objects[key] ?? null
      if (!value && own) {
        const page = (await get(slot, own)).body
        const holder = isObject(page) ? [page, ...Object.values(page).filter(isObject)].find(item => idOf(item, name)) : undefined
        value = holder ? idOf(holder, name) : null
      }
      if (!value && list && slot !== 'admin') {
        const ids = async (reader: Slot) => {
          const from = await fill(list, [], reader, exclusive)
          return items((await get(reader, from)).body).map(item => idOf(item, name)).filter(id => id !== null)
        }
        const mine = await ids(slot)
        const rival = other(slot)
        const theirs = new Set(rival && accounts.has(rival) ? await ids(rival).catch(error => { if (error instanceof NoObject) return []; throw error }) : [])
        value = mine.find(id => !theirs.has(id)) ?? null
        if (!value && mine.length) {
          if (exclusive) throw new NoObject(true)
          value = mine[0]
        }
      }
      if (!value) throw new NoObject()
      segments[index] = value
    }
    const search = query.map(name => {
      if (!objects[name]) throw new NoObject()
      return `${encodeURIComponent(name)}=${encodeURIComponent(objects[name])}`
    }).join('&')
    return segments.join('/') + (search && `?${search}`)
  }

  async function decide({ kind, path, query, reader }: AccessTest): Promise<Verdict & { request: string }> {
    const target = await fill(path, query, kind === 'ownership' ? 'user-b' : reader, kind === 'ownership')
    const request = (caller: string) => `GET ${target}\n[${caller}]`
    if (kind === 'secret-fields') {
      const answer = await get(reader, target)
      if (!ok(answer)) return { result: 'ERROR', note: 'control-failed', answer, request: request(reader) }
      const names = secretFields(answer.body)
      return { ...names.length ? { result: 'FAIL', note: 'secret-fields', detail: names.join(', ') } : { result: 'PASS', note: 'clean' }, answer, request: request(reader) }
    }
    if (kind === 'no-session') return { ...judgeAttempt(await get(reader, target), await get('nobody', target), null, 'open-access'), request: request('no credentials') }
    if (kind === 'invalid-token') return { ...judgeAttempt(await get(reader, target), await get('invalid', target), null, 'token-ignored'), request: request('invalid token') }
    if (kind === 'admin') return { ...judgeAttempt(await get('admin', target), await get('user-a', target), null, 'admin-open'), request: request('user-a') }

    const mine = await get('user-a', await fill(path, query, 'user-a'))
    const verdict = judgeAttempt(await get('user-b', target), await get('user-a', target), ok(mine) ? mine : null, 'leaked')
    // A refusal proves something only if this account can read its own object.
    if (verdict.result === 'PASS' && !ok(mine)) return { result: 'ERROR', note: 'control-failed', answer: mine, request: request('user-a') }
    if (verdict.result === 'FAIL') {
      const open = await get('nobody', target)
      if (ok(open) && compare(await get('user-b', target), open, null) === 'same') return { result: 'ERROR', note: 'public', answer: open, request: request('no credentials') }
    }
    return { ...verdict, request: request('user-a, object of user-b') }
  }

  return async function check(test: AccessTest): Promise<StoredCheck> {
    const [{ rule, method, path, category, severity }] = test.checks
    const base = { rule_id: rule, method, endpoint: path, category, severity }
    try {
      const { result, note, answer, detail, request } = await decide(test)
      const expected = test.kind === 'secret-fields' ? 'REDACTED' as const : 'DENIED' as const
      const observed = result === 'ERROR' ? undefined : test.kind === 'secret-fields' ? (result === 'FAIL' ? 'EXPOSED' as const : 'REDACTED' as const) : result === 'FAIL' ? 'ALLOWED' as const : 'DENIED' as const
      return { ...base, result, status_code: answer?.status, note: `note:${note}`, request, detail,
        evidence: observed && { actor: test.kind === 'no-session' || test.kind === 'invalid-token' || test.reader === 'admin' && test.kind === 'secret-fields' ? 'SYSTEM' : 'USER_A', expected, observed } }
    } catch (error) {
      if (error instanceof NoLogin) return { ...base, result: 'ERROR', note: 'note:login-failed' }
      if (error instanceof NoObject) return { ...base, ...error.shared ? { result: 'SKIPPED', note: 'note:shared' } : { result: 'ERROR', note: 'note:no-object' } }
      throw error
    }
  }
}
