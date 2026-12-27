// Runs a collection without the Portal, for example in a build pipeline.
// npm run client -- collection.json [-e environment.json] [-d rows.csv] [--var name=value] [--folder name]
//                   [-n iterations] [--delay ms] [--bail] [--junit report.xml]
import { readFile, writeFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { ConvertError, readPostmanCollection, readPostmanEnvironment, withIds } from '../../../shared/client/convert.ts'
import type { SendResult } from '../../../shared/client/model.ts'
import { newSession, readRows, requestsIn, runAll, toJUnit, type Result, type Tools } from '../../../shared/client/run.ts'
import { buildWire } from '../../../shared/client/wire.ts'
import { exchange, problemOf } from './exchange.ts'
import { OAuthTokens } from './oauth.ts'
import { runScript } from './scripts.ts'

const stop = (message: string): never => { console.error(message); process.exit(2) }
// npm changes the folder; people mean files next to where they typed the command.
const file = (path: string) => resolve(process.env.INIT_CWD ?? '.', path)
const json = async (path: string): Promise<unknown> => {
  try { return JSON.parse((await readFile(file(path), 'utf8')).replace(/^\ufeff/, '')) } catch { return stop(`${path} cannot be read as JSON.`) }
}

const { values: options, positionals: [path] } = parseArgs({ allowPositionals: true, options: { environment: { type: 'string', short: 'e' }, data: { type: 'string', short: 'd' },
  var: { type: 'string', multiple: true }, folder: { type: 'string' }, iterations: { type: 'string', short: 'n' }, delay: { type: 'string' }, bail: { type: 'boolean' }, junit: { type: 'string' } } })
if (!path) stop('Name the collection file: npm run client -- collection.json')

const controller = new AbortController()
process.once('SIGINT', () => controller.abort())
const oauth = new OAuthTokens()
const send: Tools['send'] = async (request, variables, cookies): Promise<SendResult> => {
  try {
    const lookup = (name: string): string | undefined => variables[name]
    const first = buildWire(request, request.auth, lookup)
    if (first.missing.length) return { problem: `These variables have no value: ${first.missing.join(', ')}.`, missing: first.missing }
    const token = request.auth.type === 'oauth2' ? await oauth.token('', oauth.resolve(request.auth, lookup), async () => null, controller.signal) : undefined
    return await exchange(token ? buildWire(request, request.auth, lookup, token) : first, { redirects: request.redirects, cookies, resolve: async () => null, signal: controller.signal })
  } catch (error) {
    const problem = problemOf(error)
    if (problem === null) throw error
    return { problem }
  }
}

try {
  const collection = withIds(readPostmanCollection(await json(path)).collection)
  const environment = options.environment ? readPostmanEnvironment(await json(options.environment)) : null
  const given = Object.fromEntries((options.var ?? []).map(item => { const at = item.indexOf('='); return at > 0 ? [item.slice(0, at), item.slice(at + 1)] : stop('Write --var as name=value.') }))
  // Secrets come from the pipeline: N52_VAR_token=... sets {{token}}.
  const secret = Object.fromEntries(Object.entries(process.env).filter(([name]) => name.startsWith('N52_VAR_')).map(([name, value]) => [name.slice(8), value ?? '']))
  const session = newSession({ ...Object.fromEntries(environment?.variables.filter(item => item.value).map(item => [item.name, item.value]) ?? []), ...environment?.secrets, ...secret, ...given },
    Object.fromEntries(collection.variables.map(item => [item.name, item.value])))
  const folder = options.folder ? collection.items.find(item => item.name === options.folder) ?? stop(`There is no folder or request called "${options.folder}".`) : null
  const rows = options.data ? readRows(await readFile(file(options.data), 'utf8'), options.data) : []
  const count = (value: string | undefined) => { const number = Number(value); return value === undefined ? undefined : Number.isInteger(number) && number >= 0 ? number : stop(`"${value}" is not a whole number.`) }
  const items = requestsIn(collection, folder?.id ?? null)
  if (!items.length) stop('There is no request to run.')
  const results: Result[] = []
  const tools: Tools = { send, script: input => runScript(input, (request, variables) => send(request, variables, session.cookies, '')) }
  await runAll({ collection, items, session, tools, rows, iterations: count(options.iterations) || undefined, delay: count(options.delay), bail: options.bail, signal: controller.signal, onResult: result => {
    results.push(result)
    // The address as written: the final one may contain a key.
    const address = collection.items.find(item => item.id === result.id)?.definition
    console.log(`${result.passed ? 'ok  ' : 'FAIL'} ${[result.folder, result.name].filter(Boolean).join(' / ')}  ${result.method} ${address && 'url' in address ? address.url : ''}  ${result.response ? `${result.response.status} ${result.response.time} ms` : result.problem}`)
    for (const item of result.tests) if (!item.passed) console.log(`       ${item.name}${item.detail && `: ${item.detail}`}`)
    for (const line of result.logs) console.log(`       > ${line}`)
  } })
  if (options.junit) await writeFile(file(options.junit), toJUnit(collection.name || basename(path), results))
  const failed = results.filter(item => !item.passed).length
  const tests = results.flatMap(item => item.tests)
  console.log(`\n${results.length} requests, ${failed} failed. ${tests.length} checks, ${tests.filter(item => !item.passed).length} failed.`)
  process.exit(failed || controller.signal.aborted ? 1 : 0)
} catch (error) {
  if (error instanceof ConvertError) stop(error.message)
  throw error
}
