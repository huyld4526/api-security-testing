import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { config, type Config } from './config.ts';
import { id, KiwiProblem, requireKiwi } from './validate.ts';
import { KiwiRpc, record, rows, type RecordValue } from './xml-rpc.ts';

type KiwiCase = { id: string; status: string; case_id: string };
type KiwiStatus = {
  configured: boolean;
  run_id: string | null;
  run_url: string | null;
  job_status: string | null;
  cases: KiwiCase[];
};

const executionStatuses = { PASS: 'PASSED', FAIL: 'FAILED', ERROR: 'ERROR', SKIPPED: 'WAIVED' } as const;
type Finding = {
  id: string;
  fingerprint: string;
  suite: string;
  result: keyof typeof executionStatuses;
  case_id: string | null;
};

type Execution = { id: number; caseId: number; status: number; name: string; summary: string };

function makeStatus(c: Config | null, run: number | null, status: string | null, cases: KiwiCase[]): KiwiStatus {
  return {
    configured: c !== null,
    run_id: run === null ? null : String(run),
    run_url: c && run ? new URL(`runs/${run}/`, c.base).href : null,
    job_status: status,
    cases,
  };
}

async function linkedRun(db: PoolClient, c: Config, scan: string): Promise<number | null> {
  const { rows: [link] } = await db.query<{ kiwi_id: string }>(`
    SELECT kiwi_id FROM kiwi_mappings
    WHERE kiwi_instance=$1 AND local_type='SCAN_RUN' AND local_id=$2 AND kiwi_type='TEST_RUN'
  `, [c.base.href, scan]);
  return link ? id(link.kiwi_id) : null;
}

async function configFor(pool: Pool, scan: string) {
  const { rows: [run] } = await pool.query<{ target_version_id: string }>('SELECT target_version_id FROM scan_runs WHERE id=$1', [scan]);
  return config(run.target_version_id);
}

const notConfigured = 'Kiwi is not configured for this target version. Check KIWI_TARGETS in .env.';

export async function kiwiStatus(pool: Pool, scanId: string): Promise<KiwiStatus> {
  const c = await configFor(pool, scanId);
  if (!c) return makeStatus(null, null, null, []);
  try {
    const { rows: [state] } = await pool.query<{ run_id: string | null; job_status: string | null; cases: KiwiCase[] }>(`
      SELECT (SELECT kiwi_id FROM kiwi_mappings
              WHERE kiwi_instance=$1 AND local_type='SCAN_RUN' AND local_id=$2 AND kiwi_type='TEST_RUN') AS run_id,
             (SELECT status FROM kiwi_sync_jobs WHERE scan_run_id=$2 ORDER BY created_at DESC, id DESC LIMIT 1) AS job_status,
             COALESCE((SELECT jsonb_agg(jsonb_build_object('id', finding_id, 'status', status, 'case_id', kiwi_case_id) ORDER BY finding_id)
                       FROM kiwi_execution_snapshots WHERE kiwi_instance=$1 AND scan_run_id=$2), '[]'::jsonb) AS cases
    `, [c.base.href, scanId]);
    return makeStatus(c, state.run_id === null ? null : id(state.run_id), state.job_status, state.cases);
  } catch {
    throw new Error('Could not load Kiwi status');
  }
}

async function loadFindings(db: PoolClient, c: Config, scan: string): Promise<Finding[]> {
  const result = await db.query<Finding>(`
    SELECT f.id, f.fingerprint, t.suite, f.result, COALESCE(s.kiwi_case_id, m.kiwi_id) AS case_id
    FROM findings f JOIN test_cases t ON t.id=f.test_case_id
    LEFT JOIN kiwi_mappings m ON m.kiwi_instance=$1 AND m.local_type='TEST_CASE' AND m.local_id=t.id AND m.kiwi_type='TEST_CASE'
    LEFT JOIN kiwi_execution_snapshots s ON s.kiwi_instance=$1 AND s.scan_run_id=f.scan_run_id AND s.finding_id=f.id
    WHERE f.scan_run_id=$2 ORDER BY f.id
  `, [c.base.href, scan]);
  return result.rows;
}

// Cases are matched on this code alone, so people may edit the rest of a summary.
const caseCode = (finding: Pick<Finding, 'fingerprint'>) => `[N52:${createHash('sha256').update(finding.fingerprint).digest('hex')}]`;
const codeOf = (summary: unknown) => typeof summary === 'string' ? /^\[N52:[0-9a-f]{64}\]/.exec(summary)?.[0] : undefined;
const caseSummary = (finding: { fingerprint: string; suite: string; method: string; endpoint: string }) =>
  `${caseCode(finding)} ${finding.suite} ${finding.method} ${finding.endpoint}`.slice(0, 255);

export async function kiwiCaseMapping(pool: Pool, scan: string) {
  const { rows } = await pool.query<{ id: string; fingerprint: string; suite: string; endpoint: string; method: string }>(`
    SELECT f.id, f.fingerprint, t.suite, e.path_template AS endpoint, e.method
    FROM findings f JOIN test_cases t ON t.id=f.test_case_id JOIN endpoints e ON e.id=f.endpoint_id
    WHERE f.scan_run_id=$1 ORDER BY e.path_template,e.method,f.id`, [scan]);
  return rows.map(row => ({ id: row.id, endpoint: row.endpoint, method: row.method, summary: caseSummary(row) }));
}

async function resolveCases(rpc: KiwiRpc, plan: number, findings: Finding[]): Promise<number[]> {
  const confirmed = { plan, case_status__is_confirmed: true };
  const lookup = findings.map(finding => finding.case_id === null ? caseCode(finding) : id(finding.case_id));
  const names = lookup.filter((key): key is string => typeof key === 'string');
  const ids = lookup.filter((key): key is number => typeof key === 'number');
  const resolved = new Map<string | number, number>();
  if (names.length) {
    const byCode = new Map<string, number | null>();
    for (const item of rows(await rpc.call('TestCase.filter', { ...confirmed, summary__startswith: '[N52:' }))) {
      const code = codeOf(item.summary);
      if (code) addUnique(byCode, code, id(item.id));
    }
    const missing = names.filter(code => !byCode.get(code)).length;
    if (missing) throw new KiwiProblem(`${missing} check(s) need exactly one Confirmed case in Test Plan ${plan}. An administrator can create the missing ones.`);
    for (const code of names) resolved.set(code, byCode.get(code)!);
  }
  if (ids.length) {
    for (const item of rows(await rpc.call('TestCase.filter', { ...confirmed, id__in: ids }))) {
      const caseId = id(item.id);
      requireKiwi(!resolved.has(caseId));
      resolved.set(caseId, caseId);
    }
  }
  const result = lookup.map(key => id(resolved.get(key)));
  requireKiwi(new Set(result).size === result.length);
  return result;
}

async function verifyOrCreateRun(db: PoolClient, rpc: KiwiRpc, c: Config, scan: string, linked: number | null): Promise<number> {
  const scope = { plan: c.plan, build: c.build };
  if (linked !== null) {
    const matching = rows(await rpc.call('TestRun.filter', { ...scope, id: linked }));
    requireKiwi(matching.length === 1 && id(matching[0].id) === linked);
    return linked;
  }
  // Recover a run created by a previous request that stopped before saving its mapping.
  const summary = `N5.2 report ${scan}`;
  const matching = rows(await rpc.call('TestRun.filter', { ...scope, summary }));
  requireKiwi(matching.length <= 1);
  const run = matching.length
    ? id(matching[0].id)
    : id(record(await rpc.call('TestRun.create', { ...scope, summary, manager: c.manager })).id);
  await db.query(`
    INSERT INTO kiwi_mappings (kiwi_instance, local_type, local_id, kiwi_type, kiwi_id, kiwi_url)
    VALUES ($1, 'SCAN_RUN', $2, 'TEST_RUN', $3, $4)
  `, [c.base.href, scan, String(run), new URL(`runs/${run}/`, c.base).href]);
  return run;
}

function execution(value: RecordValue, run: number, build: number): Execution {
  const name = value.status__name;
  const summary = value.case__summary;
  requireKiwi(id(value.run) === run && id(value.build) === build && typeof summary === 'string' &&
    typeof name === 'string' && name.trim() !== '' && name.length <= 120 && !/[\x00-\x1F\x7F]/.test(name));
  return { id: id(value.id), caseId: id(value.case), status: id(value.status), name, summary };
}

function addUnique<Key, Item>(items: Map<Key, Item | null>, key: Key, item: Item) {
  items.set(key, items.has(key) ? null : item);
}

async function readExecutions(rpc: KiwiRpc, c: Config, run: number, caseIds?: number[]): Promise<Execution[]> {
  const scope = { run, build: c.build };
  return rows(await rpc.call('TestExecution.filter', caseIds ? { ...scope, case__in: caseIds } : scope))
    .map(item => execution(item, run, c.build));
}

async function pushExecutions(rpc: KiwiRpc, c: Config, run: number, findings: Finding[], caseIds: number[]): Promise<KiwiCase[]> {
  const wanted = [...new Set(findings.map(finding => executionStatuses[finding.result]))];
  const statuses = new Map<string, number | null>();
  for (const row of rows(await rpc.call('TestExecutionStatus.filter', { name__in: wanted }))) {
    requireKiwi(typeof row.name === 'string');
    addUnique(statuses, row.name, id(row.id));
  }
  for (const name of wanted) requireKiwi(statuses.get(name));
  const byCase = new Map<number, Pick<Execution, 'id' | 'status' | 'caseId'> | null>();
  for (const item of await readExecutions(rpc, c, run, caseIds)) addUnique(byCase, item.caseId, item);
  for (const caseId of caseIds) requireKiwi(byCase.get(caseId) !== null);

  const missing = caseIds.filter(caseId => !byCase.has(caseId));
  const added = await rpc.batch('TestRun.add_case', missing.map(caseId => [run, caseId]));
  for (let i = 0; i < added.length; i++) {
    const rowsAdded = rows(added[i]);
    const row = rowsAdded[0];
    const caseId = missing[i];
    requireKiwi(rowsAdded.length === 1 && id(row.run) === run && id(row.build) === c.build && id(row.case) === caseId);
    byCase.set(caseId, { id: id(row.id), status: id(row.status), caseId });
  }

  const updates: { item: Pick<Execution, 'id' | 'status' | 'caseId'>; status: number }[] = [];
  const cases = findings.map((finding, i) => {
    const caseId = caseIds[i];
    const name = executionStatuses[finding.result];
    const status = id(statuses.get(name));
    const item = byCase.get(caseId);
    requireKiwi(item);
    if (item.status !== status) updates.push({ item, status });
    return { id: finding.id, case_id: String(caseId), status: name };
  });
  const updated = await rpc.batch('TestExecution.update', updates.map(({ item, status }) => [item.id, { status }]));
  for (let i = 0; i < updated.length; i++) {
    const item = execution(record(updated[i]), run, c.build);
    const expected = updates[i];
    requireKiwi(item.id === expected.item.id && item.caseId === expected.item.caseId && item.status === expected.status);
  }
  return cases;
}

async function pullExecutions(rpc: KiwiRpc, c: Config, run: number, findings: Finding[]): Promise<KiwiCase[]> {
  const byCase = new Map<number, Execution | null>();
  const byCode = new Map<string, Execution | null>();
  for (const item of await readExecutions(rpc, c, run)) {
    addUnique(byCase, item.caseId, item);
    const code = codeOf(item.summary);
    if (code) addUnique(byCode, code, item);
  }
  const cases: KiwiCase[] = [];
  const seen = new Set<number>();
  for (const finding of findings) {
    const item = finding.case_id === null ? byCode.get(caseCode(finding)) : byCase.get(id(finding.case_id));
    requireKiwi(item !== null && (!item || !seen.has(item.caseId)));
    if (!item) continue;
    seen.add(item.caseId);
    cases.push({ id: finding.id, case_id: String(item.caseId), status: item.name });
  }
  return cases;
}

async function saveSnapshots(db: PoolClient, c: Config, scan: string, run: number, job: string, cases: KiwiCase[]) {
  const findings = cases.map(item => item.id);
  await db.query('BEGIN');
  try {
    await db.query(`
      DELETE FROM kiwi_execution_snapshots WHERE kiwi_instance=$1 AND scan_run_id=$2 AND NOT (finding_id=ANY($3::uuid[]))
    `, [c.base.href, scan, findings]);
    if (cases.length) {
      await db.query(`
        INSERT INTO kiwi_execution_snapshots (kiwi_instance, scan_run_id, finding_id, kiwi_case_id, status, updated_at)
        SELECT $1, $2, finding, kiwi_case, status, now()
        FROM unnest($3::uuid[], $4::text[], $5::text[]) AS incoming(finding, kiwi_case, status)
        ON CONFLICT (kiwi_instance, scan_run_id, finding_id) DO UPDATE
          SET kiwi_case_id=excluded.kiwi_case_id, status=excluded.status, updated_at=excluded.updated_at
      `, [c.base.href, scan, findings, cases.map(item => item.case_id), cases.map(item => item.status)]);
    }
    await db.query(`
      UPDATE kiwi_mappings SET last_synced_at=now()
      WHERE kiwi_instance=$1 AND local_type='SCAN_RUN' AND local_id=$2 AND kiwi_type='TEST_RUN' AND kiwi_id=$3
    `, [c.base.href, scan, String(run)]);
    await db.query(`UPDATE kiwi_sync_jobs SET status='COMPLETED', finished_at=now() WHERE id=$1`, [job]);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

async function sync(pool: Pool, scanId: string, action: 'push' | 'pull'): Promise<KiwiStatus> {
  const c = await configFor(pool, scanId);
  if (!c) throw new KiwiProblem(notConfigured);
  const failure = 'Kiwi sync failed';
  let db: PoolClient | undefined;
  let job: string | undefined;
  let scan = scanId;
  let locked = false;
  let discard = false;
  const rpc = new KiwiRpc(c.base);
  try {
    db = await pool.connect();
    // A failed lock query could leave a session lock behind; don't pool that connection.
    discard = true;
    const { rows: [lock] } = await db.query<{ locked: boolean }>(`
      SELECT pg_try_advisory_lock(hashtextextended('kiwi:' || $1::uuid::text, 0)) AS locked
    `, [scan]);
    locked = lock.locked;
    discard = false;
    requireKiwi(locked);
    const { rows: [started] } = await db.query<{ id: string; scan_run_id: string }>(`
      WITH abandoned AS (
        UPDATE kiwi_sync_jobs SET status='FAILED', finished_at=now(), error_message=$2
        WHERE scan_run_id=$1 AND status='RUNNING'
      )
      INSERT INTO kiwi_sync_jobs (scan_run_id, status, attempt_count, started_at)
      VALUES ($1, 'RUNNING', 1, now()) RETURNING id, scan_run_id
    `, [scan, failure]);
    job = started.id;
    scan = started.scan_run_id;
    const linked = await linkedRun(db, c, scan);
    requireKiwi(action === 'push' || linked !== null);
    const findings = await loadFindings(db, c, scan);
    requireKiwi(action === 'pull' || findings.length > 0);
    await rpc.login(c);
    const caseIds = action === 'push' ? await resolveCases(rpc, c.plan, findings) : null;
    const run = await verifyOrCreateRun(db, rpc, c, scan, linked);
    const cases = caseIds ? await pushExecutions(rpc, c, run, findings, caseIds) : await pullExecutions(rpc, c, run, findings);
    await saveSnapshots(db, c, scan, run, job, cases);
    return makeStatus(c, run, 'COMPLETED', cases);
  } catch {
    if (db && job) {
      try {
        await db.query(`UPDATE kiwi_sync_jobs SET status='FAILED', finished_at=now(), error_message=$2 WHERE id=$1`, [job, failure]);
      } catch {
        discard = true;
      }
    }
    throw new Error(failure);
  } finally {
    try {
      if (db && locked && !discard) {
        await db.query(`SELECT pg_advisory_unlock(hashtextextended('kiwi:' || $1::uuid::text, 0))`, [scan]);
      }
    } catch {
      discard = true;
    } finally {
      db?.release(discard);
      await rpc.logout();
    }
  }
}

const priorities = { CRITICAL: 'P1', HIGH: 'P2', MEDIUM: 'P3', LOW: 'P4' } as const;

// Adds a Confirmed case to the plan for every check of the report that has none.
// Existing cases are reused and never edited.
export async function createKiwiCases(pool: Pool, scan: string): Promise<{ created: number; added: number }> {
  const c = await configFor(pool, scan);
  if (!c) throw new KiwiProblem(notConfigured);
  const { rows: findings } = await pool.query<{ fingerprint: string; suite: string; method: string; endpoint: string;
    severity: keyof typeof priorities; rule_id: string | null; title: string }>(`SELECT f.fingerprint,t.suite,e.method,
    e.path_template AS endpoint,f.severity,t.rule_id,f.title FROM findings f JOIN test_cases t ON t.id=f.test_case_id
    JOIN endpoints e ON e.id=f.endpoint_id WHERE f.scan_run_id=$1 ORDER BY e.path_template,e.method,f.id`, [scan]);
  const rpc = new KiwiRpc(c.base);
  const db = await pool.connect();
  // Reports of two versions share cases; creating them at the same time would duplicate them.
  const lock = "hashtextextended('kiwi:cases', 0)";
  let locked = false;
  try {
    locked = (await db.query<{ locked: boolean }>(`SELECT pg_try_advisory_lock(${lock}) AS locked`)).rows[0].locked;
    if (!locked) throw new KiwiProblem('Cases are already being created. Try again shortly.');
    await rpc.login(c);
    const inPlan = new Set(rows(await rpc.call('TestCase.filter', { plan: c.plan, summary__startswith: '[N52:' })).map(item => codeOf(item.summary)));
    const missing = findings.filter(finding => !inPlan.has(caseCode(finding)));
    if (!missing.length) return { created: 0, added: 0 };
    const known = new Map(rows(await rpc.call('TestCase.filter', { summary__startswith: '[N52:' })).map(item => [codeOf(item.summary), id(item.id)]));
    const [plan] = rows(await rpc.call('TestPlan.filter', { id: c.plan }));
    requireKiwi(plan);
    const product = id(plan.product);
    const [category] = rows(await rpc.call('Category.filter', { product }));
    const [confirmed] = rows(await rpc.call('TestCaseStatus.filter', { is_confirmed: true }));
    requireKiwi(category && confirmed);
    const priority = new Map(rows(await rpc.call('Priority.filter', { value__in: Object.values(priorities) })).map(row => [row.value, id(row.id)]));
    let created = 0;
    for (const finding of missing) {
      let caseId = known.get(caseCode(finding));
      if (!caseId) {
        const value = priority.get(priorities[finding.severity]);
        requireKiwi(value);
        caseId = id(record(await rpc.call('TestCase.create', { summary: caseSummary(finding), product, category: id(category.id),
          priority: value, case_status: id(confirmed.id), is_automated: true,
          text: `${finding.title}\n\n- Endpoint: \`${finding.method} ${finding.endpoint}\`\n- Category: ${finding.suite}\n- Rule: ${finding.rule_id ?? '-'}` })).id);
        created++;
      }
      await rpc.call('TestPlan.add_case', c.plan, caseId);
    }
    return { created, added: missing.length };
  } finally {
    await rpc.logout();
    try {
      if (locked) await db.query(`SELECT pg_advisory_unlock(${lock})`);
      db.release();
    } catch {
      db.release(true);
    }
  }
}

export function pushKiwi(pool: Pool, scanId: string): Promise<KiwiStatus> {
  return sync(pool, scanId, 'push');
}

export function pullKiwi(pool: Pool, scanId: string): Promise<KiwiStatus> {
  return sync(pool, scanId, 'pull');
}
