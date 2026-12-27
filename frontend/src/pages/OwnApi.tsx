// Everything needed to test an API of your own: adding it, its description, its test
// accounts and what will be checked because of them.
import { useState, type FormEvent, type ReactNode } from 'react';
import { Check as Tick, KeyRound, Pencil } from 'lucide-react';
import { environments, skipText, slots, type AccessInput, type AccessPlan, type Auth, type NewApi, type Slot } from '../../../shared/apiAccess.ts';
import { archiveTarget, changeAddress, createTarget, saveAccess, type Target } from '../lib/api';
import { useLanguage, type LanguageContextValue } from '../lib/i18n';
import { go, link } from '../lib/route';
import { useCan } from '../lib/session';
import { Field, PageHero, RequestError } from '../ui/kit';
import { SpecImport } from './tools/ApiCatalog';

type T = LanguageContextValue['t'];
export const slotName = (slot: string, t: T) => ({ 'user-a': t('User A', 'Người dùng A'), 'user-b': t('User B', 'Người dùng B'), admin: t('Administrator', 'Quản trị viên') })[slot] ?? slot;

export function AddApi({ targets, onAdded }: { targets: Target[]; onAdded: () => void }) {
  const { t } = useLanguage();
  const [existing, setExisting] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    setBusy(true);
    setProblem(null);
    try {
      const version = await createTarget({ ...existing ? { target_id: existing } : { name: text('name') }, version_label: text('version'),
        environment: text('environment') as NewApi['environment'], base_url: text('address'), authorized: true });
      go('check', version.id);
      onAdded();
    } catch (error) {
      setProblem({ error });
      setBusy(false);
    }
  }

  return <>
    <PageHero title={t('Add your API', 'Thêm API của bạn')} description={t('First its address. The description and the test accounts follow on the next page.', 'Trước hết là địa chỉ. Tài liệu API và tài khoản thử sẽ khai báo ở trang tiếp theo.')} />
    <form className="n52-wrap n52-narrow n52-card n52-stack" onSubmit={submit}>
      {targets.length > 0 && <Field label={t('Application', 'Ứng dụng')}><select value={existing} onChange={event => setExisting(event.target.value)}>
        <option value="">{t('A new application', 'Ứng dụng mới')}</option>
        {targets.map(target => <option key={target.id} value={target.id}>{t(`New version of ${target.name}`, `Phiên bản mới của ${target.name}`)}</option>)}</select></Field>}
      <div className="n52-grid">
        {!existing && <Field label={t('Name', 'Tên ứng dụng')}><input name="name" required maxLength={80} placeholder={t('Shop API', 'API bán hàng')} /></Field>}
        <Field label={t('Version', 'Phiên bản')}><input name="version" required maxLength={40} defaultValue={existing ? '' : 'v1'} key={existing} /></Field>
        <Field label={t('Environment', 'Môi trường')}><select name="environment" defaultValue="TEST">{environments.map(name => <option key={name} value={name}>
          {{ DEV: t('Development', 'Phát triển'), TEST: t('Test', 'Kiểm thử'), STAGING: 'Staging' }[name]}</option>)}</select></Field>
      </div>
      <Field label={t('Address of the API', 'Địa chỉ API')}><input name="address" type="url" required maxLength={300} placeholder="http://127.0.0.1:3000" pattern="https?://.+" /></Field>
      <p className="n52-note">{t('An API on this machine or in your internal network works right away. An API on the Internet must first be allowed by whoever runs this server. Do not enter a production system.', 'API trên máy này hoặc trong mạng nội bộ dùng được ngay. API trên Internet cần được người quản lý máy chủ cho phép trước. Không nhập hệ thống đang phục vụ khách hàng thật.')}</p>
      <label className="n52-check"><input type="checkbox" required /><span>{t('The owner of this API has agreed to it being tested.', 'Chủ sở hữu API này đã đồng ý cho kiểm thử.')}</span></label>
      {problem && <RequestError error={problem.error} />}
      <div className="n52-actions"><button className="n52-btn n52-btn-primary" disabled={busy}>{busy ? t('Saving…', 'Đang lưu…') : t('Continue', 'Tiếp tục')}</button>
        <a className="n52-link" href={link('check')}>{t('Cancel', 'Hủy')}</a></div>
    </form>
  </>;
}

export function AddressEditor({ version, onChanged }: { version: { id: string; target_id: string; target_name: string; base_url: string }; onChanged: () => void }) {
  const { t } = useLanguage();
  const canArchive = useCan('ADMIN');
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  async function act(action: () => Promise<unknown>, done: () => void) {
    setProblem(null);
    try { await action(); done(); } catch (error) { setProblem({ error }); }
  }
  return <details className="n52-details"><summary>{t('Address', 'Địa chỉ')}: <code>{version.base_url}</code></summary>
    <form className="n52-stack" onSubmit={event => { event.preventDefault(); const address = String(new FormData(event.currentTarget).get('address')).trim(); void act(() => changeAddress(version.id, address), onChanged); }}>
      <Field label={t('New address', 'Địa chỉ mới')}><input name="address" type="url" required maxLength={300} defaultValue={version.base_url} /></Field>
      <p className="n52-note">{t('After a change the test accounts must be entered again and a new approval is needed.', 'Sau khi đổi, cần nhập lại tài khoản thử và xin duyệt lại.')}</p>
      {problem && <RequestError error={problem.error} />}
      <div className="n52-actions"><button className="n52-btn">{t('Change address', 'Đổi địa chỉ')}</button>
        {canArchive && <button type="button" className="n52-btn" onClick={() => {
          if (confirm(t(`Remove ${version.target_name} with all its versions? Earlier results stay.`, `Gỡ ${version.target_name} cùng mọi phiên bản? Kết quả cũ vẫn được giữ.`))) void act(() => archiveTarget(version.target_id), () => { go('check'); onChanged(); });
        }}>{t('Remove application', 'Gỡ ứng dụng')}</button>}</div>
    </form></details>;
}

export function DescriptionStep({ versionId, plan, onChanged }: { versionId: string; plan: AccessPlan; onChanged: () => void }) {
  const { t } = useLanguage();
  const upload = <><SpecImport versionId={versionId} onImported={onChanged} />
    <details className="n52-details"><summary>{t('Where do I get this file?', 'Lấy tệp này ở đâu?')}</summary><ul>
      <li>FastAPI: <code>/openapi.json</code></li><li>NestJS: <code>/api-json</code></li><li>Spring Boot (springdoc): <code>/v3/api-docs</code></li><li>ASP.NET: <code>/swagger/v1/swagger.json</code></li>
      <li>Postman: {t('collection menu → Export → Collection v2.1', 'menu của collection → Export → Collection v2.1')}</li>
      <li>{t('Otherwise ask the developers for the OpenAPI (Swagger) 3 file.', 'Nếu không có, hãy hỏi đội phát triển tệp OpenAPI (Swagger) 3.')}</li></ul></details></>;
  return plan.operations ? <>
    <p className="n52-notice"><span><Tick size={16} aria-hidden /> {t(`${plan.operations} operations read, ${plan.readable.length} of them read data.`, `Đã đọc ${plan.operations} thao tác, trong đó ${plan.readable.length} thao tác đọc dữ liệu.`)}</span></p>
    <details className="n52-details"><summary>{t('Replace the description', 'Thay tài liệu khác')}</summary><div className="n52-stack">{upload}</div></details></>
    : <><p>{t('The list of operations comes from your OpenAPI file or Postman collection.', 'Danh sách thao tác được lấy từ tệp OpenAPI hoặc Postman Collection của bạn.')}</p>{upload}</>;
}

export function AccountsStep({ versionId, plan, onSaved }: { versionId: string; plan: AccessPlan; onSaved: (plan: AccessPlan) => void }) {
  const { t } = useLanguage();
  const stored = plan.profile?.accounts ?? [];
  const [editing, setEditing] = useState(!stored.length);
  if (!plan.operations) return <p className="n52-note">{t('Add the description first.', 'Hãy đưa tài liệu API trước.')}</p>;
  if (editing) return <AccountsForm versionId={versionId} plan={plan} onCancel={stored.length ? () => setEditing(false) : undefined} onSaved={saved => { setEditing(false); onSaved(saved); }} />;
  return <p className="n52-notice"><span><Tick size={16} aria-hidden /> {stored.map(({ slot, username }) => slotName(slot, t) + (username ? ` (${username})` : '')).join(' · ')}</span>
    <button type="button" className="n52-btn" onClick={() => setEditing(true)}><Pencil size={16} aria-hidden />{t('Edit', 'Sửa')}</button></p>;
}

function AccountsForm({ versionId, plan, onCancel, onSaved }: { versionId: string; plan: AccessPlan; onCancel?: () => void; onSaved: (plan: AccessPlan) => void }) {
  const { t } = useLanguage();
  const auth = plan.profile?.auth;
  const [kind, setKind] = useState<Auth['kind']>(auth?.kind ?? 'bearer');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  const [incomplete, setIncomplete] = useState('');
  const login = auth?.kind === 'login' ? auth : null;
  const manual = plan.parameters.filter(item => !item.automatic).length;
  const admins = new Set(plan.profile?.admin_operations ?? plan.suggested_admin);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? '').trim();
    setProblem(null);
    setIncomplete('');
    const accounts: AccessInput['accounts'] = [];
    for (const slot of slots) {
      const kept = kind === auth?.kind && plan.profile?.accounts.some(item => item.slot === slot);
      const secret = text(`${slot}.secret`);
      const username = kind === 'login' ? text(`${slot}.username`) : '';
      if (form.has(`${slot}.remove`) || (!secret && !kept && !username && slot !== 'user-a')) continue;
      if ((!secret && !kept) || (kind === 'login' && !username)) {
        setIncomplete(t(`Complete the sign-in data of ${slotName(slot, t)}.`, `Hãy điền đủ thông tin đăng nhập của ${slotName(slot, t)}.`));
        return;
      }
      accounts.push({ slot, ...username && { username }, ...secret && { secret },
        objects: Object.fromEntries(plan.parameters.map(({ key }) => [key, text(`${slot}.object.${key}`)]).filter(([, value]) => value)) });
    }
    setBusy(true);
    try {
      onSaved(await saveAccess(versionId, { accounts, admin_operations: form.getAll('admin_operation').map(String), auth: kind === 'bearer' ? { kind }
        : kind === 'header' ? { kind, name: text('header') }
        : { kind, path: text('path'), username_field: text('username_field'), password_field: text('password_field'), token_field: text('token_field') } }));
    } catch (error) {
      setProblem({ error });
      setBusy(false);
    }
  }

  const secretLabel = { bearer: 'Bearer token', header: t('Value of the header', 'Giá trị của header'), login: t('Password', 'Mật khẩu') }[kind];
  return <form className="n52-card n52-stack" onSubmit={submit} autoComplete="off">
    <p>{t('Use two ordinary test accounts that each have some data of their own, such as an order. The system signs in as A and tries to read what belongs to B.', 'Dùng hai tài khoản thử thông thường, mỗi tài khoản có sẵn vài dữ liệu riêng, ví dụ một đơn hàng. Hệ thống sẽ dùng tài khoản A để thử đọc dữ liệu của B.')}</p>
    <div className="n52-grid">
      <Field label={t('How does your API recognise people?', 'API nhận biết người dùng bằng cách nào?')}><select value={kind} onChange={event => setKind(event.target.value as Auth['kind'])}>
        <option value="bearer">{t('I have a token (Authorization: Bearer)', 'Tôi có sẵn token (Authorization: Bearer)')}</option>
        <option value="login">{t('Sign in with a user name and password', 'Đăng nhập bằng tên và mật khẩu')}</option>
        <option value="header">{t('API key or cookie in a header', 'API key hoặc cookie trong header')}</option></select></Field>
      {kind === 'header' && <Field label={t('Name of the header', 'Tên header')}><input name="header" required pattern="[A-Za-z][A-Za-z0-9\-]*" maxLength={61} defaultValue={auth?.kind === 'header' ? auth.name : 'X-API-Key'} /></Field>}
    </div>
    {kind === 'login' && <div className="n52-grid">
      <Field label={t('Sign-in path (POST)', 'Đường dẫn đăng nhập (POST)')}><input name="path" required pattern="/.*" maxLength={200} defaultValue={login?.path ?? plan.login_paths[0] ?? '/api/login'} list="n52-login-paths" /></Field>
      <datalist id="n52-login-paths">{plan.login_paths.map(path => <option key={path} value={path} />)}</datalist>
      <Field label={t('Field with the user name', 'Trường chứa tên đăng nhập')}><input name="username_field" required maxLength={100} defaultValue={login?.username_field ?? 'username'} /></Field>
      <Field label={t('Field with the password', 'Trường chứa mật khẩu')}><input name="password_field" required maxLength={100} defaultValue={login?.password_field ?? 'password'} /></Field>
      <Field label={t('Token in the answer, e.g. data.token', 'Token trong phản hồi, ví dụ data.token')}><input name="token_field" required maxLength={100} defaultValue={login?.token_field ?? 'access_token'} /></Field>
    </div>}
    <div className="n52-grid n52-accounts">{slots.map(slot => {
      const known = plan.profile?.accounts.find(item => item.slot === slot);
      const kept = known && kind === auth?.kind;
      return <fieldset key={slot} className="n52-account-card n52-stack"><legend>{slotName(slot, t)}</legend>
        <p className="n52-note">{{ 'user-a': t('Required', 'Bắt buộc'), 'user-b': t('Needed to find people reading each other’s data', 'Cần có để phát hiện người dùng xem được dữ liệu của nhau'), admin: t('Optional, for admin functions', 'Không bắt buộc, dùng để kiểm tra chức năng quản trị') }[slot]}</p>
        {kind === 'login' && <Field label={t('User name', 'Tên đăng nhập')}><input name={`${slot}.username`} maxLength={200} autoComplete="off" defaultValue={known?.username ?? ''} /></Field>}
        <Field label={secretLabel}><input name={`${slot}.secret`} type="password" maxLength={8000} autoComplete="new-password" placeholder={kept ? t('Saved; leave empty to keep', 'Đã lưu, để trống nếu không đổi') : ''} /></Field>
        {known && slot !== 'user-a' && <label className="n52-check"><input type="checkbox" name={`${slot}.remove`} /><span>{t('Remove this account', 'Bỏ tài khoản này')}</span></label>}
      </fieldset>;
    })}</div>
    {plan.parameters.length > 0 && <details className="n52-details"><summary>{t(`IDs of each account's data: ${plan.parameters.length - manual} found automatically, ${manual} to fill in`, `ID dữ liệu của từng tài khoản: ${plan.parameters.length - manual} loại tự tìm, ${manual} loại cần điền`)}</summary>
      <p className="n52-note">{t('Optional. An operation without an ID is left out and listed below.', 'Không bắt buộc. Thao tác thiếu ID sẽ được bỏ qua và liệt kê ở bước sau.')}</p>
      <div className="n52-grid n52-accounts">{slots.map(slot => {
        const items = plan.parameters.filter(item => (slot === 'admin') === admins.has(`GET ${item.path}`)).sort((a, b) => Number(a.automatic) - Number(b.automatic));
        return items.length > 0 && <div key={slot} className="n52-stack"><strong>{slotName(slot, t)}</strong>
          {items.map(item => <ObjectField key={item.key} slot={slot} item={item} value={plan.profile?.accounts.find(account => account.slot === slot)?.objects[item.key]} />)}</div>;
      })}</div></details>}
    {plan.readable.length > 0 && <details className="n52-details"><summary>{t(`Which operations are for administrators only? (${admins.size} chosen)`, `Thao tác nào chỉ dành cho quản trị viên? (đã chọn ${admins.size})`)}</summary>
      <div className="n52-scroll">{plan.readable.map(name => <label key={name} className="n52-check"><input type="checkbox" name="admin_operation" value={name} defaultChecked={admins.has(name)} /><code>{name}</code></label>)}</div></details>}
    <p className="n52-note"><KeyRound size={14} aria-hidden /> {t('Tokens and passwords are stored encrypted, never shown again, and only sent to the address of this API. Use test accounts, not real customers.', 'Token và mật khẩu được mã hóa khi lưu, không bao giờ hiển thị lại và chỉ gửi tới đúng địa chỉ API này. Hãy dùng tài khoản thử, không dùng tài khoản khách hàng thật.')}</p>
    {incomplete && <p role="alert" className="n52-notice n52-notice-error">{incomplete}</p>}
    {problem && <RequestError error={problem.error} />}
    <div className="n52-actions"><button className="n52-btn n52-btn-primary" disabled={busy}>{busy ? t('Saving…', 'Đang lưu…') : t('Save accounts', 'Lưu tài khoản thử')}</button>
      {onCancel && <button type="button" className="n52-btn" onClick={onCancel}>{t('Cancel', 'Hủy')}</button>}</div>
  </form>;
}

function ObjectField({ slot, item, value }: { slot: Slot; item: AccessPlan['parameters'][number]; value?: string }) {
  const { t } = useLanguage();
  return <Field label={<code>{item.key}</code>}>
    <input name={`${slot}.object.${item.key}`} maxLength={200} pattern="[A-Za-z0-9._~@\-]+" defaultValue={value ?? ''} title={item.path} placeholder={item.automatic ? t('Automatic', 'Tự tìm') : ''} /></Field>;
}

export function ChecksStep({ plan }: { plan: AccessPlan }) {
  const { t } = useLanguage();
  if (!plan.profile?.accounts.length) return <p className="n52-note">{t('Shown once the test accounts are saved.', 'Sẽ hiện sau khi lưu tài khoản thử.')}</p>;
  const kinds: [AccessPlan['tests'][number]['kind'], string][] = [
    ['ownership', t('User A must not read what belongs to user B', 'Người dùng A không đọc được dữ liệu của người dùng B')],
    ['no-session', t('Nobody gets in without signing in', 'Không đăng nhập thì không lấy được dữ liệu')],
    ['invalid-token', t('A changed token is refused', 'Token bị sửa đổi phải bị từ chối')],
    ['admin', t('Ordinary users do not reach admin functions', 'Người dùng thường không vào được chức năng quản trị')],
    ['secret-fields', t('No password or key in the answers', 'Phản hồi không chứa mật khẩu hay khóa bí mật')],
  ];
  const groups = new Map<string, string[]>();
  for (const { method, path, reason, detail } of plan.skipped) {
    const title = skipText(reason, t) + (detail ? `: ${detail}` : '');
    groups.set(title, [...groups.get(title) ?? [], `${method} ${path}`]);
  }
  const list = (items: string[]): ReactNode => <ul>{items.map(item => <li key={item}><code>{item}</code></li>)}</ul>;
  return <div className="n52-card n52-stack">
    <p>{t(`${plan.tests.length} checks were made from your description. They only read data and never create, change or delete anything.`, `Đã tạo ${plan.tests.length} phép thử từ tài liệu của bạn. Các phép thử chỉ đọc, không tạo, sửa hay xóa dữ liệu.`)}</p>
    {kinds.map(([kind, title]) => {
      const tests = plan.tests.filter(item => item.kind === kind);
      return tests.length > 0 && <details key={kind} className="n52-details"><summary>{title} ({tests.length})</summary>{list(tests.map(item => `GET ${item.path}`))}</details>;
    })}
    {plan.undeclared && <p className="n52-notice">{t('The description never says that signing in is required, so access without signing in cannot be checked.', 'Tài liệu không ghi thao tác nào cần đăng nhập, nên chưa kiểm tra được việc truy cập khi không đăng nhập.')}</p>}
    {groups.size > 0 && <details className="n52-details"><summary>{t(`Not checked completely (${plan.skipped.length})`, `Chưa kiểm tra đầy đủ (${plan.skipped.length})`)}</summary>
      {[...groups].map(([title, items]) => <div key={title}><p>{title}</p>{list(items)}</div>)}</details>}
  </div>;
}
