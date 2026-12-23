// Applies database/migrations in order with the schema owner's account.
// Usage: npm run db:migrate            (add "-- --seed" for the development sample data)
import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'

const { MIGRATION_DATABASE_URL: connectionString } = process.env
if (!connectionString) throw new Error('Set MIGRATION_DATABASE_URL to the schema owner account; see .env.example.')

const read = async path => (await readFile(new URL(path, import.meta.url), 'utf8')).replaceAll('\r\n', '\n')
const migrations = []
for (const file of (await readdir(new URL('./migrations/', import.meta.url))).sort()) {
  const sql = await read(`./migrations/${file}`)
  if (!/^\d{3}_[a-z0-9_]+\.sql$/.test(file) || !/^BEGIN;$/m.test(sql) || !/\nCOMMIT;\s*$/.test(sql)) {
    throw new Error(`${file}: expected NNN_name.sql wrapped in BEGIN; … COMMIT;`)
  }
  migrations.push({ version: file.slice(0, -4), sql, checksum: createHash('sha256').update(sql).digest('hex') })
}
const record = m => `INSERT INTO schema_migrations (version, checksum) VALUES ('${m.version}', '${m.checksum}');`

const db = new pg.Client({ connectionString })
await db.connect()
try {
  await db.query("SELECT pg_advisory_lock(hashtextextended('n52:migrate', 0))")
  const { rows: [found] } = await db.query(`SELECT to_regclass('schema_migrations') IS NOT NULL AS tracked,
    to_regclass('users') IS NOT NULL AS "001_initial",
    to_regclass('kiwi_execution_snapshots') IS NOT NULL AS "002_report_portal",
    EXISTS (SELECT FROM pg_attribute WHERE attrelid = to_regclass('scan_runs') AND attname = 'source_run_id') AS "003_report_provenance"`)
  if (!found.tracked) {
    // Databases created before this script existed already contain the first migrations.
    const adopted = migrations.filter(m => found[m.version])
    await db.query(`BEGIN;
      CREATE TABLE schema_migrations (version text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now());
      ${adopted.map(record).join('\n')}
      COMMIT;`)
    for (const m of adopted) console.log(`adopted ${m.version}`)
  }
  const applied = new Map((await db.query('SELECT version, checksum FROM schema_migrations')).rows.map(r => [r.version, r.checksum]))
  for (const m of migrations) {
    const checksum = applied.get(m.version)
    if (checksum === m.checksum) continue
    if (checksum) throw new Error(`${m.version} changed after it was applied. Add a new migration instead.`)
    await db.query(m.sql.replace(/COMMIT;\s*$/, () => `${record(m)}\nCOMMIT;`))
    console.log(`applied ${m.version}`)
  }
  await db.query(await read('./roles.sql'))
  if (process.argv.includes('--seed')) {
    await db.query(await read('./seed.sql'))
    console.log('seeded development data')
  }
  console.log('database is up to date')
} finally {
  await db.end()
}
