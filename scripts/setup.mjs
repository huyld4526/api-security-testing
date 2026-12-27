// First run on a new machine: writes .env with random secrets, starts PostgreSQL,
// creates the schema and the application account. Never touches an existing .env.
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('..', import.meta.url)))
if (existsSync('.env')) {
  console.error('.env already exists, so nothing was changed. Use "npm start".')
  process.exit(1)
}
const port = Number(process.env.N52_DB_PORT ?? 5433)
const [admin, app, jwt] = [randomBytes(24).toString('hex'), randomBytes(24).toString('hex'), randomBytes(32).toString('hex')]

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: options.input ? ['pipe', 'inherit', 'inherit'] : 'inherit', ...options })
  if (result.status !== 0) {
    console.error(`"${command} ${args.join(' ')}" failed.`)
    process.exit(1)
  }
}

let env = readFileSync('.env.example', 'utf8')
const set = (name, value) => {
  const line = new RegExp(`^#?\\s*${name}=.*$`, 'm')
  env = line.test(env) ? env.replace(line, () => `${name}=${value}`) : `${env.trimEnd()}\n${name}=${value}\n`
}
set('DATABASE_URL', `postgresql://n52_app:${app}@127.0.0.1:${port}/n52_security`)
set('MIGRATION_DATABASE_URL', `postgresql://n52_admin:${admin}@127.0.0.1:${port}/n52_security`)
set('N52_DB_CONTAINER', 'n52-portal-db')
set('N52_DB_ADMIN_PASSWORD', admin)
set('N52_DB_PORT', port)
set('MOBILE_V2_JWT_SECRET', jwt)
set('N52_SECRET_KEY', randomBytes(32).toString('hex'))
writeFileSync('.env', env, { mode: 0o600 })

run('docker', ['compose', '--env-file', '.env', '-f', 'infra/portal/compose.yaml', 'up', '-d', '--wait'])
run(process.execPath, ['--env-file=.env', 'database/migrate.mjs', '--seed'])
// The password is passed on stdin, so it does not appear in the process list.
run('docker', ['exec', '-i', 'n52-portal-db', 'psql', '-qU', 'n52_admin', '-d', 'n52_security', '-v', 'ON_ERROR_STOP=1'],
  { input: `ALTER ROLE n52_app PASSWORD '${app}';` })

console.log(`
Ready. Next:
  npm run user:set -- --email you@example.com --name "Your name" --role ADMIN
  npm start
Test runs also need "npm run runner:install" (pytest) and "npm run engine:setup" (Newman).`)
