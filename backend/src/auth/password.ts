import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'

const cost = { N: 2 ** 15, r: 8, p: 3 }
const derive = (password: string, salt: Buffer, options: ScryptOptions) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password.normalize('NFKC'), salt, 32, { ...options, maxmem: 64 * 1024 * 1024 },
    (error, key) => error ? reject(error) : resolve(key))
})

export async function hashPassword(password: string) {
  const salt = randomBytes(16)
  const key = await derive(password, salt, cost)
  return ['scrypt', cost.N, cost.r, cost.p, salt.toString('base64'), key.toString('base64')].join('$')
}

// Compared against when the account does not exist, so both cases take the same time.
const unusable = hashPassword(randomBytes(32).toString('base64'))

export async function verifyPassword(password: string, stored: string | null) {
  const [, N, r, p, salt, key] = (stored ?? await unusable).split('$')
  const actual = await derive(password, Buffer.from(salt, 'base64'), { N: Number(N), r: Number(r), p: Number(p) })
  return timingSafeEqual(actual, Buffer.from(key, 'base64')) && stored !== null
}
