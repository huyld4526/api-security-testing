import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

// Test credentials are encrypted before they reach the database. The key stays in the
// environment, so a copy of the database alone does not reveal them.
export class SecretError extends Error {}

function key(env: NodeJS.ProcessEnv) {
  const value = env.N52_SECRET_KEY ?? ''
  if (!/^[0-9a-f]{64}$/i.test(value)) throw new SecretError('Set N52_SECRET_KEY in .env before saving test accounts; see .env.example.')
  return Buffer.from(value, 'hex')
}

// The owner is authenticated with the text, so a value copied to another account does not decrypt.
export function seal(text: string, owner: string, env = process.env) {
  const nonce = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', key(env), nonce).setAAD(Buffer.from(owner))
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()])
  return Buffer.concat([nonce, cipher.getAuthTag(), body])
}

export function open(sealed: Buffer, owner: string, env = process.env) {
  const decipher = createDecipheriv('aes-256-gcm', key(env), sealed.subarray(0, 12)).setAAD(Buffer.from(owner)).setAuthTag(sealed.subarray(12, 28))
  try {
    return Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]).toString('utf8')
  } catch {
    throw new SecretError('The test accounts cannot be read with the current N52_SECRET_KEY. Enter them again.')
  }
}
