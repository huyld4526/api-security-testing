import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import { SaxesParser } from 'saxes';

type KiwiCase = { id: string; status: string; case_id: string };
type KiwiStatus = {
  configured: boolean;
  run_id: string | null;
  run_url: string | null;
  job_status: string | null;
  cases: KiwiCase[];
};

type Config = {
  base: URL;
  username: string;
  password: string;
  plan: number;
  build: number;
  manager: number | string;
};

type Arg = string | number | boolean | Arg[] | { [name: string]: Arg };
type Value = string | number | boolean | null | Value[] | { [name: string]: Value };
type RecordValue = { [name: string]: Value };
type Xml = { name: string; text: string; children: Xml[] };
type Method = 'Auth.login' | 'Auth.logout' | 'TestRun.filter' | 'TestRun.create' |
  'TestCase.filter' | 'TestExecution.filter' | 'TestExecutionStatus.filter' |
  'system.multicall';
type BatchMethod = 'TestRun.add_case' | 'TestExecution.update';

const executionStatuses = { PASS: 'PASSED', FAIL: 'FAILED', ERROR: 'ERROR', SKIPPED: 'WAIVED' } as const;
type Finding = {
  id: string;
  fingerprint: string;
  suite: string;
  result: keyof typeof executionStatuses;
  case_id: string | null;
};

type Execution = { id: number; caseId: number; status: number; name: string; summary: string };

function requireKiwi(condition: unknown): asserts condition {
  if (!condition) throw new Error('Invalid Kiwi data');
}

function numericId(value: unknown): number | null {
  if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) value = Number(value);
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= 2_147_483_647 ? value : null;
}

function id(value: unknown): number {
  const result = numericId(value);
  requireKiwi(result !== null);
  return result;
}

function config(): Config | null {
  const { KIWI_URL, KIWI_USERNAME, KIWI_PASSWORD, KIWI_PLAN_ID, KIWI_BUILD_ID, KIWI_MANAGER_ID } = process.env;
  const base = URL.parse(KIWI_URL ?? '');
  const plan = numericId(KIWI_PLAN_ID);
  const build = numericId(KIWI_BUILD_ID);
  const manager = KIWI_MANAGER_ID ? numericId(KIWI_MANAGER_ID) : KIWI_USERNAME;
  if (!base || !plan || !build || !manager || !KIWI_USERNAME || !KIWI_PASSWORD) return null;
  if (base.username || base.password || base.search || base.hash) return null;
  if (base.protocol !== 'https:' && !(base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname))) return null;
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  return { base, username: KIWI_USERNAME, password: KIWI_PASSWORD, plan, build, manager };
}

function makeStatus(c: Config | null, run: number | null, status: string | null, cases: KiwiCase[]): KiwiStatus {
  return {
    configured: c !== null,
    run_id: run === null ? null : String(run),
    run_url: c && run ? new URL(`runs/${run}/`, c.base).href : null,
    job_status: status,
    cases,
  };
}

function escapeXml(text: string): string {
  return text.replace(/[&<>]/g, char => char === '&' ? '&amp;' : char === '<' ? '&lt;' : '&gt;');
}

function encode(value: Arg): string {
  let xml: string;
  if (typeof value === 'string') xml = `<string>${escapeXml(value)}</string>`;
  else if (typeof value === 'number') xml = `<int>${value}</int>`;
  else if (typeof value === 'boolean') xml = `<boolean>${Number(value)}</boolean>`;
  else if (Array.isArray(value)) xml = `<array><data>${value.map(encode).join('')}</data></array>`;
  else xml = `<struct>${Object.entries(value).map(([name, arg]) =>
    `<member><name>${escapeXml(name)}</name>${encode(arg)}</member>`).join('')}</struct>`;
  return `<value>${xml}</value>`;
}

function children(node: Xml, name: string): Xml[] {
  requireKiwi(node.text.trim() === '' && node.children.every(child => child.name === name));
  return node.children;
}

function single(node: Xml, name: string): Xml {
  const nodes = children(node, name);
  requireKiwi(nodes.length === 1);
  return nodes[0];
}

function text(node: Xml): string {
  requireKiwi(node.children.length === 0);
  return node.text;
}

function decode(node: Xml): Value {
  if (node.children.length === 0) return node.text;
  requireKiwi(node.children.length === 1 && node.text.trim() === '');
  const typed = node.children[0];
  switch (typed.name) {
    case 'struct': {
      const fields: RecordValue = Object.create(null);
      for (const member of children(typed, 'member')) {
        const [name, value] = member.children;
        requireKiwi(member.text.trim() === '' && member.children.length === 2 && name.name === 'name' && value.name === 'value');
        const key = text(name);
        requireKiwi(!Object.hasOwn(fields, key));
        fields[key] = decode(value);
      }
      return fields;
    }
    case 'array':
      return children(single(typed, 'data'), 'value').map(decode);
    case 'string':
    case 'dateTime.iso8601':
    case 'base64':
      return text(typed);
    case 'int':
    case 'i4':
    case 'i8': {
      const value = text(typed).trim();
      requireKiwi(/^[+-]?\d+$/.test(value) && Number.isSafeInteger(Number(value)));
      return Number(value);
    }
    case 'double': {
      const value = text(typed).trim();
      requireKiwi(value && Number.isFinite(Number(value)));
      return Number(value);
    }
    case 'boolean': {
      const value = text(typed).trim();
      requireKiwi(value === '0' || value === '1');
      return value === '1';
    }
    case 'nil':
      requireKiwi(text(typed).trim() === '');
      return null;
    default:
      throw new Error('Invalid Kiwi response');
  }
}

async function parseResponse(response: Response): Promise<Value> {
  if (!response.ok) {
    await response.body?.cancel();
    throw new Error('Invalid Kiwi response');
  }
  requireKiwi(response.body);
  const root: Xml = { name: '', text: '', children: [] };
  const stack = [root];
  const parser = new SaxesParser();
  parser.on('doctype', () => { throw new Error('Invalid Kiwi response'); });
  parser.on('error', () => { throw new Error('Invalid Kiwi response'); });
  parser.on('opentag', tag => {
    requireKiwi(stack.length < 32 && Object.keys(tag.attributes).length === 0);
    const node = { name: tag.name, text: '', children: [] };
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  });
  parser.on('closetag', () => { stack.pop(); });
  parser.on('text', chunk => { stack[stack.length - 1].text += chunk; });
  parser.on('cdata', chunk => { stack[stack.length - 1].text += chunk; });
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let done = false;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) { done = true; break; }
      bytes += part.value.byteLength;
      requireKiwi(bytes <= 4 * 1024 * 1024);
      parser.write(decoder.decode(part.value, { stream: true }));
    }
    parser.write(decoder.decode()).close();
  } finally {
    if (!done) await reader.cancel();
    reader.releaseLock();
  }
  return decode(single(single(single(single(root, 'methodResponse'), 'params'), 'param'), 'value'));
}

class KiwiRpc {
  private url: URL;
  private signal = AbortSignal.timeout(90_000);
  private session: string | undefined;

  constructor(base: URL) {
    this.url = new URL('xml-rpc/', base);
  }

  async call(method: Method, ...args: Arg[]): Promise<Value> {
    const headers: Record<string, string> = { 'Content-Type': 'text/xml; charset=utf-8' };
    if (this.session) headers.Cookie = `sessionid=${this.session}`;
    const signal = AbortSignal.any([this.signal, AbortSignal.timeout(method === 'Auth.logout' ? 2_000 : 15_000)]);
    const response = await fetch(this.url, {
      method: 'POST', headers, signal, redirect: 'error',
      body: `<?xml version="1.0"?><methodCall><methodName>${method}</methodName><params>${args.map(arg =>
        `<param>${encode(arg)}</param>`).join('')}</params></methodCall>`,
    });
    return parseResponse(response);
  }

  async batch(method: BatchMethod, calls: Arg[][]): Promise<Value[]> {
    const values: Value[] = [];
    for (let i = 0; i < calls.length; i += 50) {
      const requests = calls.slice(i, i + 50).map(params => ({ methodName: method, params }));
      const response = await this.call('system.multicall', requests);
      requireKiwi(Array.isArray(response) && response.length === requests.length);
      for (const result of response) {
        requireKiwi(Array.isArray(result) && result.length === 1);
        values.push(result[0]);
      }
    }
    return values;
  }

  async login(c: Config) {
    const session = await this.call('Auth.login', c.username, c.password);
    requireKiwi(typeof session === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(session));
    this.session = session;
  }

  async logout() {
    if (!this.session) return;
    // A failure to close an already-used remote session does not invalidate the sync.
    await this.call('Auth.logout').catch(() => {});
  }
}

function record(value: Value): RecordValue {
  requireKiwi(value !== null && typeof value === 'object' && !Array.isArray(value));
  return value;
}

function rows(value: Value): RecordValue[] {
  requireKiwi(Array.isArray(value));
  return value.map(record);
}

async function linkedRun(db: PoolClient, c: Config, scan: string): Promise<number | null> {
  const { rows: [link] } = await db.query<{ kiwi_id: string }>(`
    SELECT kiwi_id FROM kiwi_mappings
    WHERE kiwi_instance=$1 AND local_type='SCAN_RUN' AND local_id=$2 AND kiwi_type='TEST_RUN'
  `, [c.base.href, scan]);
  return link ? id(link.kiwi_id) : null;
}

export async function kiwiStatus(pool: Pool, scanId: string): Promise<KiwiStatus> {
  const c = config();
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

function caseSummary(finding: Pick<Finding, 'fingerprint' | 'suite'>): string {
  const digest = createHash('sha256').update(finding.fingerprint).digest('hex');
  return `[N52:${digest}] ${finding.suite}`;
}

export async function kiwiCaseMapping(pool: Pool, scan: string) {
  const { rows } = await pool.query<{ id: string; fingerprint: string; suite: string; endpoint: string; method: string }>(`
    SELECT f.id, f.fingerprint, t.suite, e.path_template AS endpoint, e.method
    FROM findings f JOIN test_cases t ON t.id=f.test_case_id JOIN endpoints e ON e.id=f.endpoint_id
    WHERE f.scan_run_id=$1 ORDER BY e.path_template,e.method,f.id`, [scan]);
  return rows.map(row => ({ id: row.id, endpoint: row.endpoint, method: row.method, summary: caseSummary(row) }));
}

async function resolveCases(rpc: KiwiRpc, plan: number, findings: Finding[]): Promise<number[]> {
  const confirmed = { plan, case_status__is_confirmed: true };
  const lookup = findings.map(finding => finding.case_id === null ? caseSummary(finding) : id(finding.case_id));
  const names = lookup.filter((key): key is string => typeof key === 'string');
  const ids = lookup.filter((key): key is number => typeof key === 'number');
  const resolved = new Map<string | number, number>();
  if (names.length) {
    for (const item of rows(await rpc.call('TestCase.filter', { ...confirmed, summary__in: names }))) {
      const name = item.summary;
      requireKiwi(typeof name === 'string' && !resolved.has(name));
      resolved.set(name, id(item.id));
    }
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
  const bySummary = new Map<string, Execution | null>();
  for (const item of await readExecutions(rpc, c, run)) {
    addUnique(byCase, item.caseId, item);
    addUnique(bySummary, item.summary, item);
  }
  const cases: KiwiCase[] = [];
  const seen = new Set<number>();
  for (const finding of findings) {
    const item = finding.case_id === null ? bySummary.get(caseSummary(finding)) : byCase.get(id(finding.case_id));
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
  const c = config();
  if (!c) throw new Error('Kiwi integration is not configured');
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

export function pushKiwi(pool: Pool, scanId: string): Promise<KiwiStatus> {
  return sync(pool, scanId, 'push');
}

export function pullKiwi(pool: Pool, scanId: string): Promise<KiwiStatus> {
  return sync(pool, scanId, 'pull');
}
