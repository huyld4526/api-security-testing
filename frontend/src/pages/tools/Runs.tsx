import { useCallback, useState, type FormEvent } from 'react';
import { Play } from 'lucide-react';
import { accessSuiteId, coveredTests, findSuite, generatedSuiteId, requestsNeeded, suitesFor } from '../../../../shared/suite.ts';
import { cancelRun, fetchGeneratedPlan, fetchScopes, requestRun, type Scope, type TestRun } from '../../lib/api';
import { useLanguage } from '../../lib/i18n';
import { formatDate, isActive, useResource, useRuns } from '../../lib/resource';
import { link } from '../../lib/route';
import { useCan, useUser } from '../../lib/session';
import { Badge, EmptyState, Field, RequestError, ResourceView, SectionTitle, Table } from '../../ui/kit';

const statusTone: Record<TestRun['status'], string> = {
  PENDING: 'n52-medium', RUNNING: 'n52-low', COMPLETED: 'n52-pass', FAILED: 'n52-fail', CANCELLED: 'n52-skipped',
};

export function Runs({ onFinished }: { onFinished: () => void }) {
  const { t } = useLanguage();
  const { state, reload } = useRuns(onFinished);
  const canRun = useCan('ANALYST');
  return <ResourceView state={state} reload={reload}>{({ runner_online, runs }) => <>
    {!runner_online && <p role="status" className="n52-notice">{t('The runner is not running. Queued runs start once someone runs "npm run runner".', 'Runner chưa chạy. Lượt đang chờ sẽ bắt đầu khi có người chạy "npm run runner".')}</p>}
    {canRun && <RunForm onQueued={reload} />}
    <SectionTitle action={<button type="button" className="n52-btn" onClick={reload}>{t('Refresh', 'Làm mới')}</button>}>{t('Recent runs', 'Các lượt chạy gần đây')}</SectionTitle>
    {!runs.length ? <EmptyState>{t('No test run yet.', 'Chưa có lượt chạy nào.')}</EmptyState>
      : <Table head={[t('Target and version', 'Mục tiêu và phiên bản'), t('Tool', 'Công cụ'), t('Requested', 'Yêu cầu'), t('Status', 'Trạng thái'), t('Passed / failed / total', 'Đạt / không đạt / tổng'), t('Actions', 'Thao tác')]}>
        {runs.map(run => <RunRow key={run.id} run={run} onChanged={reload} />)}
      </Table>}
  </>}</ResourceView>;
}

function RunRow({ run, onChanged }: { run: TestRun; onChanged: () => void }) {
  const { lang, t } = useLanguage();
  const user = useUser();
  const isAdmin = useCan('ADMIN');
  const canRun = useCan('ANALYST');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  const label = {
    PENDING: t('Queued', 'Đang chờ'), RUNNING: t('Running', 'Đang chạy'), COMPLETED: t('Completed', 'Hoàn tất'),
    FAILED: t('Did not finish', 'Không hoàn tất'), CANCELLED: t('Cancelled', 'Đã hủy'),
  }[run.status];

  async function cancel() {
    setBusy(true);
    setProblem(null);
    try {
      await cancelRun(run.id);
      onChanged();
    } catch (error) {
      setProblem({ error });
      setBusy(false);
    }
  }

  return <tr>
    <td><strong>{run.target_name} · {run.version_label}</strong><small>{run.purpose}</small></td>
    <td data-label={t('Tool', 'Công cụ')}><Badge>{run.suite === generatedSuiteId ? 'AI' : run.suite === accessSuiteId ? t('Access', 'Phân quyền') : findSuite(run.suite)?.tool ?? run.suite}</Badge></td>
    <td data-label={t('Requested', 'Yêu cầu')}>{formatDate(run.created_at, lang)}<small>{run.requested_by_name ?? '–'}</small></td>
    <td data-label={t('Status', 'Trạng thái')}><Badge tone={statusTone[run.status]}>{label}</Badge>{run.error_message && <small>{run.error_message}</small>}</td>
    <td data-label={t('Passed / failed / total', 'Đạt / không đạt / tổng')}>{run.status === 'COMPLETED' ? `${run.passed} / ${run.failed} / ${run.total}` : '–'}</td>
    <td>
      {run.status === 'COMPLETED' && <a className="n52-link" href={link('results', run.id)}>{t('Open results', 'Xem kết quả')} →</a>}
      {isActive(run) && canRun && (isAdmin || run.requested_by === user.id) && <button type="button" className="n52-btn" disabled={busy} onClick={() => void cancel()}>{t('Cancel', 'Hủy')}</button>}
      {problem && <RequestError error={problem.error} />}
    </td>
  </tr>;
}

function RunForm({ onQueued }: { onQueued: () => void }) {
  const { lang, t } = useLanguage();
  const scopes = useResource(fetchScopes);
  const [scopeId, setScopeId] = useState('');
  const [suiteId, setSuiteId] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);

  async function submit(event: FormEvent, suite: string) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      await requestRun(scopeId, suite);
      onQueued();
    } catch (error) {
      setProblem({ error });
    } finally {
      setBusy(false);
    }
  }

  return <section className="n52-card">
    <ResourceView state={scopes.state} reload={scopes.reload}>{data => {
      const usable = data.filter(scope => scope.state === 'ACTIVE' && suitesFor(scope).length);
      if (!usable.length) return <EmptyState>{t('No active scope for the Mobile target. Request one in "Permissions" and have another administrator approve it.', 'Chưa có phạm vi còn hiệu lực cho mục tiêu Mobile. Hãy gửi yêu cầu ở "Quyền kiểm tra" và nhờ quản trị viên khác duyệt.')}</EmptyState>;
      const chosen = usable.find(scope => scope.id === scopeId);
      return <form className="n52-stack" onSubmit={event => void submit(event, suiteId || suitesFor(chosen!)[0].id)}>
        <Field label={t('Approved scope', 'Phạm vi đã duyệt')}>
          <select value={chosen?.id ?? ''} onChange={event => setScopeId(event.target.value)} required>
            <option value="">{t('Choose a scope', 'Chọn phạm vi')}</option>
            {usable.map(scope => <option key={scope.id} value={scope.id}>{scope.target_name} · {scope.version_label} · {scope.purpose} · {t('until', 'đến')} {formatDate(scope.expires_at, lang)}</option>)}
          </select></Field>
        {chosen && <SuiteChoice key={chosen.id} scope={chosen} value={suiteId} onChange={setSuiteId} />}
        {problem && <RequestError error={problem.error} />}
        <div className="n52-actions"><button className="n52-btn n52-btn-primary" disabled={busy || !chosen}><Play size={15} aria-hidden />{t('Run tests', 'Chạy kiểm thử')}</button></div>
      </form>;
    }}</ResourceView>
  </section>;
}

function SuiteChoice({ scope, value, onChange }: { scope: Scope; value: string; onChange: (id: string) => void }) {
  const { t } = useLanguage();
  const load = useCallback((signal: AbortSignal) => fetchGeneratedPlan(scope.target_version_id, signal), [scope.target_version_id]);
  const { state } = useResource(load);
  const plan = state.status === 'ready' ? state.data : null;
  const suites = suitesFor(scope);
  const suite = value === generatedSuiteId ? plan : suites.find(item => item.id === value) ?? suites[0];
  return <>
    <Field label={t('Test suite', 'Bộ kiểm thử')}>
      <select value={value || suites[0].id} onChange={event => onChange(event.target.value)}>
        {suites.map(item => <option key={item.id} value={item.id}>{{
          pytest: t('pytest: every Mobile check, on the running lab', 'pytest: toàn bộ mục kiểm tra Mobile, trên lab đang chạy'),
          newman: t('Newman: access control and input, on an isolated copy (about 1 minute)', 'Newman: phân quyền và nhập liệu, trên bản sao cô lập (khoảng 1 phút)'),
        }[item.tool]}</option>)}
        {plan && Boolean(plan.tests.length) && <option value={generatedSuiteId}>{t(`AI: ${plan.tests.length} accepted case(s), on the running lab`, `AI: ${plan.tests.length} ca đã được duyệt, trên lab đang chạy`)}</option>}
      </select></Field>
    {suite && <Coverage suite={suite} scope={scope} />}
    {value === generatedSuiteId && plan && Boolean(plan.skipped.length) && <details className="n52-details">
      <summary>{t(`${plan.skipped.length} accepted case(s) cannot be automated`, `${plan.skipped.length} ca đã duyệt chưa tự động hóa được`)}</summary>
      <ul>{plan.skipped.map(item => <li key={`${item.method} ${item.path} ${item.category}`}><code>{item.method} {item.path}</code> · {item.category}: {item.reason}</li>)}</ul>
    </details>}
  </>;
}

function Coverage({ suite, scope }: { suite: { tests: readonly { routes: readonly { method: string; path: string }[]; accounts: readonly string[]; requests: number; checks: readonly unknown[] }[] }; scope: Scope }) {
  const { t } = useLanguage();
  const tests = coveredTests(suite, scope);
  const count = (items: readonly { checks: readonly unknown[] }[]) => items.reduce((sum, test) => sum + test.checks.length, 0);
  const total = count(suite.tests);
  const covered = count(tests);
  return <p className="n52-note">{t(
    `${covered} of ${total} checks fit this scope and need ${requestsNeeded(tests)} of ${scope.max_requests} allowed requests.`,
    `${covered}/${total} mục kiểm tra nằm trong phạm vi này, cần ${requestsNeeded(tests)}/${scope.max_requests} request được phép.`)}
    {covered < total && t(' The rest are reported as skipped.', ' Các mục còn lại được ghi là bỏ qua.')}</p>;
}
