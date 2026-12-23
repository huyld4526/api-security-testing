import { createHash } from 'node:crypto'
import type { Pool } from 'pg'
import { z } from 'zod'
import { importSchema, type ReportCheck } from '../../shared/report.ts'
export const scanId = z.guid()
function fingerprint({ rule_id, method, endpoint, category }: ReportCheck) {
  // Normalize parameter names, not paths: a renamed placeholder is still the same route.
  return createHash('sha256').update(JSON.stringify([method, endpoint.replace(/\{[^}]+\}/g, '{}'), category, rule_id])).digest('hex')
}
export const reportSchema = importSchema.required({ target_version_id: true })
  .refine(report => new Set(report.checks.map(fingerprint)).size === report.checks.length, 'Duplicate checks')

const guidance: Record<ReportCheck['category'], [string, string]> = {
  API1_BOLA: ['Enforce object-level authorization', 'Check object ownership or explicit grants server-side.'],
  API5_BFLA: ['Enforce function-level authorization', 'Check the required permissions server-side for each operation.'],
  AUTHN: ['Enforce authentication policy', 'Validate authentication and credential expiry server-side.'],
  API4_RATE_LIMITING: ['Enforce resource consumption limits', 'Apply quotas and verify handling when clients exceed them.'],
  SECURITY_HEADERS: ['Apply the required response headers', 'Enforce the response header policy appropriate to each route.'],
  INPUT_VALIDATION: ['Validate input', 'Validate input types and constraints on the server.'],
  ERROR_HANDLING: ['Handle errors safely', 'Return generic errors without internal details.'],
  TLS: ['Require secure transport', 'Use HTTPS with a valid certificate.'],
  CORS: ['Enforce origin policy', 'Allow only the origins required by the application.'],
  LOGGING: ['Enforce audit logging policy', 'Record required events without sensitive values.'],
}

export async function importReport(pool: Pool, report: z.infer<typeof reportSchema>) {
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
      (target_version_id,input_source_id,status,started_at,finished_at,source_run_id,report_digest)
      VALUES ($1,$2,'COMPLETED',$3,$4,$5,$6)
      ON CONFLICT (target_version_id,source_run_id) DO NOTHING RETURNING id`,
      [report.target_version_id,source.id,run?.started_at,run?.finished_at,run?.source_run_id,digest])
    if (!inserted.rowCount) {
      const [existing] = (await db.query<{ id: string; report_digest: string }>(
        'SELECT id,report_digest FROM scan_runs WHERE target_version_id=$1 AND source_run_id=$2',
        [report.target_version_id,run?.source_run_id])).rows
      // Discard the input source created by this retry.
      await db.query('ROLLBACK')
      return existing.report_digest === digest ? { id: existing.id, created: false } : 'conflict'
    }
    const { id } = inserted.rows[0]
    const findings = report.checks.map(item => {
      const [title, remediation] = guidance[item.category]
      const expected = item.evidence ? `${title}: ${item.evidence.expected}` : title
      const actual = item.evidence?.observed ?? item.result
      const summary = [item.status_code && `HTTP ${item.status_code}`, item.evidence?.observed].filter(Boolean).join(' · ')
      return { ...item, fingerprint: fingerprint(item), title, expected, actual, remediation, summary, actor: item.evidence?.actor ?? 'SYSTEM' }
    })
    await db.query(`WITH incoming AS (
        SELECT * FROM jsonb_to_recordset($4::jsonb) AS i(method text, endpoint text, category text, severity text,
          result text, fingerprint text, title text, expected text, actual text, remediation text,
          rule_id text, actor text, summary text)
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
        SELECT $3,case_id,endpoint_id,fingerprint,category,severity,result,title,'Imported check outcome',
               expected,actual,p.remediation FROM prepared p JOIN cases c ON c.id=p.case_id
        RETURNING id,test_case_id
      ) INSERT INTO finding_evidence(finding_id,actor,request_sanitized,response_sanitized)
      SELECT r.id,p.actor,'',p.summary FROM results r JOIN prepared p ON p.case_id=r.test_case_id
      WHERE p.summary <> ''`, [report.target_version_id,source.id,id,JSON.stringify(findings)])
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
    jsonb_build_object('id',v.id,'version_label',v.version_label,'environment',v.environment)
    ORDER BY v.version_label,v.environment) FILTER (WHERE v.id IS NOT NULL),'[]'::jsonb) AS versions
    FROM targets t LEFT JOIN target_versions v ON v.target_id=t.id WHERE t.is_active GROUP BY t.id ORDER BY t.name`)).rows
}

type RunRow = {
  id: string; target_id: string; target_name: string; application_type: string; version_label: string;
  source_run_id: string | null; started_at: Date | null; finished_at: Date | null;
  created_at: Date; total: number; passed: number; failed: number; source: 'imported' | 'seed'
}
type FindingRow = {
  id: string; fingerprint: string; method: string; endpoint: string; category: string; severity: string;
  rule_id: string | null;
  result: string; title: string; description: string; expected_result: string; actual_result: string;
  remediation: string | null; evidence: { actor: string; request: string; response: string }[]
}

const runsQuery = `SELECT s.id,t.id AS target_id,t.name AS target_name,t.application_type,v.version_label,s.created_at,
  s.source_run_id,s.started_at,s.finished_at,
  count(f.id)::int AS total, count(*) FILTER (WHERE f.result='PASS')::int AS passed,
  count(*) FILTER (WHERE f.result='FAIL')::int AS failed,
  CASE WHEN i.source_type='REPORT' THEN 'imported' ELSE 'seed' END AS source
  FROM scan_runs s JOIN target_versions v ON v.id=s.target_version_id JOIN targets t ON t.id=v.target_id
  JOIN input_sources i ON i.id=s.input_source_id LEFT JOIN findings f ON f.scan_run_id=s.id`
export async function listRuns(pool: Pool) {
  return (await pool.query<RunRow>(`${runsQuery} GROUP BY s.id,t.id,v.version_label,i.source_type ORDER BY coalesce(s.finished_at,s.created_at) DESC,s.id`)).rows
}

export async function runDetails(pool: Pool, id: string) {
  const [run] = (await pool.query<RunRow>(`${runsQuery} WHERE s.id=$1 GROUP BY s.id,t.id,v.version_label,i.source_type`, [id])).rows
  if (!run) return null
  const { rows: findings } = await pool.query<FindingRow>(`SELECT f.id,c.rule_id,f.fingerprint,e.method,e.path_template AS endpoint,
    f.category,f.severity,f.result,f.title,f.description,f.expected_result,f.actual_result,f.remediation,
    coalesce((SELECT jsonb_agg(jsonb_build_object('actor',x.actor,'request',x.request_sanitized,
    'response',x.response_sanitized) ORDER BY x.actor,x.created_at,x.id) FROM finding_evidence x
    WHERE x.finding_id=f.id),'[]'::jsonb) AS evidence
    FROM findings f JOIN test_cases c ON c.id=f.test_case_id JOIN endpoints e ON e.id=f.endpoint_id
    WHERE f.scan_run_id=$1 ORDER BY e.path_template,e.method,f.id`, [id])
  return { ...run, findings }
}
