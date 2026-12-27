// Starts everything for local work: database, lab, API, runner, Portal and, when
// available, Ollama. Ctrl+C stops the processes started here.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
process.chdir(root)
if (!existsSync('.env')) {
  console.error('No .env yet. Run "npm run setup" first.')
  process.exit(1)
}
// Installations from before this setting existed get their key on the next start.
if (!/^\s*N52_SECRET_KEY=\S/m.test(readFileSync('.env', 'utf8'))) {
  appendFileSync('.env', `\n# Encrypts the test accounts entered in the Portal.\nN52_SECRET_KEY=${randomBytes(32).toString('hex')}\n`)
  console.log('Added N52_SECRET_KEY to .env.')
}
// Variables already set in the shell would silently win over .env, so read only the file.
const fileEnv = JSON.parse(spawnSync(process.execPath, ['--env-file=.env', '-e', 'console.log(JSON.stringify(process.env))'],
  { env: { SystemRoot: process.env.SystemRoot }, encoding: 'utf8' }).stdout)
const env = { ...process.env, ...fileEnv }
const apiPort = Number(env.N52_API_PORT ?? 8000)

const free = port => new Promise(resolve => {
  const server = createServer().once('error', () => resolve(false)).listen(port, '127.0.0.1', () => server.close(() => resolve(true)))
})
for (const port of [apiPort, 5176]) {
  if (!await free(port)) {
    console.error(`Port ${port} is in use. Stop the program that holds it (an earlier "npm start" or "npm run dev").`)
    process.exit(1)
  }
}

const quiet = (command, args) => spawnSync(command, args, { env, stdio: 'ignore' }).status === 0
if (!quiet('docker', ['info'])) {
  console.error('Docker is not running. Start Docker Desktop first.')
  process.exit(1)
}
if (env.N52_DB_CONTAINER && !quiet('docker', ['start', env.N52_DB_CONTAINER])) {
  console.error(`Could not start the database container ${env.N52_DB_CONTAINER}.`)
  process.exit(1)
}
for (let attempt = 0; env.N52_DB_CONTAINER && attempt < 30; attempt++) {
  if (quiet('docker', ['exec', env.N52_DB_CONTAINER, 'pg_isready'])) break
  await new Promise(resolve => setTimeout(resolve, 1000))
}
if (env.MIGRATION_DATABASE_URL && spawnSync(process.execPath, ['database/migrate.mjs'], { env, stdio: 'inherit' }).status !== 0) process.exit(1)
if (!quiet('docker', ['compose', '--env-file', '.env', '-f', 'infra/lab/compose.yaml', 'up', '-d'])) {
  console.warn('The Mobile lab did not start; test runs will not work. See "npm run lab:up".')
}

const children = []
let stopping = false
function stop(code) {
  if (stopping) return
  stopping = true
  for (const child of children) {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'], { stdio: 'ignore' })
    else child.kill('SIGTERM')
  }
  process.exit(code)
}
function start(name, command, args, options = {}) {
  const child = spawn(command, args, { env, stdio: ['ignore', 'pipe', 'pipe'], ...options })
  for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', text => {
    for (const line of text.split('\n')) if (line.trim() && !options.silent) console.log(`[${name}] ${line}`)
  })
  child.on('error', error => { console.error(`[${name}] ${error.message}`) })
  child.on('exit', code => {
    if (stopping) return
    console.error(`[${name}] stopped (exit ${code}). Stopping the rest.`)
    stop(1)
  })
  children.push(child)
}
process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

const ollama = new URL(env.LLM_LOCAL_URL || 'http://127.0.0.1:11434')
const ollamaUp = await fetch(new URL('/api/version', ollama), { signal: AbortSignal.timeout(2000) }).then(r => r.ok, () => false)
if (!ollamaUp) {
  const binary = env.OLLAMA_BIN || 'ollama'
  if (env.OLLAMA_BIN ? existsSync(binary) : quiet(binary, ['--version'])) {
    // Local only, with Ollama's own cloud switched off.
    start('ollama', binary, ['serve'], { env: { ...env, OLLAMA_HOST: ollama.host, OLLAMA_NO_CLOUD: '1' }, silent: true })
  } else console.warn('Ollama was not found; AI suggestions and explanations stay unavailable. Set OLLAMA_BIN in .env or install it.')
}
start('api', process.execPath, ['--env-file=../.env', 'dev.mjs'], { cwd: `${root}/backend` })
start('runner', process.execPath, ['--env-file=../.env', 'src/runner/main.ts'], { cwd: `${root}/backend` })
start('portal', process.execPath, [`${root}/node_modules/vite/bin/vite.js`, '--strictPort'], { cwd: `${root}/frontend` })
console.log('\nPortal: http://127.0.0.1:5176   (Ctrl+C stops everything started here)\n')
