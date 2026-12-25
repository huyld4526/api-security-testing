import pg from 'pg'
import { createApp } from './app.ts'
import { failAbandonedBatches } from './proposals/store.ts'

const { DATABASE_URL } = process.env
if (!DATABASE_URL) throw new Error('Set DATABASE_URL in .env; see .env.example.')
const port = Number(process.env.N52_API_PORT ?? 8000)
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('N52_API_PORT must be a valid TCP port.')
const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 8, connectionTimeoutMillis: 3000, statement_timeout: 10000 })
pool.on('error', () => console.error('Idle PostgreSQL connection failed.'))
// The health check reports a missing database; the API still starts so the Portal can show it.
await failAbandonedBatches(pool).catch(() => console.error('Could not check for unfinished proposal batches.'))
const server = createApp(pool).listen(port, '127.0.0.1', () => console.log(`N5.2 API at http://127.0.0.1:${port}/api`))
for (const signal of ['SIGINT','SIGTERM'] as const) {
  process.once(signal, () => { server.close(() => { void pool.end() }) })
}
