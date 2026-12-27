import { Router } from 'express'
import type { Pool } from 'pg'
import { z } from 'zod'
import { specImportSchema } from '../../../shared/openapi.ts'
import { currentUser, requireRole } from '../auth/session.ts'
import { readOpenApi, SpecError } from '../../../shared/readOpenApi.ts'
import { isPostman, readPostman } from './postman.ts'
import { latestSpec, saveSpec, type ApiDescription } from './store.ts'

export function specRoutes(pool: Pool) {
  const router = Router()
  router.get('/:versionId', async (req, res) => {
    const id = z.guid().safeParse(req.params.versionId)
    return id.success ? res.json(await latestSpec(pool, id.data)) : res.status(400).json({ error: 'Invalid target version ID.' })
  })
  router.post('/', requireRole('ANALYST'), async (req, res) => {
    const input = specImportSchema.safeParse(req.body)
    if (!input.success) return res.status(400).json({ error: 'Choose a target version and an OpenAPI 3 file or a Postman collection.' })
    const { target_version_id, file_name, document } = input.data
    let description: ApiDescription
    try {
      description = isPostman(document) ? { format: 'POSTMAN_COLLECTION', operations: readPostman(document) } : { format: 'OPENAPI_SPEC', operations: readOpenApi(document) }
    } catch (error) {
      if (error instanceof SpecError) return res.status(422).json({ error: error.message })
      throw error
    }
    const outcome = await saveSpec(pool, currentUser(res).id, target_version_id, file_name, document, description)
    if (outcome === 'missing') return res.status(404).json({ error: 'Active target version not found.' })
    return res.status(outcome === 'created' ? 201 : 200).json(await latestSpec(pool, target_version_id))
  })
  return router
}
