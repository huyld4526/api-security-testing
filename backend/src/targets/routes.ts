import { Router } from 'express'
import pg, { type Pool } from 'pg'
import { z } from 'zod'
import { addressSchema, newApiSchema } from '../../../shared/apiAccess.ts'
import { audit, transaction } from '../audit.ts'
import { currentUser, requireRole } from '../auth/session.ts'
import { listTargets } from '../reports/store.ts'
import { AddressError, resolveTarget } from './address.ts'

const versionQuery = `SELECT v.id,v.version_label,v.environment,v.base_url,t.id AS target_id,t.name AS target_name
  FROM target_versions v JOIN targets t ON t.id=v.target_id WHERE v.id=$1`

export function targetRoutes(pool: Pool) {
  const router = Router()
  // Null when the address may be tested, otherwise what to change.
  const refused = async (base: string) => {
    try { await resolveTarget(base); return null } catch (error) {
      if (error instanceof AddressError) return error.message
      throw error
    }
  }
  router.get('/', async (_req, res) => { res.json(await listTargets(pool)) })

  router.post('/', requireRole('ANALYST'), async (req, res) => {
    const input = newApiSchema.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'Enter a name, a version, an address and confirm that you may test it.' })
    const { target_id, name, version_label, environment, base_url } = input.data
    const problem = await refused(base_url)
    if (problem) return res.status(422).json({ error: problem })
    const actor = currentUser(res).id
    try {
      const id = await transaction(pool, async db => {
        const [target] = target_id ? (await db.query<{ id: string }>('SELECT id FROM targets WHERE id=$1 AND is_active FOR SHARE', [target_id])).rows
          : (await db.query<{ id: string }>("INSERT INTO targets (name,application_type,created_by) VALUES ($1,'REST_API',$2) RETURNING id", [name, actor])).rows
        if (!target) return null
        const [version] = (await db.query<{ id: string }>(`INSERT INTO target_versions (target_id,version_label,base_url,environment)
          VALUES ($1,$2,$3,$4) RETURNING id`, [target.id, version_label, base_url, environment])).rows
        await audit(db, actor, 'target.added', 'TARGET', version.id, { environment, base_url, authorized: true })
        return version.id
      })
      return id ? res.status(201).json((await pool.query(versionQuery, [id])).rows[0]) : res.status(404).json({ error: 'Application not found.' })
    } catch (error) {
      if (error instanceof pg.DatabaseError && error.code === '23505') return res.status(409).json({ error: 'An application or version with this name already exists.' })
      throw error
    }
  })

  // Approvals name the address, so they end here. So do the stored credentials: they
  // were entered for the old server and must not be sent to another one.
  router.patch('/versions/:id', requireRole('ANALYST'), async (req, res) => {
    const id = z.guid().safeParse(req.params.id)
    const input = addressSchema.safeParse(req.body)
    if (!id.success || !input.success) return res.status(400).json({ error: 'Enter the new address.' })
    const problem = await refused(input.data.base_url)
    if (problem) return res.status(422).json({ error: problem })
    const changed = await transaction(pool, async db => {
      const { rowCount } = await db.query(`UPDATE target_versions v SET base_url=$2 FROM targets t
        WHERE v.id=$1 AND t.id=v.target_id AND t.is_active AND v.base_url<>$2`, [id.data, input.data.base_url])
      if (!rowCount) return false
      await db.query('DELETE FROM access_accounts WHERE target_version_id=$1', [id.data])
      await audit(db, currentUser(res).id, 'target.address_changed', 'TARGET', id.data, { base_url: input.data.base_url })
      return true
    })
    const [version] = (await pool.query(versionQuery, [id.data])).rows
    return version ? res.json({ ...version, changed }) : res.status(404).json({ error: 'Version not found.' })
  })

  // Nothing is deleted: earlier results stay readable.
  router.post('/:id/archive', requireRole('ADMIN'), async (req, res) => {
    const id = z.guid().safeParse(req.params.id)
    if (!id.success) return res.status(400).json({ error: 'Application not found.' })
    const done = await transaction(pool, async db => {
      const { rowCount } = await db.query('UPDATE targets SET is_active=false,updated_at=now() WHERE id=$1 AND is_active', [id.data])
      if (!rowCount) return false
      await db.query('DELETE FROM access_accounts a USING target_versions v WHERE v.id=a.target_version_id AND v.target_id=$1', [id.data])
      await audit(db, currentUser(res).id, 'target.archived', 'TARGET', id.data)
      return true
    })
    return done ? res.json({ ok: true }) : res.status(404).json({ error: 'Application not found.' })
  })
  return router
}
