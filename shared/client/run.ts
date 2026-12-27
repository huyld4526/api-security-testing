import { capture, evaluate, type Outcome } from './checks.ts'
import { fill } from './wire.ts'
import type { ApiRequest, ApiResponse, Collection, Cookie, Item, RequestAuth, SendResult } from './model.ts'

export type Scopes = { environment: Record<string, string>; collection: Record<string, string>; globals: Record<string, string>; data: Record<string, string>; local: Record<string, string> }
export type ScriptInput = { script: string; event: 'prerequest' | 'test'; request: ApiRequest; response: ApiResponse | null; scopes: Scopes
  info: { requestName: string; requestId: string; iteration: number; iterationCount: number } }
export type ScriptOutput = { tests: Outcome[]; logs: string[]; error: string | null; scopes: Scopes; request: ApiRequest; next?: string | null }
// The browser and the command line bring their own way to send and to run scripts safely.
export type Tools = {
  send: (request: ApiRequest, variables: Record<string, string>, cookies: Cookie[], name: string) => Promise<SendResult>
  script: (input: ScriptInput) => Promise<ScriptOutput>
}
export type Session = { scopes: Scopes; cookies: Cookie[] }
export type Result = { id: string; name: string; folder: string; method: string; url: string; iteration: number
  response: ApiResponse | null; problem: string | null; missing: string[]; tests: Outcome[]; logs: string[]; passed: boolean; next?: string | null }

export const newSession = (environment: Record<string, string> = {}, collection: Record<string, string> = {}): Session =>
  ({ scopes: { environment: { ...environment }, collection: { ...collection }, globals: {}, data: {}, local: {} }, cookies: [] })
// Later entries win, like in Postman.
export const visible = ({ globals, collection, environment, data, local }: Scopes) => ({ ...globals, ...collection, ...environment, ...data, ...local })

export function parentsOf(collection: Collection | null, item: Item | null): Item[] {
  const chain: Item[] = []
  for (let id = item?.parent_id; id && chain.length < 50;) {
    const parent = collection?.items.find(entry => entry.id === id)
    if (!parent) break
    chain.unshift(parent)
    id = parent.parent_id
  }
  return chain
}
export function effectiveAuth(own: RequestAuth, parents: Item[], collection: Collection | null): RequestAuth {
  const chain = [own, ...parents.map(item => item.definition.auth).reverse(), ...collection ? [collection.definition.auth] : []]
  return chain.find(auth => auth.type !== 'inherit') ?? { type: 'none' }
}

type Job = { request: ApiRequest; name: string; item: Item | null; collection: Collection | null; iteration?: number; iterations?: number }
export async function execute({ request, name, item, collection, iteration = 0, iterations = 1 }: Job, session: Session, tools: Tools): Promise<Result> {
  const parents = parentsOf(collection, item)
  let current: ApiRequest = { ...request, auth: effectiveAuth(request.auth, parents, collection) }
  const result: Result = { id: item?.id ?? '', name, folder: parents.map(parent => parent.name).join(' / '), method: request.method, url: request.url, iteration,
    response: null, problem: null, missing: [], tests: [], logs: [], passed: false }
  session.scopes.local = {}
  const info = { requestName: name, requestId: item?.id ?? '', iteration, iterationCount: iterations }
  async function scripts(event: 'prerequest' | 'test', response: ApiResponse | null) {
    const pick = (source: { before: string; after: string }) => event === 'prerequest' ? source.before : source.after
    for (const script of [...collection ? [pick(collection.definition)] : [], ...parents.map(parent => pick(parent.definition)), pick(request)]) {
      if (!script.trim()) continue
      const output = await tools.script({ script, event, request: current, response, scopes: session.scopes, info })
      session.scopes = output.scopes
      if (event === 'prerequest') current = output.request
      result.tests.push(...output.tests)
      result.logs.push(...output.logs)
      if (output.next !== undefined) result.next = output.next
      if (output.error) { result.tests.push({ name: event === 'prerequest' ? 'Pre-request script' : 'Test script', passed: false, detail: output.error }); return false }
    }
    return true
  }
  // Sending after a broken preparation would test something else than intended.
  if (!await scripts('prerequest', null)) { result.problem = 'The script before the request failed.'; return result }
  const answer = await tools.send(current, visible(session.scopes), session.cookies, name)
  if ('problem' in answer) return { ...result, problem: answer.problem, missing: answer.missing ?? [] }
  session.cookies = answer.cookies
  result.response = answer.response
  result.url = answer.response.sent.url
  const found = capture(request.captures, answer.response)
  Object.assign(session.scopes.environment, found)
  for (const wanted of request.captures) if (wanted.enabled && wanted.name.trim() && !(wanted.name.trim() in found)) result.tests.push({ name: `${wanted.name} ← ${wanted.path}`, passed: false, detail: '–' })
  result.tests.push(...evaluate(request.checks, answer.response, text => fill(text, key => visible(session.scopes)[key], new Set())))
  await scripts('test', answer.response)
  result.passed = result.tests.every(item => item.passed)
  return result
}

// Requests in the order they are shown: folders and requests mixed, depth first.
export function requestsIn(collection: Collection, from: string | null = null): Item[] {
  const walk = (parent: string | null): Item[] => collection.items.filter(item => item.parent_id === parent)
    .flatMap(item => item.kind === 'folder' ? walk(item.id) : [item])
  const start = collection.items.find(item => item.id === from)
  return start?.kind === 'request' ? [start] : walk(from)
}

export type RunOptions = { collection: Collection; items: Item[]; session: Session; tools: Tools; rows?: Record<string, string>[]; iterations?: number; delay?: number
  bail?: boolean; signal: AbortSignal; onResult: (result: Result) => void }
export async function runAll({ collection, items, session, tools, rows = [], iterations = rows.length || 1, delay = 0, bail = false, signal, onResult }: RunOptions) {
  let sent = 0
  for (let iteration = 0; iteration < iterations; iteration++) {
    session.scopes.data = rows.length ? { ...rows[Math.min(iteration, rows.length - 1)] } : {}
    for (let index = 0; index < items.length;) {
      if (signal.aborted) return
      // A script that jumps back forever must end somewhere.
      if (++sent > 10_000) throw new Error('The run was stopped after 10,000 requests.')
      const item = items[index]
      const result = await execute({ request: item.definition as ApiRequest, name: item.name, item, collection, iteration, iterations }, session, tools)
      if (signal.aborted) return
      onResult(result)
      if (bail && !result.passed) return
      if (result.next === null) break
      const jump = result.next === undefined ? -1 : items.findIndex(entry => entry.name === result.next || entry.id === result.next)
      index = jump >= 0 ? jump : index + 1
      if (delay && (index < items.length || iteration + 1 < iterations)) await new Promise(done => setTimeout(done, delay))
    }
  }
}

export function toJUnit(name: string, results: Result[]) {
  const escape = (value: string) => value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"']/g, char => `&#${char.charCodeAt(0)};`)
  const suites = results.map(result => {
    // A request without checks still has to appear, as one case that says whether it was answered.
    const cases = result.problem ? [{ name: 'request', passed: false, detail: result.problem }] : result.tests.length ? result.tests : [{ name: 'request', passed: true, detail: '' }]
    return `  <testsuite name="${escape([result.folder, result.name].filter(Boolean).join(' / '))}" tests="${cases.length}" failures="${cases.filter(item => !item.passed).length}" time="${(result.response?.time ?? 0) / 1000}">
${cases.map(item => `    <testcase name="${escape(item.name)}">${item.passed ? '' : `<failure message="${escape(item.detail)}"/>`}</testcase>`).join('\n')}
  </testsuite>`
  })
  return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="${escape(name)}">\n${suites.join('\n')}\n</testsuites>\n`
}

// Data for iterations: a JSON array of objects, or CSV with a header line.
export function readRows(text: string, fileName: string): Record<string, string>[] {
  const word = (value: unknown) => typeof value === 'string' ? value : JSON.stringify(value)
  if (/\.json$/i.test(fileName)) {
    const data: unknown = JSON.parse(text)
    if (!Array.isArray(data) || data.some(row => typeof row !== 'object' || row === null)) throw new Error('Expected a list of objects.')
    return data.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, word(value)])))
  }
  const table: string[][] = [[]]
  let cell = ''
  let quoted = false
  const source = text.replace(/^\ufeff/, '')
  for (let at = 0; at < source.length; at++) {
    const char = source[at]
    if (quoted) { if (char !== '"') cell += char; else if (source[at + 1] === '"') { cell += '"'; at++ } else quoted = false }
    else if (char === '"') quoted = true
    else if (char === ',') { table.at(-1)!.push(cell); cell = '' }
    else if (char === '\n') { table.at(-1)!.push(cell.replace(/\r$/, '')); cell = ''; table.push([]) }
    else cell += char
  }
  table.at(-1)!.push(cell)
  const [head, ...rows] = table.filter(row => row.some(value => value !== ''))
  return rows.map(row => Object.fromEntries(head.map((name, index) => [name.trim(), row[index] ?? ''])))
}
