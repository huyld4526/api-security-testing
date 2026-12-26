import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Play } from 'lucide-react';
import { cancelRun, fetchGeneratedPlan, fetchRuns, fetchScopes, requestRun, type Scope, type TestRun } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { useCan, useUser } from '../lib/session';
import { EmptyState, formatDate, PageHeading, RequestError, ResourceView, useResource } from '../components/ReportUI';
import { coveredTests, findSuite, generatedSuiteId, requestsNeeded, suitesFor } from '../../../shared/suite.ts';

const statusClass: Record<TestRun['status'], string> = {
  PENDING: 'severity-medium', RUNNING: 'severity-low', COMPLETED: 'result-pass', FAILED: 'result-fail', CANCELLED: 'result-skipped',
};
const isActive = (run: TestRun) => run.status === 'PENDING' || run.status === 'RUNNING';

export function Runs({ onOpenReport, onFinished }: { onOpenReport: (id: string) => void; onFinished: () => void }) {
  const { t } = useLanguage();
  const { state, setState, reload } = useResource(fetchRuns);
  const canRun = useCan('ANALYST');
  const active = state.status === 'ready' && state.data.runs.some(isActive);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      fetchRuns(controller.signal).then(data => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', data });
        if (!data.runs.some(isActive)) onFinished();
      }, () => { /* The next tick tries again; a lost session is handled by the app. */ });
    }, 2000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [active, setState]);

  return <div className="flow-page">
    <PageHeading section={t('TEST RUNS', 'CHẠY KIỂM THỬ')} title={t('Test runs', 'Chạy kiểm thử')}
      description={t('Run the Mobile security suites with pytest or Newman inside an approved scope.', 'Chạy các bộ kiểm thử bảo mật Mobile bằng pytest hoặc Newman trong phạm vi đã duyệt.')} />
    <ResourceView state={state} reload={reload}>{({ runner_online, runs }) => <>
      {!runner_online && <p role="status" className="report-message report-section">{t('The runner is not running. Queued runs start once someone runs "npm run runner".', 'Runner chưa chạy. Lượt đang chờ sẽ bắt đầu khi có người chạy "npm run runner".')}</p>}
      {canRun && <RunForm onQueued={reload} />}
      <section className="flow-card">
        <div className="flow-card-head"><div><h2>{t('Recent runs', 'Các lượt chạy gần đây')}</h2></div>
          <button className="report-button" onClick={reload}>{t('Refresh', 'Làm mới')}</button></div>
        {!runs.length ? <EmptyState>{t('No test run yet.', 'Chưa có lượt chạy nào.')}</EmptyState> : <div className="flow-table-wrap"><table className="flow-table">
          <thead><tr><th scope="col">{t('Target and version', 'Mục tiêu và phiên bản')}</th><th scope="col">{t('Tool', 'Công cụ')}</th><th scope="col">{t('Requested', 'Yêu cầu')}</th>
            <th scope="col">{t('Status', 'Trạng thái')}</th><th scope="col">{t('Passed / failed / total', 'Đạt / không đạt / tổng')}</th><th scope="col">{t('Actions', 'Thao tác')}</th></tr></thead>
          <tbody>{runs.map(run => <RunRow key={run.id} run={run} onChanged={reload} onOpenReport={onOpenReport} />)}</tbody>
        </table></div>}
      </section>
    </>}</ResourceView>
  </div>;
}

function RunRow({ run, onChanged, onOpenReport }: { run: TestRun; onChanged: () => void; onOpenReport: (id: string) => void }) {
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
    <td><span className="flow-tag">{run.suite === generatedSuiteId ? 'AI' : findSuite(run.suite)?.tool ?? run.suite}</span></td>
    <td>{formatDate(run.created_at, lang)}<small>{run.requested_by_name ?? '–'}</small></td>
    <td><span className={`flow-result ${statusClass[run.status]}`}>{label}</span>{run.error_message && <small>{run.error_message}</small>}</td>
    <td>{run.status === 'COMPLETED' ? `${run.passed} / ${run.failed} / ${run.total}` : '–'}</td>
    <td>
      {run.status === 'COMPLETED' && <button className="report-button" onClick={() => onOpenReport(run.id)}>{t('Open report', 'Mở báo cáo')}</button>}
      {isActive(run) && canRun && (isAdmin || run.requested_by === user.id) && <button className="report-button" disabled={busy} onClick={() => void cancel()}>{t('Cancel', 'Hủy')}</button>}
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

  return <section className="flow-card report-section">
    <ResourceView state={scopes.state} reload={scopes.reload}>{data => {
      const usable = data.filter(scope => scope.state === 'ACTIVE' && suitesFor(scope).length);
      if (!usable.length) return <EmptyState>{t('No active scope for the Mobile target. Request one in "Scan scopes" and have another administrator approve it.', 'Chưa có phạm vi còn hiệu lực cho mục tiêu Mobile. Hãy gửi yêu cầu ở "Phạm vi quét" và nhờ quản trị viên khác duyệt.')}</EmptyState>;
      const chosen = usable.find(scope => scope.id === scopeId);
      return <form className="report-stack" onSubmit={event => void submit(event, suiteId || suitesFor(chosen!)[0].id)}>
        <label className="report-field"><span className="flow-label">{t('Approved scope', 'Phạm vi đã duyệt')}</span>
          <select value={chosen?.id ?? ''} onChange={event => setScopeId(event.target.value)} required>
            <option value="">{t('Choose a scope', 'Chọn phạm vi')}</option>
            {usable.map(scope => <option key={scope.id} value={scope.id}>{scope.target_name} · {scope.version_label} · {scope.purpose} · {t('until', 'đến')} {formatDate(scope.expires_at, lang)}</option>)}
          </select></label>
        {chosen && <SuiteChoice key={chosen.id} scope={chosen} value={suiteId} onChange={setSuiteId} />}
        {problem && <RequestError error={problem.error} />}
        <div className="report-actions"><button className="report-button report-button-primary" disabled={busy || !chosen}><Play size={15} />{t('Run tests', 'Chạy kiểm thử')}</button></div>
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
    <label className="report-field"><span className="flow-label">{t('Test suite', 'Bộ kiểm thử')}</span>
      <select value={value || suites[0].id} onChange={event => onChange(event.target.value)}>
        {suites.map(item => <option key={item.id} value={item.id}>{{
          pytest: t('pytest: every Mobile check, on the running lab', 'pytest: toàn bộ mục kiểm tra Mobile, trên lab đang chạy'),
          newman: t('Newman: access control and input, on an isolated copy (about 1 minute)', 'Newman: phân quyền và nhập liệu, trên bản sao cô lập (khoảng 1 phút)'),
        }[item.tool]}</option>)}
        {plan && Boolean(plan.tests.length) && <option value={generatedSuiteId}>{t(`AI: ${plan.tests.length} accepted case(s), on the running lab`, `AI: ${plan.tests.length} ca đã được duyệt, trên lab đang chạy`)}</option>}
      </select></label>
    {suite && <Coverage suite={suite} scope={scope} />}
    {value === generatedSuiteId && plan && Boolean(plan.skipped.length) && <details className="report-help">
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
  return <p className="report-note">{t(
    `${covered} of ${total} checks fit this scope and need ${requestsNeeded(tests)} of ${scope.max_requests} allowed requests.`,
    `${covered}/${total} mục kiểm tra nằm trong phạm vi này, cần ${requestsNeeded(tests)}/${scope.max_requests} request được phép.`)}
    {covered < total && t(' The rest are reported as skipped.', ' Các mục còn lại được ghi là bỏ qua.')}</p>;
}
