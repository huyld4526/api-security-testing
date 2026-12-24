import { execFile, spawn } from 'node:child_process'
import { createHmac, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { z } from 'zod'
import { routeMatcher } from './gateway.ts'
import { RunError, type SuiteRunner } from './run.ts'

// Drives engine/ through its documented REST v2 (engine/docs/API-CONTRACT.md). The engine only
// accepts a target container without any network, so each run gets a throwaway copy of the lab
// image; the lab on 127.0.0.1 is not touched.
const root = fileURLToPath(new URL('../../../', import.meta.url))
const engineDirectory = join(root, 'engine')
const collectionFile = join(root, 'targets/mobile-demo/postman/mobile-access.postman_collection.json')
const host = 'mobile.test:18080'
const label = 'n52.engine-target'
const setupHint = 'Run "npm run engine:setup" and "npm run lab:up" once, with Docker running.'

const stepSchema = z.looseObject({ request: z.looseObject({ method: z.string(), url: z.string(),
  auth: z.looseObject({ type: z.string() }).optional() }) })
const collectionSchema = z.looseObject({ item: z.array(z.looseObject({ name: z.string(), item: z.array(stepSchema) })) })
const outcomeSchema = z.union([
  z.object({ error: z.object({ code: z.string() }) }),
  z.object({ evidenceStatus: z.string(), result: z.object({ status: z.string(), requests: z.array(z.object({
    method: z.string(), response: z.object({ statusCode: z.int() }).nullable(),
  })) }) }),
])

// Neither child sees the Portal's own credentials.
function childEnvironment(extra: NodeJS.ProcessEnv) {
  const env: NodeJS.ProcessEnv = { ...extra }
  for (const name of ['PATH', 'SYSTEMROOT', 'TEMP', 'TMP', 'HOME', 'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA',
    'PROGRAMFILES', 'DOCKER_HOST', 'DOCKER_CONTEXT', 'DOCKER_CONFIG']) if (process.env[name]) env[name] = process.env[name]
  return env
}
const run = promisify(execFile)
const docker = async (args: string[], extra: NodeJS.ProcessEnv = {}) =>
  (await run('docker', args, { env: childEnvironment(extra), timeout: 60_000, windowsHide: true })).stdout.trim()

// Only one runner exists, so anything carrying the label was left by a run that crashed.
async function removeTargets() {
  const ids = await docker(['ps', '-aq', '--filter', `label=${label}`])
  if (ids) await docker(['rm', '-f', ...ids.split(/\s+/)])
}

async function startTarget(version: string, secret: string) {
  const id = await docker(['run', '-d', '--pull', 'never', '--label', label, '--network', 'none', '--add-host', 'mobile.test:127.0.0.1',
    '--read-only', '--init', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges:true', '--user', '1000:1000',
    '--memory', '256m', '--cpus', '1', '--pids-limit', '64', '--tmpfs', '/tmp:rw,noexec,nosuid,nodev,size=16m,mode=1777',
    '-e', 'JWT_SECRET', '-e', `ENGINE_TARGET_HOST=${host}`, `cap3-lab-mobile-${version}:latest`,
    'uvicorn', 'common.engine_target:app', '--host', '127.0.0.1', '--port', '18080', '--no-access-log'], { JWT_SECRET: secret })
  // Connects without sending HTTP: an extra request would spoil the receiver's evidence.
  const probe = ['exec', id, 'python', '-c', "import socket;socket.create_connection(('127.0.0.1',18080),2).close()"]
  for (let attempt = 0; attempt < 30; attempt++) {
    try { await docker(probe); return id } catch { await sleep(500) }
  }
  throw new RunError(`The isolated Mobile target did not start. ${setupHint}`)
}

// The engine never returns response bodies, so it cannot pick up a token from the login
// route. This one belongs to alice and is only valid in the throwaway target.
function signIn(secret: string) {
  const now = Math.floor(Date.now() / 1000)
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const content = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: '1', iat: now, exp: now + 600 })}`
  return `${content}.${createHmac('sha256', secret).update(content).digest('base64url')}`
}

async function freePort() {
  const server = createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = server.address() as AddressInfo
  server.close()
  await once(server, 'close')
  return port
}

// Losing stdin means the runner died: the engine drops the closed request, cleans up and leaves.
const engineEntry = "import('./dist/server.js');process.stdin.resume().on('end',()=>setTimeout(()=>process.exit(),60000))"

async function startEngine(approvalFile: string, subject: string) {
  const token = randomBytes(32).toString('hex')
  const port = await freePort()
  // Detached, so Ctrl+C reaches only the runner and the engine can still remove its containers.
  const child = spawn(process.execPath, ['-e', engineEntry], { cwd: engineDirectory, detached: true, windowsHide: true,
    stdio: ['pipe', 'ignore', 'ignore'],
    env: childEnvironment({ PORT: String(port), ENGINE_V2_EXECUTION_TOKEN: token, ENGINE_V2_SUBJECT: subject,
      ENGINE_APPROVAL_FILE: approvalFile, COMPOSE_DISABLE_ENV_FILE: '1', NODE_USE_ENV_PROXY: '0' }) })
  const url = `http://127.0.0.1:${port}/api`
  for (let attempt = 0; attempt < 40 && child.exitCode === null; attempt++) {
    if (await fetch(`${url}/health`).then(response => response.ok, () => false)) {
      return { stop: () => child.kill(), execute: async (body: string) => outcomeSchema.parse(await (await fetch(`${url}/v2/executions`, {
        method: 'POST', body, signal: AbortSignal.timeout(170_000),
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` } })).json()) }
    }
    await sleep(250)
  }
  child.kill()
  throw new RunError(`The Newman engine did not start. ${setupHint}`)
}

export const runNewman: SuiteRunner = async ({ run: scan, tests, allowed, signal }) => {
  const { item, ...collection } = collectionSchema.parse(JSON.parse(await readFile(collectionFile, 'utf8')))
  const folders = tests.map(test => {
    const folder = item.find(entry => entry.name === test.name)
    if (!folder || folder.item.length !== test.requests) throw new Error(`Collection folder ${test.name} does not match shared/suite.ts`)
    return folder
  })
  const steps = folders.flatMap(folder => folder.item.map(({ request }) => ({
    method: request.method, path: request.url.replace('{{url}}', ''), query: '', bearer: request.auth?.type !== 'noauth' })))
  // The engine's approval is derived from the steps, so they are checked against the Portal scope here.
  // Each step needs its own approval, but the engine wants the scope without repeated routes.
  const routes = [...new Map(steps.map(({ method, path }) => [`${method} ${path}`, { method, path }])).values()]
  const inScope = routeMatcher(scan.routes)
  if (steps.length > scan.max_requests || !steps.every(step => inScope(step.method, step.path))) {
    throw new RunError('The Postman collection contains a request outside the approved scope.')
  }

  const reference = { projectId: 'n52-portal', targetId: `mobile-${scan.version_label}`, targetRevision: '1' }
  const scope = { scopeId: scan.scope_id, scopeRevision: '1' }
  const target = { ...reference, baseUrl: `http://${host}` }
  const validity = { validFrom: scan.valid_from.toISOString(), expiresAt: scan.expires_at.toISOString() }
  const subject = 'n52-runner'
  const input = JSON.stringify({ ...target, scopeReference: scope, collection: { ...collection, item: folders }, environment: { values: [] } })

  const directory = await mkdtemp(join(tmpdir(), 'n52-engine-'))
  const approvalFile = join(directory, 'approval.json')
  const finished = new AbortController()
  let containerId: string | undefined
  let engine: Awaited<ReturnType<typeof startEngine>> | undefined
  try {
    await removeTargets()
    const secret = randomBytes(32).toString('hex')
    containerId = await startTarget(scan.version_label, secret)
    const inputFile = join(directory, 'input.json')
    await writeFile(inputFile, input)
    const { stdout: digest } = await run(process.execPath, ['dist/input-digest.js', inputFile], { cwd: engineDirectory, env: childEnvironment({}) })
    await writeFile(approvalFile, JSON.stringify([{
      target, scope: { ...target, ...scope, ...validity, status: 'APPROVED', routes },
      grant: { ...reference, ...scope, ...validity, subjectId: subject,
        limits: { maxRequests: steps.length, requestTimeoutMs: 10_000, executionTimeoutMs: 90_000 } },
      network: { containerId, evidence: 'DOCKER_V1', pin: { baseUrl: target.baseUrl, address: '127.0.0.1', port: 18080 } },
      inputDigest: digest.trim(), steps, ...(steps.some(step => step.bearer) ? { token: signIn(secret) } : {}),
    }]), { mode: 0o600 })
    engine = await startEngine(approvalFile, subject)

    // The engine reads the approval again before every request; emptying it stops the run
    // while the engine still cleans up after itself.
    const watch = (async () => {
      while (!finished.signal.aborted) {
        if (signal.aborted || !await allowed().catch(() => false)) { await writeFile(approvalFile, '[]'); return }
        await sleep(500, undefined, { signal: finished.signal }).catch(() => {})
      }
    })()
    const outcome = await engine.execute(input)
    finished.abort()
    await watch

    if (signal.aborted) throw new RunError('The runner was stopped during this run.')
    if (!await allowed()) return { tests: [] }
    if ('error' in outcome) throw new RunError(`The Newman engine refused or could not finish the run (${outcome.error.code}).`)
    const { result, evidenceStatus } = outcome
    if (result.status !== 'COMPLETED' || evidenceStatus !== 'MATCH' || result.requests.length !== steps.length) {
      throw new RunError(`The engine could not confirm every request at the target (${result.status}, ${evidenceStatus}). Nothing was stored.`)
    }
    let index = 0
    return { tests: folders.map(folder => ({ test_id: folder.name, actual_result: { responses: folder.item.map(() => {
      const { method, response } = result.requests[index]
      return { method, endpoint: steps[index++].path, response_status: response?.statusCode ?? 0, response_body: null, allow_origin: null }
    }) } })) }
  } catch (error) {
    if (error instanceof RunError) throw error
    console.error(error instanceof Error ? error.message : error)
    throw new RunError(`The Newman engine could not run. ${setupHint}`)
  } finally {
    finished.abort()
    engine?.stop()
    if (containerId) await removeTargets().catch(() => console.error(`Could not remove the container ${containerId}.`))
    await rm(directory, { recursive: true, force: true, maxRetries: 5 })
  }
}
