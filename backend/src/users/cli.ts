// Creates an account, or resets its password and role when the email already exists.
// npm run user:set -- --email you@example.com --name "Your name" --role ADMIN
import { createInterface } from 'node:readline/promises'
import { Writable } from 'node:stream'
import { parseArgs } from 'node:util'
import pg from 'pg'
import { newPassword, newUserSchema } from '../../../shared/access.ts'
import { changeUser, createUser } from './store.ts'

async function readPassword() {
  const hidden = process.stdin.isTTY
  const input = createInterface({ input: process.stdin, terminal: hidden,
    output: new Writable({ write(_chunk, _encoding, done) { done() } }) })
  try {
    if (!hidden) return (await input[Symbol.asyncIterator]().next()).value ?? ''
    const ask = async (label: string) => {
      process.stdout.write(label)
      const answer = await input.question('')
      process.stdout.write('\n')
      return answer
    }
    for (;;) {
      const password = await ask('Password (12-128 characters, not shown): ')
      if (!newPassword.safeParse(password).success) {
        console.log(`That has ${password.length} characters; it needs 12 to 128. Try again, or press Ctrl+C to stop.`)
      } else if (await ask('Repeat the password: ') !== password) {
        console.log('The passwords do not match. Try again.')
      } else return password
    }
  } finally {
    input.close()
  }
}

const { DATABASE_URL } = process.env
if (!DATABASE_URL) throw new Error('Set DATABASE_URL in .env; see .env.example.')
const { values } = parseArgs({ options: { email: { type: 'string' }, name: { type: 'string' }, role: { type: 'string' } } })
const user = newUserSchema.omit({ password: true }).safeParse({ email: values.email, display_name: values.name, role: values.role })
if (!user.success) {
  console.error('Usage: npm run user:set -- --email you@example.com --name "Your name" --role ADMIN|ANALYST|VIEWER')
  process.exit(2)
}
const pool = new pg.Pool({ connectionString: DATABASE_URL, max: 1 })
try {
  const password = newPassword.parse(await readPassword(), { error: () => 'The password needs 12 to 128 characters.' })
  const created = await createUser(pool, null, { ...user.data, password })
  if (!created) {
    const [{ id }] = (await pool.query('SELECT id FROM users WHERE lower(email)=$1', [user.data.email])).rows
    await changeUser(pool, null, id, { role: user.data.role, is_active: true, password })
  }
  console.log(`${created ? 'Created' : 'Reset'} ${user.data.email} (${user.data.role})`)
} catch (error) {
  console.error(error instanceof Error && 'issues' in error ? 'The password needs 12 to 128 characters.' : (error as Error).message)
  process.exitCode = 1
} finally {
  await pool.end()
}
