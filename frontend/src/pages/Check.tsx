import { useCallback, useState, type FormEvent, type ReactNode } from 'react';
import { Copy, ListChecks, Play, RefreshCw, Sparkles, Users } from 'lucide-react';
import type { ScopeRequest } from '../../../shared/access.ts';
import { accessSuiteId, coveredTests, generatedSuiteId, requestsNeeded, suitesFor } from '../../../shared/suite.ts';
import { cancelRun, decideScope, fetchAccess, fetchGeneratedPlan, fetchScopes, fetchSpec, fetchTargets, requestRun, requestScope, type GeneratedPlan, type Scope, type Target, type TestRun } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { serverText } from '../lib/messages';
import { formatDate, isActive, useResource, useRuns } from '../lib/resource';
import { link } from '../lib/route';
import { useCan, useUser } from '../lib/session';
import { Cta, Field, PageHero, RequestError, ResourceView } from '../ui/kit';
import { AccountsStep, AddApi, AddressEditor, ChecksStep, DescriptionStep, slotName } from './OwnApi';
import { Proposals } from './tools/Proposals';
import { SpecImport } from './tools/ApiCatalog';

type Version = Target['versions'][number] & { target_id: string; target_name: string };
// Common to the fixed suites and the cases built from accepted suggestions.
type Tests = readonly { routes: readonly { method: string; path: string }[]; accounts: readonly string[]; requests: number; checks: readonly unknown[] }[];

export function Check({ versionId, onFinished }: { versionId: string; onFinished: () => void }) {
  const { t } = useLanguage();
  const targets = useResource(fetchTargets);
  if (versionId === 'new') return <ResourceView state={targets.state} reload={targets.reload}>{data => <AddApi targets={data} onAdded={targets.reload} />}</ResourceView>;
  return <>
    <PageHero title={versionId ? t('Check an app', 'Kiểm tra ứng dụng') : t('Which API do you want to test?', 'Bạn muốn kiểm thử API nào?')}
      description={versionId ? t('Follow the steps from top to bottom. Nothing runs without approval.', 'Làm lần lượt từ trên xuống. Hệ thống chỉ chạy khi đã được phê duyệt.')
        : t('Enter its address, give the OpenAPI or Postman file and two test accounts. The checks are made for you.', 'Nhập địa chỉ, đưa tệp OpenAPI hoặc Postman và hai tài khoản thử. Hệ thống tự tạo phép thử cho bạn.')}>
      {!versionId && <div className="n52-actions n52-center"><Cta primary href={link('check', 'new')}>{t('Add your API', 'Thêm API của bạn')} →</Cta></div>}
    </PageHero>
    <div className="n52-wrap n52-narrow">
      <ResourceView state={targets.state} reload={targets.reload}>{data => {
        const version = data.flatMap(target => target.versions.map(item => ({ ...item, target_id: target.id, target_name: target.name }))).find(item => item.id === versionId);
        return version ? <Steps key={`${version.id} ${version.base_url}`} version={version} onFinished={onFinished} onMoved={targets.reload} /> : <Apps targets={data} />;
      }}</ResourceView>
    </div>
  </>;
}

function Apps({ targets }: { targets: Target[] }) {
  const { t } = useLanguage();
  const kind: Record<string, string> = { MOBILE_APP: t('Mobile app', 'Ứng dụng di động'), WEB_APP: t('Website', 'Trang web'), REST_API: 'API' };
  return <div className="n52-grid">{targets.map(target => <article key={target.id} className="n52-card n52-stack">
      <p className="n52-note">{kind[target.application_type] ?? target.application_type}</p>
      <h2 className="n52-title">{target.name}</h2>
      <div className="n52-actions">{target.versions.map(item => <a key={item.id} className="n52-btn" href={link('check', item.id)}>{t('Version', 'Phiên bản')} {item.version_label} →</a>)}</div>
    </article>)}</div>;
}

function Steps({ version, onFinished, onMoved }: { version: Version; onFinished: () => void; onMoved: () => void }) {
  const { t } = useLanguage();
  const suites = suitesFor(version);
  const loadPlan = useCallback((signal: AbortSignal) => fetchGeneratedPlan(version.id, signal), [version.id]);
  const plan = useResource(loadPlan);
  const loadAccess = useCallback((signal: AbortSignal) => fetchAccess(version.id, signal), [version.id]);
  const access = useResource(loadAccess);
  const [kind, setKind] = useState(suites[0]?.id ?? accessSuiteId);
  const [refresh, setRefresh] = useState(0);
  const generated = plan.state.status === 'ready' ? plan.state.data : null;
  const own = access.state.status === 'ready' ? access.state.data : null;
  const tests: Tests = kind === accessSuiteId ? own?.tests ?? [] : kind === generatedSuiteId ? generated?.tests ?? [] : suites.find(suite => suite.id === kind)?.tests ?? [];
  const checks = (items: Tests) => items.reduce((sum, test) => sum + test.checks.length, 0);

  // Keeps the list on screen while the accepted cases are counted again.
  async function countAgain() {
    plan.setState({ status: 'ready', data: await fetchGeneratedPlan(version.id) });
  }

  // Counts again without hiding the page.
  async function describeAgain() {
    access.setState({ status: 'ready', data: await fetchAccess(version.id) });
  }

  return <>
    <p className="n52-center"><strong>{version.target_name} {version.version_label}</strong> · <a className="n52-link" href={link('check')}>{t('Choose another', 'Chọn ứng dụng khác')}</a></p>
    {!suites.length && <AddressEditor version={version} onChanged={onMoved} />}
    <ol className="n52-steps">
      {suites.length > 0 && <Step title={t('Choose what to check', 'Chọn nội dung kiểm tra')}>
        <fieldset className="hCzTPW_card_container"><legend className="n52-sr">{t('Kind of check', 'Kiểu kiểm tra')}</legend>
          {suites.map(suite => suite.tool === 'pytest'
            ? <Choice key={suite.id} value={suite.id} chosen={kind} onChoose={setKind} icon={<ListChecks size={30} />} title={t('Full check', 'Kiểm tra toàn diện')} tag={t('Recommended', 'Nên chọn')}
              text={t(`${checks(suite.tests)} things: personal data, sign-in, admin functions, data entry and more. Takes seconds.`, `${checks(suite.tests)} nội dung: dữ liệu cá nhân, đăng nhập, chức năng quản trị, dữ liệu nhập vào… Chỉ vài giây.`)} />
            : <Choice key={suite.id} value={suite.id} chosen={kind} onChoose={setKind} icon={<Copy size={30} />} title={t('Check a separate copy', 'Kiểm tra trên bản sao')}
              text={t(`${checks(suite.tests)} things on a temporary copy, so the running app is not touched. About a minute.`, `${checks(suite.tests)} nội dung, chạy trên một bản sao tạm nên không ảnh hưởng ứng dụng đang chạy. Khoảng một phút.`)} />)}
          <Choice value={accessSuiteId} chosen={kind} onChoose={setKind} icon={<Users size={30} />} title={t('Use your own test accounts', 'Dùng tài khoản thử của bạn')}
            text={t('Checks are made from the API description. The same way works for any API you add.', 'Phép thử được tạo từ tài liệu API. Cách này dùng được cho mọi API bạn thêm vào.')} />
          <Choice value={generatedSuiteId} chosen={kind} onChoose={setKind} icon={<Sparkles size={30} />} title={t('Let AI suggest', 'Để AI gợi ý')}
            text={generated?.tests.length ? t(`${generated.tests.length} ideas accepted and ready to run.`, `${generated.tests.length} gợi ý đã được duyệt, sẵn sàng chạy.`)
              : t('AI reads your API description and proposes what to check. You decide what runs.', 'AI đọc tài liệu API rồi đề xuất nên kiểm tra gì. Bạn quyết định mục nào được chạy.')} />
        </fieldset>
        {kind === generatedSuiteId && <Assistant versionId={version.id} plan={generated} onDecided={() => void countAgain()} />}
        {plan.state.status === 'error' && kind === generatedSuiteId && <RequestError error={plan.state.error} onRetry={plan.reload} />}
      </Step>}
      {kind === accessSuiteId && (own ? <>
        <Step title={t('Give the API description', 'Đưa tài liệu API')} done={own.operations > 0}><DescriptionStep versionId={version.id} plan={own} onChanged={() => void describeAgain()} /></Step>
        <Step title={t('Enter test accounts', 'Khai báo tài khoản thử')} done={Boolean(own.profile?.accounts.length)}><AccountsStep versionId={version.id} plan={own} onSaved={data => { access.setState({ status: 'ready', data }); setRefresh(refresh + 1); }} /></Step>
        <Step title={t('See what will be checked', 'Xem hệ thống sẽ kiểm tra gì')} done={own.tests.length > 0}><ChecksStep plan={own} /></Step>
      </> : <li><ResourceView state={access.state} reload={access.reload}>{() => null}</ResourceView></li>)}
      <Permission key={`${kind}:${refresh}`} version={version} tests={tests} suite={kind} onChanged={() => setRefresh(refresh + 1)} onFinished={onFinished} />
    </ol>
  </>;
}

// One entry of the mirrored product page's timeline.
function Step({ title, done, children }: { title: string; done?: boolean; children: ReactNode }) {
  return <li className={done ? 'n52-step n52-step-done' : 'n52-step'}>
    <span className="-XFt5W_timeline_pill" aria-hidden><div /></span>
    <h2 className="n52-title">{title}</h2>
    <div className="n52-stack">{children}</div>
  </li>;
}

function Choice({ value, chosen, onChoose, icon, title, tag, text }: { value: string; chosen: string; onChoose: (value: string) => void; icon: ReactNode; title: string; tag?: string; text: string }) {
  return <label className="hCzTPW_card n52-choice"><input type="radio" name="kind" className="n52-sr" value={value} checked={chosen === value} onChange={() => onChoose(value)} />
    <span className="hCzTPW_icon" aria-hidden>{icon}</span>
    <span className="n52-choice-text"><span className="hCzTPW_title">{title}</span>{tag && <span className="_8pRcMa_sticker n52-badge n52-pass">{tag}</span>}<span className="n52-note">{text}</span></span></label>;
}

function Assistant({ versionId, plan, onDecided }: { versionId: string; plan: GeneratedPlan | null; onDecided: () => void }) {
  const { t } = useLanguage();
  const load = useCallback((signal: AbortSignal) => fetchSpec(versionId, signal), [versionId]);
  const { state, setState, reload } = useResource(load);
  return <ResourceView state={state} reload={reload}>{spec => <div className="n52-stack">
    {!spec.source ? <><p>{t('First, give the AI your API description (OpenAPI). Your developers can export it.', 'Trước hết, hãy đưa cho AI tài liệu mô tả API (OpenAPI). Đội phát triển có thể xuất tệp này.')}</p>
      <SpecImport versionId={versionId} onImported={data => setState({ status: 'ready', data })} /></>
      : <Proposals versionId={versionId} onDecided={onDecided} />}
    {plan && plan.skipped.length > 0 && <details className="n52-details"><summary>{t(`${plan.skipped.length} accepted idea(s) still need a person`, `${plan.skipped.length} gợi ý đã duyệt vẫn cần người kiểm tra tay`)}</summary>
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
    <Step title={t('Get permission', 'Xin phép kiểm tra')} done={Boolean(allowed)}>
      {!tests.length ? <p className="n52-note">{suite === accessSuiteId ? t('Finish the steps above first.', 'Hãy hoàn tất các bước ở trên trước.') : t('Accept at least one AI suggestion above first.', 'Hãy nhận ít nhất một gợi ý của AI ở trên trước.')}</p>
        : <ResourceView state={scopes.state} reload={scopes.reload}>{() => allowed
          ? <p className="n52-notice">{t(`Allowed until ${formatDate(allowed.expires_at, lang)}`, `Được phép đến ${formatDate(allowed.expires_at, lang)}`)}{allowed.decided_by_name && ` · ${t('approved by', 'người duyệt:')} ${allowed.decided_by_name}`}</p>
          : waiting ? <Waiting scope={waiting} onChanged={onChanged} />
          : <Ask version={version} tests={tests} needed={needed} onSent={onChanged} />}</ResourceView>}
    </Step>
    <Step title={t('Run the check', 'Bắt đầu kiểm tra')}><Run version={version} scope={allowed} suite={suite} onFinished={onFinished} /></Step>
  </>;
}

function Allowance({ routes, accounts, requests }: { routes: string[]; accounts: string[]; requests: number }) {
  const { t } = useLanguage();
  return <details className="n52-details"><summary>{t('What exactly will be allowed?', 'Chính xác thì hệ thống được làm gì?')}</summary>
    <dl className="n52-facts"><dt>{t('Requests, at most', 'Số yêu cầu tối đa')}</dt><dd>{requests}</dd>
      <dt>{t('Test accounts', 'Tài khoản thử nghiệm')}</dt><dd>{accounts.map(name => slotName(name, t)).join(', ') || t('None', 'Không dùng')}</dd>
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

  return <form className="n52-card n52-stack" onSubmit={submit}>
    <p>{t('Another administrator must agree before anything runs. We filled in the request for you.', 'Một quản trị viên khác cần đồng ý trước khi chạy. Chúng tôi đã điền sẵn yêu cầu cho bạn.')}</p>
    <div className="n52-grid">
      <Field label={t('Reason', 'Lý do')}><input name="purpose" required minLength={10} maxLength={500} defaultValue={t(`Security check of ${version.target_name} ${version.version_label}`, `Kiểm tra bảo mật ${version.target_name} ${version.version_label}`)} /></Field>
      <Field label={t('Valid for', 'Có hiệu lực trong')}><select name="days" defaultValue="7"><option value="1">{t('1 day', '1 ngày')}</option><option value="7">{t('7 days', '7 ngày')}</option><option value="30">{t('30 days', '30 ngày')}</option></select></Field>
    </div>
    <Allowance routes={routes} accounts={accounts} requests={needed} />
    {problem && <RequestError error={problem.error} />}
    <div className="n52-actions"><button className="n52-btn n52-btn-primary" disabled={busy}>{busy ? t('Sending…', 'Đang gửi…') : t('Ask for permission', 'Gửi yêu cầu')}</button></div>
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
  return <div className="n52-card n52-stack">
    <p>{scope.state === 'SCHEDULED' ? t('Approved, not started yet.', 'Đã được duyệt, chưa tới giờ bắt đầu.')
      : canDecide ? t(`${scope.requested_by_name} is asking for permission: ${scope.purpose}`, `${scope.requested_by_name} đang xin phép: ${scope.purpose}`)
      : t('Waiting for another administrator to agree.', 'Đang chờ một quản trị viên khác đồng ý.')}</p>
    <Allowance routes={scope.routes.map(route => `${route.method} ${route.path}`)} accounts={scope.accounts} requests={scope.max_requests} />
    {problem && <RequestError error={problem.error} />}
    <div className="n52-actions">{canDecide && <button type="button" className="n52-btn n52-btn-primary" disabled={busy} onClick={() => void approve()}>{t('Agree', 'Đồng ý')}</button>}
      <button type="button" className="n52-btn" onClick={onChanged}><RefreshCw size={16} aria-hidden />{t('Check again', 'Xem lại')}</button>
      <a className="n52-link" href={link('tools', 'scopes')}>{t('All requests', 'Tất cả yêu cầu')}</a></div>
  </div>;
}

function Run({ version, scope, suite, onFinished }: { version: Version; scope: Scope | undefined; suite: string; onFinished: () => void }) {
  const { lang, t } = useLanguage();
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
    return <div className="n52-stack" aria-live="polite">
      {running ? <div className="n52-card n52-stack"><span className="XZwAfW_bar n52-progress" /><p><strong>{run.status === 'PENDING' ? t('In the queue…', 'Đang chờ tới lượt…') : t('Checking…', 'Đang kiểm tra…')}</strong> {t('You can leave this page; the result is saved.', 'Bạn có thể rời trang này, kết quả sẽ được lưu lại.')}</p>
        <div className="n52-actions"><button type="button" className="n52-btn" disabled={busy} onClick={() => void act(() => cancelRun(run.id))}>{t('Stop', 'Dừng lại')}</button></div></div>
        : run?.status === 'COMPLETED' ? <div className="n52-notice"><span><strong>{run.failed ? t(`Done: ${run.failed} to fix`, `Đã xong: có ${run.failed} nội dung cần sửa`) : t('Done: nothing to fix', 'Đã xong: không có gì cần sửa')}</strong><small>{t(`${run.passed} of ${run.total} passed`, `Đạt ${run.passed}/${run.total}`)}</small></span>
          <a className="n52-btn n52-btn-primary" href={link('results', run.id)}>{t('See the results', 'Xem kết quả')} →</a></div>
        : run?.status === 'FAILED' ? <div className="n52-notice n52-notice-error" role="alert"><span>{t('The check did not finish.', 'Lần kiểm tra chưa hoàn tất.')}{run.error_message && <small>{serverText(run.error_message, lang)}</small>}</span></div> : null}
      {!runner_online && <p className="n52-notice" role="status">{t('The checking service is off. Your request will wait until an administrator starts it.', 'Dịch vụ kiểm tra đang tắt. Yêu cầu của bạn sẽ chờ đến khi quản trị viên bật lại.')}</p>}
      {!running && (scope ? <div className="n52-actions"><button type="button" className="n52-btn n52-btn-primary" disabled={busy} onClick={() => void act(() => requestRun(scope.id, suite))}><Play size={18} aria-hidden />{run ? t('Run again', 'Chạy lại') : t('Start', 'Bắt đầu')}</button></div>
        : <p className="n52-note">{t('Available once permission is given.', 'Sẽ mở khi đã được phép.')}</p>)}
      {problem && <RequestError error={problem.error} />}
    </div>;
  }}</ResourceView>;
}
