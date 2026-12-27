import { createHash } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import type { z } from 'zod'
import { redact } from '../../../shared/redact.ts'
import type { ReportCheck } from '../../../shared/report.ts'
import { audit } from '../audit.ts'
import { fingerprint, guidance, type reportSchema } from './schema.ts'

// What the Portal observed itself may say why, what was sent and what stood out.
export type StoredCheck = ReportCheck & { note?: string; request?: string; detail?: string }

// Stores the checks of one run together with their endpoints, cases and evidence.
export async function saveChecks(db: PoolClient, run: { id: string; target_version_id: string; input_source_id: string },
  checks: StoredCheck[], description: string) {
  const findings = checks.map(item => {
    const [title, remediation] = guidance[item.category]
    const expected = item.evidence ? `${title}: ${item.evidence.expected}` : title
    const actual = item.evidence?.observed ?? item.result
    const summary = [item.status_code && `HTTP ${item.status_code}`, item.evidence?.observed, item.detail?.slice(0, 500)].filter(Boolean).join(' · ')
    return { ...item, fingerprint: fingerprint(item), title, expected, actual, remediation, summary, actor: item.evidence?.actor ?? 'SYSTEM',
      description: item.note ?? description, request: item.request ? redact(item.request).text : '' }
  })
  await db.query(`WITH incoming AS (
      SELECT * FROM jsonb_to_recordset($4::jsonb) AS i(method text, endpoint text, category text, severity text,
        result text, fingerprint text, title text, expected text, actual text, remediation text,
        rule_id text, actor text, summary text, description text, request text)
    ), routes AS (
      INSERT INTO endpoints(target_version_id,method,path_template)
      SELECT DISTINCT $1::uuid, method, endpoint FROM incoming ORDER BY method, endpoint
      ON CONFLICT (target_version_id,method,path_template) DO UPDATE SET path_template=excluded.path_template
      RETURNING id,method,path_template
    ), links AS (
      INSERT INTO input_source_endpoints(input_source_id,endpoint_id,target_version_id)
      SELECT $2,id,$1 FROM routes
    ), prepared AS MATERIALIZED (
      SELECT gen_random_uuid() AS case_id, r.id AS endpoint_id, i.* FROM incoming i
      JOIN routes r ON (i.method,i.endpoint)=(r.method,r.path_template)
    ), cases AS (
      INSERT INTO test_cases(id,scan_run_id,target_version_id,endpoint_id,suite,title,expected_result,status,rule_id)
      SELECT case_id,$3,$1,endpoint_id,category,title,expected,result,rule_id FROM prepared RETURNING id
    ), results AS (
      INSERT INTO findings(scan_run_id,test_case_id,endpoint_id,fingerprint,category,severity,result,title,description,
                           expected_result,actual_result,remediation)
      SELECT $3,case_id,endpoint_id,fingerprint,category,severity,result,title,p.description,
             expected,actual,p.remediation FROM prepared p JOIN cases c ON c.id=p.case_id
      RETURNING id,test_case_id
    ) INSERT INTO finding_evidence(finding_id,actor,request_sanitized,response_sanitized)
    SELECT r.id,p.actor,p.request,p.summary FROM results r JOIN prepared p ON p.case_id=r.test_case_id
    WHERE p.summary <> ''`, [run.target_version_id,run.input_source_id,run.id,JSON.stringify(findings)])
}

export async function importReport(pool: Pool, report: z.infer<typeof reportSchema>, actor: string | null) {
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const target = await db.query(`SELECT v.id FROM target_versions v JOIN targets t ON t.id=v.target_id
      WHERE v.id=$1 AND t.is_active FOR SHARE`, [report.target_version_id])
    if (!target.rowCount) {
      await db.query('ROLLBACK')
      return null
    }
    const [source] = (await db.query(`INSERT INTO input_sources (target_version_id,input_format,source_type)
      VALUES ($1,'NORMALIZED_REPORT','REPORT') RETURNING id`, [report.target_version_id])).rows
    const { run } = report
    const digest = run && createHash('sha256').update(JSON.stringify([run, report.checks])).digest('hex')
    const inserted = await db.query<{ id: string }>(`INSERT INTO scan_runs
      (target_version_id,input_source_id,status,started_at,finished_at,source_run_id,report_digest,requested_by)
      VALUES ($1,$2,'COMPLETED',$3,$4,$5,$6,$7)
      ON CONFLICT (target_version_id,source_run_id) DO NOTHING RETURNING id`,
      [report.target_version_id,source.id,run?.started_at,run?.finished_at,run?.source_run_id,digest,actor])
    if (!inserted.rowCount) {
      const [existing] = (await db.query<{ id: string; report_digest: string }>(
        'SELECT id,report_digest FROM scan_runs WHERE target_version_id=$1 AND source_run_id=$2',
        [report.target_version_id,run?.source_run_id])).rows
      // Discard the input source created by this retry.
      await db.query('ROLLBACK')
      return existing.report_digest === digest ? { id: existing.id, created: false } : 'conflict'
    }
    const { id } = inserted.rows[0]
    await saveChecks(db, { id, target_version_id: report.target_version_id, input_source_id: source.id }, report.checks, 'Imported check outcome')
    await audit(db, actor, 'report.imported', 'SCAN_RUN', id, { checks: report.checks.length })
    await db.query('COMMIT')
    return { id, created: true }
  } catch (error) {
    await db.query('ROLLBACK')
    throw error
  } finally {
    db.release()
  }
}

export async function listTargets(pool: Pool) {
  return (await pool.query(`SELECT t.id,t.name,t.application_type,coalesce(jsonb_agg(
    jsonb_build_object('id',v.id,'version_label',v.version_label,'environment',v.environment,'base_url',v.base_url)
    ORDER BY v.version_label,v.environment) FILTER (WHERE v.id IS NOT NULL),'[]'::jsonb) AS versions
    FROM targets t LEFT JOIN target_versions v ON v.target_id=t.id WHERE t.is_active GROUP BY t.id ORDER BY t.name`)).rows
}

type RunRow = {
  id: string; target_id: string; target_version_id: string; target_name: string; application_type: string; version_label: string;
  source_run_id: string | null; started_at: Date | null; finished_at: Date | null;
  created_at: Date; total: number; passed: number; failed: number; source: 'imported' | 'executed' | 'seed'
}
type FindingRow = {
  id: string; fingerprint: string; method: string; endpoint: string; category: string; severity: string;
  rule_id: string | null;
  result: string; title: string; description: string; expected_result: string; actual_result: string;
  explanation: { explanation: string; impact: string; steps: string[]; model: string; external: boolean } | null
  remediation: string | null; evidence: { actor: string; request: string; response: string }[]
}

const runsQuery = `SELECT s.id,t.id AS target_id,s.target_version_id,t.name AS target_name,t.application_type,v.version_label,s.created_at,
  s.source_run_id,s.started_at,s.finished_at,
  count(f.id)::int AS total, count(*) FILTER (WHERE f.result='PASS')::int AS passed,
  count(*) FILTER (WHERE f.result='FAIL')::int AS failed,
  CASE i.source_type WHEN 'REPORT' THEN 'imported' WHEN 'SUITE' THEN 'executed' ELSE 'seed' END AS source
  FROM scan_runs s JOIN target_versions v ON v.id=s.target_version_id JOIN targets t ON t.id=v.target_id
  JOIN input_sources i ON i.id=s.input_source_id LEFT JOIN findings f ON f.scan_run_id=s.id
  WHERE s.status='COMPLETED'`
export async function listRuns(pool: Pool) {
  return (await pool.query<RunRow>(`${runsQuery} GROUP BY s.id,t.id,v.version_label,i.source_type ORDER BY coalesce(s.finished_at,s.created_at) DESC,s.id`)).rows
}

// The last known outcome of every check of a version, whichever run or tool produced it.
// A newer inconclusive result does not hide an older PASS or FAIL. Sample data is left out.
export async function versionStatus(pool: Pool, versionId: string) {
  return (await pool.query(`SELECT DISTINCT ON (f.fingerprint) f.id AS finding_id,s.id AS run_id,coalesce(s.finished_at,s.created_at) AS checked_at,
    e.method,e.path_template AS endpoint,f.category,f.severity,f.result
    FROM scan_runs s JOIN input_sources i ON i.id=s.input_source_id JOIN findings f ON f.scan_run_id=s.id JOIN endpoints e ON e.id=f.endpoint_id
    WHERE s.target_version_id=$1 AND s.status='COMPLETED' AND i.source_type IN ('REPORT','SUITE')
    ORDER BY f.fingerprint,(f.result IN ('PASS','FAIL')) DESC,coalesce(s.finished_at,s.created_at) DESC,s.id`, [versionId])).rows
}

export async function runDetails(pool: Pool, id: string) {
  const [run] = (await pool.query<RunRow>(`${runsQuery} AND s.id=$1 GROUP BY s.id,t.id,v.version_label,i.source_type`, [id])).rows
  if (!run) return null
  const { rows: findings } = await pool.query<FindingRow>(`SELECT f.id,c.rule_id,f.fingerprint,e.method,e.path_template AS endpoint,
    f.category,f.severity,f.result,f.title,f.description,f.expected_result,f.actual_result,f.remediation,
    coalesce((SELECT jsonb_agg(jsonb_build_object('actor',x.actor,'request',x.request_sanitized,
    'response',x.response_sanitized) ORDER BY x.actor,x.created_at,x.id) FROM finding_evidence x
    WHERE x.finding_id=f.id),'[]'::jsonb) AS evidence,
    (SELECT jsonb_build_object('explanation',a.explanation,'impact',a.impact,'steps',a.steps,'model',a.model,'external',a.external)
      FROM finding_explanations a WHERE a.finding_id=f.id) AS explanation
    FROM findings f JOIN test_cases c ON c.id=f.test_case_id JOIN endpoints e ON e.id=f.endpoint_id
    WHERE f.scan_run_id=$1 ORDER BY e.path_template,e.method,f.id`, [id])
  return { ...run, findings }
}
