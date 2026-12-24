import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Tool } from './gateway.ts'
import { evidenceSchema } from './judge.ts'
import { RunError } from './run.ts'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const suiteDirectory = join(root, 'targets/mobile-demo')
const python = process.env.N52_PYTHON || join(root, process.platform === 'win32' ? '.venv/Scripts/python.exe' : '.venv/bin/python')
const v1Key = 'cap3-mobile-v1-insecure-signing-secret'
const timeLimit = 120_000

function signingKey(version: string) {
  const key = version === 'v1' ? process.env.MOBILE_V1_JWT_SECRET || v1Key : process.env.MOBILE_V2_JWT_SECRET
  if (!key) throw new RunError('Set MOBILE_V2_JWT_SECRET in .env to the value the v2 lab uses, then restart the runner.')
  return key
}

export const runPytest: Tool = async ({ version, url, tests, signal }) => {
  const jwtSecret = signingKey(version)
  const directory = await mkdtemp(join(tmpdir(), 'n52-run-'))
  try {
    // The child gets no database or Kiwi credentials. NO_PROXY keeps loopback traffic off a system proxy.
    const env: NodeJS.ProcessEnv = { VERSION: version, BASE_URL: url, JWT_SECRET: jwtSecret, EVIDENCE_DIR: directory,
      NO_PROXY: '127.0.0.1', PYTHONDONTWRITEBYTECODE: '1', PYTHONUTF8: '1' }
    for (const name of ['PATH', 'SYSTEMROOT', 'TEMP', 'TMP']) if (process.env[name]) env[name] = process.env[name]
    const child = spawn(python, ['-m', 'pytest', '-q', '--tb=line', '-p', 'no:cacheprovider',
      ...tests.map(test => `tests/test_security_matrix.py::${test.name}`)],
    { cwd: suiteDirectory, env, stdio: ['ignore', 'pipe', 'ignore'], signal: AbortSignal.any([signal, AbortSignal.timeout(timeLimit)]) })
    let output = ''
    child.stdout.setEncoding('utf8').on('data', chunk => { output = (output + chunk).slice(-4000) })
    const [code] = await once(child, 'close') as [number | null]
    // 0: every assertion held, 1: some did not. Anything else means the suite did not run.
    if (code !== 0 && code !== 1) {
      console.error(output)
      throw new RunError(`The test tool stopped with exit code ${code}. See the runner's console.`)
    }
    const [file] = await readdir(directory)
    const evidence = file && evidenceSchema.safeParse(JSON.parse(await readFile(join(directory, file), 'utf8')))
    if (!evidence || !evidence.success) throw new RunError('The test tool left no readable evidence.')
    return evidence.data
  } catch (error) {
    if (signal.aborted) throw new RunError('The runner was stopped during this run.')
    if (error instanceof Error && error.name === 'AbortError') throw new RunError('The tests did not finish within 2 minutes.')
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new RunError('Python is not set up. Run "npm run runner:install".')
    throw error
  } finally {
    await rm(directory, { recursive: true, force: true, maxRetries: 5 })
  }
}
