import type { Pool, PoolClient } from 'pg'
import type { AccessInput, AccessProfile, Auth, Slot } from '../../../shared/apiAccess.ts'
import type { ApiOperation } from '../../../shared/openapi.ts'
import { audit, transaction } from '../audit.ts'
import { latestSpec } from '../specs/store.ts'
import { accessPlan } from './plan.ts'
import { open, seal } from './vault.ts'

type Db = Pool | PoolClient
const owner = (version: string, slot: string) => `${version}:${slot}`

// Without the secrets; this is what the Portal shows.
export async function readProfile(db: Db, version: string): Promise<AccessProfile | null> {
  const [profile] = (await db.query<{ auth: Auth; admin_operations: string[] }>('SELECT auth,admin_operations FROM access_profiles WHERE target_version_id=$1', [version])).rows
  if (!profile) return null
  const { rows: accounts } = await db.query<AccessProfile['accounts'][number]>('SELECT slot,username,objects FROM access_accounts WHERE target_version_id=$1 ORDER BY slot=$2,slot', [version, 'admin'])
  return { ...profile, accounts }
}

// Only the runner calls this.
export async function readSecrets(db: Db, version: string) {
  const { rows } = await db.query<{ slot: Slot; secret: Buffer }>('SELECT slot,secret FROM access_accounts WHERE target_version_id=$1', [version])
  return new Map(rows.map(({ slot, secret }) => [slot, open(secret, owner(version, slot))]))
}

export async function planFor(db: Db, version: string) {
  const profile = await readProfile(db, version)
  // One after another: the caller may pass a single connection.
  const { operations } = await latestSpec(db, version)
  return { profile, ...accessPlan(operations as ApiOperation[], profile) }
}

export async function saveProfile(pool: Pool, actor: string, version: string, input: AccessInput) {
  return transaction(pool, async db => {
    const { rowCount } = await db.query(`SELECT 1 FROM target_versions v JOIN targets t ON t.id=v.target_id
      WHERE v.id=$1 AND t.is_active FOR NO KEY UPDATE OF v`, [version])
    if (!rowCount) return 'missing'
    // A kept secret must still mean the same thing: a token is not a password.
    const [before] = (await db.query<{ kind: string }>("SELECT auth->>'kind' AS kind FROM access_profiles WHERE target_version_id=$1", [version])).rows
    const { rows: stored } = before?.kind !== input.auth.kind ? { rows: [] } : await db.query<{ slot: Slot; secret: Buffer }>('SELECT slot,secret FROM access_accounts WHERE target_version_id=$1', [version])
    const accounts = input.accounts.map(account => ({ ...account, sealed: account.secret === undefined
      ? stored.find(item => item.slot === account.slot)?.secret : seal(account.secret, owner(version, account.slot)) }))
    if (accounts.some(account => !account.sealed)) return 'secret'
    await db.query(`INSERT INTO access_profiles (target_version_id,auth,admin_operations,updated_by) VALUES ($1,$2,$3,$4)
      ON CONFLICT (target_version_id) DO UPDATE SET auth=excluded.auth,admin_operations=excluded.admin_operations,updated_by=excluded.updated_by,updated_at=now()`,
    [version, input.auth, input.admin_operations, actor])
    await db.query('DELETE FROM access_accounts WHERE target_version_id=$1', [version])
    for (const { slot, username, sealed, objects } of accounts) {
      await db.query('INSERT INTO access_accounts (target_version_id,slot,username,secret,objects) VALUES ($1,$2,$3,$4,$5)', [version, slot, username ?? null, sealed, objects])
    }
    await audit(db, actor, 'accounts.saved', 'TARGET', version, { auth: input.auth.kind, accounts: accounts.map(account => account.slot),
      replaced: input.accounts.filter(account => account.secret !== undefined).map(account => account.slot) })
    return 'saved'
  })
}
