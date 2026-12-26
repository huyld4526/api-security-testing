import { Router } from 'express'
import type { Pool } from 'pg'
import { currentUser, requireRole } from '../auth/session.ts'
import { toHtml, toSarif } from './export.ts'
import { reportSchema, scanId } from './schema.ts'
import { importReport, listRuns, listTargets, runDetails, versionStatus } from './store.ts'

export function reportRoutes(pool: Pool) {
  const router = Router()
  router.get('/targets', async (_req, res) => { res.json(await listTargets(pool)) })
  router.get('/status/:versionId', async (req, res) => {
    const id = scanId.safeParse(req.params.versionId)
    return id.success ? res.json(await versionStatus(pool,id.data)) : res.status(400).json({ error: 'Invalid target version ID.' })
  })
  router.get('/scans', async (_req, res) => { res.json(await listRuns(pool)) })
  router.get('/scans/:id', async (req, res) => {
    const id = scanId.safeParse(req.params.id)
    if (!id.success) return res.status(400).json({ error: 'Invalid run ID.' })
    const item = await runDetails(pool,id.data)
    return item ? res.json(item) : res.status(404).json({ error: 'Run not found.' })
  })
  router.get('/scans/:id/export', async (req, res) => {
    const id = scanId.safeParse(req.params.id)
    const { format, lang } = req.query
    if (!id.success || (format !== 'html' && format !== 'sarif')) return res.status(400).json({ error: 'Choose format=html or format=sarif.' })
    const report = await runDetails(pool,id.data)
    if (!report) return res.status(404).json({ error: 'Run not found.' })
    // Downloaded, never rendered on the Portal's own origin.
    res.attachment(`n52-${id.data.slice(0,8)}.${format === 'html' ? 'html' : 'sarif'}`).set('X-Content-Type-Options','nosniff')
      .set('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'")
    return format === 'html' ? res.type('html').send(toHtml(report, lang === 'en' ? 'en' : 'vi')) : res.type('application/sarif+json').send(JSON.stringify(toSarif(report)))
  })
  router.post('/reports', requireRole('ANALYST'), async (req, res) => {
    const report = reportSchema.safeParse(req.body)
    if (!report.success) return res.status(400).json({ error: 'Invalid normalized report or duplicate checks.' })
    const imported = await importReport(pool,report.data,currentUser(res).id)
    if (!imported) return res.status(404).json({ error: 'Active target version not found.' })
    if (imported === 'conflict') return res.status(409).json({ error: 'This source run ID already has a different report for this version.' })
    return res.status(imported.created ? 201 : 200).json(await runDetails(pool,imported.id))
  })
  return router
}
