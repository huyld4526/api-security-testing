import pg, { type Pool } from 'pg'
import { checksFor, needsOwnershipCheck, type ApiOperation } from '../../../shared/openapi.ts'
import { applicableCategories } from '../../../shared/proposal.ts'
import { audit, transaction } from '../audit.ts'
import { LlmError, type Provider } from '../llm/providers.ts'
import { buildRequest, readAnswer, type Candidate } from '../llm/propose.ts'
import { latestSpec } from '../specs/store.ts'

const perBatch = 12
const perRequest = 3
// Node gives up on a silent response after five minutes.
const answerLimit = 280_000
const running = new Map<string, AbortController>()

const batchQuery = `SELECT b.id,b.provider,b.model,b.external,b.status,b.operations_total,b.operations_done,b.error_message,
  b.requested_by,u.display_name AS requested_by_name,b.created_at FROM proposal_batches b JOIN users u ON u.id=b.requested_by`
const proposalQuery = `SELECT p.id,e.method,e.path_template AS path,p.category,p.severity,p.title,p.reason,p.expected,p.status,
  b.model,b.external,u.display_name AS decided_by_name FROM test_proposals p JOIN endpoints e ON e.id=p.endpoint_id
  JOIN proposal_batches b ON b.id=p.batch_id LEFT JOIN users u ON u.id=p.decided_by`

export async function listProposals(pool: Pool, versionId: string) {
  const [{ rows: [batch] }, { rows: proposals }] = await Promise.all([
    pool.query(`${batchQuery} WHERE b.target_version_id=$1 ORDER BY b.created_at DESC,b.id LIMIT 1`, [versionId]),
    pool.query(`${proposalQuery} WHERE p.target_version_id=$1
      ORDER BY array_position(ARRAY['PROPOSED','ACCEPTED','REJECTED'],p.status),array_position(ARRAY['CRITICAL','HIGH','MEDIUM','LOW'],p.severity),
        e.path_template,e.method,p.category LIMIT 1000`, [versionId]),
  ])
  return { batch: batch ?? null, proposals }
}

// Operations whose categories are neither tested nor already suggested, least explored first.
async function candidates(pool: Pool, versionId: string): Promise<Candidate[]> {
  const { operations } = await latestSpec(pool, versionId) as { operations: ApiOperation[] }
  const [version] = (await pool.query<{ target_id: string; version_label: string }>('SELECT target_id,version_label FROM target_versions WHERE id=$1', [versionId])).rows
  const { rows } = await pool.query<{ id: string; key: string; suggested: string[] }>(`SELECT e.id,e.method||' '||e.path_template AS key,
    array_remove(array_agg(p.category),NULL) AS suggested FROM endpoints e LEFT JOIN test_proposals p ON p.endpoint_id=e.id
    WHERE e.target_version_id=$1 GROUP BY e.id`, [versionId])
  const endpoints = new Map(rows.map(row => [row.key, row]))
  return operations.map(operation => {
    const { id, suggested } = endpoints.get(`${operation.method} ${operation.path}`)!
    const checks = checksFor(version, operation)
    const known = new Set<string>([...suggested, ...checks.map(check => check.category)])
    return { endpoint_id: id, operation, categories: applicableCategories(operation).filter(name => !known.has(name)),
      order: suggested.length * 4 + (needsOwnershipCheck(operation, checks) ? 0 : checks.length ? 2 : 1) }
  }).filter(item => item.categories.length).sort((a, b) => a.order - b.order).slice(0, perBatch)
}

export async function startBatch(pool: Pool, actor: string, versionId: string, provider: Provider, language: 'vi' | 'en') {
  const selected = await candidates(pool, versionId)
  if (!selected.length) return 'empty'
  let id: string
  try {
    id = await transaction(pool, async db => {
      const [batch] = (await db.query<{ id: string }>(`INSERT INTO proposal_batches (target_version_id,provider,model,external,operations_total,requested_by)
        VALUES ($1,$2,$3,$4,$5,$6) RETURNING id`, [versionId, provider.id, provider.model, provider.external, selected.length, actor])).rows
      await audit(db, actor, 'proposals.requested', 'PROPOSAL', batch.id, { provider: provider.id, model: provider.model, external: provider.external, operations: selected.length })
      return batch.id
    })
  } catch (error) {
    if (error instanceof pg.DatabaseError && error.constraint === 'proposal_batches_running_idx') return 'busy'
    throw error
  }
  const controller = new AbortController()
  running.set(id, controller)
  // Answers take minutes on a laptop, so the request returns now and the page follows the batch.
  const work = generate(pool, id, versionId, selected, provider, language, controller.signal)
    .catch(error => finish(pool, id, 'FAILED', error instanceof LlmError ? error.message : 'Generating suggestions failed.'))
    .catch(error => console.error('Could not record the end of a proposal batch.', error))
    .finally(() => running.delete(id))
  return { batch: (await pool.query(`${batchQuery} WHERE b.id=$1`, [id])).rows[0], work }
}

const finish = (pool: Pool, id: string, status: string, message: string | null = null) => pool.query(
  "UPDATE proposal_batches SET status=$2,error_message=$3,finished_at=now() WHERE id=$1 AND status='RUNNING'", [id, status, message])

async function generate(pool: Pool, id: string, versionId: string, selected: Candidate[], provider: Provider, language: 'vi' | 'en', signal: AbortSignal) {
  for (let start = 0; start < selected.length; start += perRequest) {
    const chunk = selected.slice(start, start + perRequest)
    const answer = await provider.complete(buildRequest(chunk, language), AbortSignal.any([signal, AbortSignal.timeout(answerLimit)]))
    const proposals = readAnswer(answer, chunk)
    const active = await transaction(pool, async db => {
      const { rowCount } = await db.query("UPDATE proposal_batches SET operations_done=operations_done+$2 WHERE id=$1 AND status='RUNNING'", [id, chunk.length])
      if (rowCount) await db.query(`INSERT INTO test_proposals (batch_id,target_version_id,endpoint_id,category,severity,title,reason,expected)
        SELECT $1,$2,i.* FROM jsonb_to_recordset($3::jsonb) AS i(endpoint_id uuid,category text,severity text,title text,reason text,expected text)
        ON CONFLICT (endpoint_id,category) DO NOTHING`, [id, versionId, JSON.stringify(proposals)])
      return Boolean(rowCount)
    })
    if (!active) return
  }
  await finish(pool, id, 'COMPLETED')
}

export async function cancelBatch(pool: Pool, actor: string, id: string) {
  const cancelled = await transaction(pool, async db => {
    const { rowCount } = await db.query("UPDATE proposal_batches SET status='CANCELLED',finished_at=now() WHERE id=$1 AND status='RUNNING'", [id])
    if (rowCount) await audit(db, actor, 'proposals.cancelled', 'PROPOSAL', id)
    return Boolean(rowCount)
  })
  running.get(id)?.abort()
  return cancelled
}

// Batches live in the API process; none can be running right after it starts.
export const failAbandonedBatches = (pool: Pool) => pool.query(
  "UPDATE proposal_batches SET status='FAILED',error_message='The API restarted before this batch finished.',finished_at=now() WHERE status='RUNNING'")

export async function decideProposal(pool: Pool, actor: string, id: string, status: 'ACCEPTED' | 'REJECTED') {
  const found = await transaction(pool, async db => {
    const { rowCount } = await db.query('UPDATE test_proposals SET status=$2,decided_by=$3,decided_at=now() WHERE id=$1', [id, status, actor])
    if (rowCount) await audit(db, actor, `proposal.${status.toLowerCase()}`, 'PROPOSAL', id)
    return Boolean(rowCount)
  })
  return found ? (await pool.query(`${proposalQuery} WHERE p.id=$1`, [id])).rows[0] : null
}
