// Executes test runs queued in the Portal. Usage: npm run runner
import { setTimeout as sleep } from 'node:timers/promises'
import pg from 'pg'
import { runnerLock } from '../runs/store.ts'
import { throughGateway } from './gateway.ts'
import { runNewman } from './newman.ts'
import { runPytest } from './pytest.ts'
import { failAbandonedRuns, runNext, type SuiteRunner } from './run.ts'

const { DATABASE_URL } = process.env
if (!DATABASE_URL) throw new Error('Set DATABASE_URL in .env; see .env.example.')

const tools: Record<'pytest' | 'newman', SuiteRunner> = { pytest: throughGateway(runPytest), newman: runNewman }
const stop = new AbortController()
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => stop.abort())

const lock = new pg.Client({ connectionString: DATABASE_URL, keepAlive: true })
// Losing this connection releases the lock, so another runner could take over.
lock.on('error', () => { console.error('Lost the database connection.'); process.exit(1) })
await lock.connect()
const { rows: [{ locked }] } = await lock.query<{ locked: boolean }>('SELECT pg_try_advisory_lock($1,$2) AS locked', runnerLock)
if (!locked) {
  console.error('Another runner is already using this database.')
  process.exit(1)
}
const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 4, connectionTimeoutMillis: 3000, statement_timeout: 10000 })
pool.on('error', () => console.error('Idle PostgreSQL connection failed.'))

await failAbandonedRuns(pool)
console.log('N5.2 runner is waiting for test runs. Press Ctrl+C to stop.')
while (!stop.signal.aborted) {
  const id = await runNext(pool, input => tools[input.suite.tool](input), stop.signal)
  if (id) {
    const [run] = (await pool.query('SELECT status,error_message FROM scan_runs WHERE id=$1', [id])).rows
    console.log(`${id} ${run.status}${run.error_message ? `: ${run.error_message}` : ''}`)
  } else await sleep(1000, undefined, { signal: stop.signal }).catch(() => {})
}
await pool.end()
await lock.end()
