import { useRef, useState, type FormEvent } from 'react';
import { requestsNeeded, suiteScope } from '../../../../shared/suite.ts';
import { decideScope, fetchGeneratedPlan, fetchScopes, fetchSpec, fetchTargets, maxScopeDays, maxScopeRequests, methods, requestScope, scopeRequestSchema, type Scope } from '../../lib/api';
import { useLanguage } from '../../lib/i18n';
import { formatDate, useResource } from '../../lib/resource';
import { useCan, useUser } from '../../lib/session';
import { Badge, EmptyState, Field, RequestError, ResourceView, SectionTitle } from '../../ui/kit';

const stateTone: Record<Scope['state'], string> = {
  ACTIVE: 'n52-pass', PENDING: 'n52-medium', SCHEDULED: 'n52-low',
  OUTDATED: 'n52-fail', REJECTED: 'n52-fail', REVOKED: 'n52-fail', EXPIRED: 'n52-skipped',
};

export function Scopes() {
  const { t } = useLanguage();
  const { state, reload } = useResource(fetchScopes);
  const canRequest = useCan('ANALYST');
  return <>
    {canRequest && <ScopeForm onRequested={reload} />}
    <SectionTitle action={<button type="button" className="n52-btn" onClick={reload}>{t('Refresh', 'Làm mới')}</button>}>{t('Requests and approvals', 'Yêu cầu và phê duyệt')}</SectionTitle>
    <ResourceView state={state} reload={reload}>{scopes => !scopes.length
      ? <EmptyState>{t('No scope has been requested yet.', 'Chưa có yêu cầu phạm vi nào.')}</EmptyState>
      : <div className="n52-stack">{scopes.map(scope => <ScopeItem key={scope.id} scope={scope} onDecided={reload} />)}</div>}</ResourceView>
  </>;
}

function ScopeItem({ scope, onDecided }: { scope: Scope; onDecided: () => void }) {
  const { lang, t } = useLanguage();
  const user = useUser();
  const canDecide = useCan('ADMIN');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  const label = {
    PENDING: t('Waiting for approval', 'Chờ duyệt'), SCHEDULED: t('Approved, not started', 'Đã duyệt, chưa đến giờ'),
    ACTIVE: t('Active', 'Đang hiệu lực'), OUTDATED: t('Target address changed', 'Địa chỉ mục tiêu đã đổi'),
    EXPIRED: t('Expired', 'Hết hạn'), REJECTED: t('Rejected', 'Đã từ chối'), REVOKED: t('Revoked', 'Đã thu hồi'),
  }[scope.state];

  async function decide(decision: 'approve' | 'reject' | 'revoke') {
    setBusy(true);
    setProblem(null);
    try {
      await decideScope(scope.id, decision);
      onDecided();
    } catch (error) {
      setProblem({ error });
      setBusy(false);
    }
  }

  const own = scope.requested_by === user.id;
  return <article className="n52-card n52-stack">
    <div className="n52-head"><h3 className="n52-title">{scope.target_name} · {scope.version_label}</h3><Badge tone={stateTone[scope.state]}>{label}</Badge></div>
    <p>{scope.purpose}</p>
    <dl className="n52-facts">
      <dt>{t('Address', 'Địa chỉ')}</dt><dd><code>{scope.base_url}</code> · {scope.environment}</dd>
      <dt>{t('Endpoints', 'Endpoint')}</dt><dd>{scope.routes.map(route => <div key={`${route.method} ${route.path}`}><code>{route.method} {route.path}</code></div>)}</dd>
      <dt>{t('Lab accounts', 'Tài khoản lab')}</dt><dd>{scope.accounts.join(', ') || t('None', 'Không dùng')}</dd>
      <dt>{t('Request limit', 'Giới hạn request')}</dt><dd>{scope.max_requests}</dd>
      <dt>{t('Valid', 'Hiệu lực')}</dt><dd>{formatDate(scope.valid_from, lang)} → {formatDate(scope.expires_at, lang)}</dd>
      <dt>{t('Requested by', 'Người yêu cầu')}</dt><dd>{scope.requested_by_name}</dd>
      {scope.decided_by_name && <><dt>{t('Decided by', 'Người quyết định')}</dt><dd>{scope.decided_by_name}</dd></>}
      {scope.revoked_by_name && <><dt>{t('Revoked by', 'Người thu hồi')}</dt><dd>{scope.revoked_by_name}</dd></>}
    </dl>
    {canDecide && scope.state === 'PENDING' && <div className="n52-actions">
      <button type="button" className="n52-btn n52-btn-primary" disabled={busy || own} onClick={() => void decide('approve')}>{t('Approve', 'Duyệt')}</button>
      <button type="button" className="n52-btn" disabled={busy} onClick={() => void decide('reject')}>{own ? t('Withdraw', 'Rút yêu cầu') : t('Reject', 'Từ chối')}</button>
      {own && <span className="n52-note">{t('Another administrator must approve your request.', 'Quản trị viên khác phải duyệt yêu cầu của bạn.')}</span>}
    </div>}
    {canDecide && ['ACTIVE', 'SCHEDULED', 'OUTDATED'].includes(scope.state) && <div className="n52-actions">
      <button type="button" className="n52-btn" disabled={busy} onClick={() => void decide('revoke')}>{t('Revoke', 'Thu hồi')}</button>
    </div>}
    {problem && <RequestError error={problem.error} />}
  </article>;
}

// datetime-local works in the browser's own time zone and without seconds.
function localTime(offsetHours: number) {
  const now = new Date(Date.now() + offsetHours * 3_600_000);
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function ScopeForm({ onRequested }: { onRequested: () => void }) {
  const { t } = useLanguage();
  const targets = useResource(fetchTargets);
  const form = useRef<HTMLFormElement>(null);
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState('');
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const text = (name: string) => String(form.get(name)).trim();
    const time = (name: string) => { const value = new Date(text(name)); return Number.isNaN(value.getTime()) ? '' : value.toISOString(); };
    setProblem(null);
    const parsed = scopeRequestSchema.safeParse({
      target_version_id: text('version'), purpose: text('purpose'), max_requests: Number(text('max_requests')),
      routes: text('routes').split('\n').filter(line => line.trim()).map(line => {
        const [method, path, ...rest] = line.trim().split(/\s+/);
        return { method: method.toUpperCase(), path: rest.length ? '' : path ?? '' };
      }),
      accounts: text('accounts').split(',').map(name => name.trim()).filter(Boolean),
      valid_from: time('valid_from'), expires_at: time('expires_at'),
    });
    if (!parsed.success) {
      const [field, index] = parsed.error.issues[0].path;
      setInvalid({
        purpose: t('Describe the purpose in 10 to 500 characters.', 'Mô tả mục đích từ 10 đến 500 ký tự.'),
        routes: `${t('Check the endpoint list: one METHOD /path per line, without duplicates.', 'Kiểm tra danh sách endpoint: mỗi dòng một METHOD /đường-dẫn, không trùng lặp.')}${typeof index === 'number' ? ` (${t('line', 'dòng')} ${index + 1})` : ''}`,
        accounts: t('List up to 10 account names separated by commas. Never enter passwords.', 'Liệt kê tối đa 10 tên tài khoản, cách nhau bằng dấu phẩy. Không nhập mật khẩu.'),
        max_requests: t('The request limit is 1 to 2000.', 'Giới hạn request từ 1 đến 2000.'),
      }[String(field)] ?? t(`The end must be in the future, after the start and at most ${maxScopeDays} days later.`, `Thời điểm kết thúc phải ở tương lai, sau thời điểm bắt đầu và cách tối đa ${maxScopeDays} ngày.`));
      return;
    }
    setInvalid('');
    setBusy(true);
    try {
      await requestScope(parsed.data);
      element.reset();
      onRequested();
    } catch (error) {
      setProblem({ error });
    } finally {
      setBusy(false);
    }
  }

  // Only the parts the suite needs; the target, purpose and dates stay a human decision.
  function fillFromSuite() {
    const fields = form.current!.elements as HTMLFormControlsCollection & Record<string, HTMLInputElement>;
    fields.routes.value = suiteScope.routes.join('\n');
    fields.accounts.value = suiteScope.accounts.join(', ');
    fields.max_requests.value = String(suiteScope.max_requests);
  }

  async function fillFromSpec() {
    const fields = form.current!.elements as HTMLFormControlsCollection & Record<string, HTMLInputElement>;
    setProblem(null);
    if (!fields.version.value) { setInvalid(t('Choose a target version first.', 'Hãy chọn phiên bản mục tiêu trước.')); return; }
    try {
      const { operations } = await fetchSpec(fields.version.value);
      setInvalid(operations.length ? '' : t('Import an OpenAPI file for this version in "API catalog" first.', 'Hãy nhập tệp OpenAPI cho phiên bản này ở "Danh mục API" trước.'));
      if (operations.length) fields.routes.value = operations.map(({ method, path }) => `${method} ${path}`).join('\n');
    } catch (error) {
      setProblem({ error });
    }
  }

  async function fillFromGenerated() {
    const fields = form.current!.elements as HTMLFormControlsCollection & Record<string, HTMLInputElement>;
    setProblem(null);
    if (!fields.version.value) { setInvalid(t('Choose a target version first.', 'Hãy chọn phiên bản mục tiêu trước.')); return; }
    try {
      const { tests } = await fetchGeneratedPlan(fields.version.value);
      setInvalid(tests.length ? '' : t('No accepted suggestion can run yet. Review them in "API catalog" first.', 'Chưa có ca đã duyệt nào chạy được. Hãy duyệt đề xuất ở "Danh mục API" trước.'));
      if (!tests.length) return;
      fields.routes.value = [...new Set(tests.flatMap(test => test.routes.map(route => `${route.method} ${route.path}`)))].join('\n');
      fields.accounts.value = [...new Set(tests.flatMap(test => test.accounts))].join(', ');
      fields.max_requests.value = String(requestsNeeded(tests));
    } catch (error) {
      setProblem({ error });
    }
  }

  return <details className="n52-card n52-details n52-fold">
    <summary>{t('Request a scope', 'Yêu cầu phạm vi mới')}</summary>
    <ResourceView state={targets.state} reload={targets.reload}>{data => <form ref={form} className="n52-stack" onSubmit={submit}>
      <Field label={t('Target version', 'Phiên bản mục tiêu')}>
        <select name="version" required defaultValue=""><option value="">{t('Choose a target version', 'Chọn phiên bản mục tiêu')}</option>
          {data.filter(target => target.versions.length).map(target => <optgroup key={target.id} label={target.name}>
            {target.versions.map(item => <option key={item.id} value={item.id}>{item.version_label} · {item.environment} · {item.base_url}</option>)}</optgroup>)}
        </select></Field>
      <Field label={t('Purpose', 'Mục đích')}><input name="purpose" required minLength={10} maxLength={500} /></Field>
      <Field label={t('Endpoints, one per line', 'Endpoint, mỗi dòng một mục')}>
        <textarea name="routes" required rows={4} spellCheck={false} placeholder={'GET /api/users/{user_id}\nGET /api/orders/{order_id}'} /></Field>
      <div className="n52-actions"><button type="button" className="n52-btn" onClick={fillFromSuite}>{t('Fill in what the Mobile suite needs', 'Điền theo bộ kiểm thử Mobile')}</button>
        <button type="button" className="n52-btn" onClick={() => void fillFromSpec()}>{t('Fill in endpoints from OpenAPI', 'Lấy endpoint từ OpenAPI')}</button>
        <button type="button" className="n52-btn" onClick={() => void fillFromGenerated()}>{t('Fill in what the accepted AI cases need', 'Điền theo ca AI đã duyệt')}</button>
        <span className="n52-note">{t('Methods', 'Phương thức')}: {methods.join(', ')}</span></div>
      <Field label={t('Lab account names, separated by commas (no passwords)', 'Tên tài khoản lab, cách nhau bằng dấu phẩy (không nhập mật khẩu)')}>
        <input name="accounts" placeholder="alice, bob" autoComplete="off" /></Field>
      <div className="n52-grid">
        <Field label={t('Request limit', 'Giới hạn request')}><input name="max_requests" type="number" min={1} max={maxScopeRequests} defaultValue={50} required /></Field>
        <Field label={t('Start', 'Bắt đầu')}><input name="valid_from" type="datetime-local" defaultValue={localTime(0)} required /></Field>
        <Field label={t('End', 'Kết thúc')}><input name="expires_at" type="datetime-local" defaultValue={localTime(24)} required /></Field>
      </div>
      {invalid && <div role="alert" className="n52-notice">{invalid}</div>}
      {problem && <RequestError error={problem.error} />}
      <div className="n52-actions"><button className="n52-btn n52-btn-primary" disabled={busy}>{busy ? t('Sending…', 'Đang gửi…') : t('Send for approval', 'Gửi duyệt')}</button></div>
    </form>}</ResourceView>
  </details>;
}
