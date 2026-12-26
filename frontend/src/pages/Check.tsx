import { useCallback, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, Check as Tick, Clock, Copy, ListChecks, Play, RefreshCw, Sparkles } from 'lucide-react';
import { cancelRun, decideScope, fetchGeneratedPlan, fetchScopes, fetchSpec, fetchTargets, requestRun, requestScope, type GeneratedPlan, type Scope, type Target, type TestRun } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { link } from '../lib/route';
import { useCan, useUser } from '../lib/session';
import { EmptyState, formatDate, PageHeading, RequestError, ResourceView, useResource } from '../components/ReportUI';
import { coveredTests, generatedSuiteId, requestsNeeded, suitesFor } from '../../../shared/suite.ts';
import type { ScopeRequest } from '../../../shared/access.ts';
import { SpecImport } from './ApiCatalog';
import { Proposals } from './Proposals';
import { isActive, useRuns } from './Runs';

type Version = Target['versions'][number] & { target_id: string; target_name: string };
// Common to the fixed suites and the cases built from accepted suggestions.
type Tests = readonly { routes: readonly { method: string; path: string }[]; accounts: readonly string[]; requests: number; checks: readonly unknown[] }[];

export function Check({ versionId, onFinished }: { versionId: string; onFinished: () => void }) {
  const { t } = useLanguage();
  const targets = useResource(fetchTargets);
  return <div className="page">
    <PageHeading title={t('Check an app', 'Kiểm tra ứng dụng')} description={t('Three steps. Nothing is sent to the app until someone else on your team agrees.', 'Chỉ ba bước. Hệ thống không gửi gì tới ứng dụng khi chưa có người khác trong nhóm đồng ý.')} />
    <ResourceView state={targets.state} reload={targets.reload}>{data => {
      const version = data.flatMap(target => target.versions.map(item => ({ ...item, target_id: target.id, target_name: target.name }))).find(item => item.id === versionId);
      return version ? <Steps key={version.id} version={version} onFinished={onFinished} /> : <Apps targets={data} />;
    }}</ResourceView>
  </div>;
}

function Apps({ targets }: { targets: Target[] }) {
  const { t } = useLanguage();
  const kind: Record<string, string> = { MOBILE_APP: t('Mobile app', 'Ứng dụng di động'), WEB_APP: t('Website', 'Trang web'), REST_API: 'API' };
  return <>
    <h2 className="question">{t('Which app do you want to check?', 'Bạn muốn kiểm tra ứng dụng nào?')}</h2>
    {!targets.length && <section className="card"><EmptyState>{t('No app has been added yet.', 'Chưa có ứng dụng nào.')}</EmptyState></section>}
    <div className="choices">{targets.map(target => {
      const automated = target.versions.filter(item => suitesFor({ target_id: target.id, version_label: item.version_label }).length);
      return <article key={target.id} className="card app-card"><small>{kind[target.application_type] ?? target.application_type}</small><h3>{target.name}</h3>
        {automated.length ? <div className="actions">{automated.map(item => <a key={item.id} className="button" href={link('check', item.id)}>{t('Version', 'Phiên bản')} {item.version_label}<ArrowRight size={16} aria-hidden /></a>)}</div>
          : <p className="note">{t('No automatic check for this app yet. Results from other tools can be imported in Expert tools.', 'Ứng dụng này chưa có bộ kiểm tra tự động. Có thể nhập kết quả từ công cụ khác trong Công cụ chuyên gia.')}</p>}
      </article>;
    })}</div>
  </>;
}

function Steps({ version, onFinished }: { version: Version; onFinished: () => void }) {
  const { t } = useLanguage();
  const suites = suitesFor(version);
  const loadPlan = useCallback((signal: AbortSignal) => fetchGeneratedPlan(version.id, signal), [version.id]);
  const plan = useResource(loadPlan);
  const [kind, setKind] = useState(suites[0]?.id ?? generatedSuiteId);
  const [refresh, setRefresh] = useState(0);
  const generated = plan.state.status === 'ready' ? plan.state.data : null;
  const tests: Tests = kind === generatedSuiteId ? generated?.tests ?? [] : suites.find(suite => suite.id === kind)?.tests ?? [];
  const checks = (items: Tests) => items.reduce((sum, test) => sum + test.checks.length, 0);

  // Keeps the list on screen while the accepted cases are counted again.
  async function countAgain() {
    plan.setState({ status: 'ready', data: await fetchGeneratedPlan(version.id) });
  }

  return <>
    <p className="context"><strong>{version.target_name} {version.version_label}</strong> <a className="link" href={link('check')}>{t('Choose another', 'Chọn ứng dụng khác')}</a></p>
    <Step number={1} title={t('Choose what to check', 'Chọn nội dung kiểm tra')}>
      <fieldset className="choices"><legend className="sr-only">{t('Kind of check', 'Kiểu kiểm tra')}</legend>
        {suites.map(suite => suite.tool === 'pytest'
          ? <Choice key={suite.id} value={suite.id} chosen={kind} onChoose={setKind} icon={<ListChecks size={22} />} title={t('Full check', 'Kiểm tra toàn diện')} tag={t('Recommended', 'Nên chọn')}
            text={t(`${checks(suite.tests)} things: personal data, sign-in, admin functions, data entry and more. Takes seconds.`, `${checks(suite.tests)} nội dung: dữ liệu cá nhân, đăng nhập, chức năng quản trị, dữ liệu nhập vào… Chỉ vài giây.`)} />
          : <Choice key={suite.id} value={suite.id} chosen={kind} onChoose={setKind} icon={<Copy size={22} />} title={t('Check a separate copy', 'Kiểm tra trên bản sao')}
            text={t(`${checks(suite.tests)} things on a temporary copy, so the running app is not touched. About a minute.`, `${checks(suite.tests)} nội dung, chạy trên một bản sao tạm nên không ảnh hưởng ứng dụng đang chạy. Khoảng một phút.`)} />)}
        <Choice value={generatedSuiteId} chosen={kind} onChoose={setKind} icon={<Sparkles size={22} />} title={t('Let AI suggest', 'Để AI gợi ý')}
          text={generated?.tests.length ? t(`${generated.tests.length} ideas accepted and ready to run.`, `${generated.tests.length} gợi ý đã được duyệt, sẵn sàng chạy.`)
            : t('AI reads your API description and proposes what to check. You decide what runs.', 'AI đọc tài liệu API rồi đề xuất nên kiểm tra gì. Bạn quyết định mục nào được chạy.')} />
      </fieldset>
      {kind === generatedSuiteId && <Assistant versionId={version.id} plan={generated} onDecided={() => void countAgain()} />}
      {plan.state.status === 'error' && kind === generatedSuiteId && <RequestError error={plan.state.error} onRetry={plan.reload} />}
    </Step>
    <Permission key={`${kind}:${refresh}`} version={version} tests={tests} suite={kind} onChanged={() => setRefresh(refresh + 1)} onFinished={onFinished} />
  </>;
}

function Step({ number, title, done, children }: { number: number; title: string; done?: boolean; children: ReactNode }) {
  return <section className={`step ${done ? 'step-done' : ''}`}>
    <span className="step-number">{done ? <Tick size={18} aria-hidden /> : number}</span>
    <div className="step-body"><h2>{title}</h2>{children}</div>
  </section>;
}

function Choice({ value, chosen, onChoose, icon, title, tag, text }: { value: string; chosen: string; onChoose: (value: string) => void; icon: ReactNode; title: string; tag?: string; text: string }) {
  return <label className="card choice"><input type="radio" name="kind" className="sr-only" value={value} checked={chosen === value} onChange={() => onChoose(value)} />
    <span className="choice-icon" aria-hidden>{icon}</span><strong>{title}{tag && <span className="badge severity-low">{tag}</span>}</strong><span>{text}</span></label>;
}

function Assistant({ versionId, plan, onDecided }: { versionId: string; plan: GeneratedPlan | null; onDecided: () => void }) {
  const { t } = useLanguage();
  const load = useCallback((signal: AbortSignal) => fetchSpec(versionId, signal), [versionId]);
  const { state, setState, reload } = useResource(load);
  return <ResourceView state={state} reload={reload}>{spec => <div className="stack">
    {!spec.source ? <><p>{t('First, give the AI your API description (OpenAPI). Your developers can export it.', 'Trước hết, hãy đưa cho AI tài liệu mô tả API (OpenAPI). Đội phát triển có thể xuất tệp này.')}</p>
      <SpecImport versionId={versionId} onImported={data => setState({ status: 'ready', data })} /></>
      : <Proposals versionId={versionId} onDecided={onDecided} />}
    {plan && plan.skipped.length > 0 && <details className="more"><summary>{t(`${plan.skipped.length} accepted idea(s) still need a person`, `${plan.skipped.length} gợi ý đã duyệt vẫn cần người kiểm tra tay`)}</summary>
      <ul>{plan.skipped.map(item => <li key={`${item.method} ${item.path} ${item.category}`}><code>{item.method} {item.path}</code> · {item.category}: {item.reason}</li>)}</ul></details>}
  </div>}</ResourceView>;
}

function Permission({ version, tests, suite, onChanged, onFinished }: { version: Version; tests: Tests; suite: string; onChanged: () => void; onFinished: () => void }) {
  const { lang, t } = useLanguage();
  const scopes = useResource(fetchScopes);
  const needed = requestsNeeded(tests);
  // Only a permission that covers every test counts, so nothing is silently skipped.
  const fits = (scope: Scope) => scope.target_version_id === version.id && scope.max_requests >= needed && coveredTests({ tests }, scope).length === tests.length;
  const usable = tests.length > 0 && scopes.state.status === 'ready' ? scopes.state.data.filter(fits) : [];
  const allowed = usable.find(scope => scope.state === 'ACTIVE');
  const waiting = usable.find(scope => scope.state === 'PENDING' || scope.state === 'SCHEDULED');
  return <>
    <Step number={2} title={t('Get permission', 'Xin phép kiểm tra')} done={Boolean(allowed)}>
      {!tests.length ? <p className="note">{t('Accept at least one AI suggestion above first.', 'Hãy nhận ít nhất một gợi ý của AI ở trên trước.')}</p>
        : <ResourceView state={scopes.state} reload={scopes.reload}>{() => allowed
          ? <p>{t(`Allowed until ${formatDate(allowed.expires_at, lang)}`, `Được phép đến ${formatDate(allowed.expires_at, lang)}`)}{allowed.decided_by_name && ` · ${t('approved by', 'người duyệt:')} ${allowed.decided_by_name}`}</p>
          : waiting ? <Waiting scope={waiting} onChanged={onChanged} />
          : <Ask version={version} tests={tests} needed={needed} onSent={onChanged} />}</ResourceView>}
    </Step>
    <Step number={3} title={t('Run the check', 'Bắt đầu kiểm tra')}><Run version={version} scope={allowed} suite={suite} onFinished={onFinished} /></Step>
  </>;
}

function Allowance({ routes, accounts, requests }: { routes: string[]; accounts: string[]; requests: number }) {
  const { t } = useLanguage();
  return <details className="more"><summary>{t('What exactly will be allowed?', 'Chính xác thì hệ thống được làm gì?')}</summary>
    <dl className="facts"><dt>{t('Requests, at most', 'Số yêu cầu tối đa')}</dt><dd>{requests}</dd>
      <dt>{t('Test accounts', 'Tài khoản thử nghiệm')}</dt><dd>{accounts.join(', ') || t('None', 'Không dùng')}</dd>
      <dt>{t('Places', 'Những nơi được gọi')}</dt><dd>{routes.map(route => <div key={route}><code>{route}</code></div>)}</dd></dl></details>;
}

function Ask({ version, tests, needed, onSent }: { version: Version; tests: Tests; needed: number; onSent: () => void }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  const routes = [...new Set(tests.flatMap(test => test.routes.map(route => `${route.method} ${route.path}`)))];
  const accounts = [...new Set(tests.flatMap(test => test.accounts))];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const now = Date.now();
    setBusy(true);
    setProblem(null);
    try {
      await requestScope({
        target_version_id: version.id, purpose: String(form.get('purpose')).trim(), accounts, max_requests: needed,
        routes: routes.map(route => { const [method, path] = route.split(' '); return { method: method as ScopeRequest['routes'][number]['method'], path }; }),
        valid_from: new Date(now).toISOString(), expires_at: new Date(now + Number(form.get('days')) * 86_400_000).toISOString(),
      });
      onSent();
    } catch (error) {
      setProblem({ error });
      setBusy(false);
    }
  }

  return <form className="stack" onSubmit={submit}>
    <p>{t('Another administrator must agree before anything runs. We filled in the request for you.', 'Một quản trị viên khác cần đồng ý trước khi chạy. Chúng tôi đã điền sẵn yêu cầu cho bạn.')}</p>
    <div className="grid">
      <label className="field"><span className="label">{t('Reason', 'Lý do')}</span><input name="purpose" required minLength={10} maxLength={500} defaultValue={t(`Security check of ${version.target_name} ${version.version_label}`, `Kiểm tra bảo mật ${version.target_name} ${version.version_label}`)} /></label>
      <label className="field"><span className="label">{t('Valid for', 'Có hiệu lực trong')}</span><select name="days" defaultValue="7"><option value="1">{t('1 day', '1 ngày')}</option><option value="7">{t('7 days', '7 ngày')}</option><option value="30">{t('30 days', '30 ngày')}</option></select></label>
    </div>
    <Allowance routes={routes} accounts={accounts} requests={needed} />
    {problem && <RequestError error={problem.error} />}
    <div className="actions"><button className="button button-primary" disabled={busy}>{busy ? t('Sending…', 'Đang gửi…') : t('Ask for permission', 'Gửi yêu cầu')}</button></div>
  </form>;
}

function Waiting({ scope, onChanged }: { scope: Scope; onChanged: () => void }) {
  const { t } = useLanguage();
  const user = useUser();
  const canDecide = useCan('ADMIN') && scope.requested_by !== user.id && scope.state === 'PENDING';
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  async function approve() {
    setBusy(true);
    setProblem(null);
    try {
      await decideScope(scope.id, 'approve');
      onChanged();
    } catch (error) {
      setProblem({ error });
      setBusy(false);
    }
  }
  return <div className="stack">
    <p className="with-icon"><Clock size={18} aria-hidden />{scope.state === 'SCHEDULED' ? t('Approved, not started yet.', 'Đã được duyệt, chưa tới giờ bắt đầu.')
      : canDecide ? t(`${scope.requested_by_name} is asking for permission: ${scope.purpose}`, `${scope.requested_by_name} đang xin phép: ${scope.purpose}`)
      : t('Waiting for another administrator to agree.', 'Đang chờ một quản trị viên khác đồng ý.')}</p>
    <Allowance routes={scope.routes.map(route => `${route.method} ${route.path}`)} accounts={scope.accounts} requests={scope.max_requests} />
    {problem && <RequestError error={problem.error} />}
    <div className="actions">{canDecide && <button className="button button-primary" disabled={busy} onClick={() => void approve()}>{t('Agree', 'Đồng ý')}</button>}
      <button className="button" onClick={onChanged}><RefreshCw size={16} aria-hidden />{t('Check again', 'Xem lại')}</button>
      <a className="link" href={link('tools', 'scopes')}>{t('All requests', 'Tất cả yêu cầu')}</a></div>
  </div>;
}

function Run({ version, scope, suite, onFinished }: { version: Version; scope: Scope | undefined; suite: string; onFinished: () => void }) {
  const { t } = useLanguage();
  const { state, reload } = useRuns(onFinished);
  const [started, setStarted] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  async function act(action: () => Promise<TestRun>) {
    setBusy(true);
    setProblem(null);
    try {
      setStarted((await action()).id);
      reload();
    } catch (error) {
      setProblem({ error });
    } finally {
      setBusy(false);
    }
  }
  return <ResourceView state={state} reload={reload}>{({ runner_online, runs }) => {
    const mine = runs.filter(run => run.target_name === version.target_name && run.version_label === version.version_label);
    const run = mine.find(isActive) ?? mine.find(item => item.id === started);
    const running = run && isActive(run);
    return <div className="stack" aria-live="polite">
      {running ? <div className="progress"><div className="progress-bar" /><p><strong>{run.status === 'PENDING' ? t('In the queue…', 'Đang chờ tới lượt…') : t('Checking…', 'Đang kiểm tra…')}</strong> {t('You can leave this page; the result is saved.', 'Bạn có thể rời trang này, kết quả sẽ được lưu lại.')}</p>
        <button className="button" disabled={busy} onClick={() => void act(() => cancelRun(run.id))}>{t('Stop', 'Dừng lại')}</button></div>
        : run?.status === 'COMPLETED' ? <div className="notice"><span><strong>{run.failed ? t(`Done: ${run.failed} to fix`, `Đã xong: có ${run.failed} nội dung cần sửa`) : t('Done: nothing to fix', 'Đã xong: không có gì cần sửa')}</strong><small>{t(`${run.passed} of ${run.total} passed`, `Đạt ${run.passed}/${run.total}`)}</small></span>
          <a className="button button-primary" href={link('results', run.id)}>{t('See the results', 'Xem kết quả')}<ArrowRight size={16} aria-hidden /></a></div>
        : run?.status === 'FAILED' ? <div className="notice notice-error" role="alert"><span>{t('The check did not finish.', 'Lần kiểm tra chưa hoàn tất.')}{run.error_message && <small>{run.error_message}</small>}</span></div> : null}
      {!runner_online && <p className="notice" role="status">{t('The checking service is off. Your request will wait until an administrator starts it.', 'Dịch vụ kiểm tra đang tắt. Yêu cầu của bạn sẽ chờ đến khi quản trị viên bật lại.')}</p>}
      {!running && (scope ? <div className="actions"><button className={`button button-large ${run ? '' : 'button-primary'}`} disabled={busy} onClick={() => void act(() => requestRun(scope.id, suite))}><Play size={18} aria-hidden />{run ? t('Run again', 'Chạy lại') : t('Start', 'Bắt đầu')}</button></div>
        : <p className="note">{t('Available once permission is given.', 'Sẽ mở khi đã được phép.')}</p>)}
      {problem && <RequestError error={problem.error} />}
    </div>;
  }}</ResourceView>;
}
