import { Router } from 'express'
import type { Pool } from 'pg'
import { z } from 'zod'
import { hasRole } from '../../../shared/access.ts'
import { explanationRequestSchema } from '../../../shared/proposal.ts'
import { audit, transaction } from '../audit.ts'
import { currentUser, requireRole } from '../auth/session.ts'
import { chooseProvider } from '../llm/choose.ts'
import { buildExplanation, readExplanation, type Explained } from '../llm/explain.ts'
import { LlmError, type Provider } from '../llm/providers.ts'
import { runDetails } from '../reports/store.ts'

const ids = z.object({ id: z.guid(), finding: z.guid() })

export function explanationRoutes(pool: Pool, providers: Provider[]) {
  const router = Router()
  router.post('/scans/:id/findings/:finding/explain', requireRole('ANALYST'), async (req, res) => {
    const params = ids.safeParse(req.params)
    const input = explanationRequestSchema.safeParse(req.body)
    if (!params.success || !input.success) return res.status(400).json({ error: 'Invalid explanation request.' })
    const user = currentUser(res)
    const provider = await chooseProvider(providers, input.data.provider, hasRole(user.role, 'ADMIN'), input.data.confirm_external)
    if ('error' in provider) return res.status(provider.status).json({ error: provider.error })
    const { id, finding } = params.data
    const [row] = (await pool.query<Explained>(`SELECT e.method,e.path_template AS path,f.category,f.result,
      f.expected_result AS expected,f.actual_result AS actual,
      coalesce((SELECT response_sanitized FROM finding_evidence x WHERE x.finding_id=f.id LIMIT 1),'') AS status
      FROM findings f JOIN endpoints e ON e.id=f.endpoint_id WHERE f.id=$1 AND f.scan_run_id=$2 AND f.result IN ('FAIL','ERROR')`, [finding, id])).rows
    if (!row) return res.status(404).json({ error: 'Only failed or inconclusive checks can be explained.' })
    let answer
    try {
      answer = readExplanation(await provider.complete(buildExplanation(row, input.data.language), AbortSignal.timeout(280_000)))
    } catch (error) {
      if (error instanceof LlmError) return res.status(502).json({ error: error.message })
      throw error
    }
    await transaction(pool, async db => {
      await db.query(`INSERT INTO finding_explanations (finding_id,provider,model,external,language,explanation,impact,steps,requested_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (finding_id) DO UPDATE SET provider=excluded.provider,model=excluded.model,
        external=excluded.external,language=excluded.language,explanation=excluded.explanation,impact=excluded.impact,steps=excluded.steps,
        requested_by=excluded.requested_by,created_at=now()`, [finding, provider.id, provider.model, provider.external, input.data.language,
        answer.explanation, answer.impact, JSON.stringify(answer.steps), user.id])
      await audit(db, user.id, 'finding.explained', 'SCAN_RUN', id, { provider: provider.id, model: provider.model, external: provider.external })
    })
    return res.json(await runDetails(pool, id))
  })
  return router
}
