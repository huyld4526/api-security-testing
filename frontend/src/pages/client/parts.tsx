// Small controls shared by the request editor, collections and environments.
import { useId, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Lock, Plus, Trash2 } from 'lucide-react';
import type { OAuth, Pair, RequestAuth } from '../../../../shared/client/model.ts';
import { useLanguage } from '../../lib/i18n';
import { Field, Modal, RequestError } from '../../ui/kit';

export function Segments<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: { id: T; label: ReactNode; count?: number }[]; onChange: (id: T) => void }) {
  return <div className="n52-segments" role="tablist" aria-label={label} onKeyDown={event => {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!move) return;
    const next = options[(options.findIndex(item => item.id === value) + move + options.length) % options.length];
    onChange(next.id);
    event.currentTarget.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus();
  }}>{options.map(option => <button key={option.id} type="button" role="tab" data-tab={option.id} aria-selected={option.id === value} tabIndex={option.id === value ? 0 : -1} onClick={() => onChange(option.id)}>
    {option.label}{Boolean(option.count) && <span className="n52-dot-count">{option.count}</span>}</button>)}</div>;
}

export function Switch({ checked, onChange, children }: { checked: boolean; onChange: (checked: boolean) => void; children: ReactNode }) {
  return <label className="n52-check"><input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} /><span>{children}</span></label>;
}

// Rows of name and value. There is always an empty row at the end to type into.
export function PairTable<T extends Pair>({ label, rows, onChange, names, extra, hint }: { label: string; rows: T[]; onChange: (rows: T[]) => void; names?: string[]; extra?: (row: T, change: (row: T) => void) => ReactNode; hint?: string }) {
  const { t } = useLanguage();
  const list = useId();
  const shown = [...rows, { key: '', value: '', enabled: true } as T];
  const set = (index: number, row: T) => onChange(index === rows.length ? [...rows, row] : rows.map((item, at) => at === index ? row : item));
  return <div className="n52-pairs" role="group" aria-label={label}>
    {names && <datalist id={list}>{names.map(name => <option key={name} value={name} />)}</datalist>}
    {shown.map((row, index) => {
      const last = index === rows.length;
      return <div key={index} className={`n52-pair${row.enabled ? '' : ' n52-off'}`}>
        <input type="checkbox" checked={row.enabled} disabled={last} aria-label={t(`Use row ${index + 1}`, `Dùng dòng ${index + 1}`)} onChange={event => set(index, { ...row, enabled: event.target.checked })} />
        <input value={row.key} list={names && list} placeholder={last ? t('Add a name…', 'Thêm tên…') : ''} aria-label={t(`Name, row ${index + 1}`, `Tên, dòng ${index + 1}`)} spellCheck={false} autoComplete="off" onChange={event => set(index, { ...row, key: event.target.value })} />
        {extra?.(row, next => set(index, next)) ?? <input value={row.value} placeholder={last ? t('Value', 'Giá trị') : ''} aria-label={t(`Value, row ${index + 1}`, `Giá trị, dòng ${index + 1}`)} spellCheck={false} autoComplete="off" onChange={event => set(index, { ...row, value: event.target.value })} />}
        <button type="button" className="n52-icon-btn" disabled={last} aria-label={t(`Remove row ${index + 1}`, `Xóa dòng ${index + 1}`)} onClick={() => onChange(rows.filter((_, at) => at !== index))}><Trash2 size={18} aria-hidden /></button>
      </div>;
    })}
    {hint && <p className="n52-note">{hint}</p>}
  </div>;
}

// A text area that keeps Tab for indenting. Escape first, then Tab leaves it.
export function CodeArea({ label, value, onChange, rows = 8, placeholder }: { label: string; value: string; onChange: (value: string) => void; rows?: number; placeholder?: string }) {
  const [free, setFree] = useState(false);
  function key(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape') { setFree(true); return; }
    if (event.key !== 'Tab' || free || event.shiftKey) return;
    event.preventDefault();
    const area = event.currentTarget;
    area.setRangeText('  ', area.selectionStart, area.selectionEnd, 'end');
    onChange(area.value);
  }
  return <textarea className="n52-code-area" aria-label={label} value={value} rows={rows} placeholder={placeholder} spellCheck={false} autoCapitalize="off" autoComplete="off" onFocus={() => setFree(false)} onKeyDown={key} onChange={event => onChange(event.target.value)} />;
}

export type KeepSecret = (suggested: string, value: string) => Promise<string>;
const isVariable = (value: string) => /^\s*\{\{[^{}]+\}\}\s*$/.test(value);
function SecretField({ label, name, value, onChange, onKeep }: { label: string; name: string; value: string; onChange: (value: string) => void; onKeep: KeepSecret }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  const typed = Boolean(value) && !isVariable(value);
  async function keep() {
    setBusy(true);
    setProblem(null);
    try { onChange(`{{${await onKeep(name, value)}}}`); } catch (error) { setProblem({ error }); }
    setBusy(false);
  }
  return <div className="n52-stack"><Field label={label}>{/* Changing the type while someone types would move the cursor, so the text is only hidden. */}<input className={typed ? 'n52-hidden-text' : undefined} value={value} placeholder={`{{${name}}}`} autoComplete="off" spellCheck={false} onChange={event => onChange(event.target.value)} /></Field>
    {typed && <p className="n52-note">{t('This works now but is not saved.', 'Dùng được ngay nhưng sẽ không được lưu.')} <button type="button" className="n52-text-btn" disabled={busy} onClick={() => void keep()}><Lock size={16} aria-hidden /> {t('Keep as a secret variable', 'Lưu thành biến bí mật')}</button></p>}
    {problem && <RequestError error={problem.error} />}</div>;
}

const blankOAuth: OAuth = { type: 'oauth2', grant: 'client_credentials', token_url: '', authorize_url: '', client_id: '', client_secret: '', scope: '', username: '', password: '', client_auth: 'header' };
export function AuthEditor({ auth, inheritable, inherited, onChange, onKeep, onSignIn }: { auth: RequestAuth; inheritable: boolean; inherited?: RequestAuth; onChange: (auth: RequestAuth) => void; onKeep: KeepSecret; onSignIn?: (auth: OAuth) => Promise<void> }) {
  const { t } = useLanguage();
  const [state, setState] = useState<{ busy?: boolean; done?: boolean; error?: unknown }>({});
  const names: Record<RequestAuth['type'], string> = { inherit: t('Same as the folder or collection', 'Theo thư mục hoặc bộ sưu tập'), none: t('No authorization', 'Không xác thực'), bearer: 'Bearer token', basic: t('Basic (user name and password)', 'Basic (tên và mật khẩu)'), apikey: 'API key', oauth2: 'OAuth 2.0' };
  const blank: Record<RequestAuth['type'], RequestAuth> = { inherit: { type: 'inherit' }, none: { type: 'none' }, bearer: { type: 'bearer', token: '' }, basic: { type: 'basic', username: '', password: '' }, apikey: { type: 'apikey', name: 'X-API-Key', value: '', in: 'header' }, oauth2: blankOAuth };
  const input = (label: string, value: string, change: (value: string) => void, placeholder = '') => <Field label={label}><input value={value} placeholder={placeholder} spellCheck={false} autoComplete="off" onChange={event => change(event.target.value)} /></Field>;
  async function signIn(oauth: OAuth) {
    setState({ busy: true });
    try { await onSignIn!(oauth); setState({ done: true }); } catch (error) { setState({ error }); }
  }
  return <div className="n52-stack">
    <Field label={t('How does the API recognise you?', 'API nhận biết bạn bằng cách nào?')}><select value={auth.type} onChange={event => { setState({}); onChange(blank[event.target.value as RequestAuth['type']]); }}>
      {(Object.keys(names) as RequestAuth['type'][]).filter(type => inheritable || type !== 'inherit').map(type => <option key={type} value={type}>{names[type]}</option>)}</select></Field>
    {auth.type === 'inherit' && inherited && <p className="n52-note">{t('Now in effect', 'Đang áp dụng')}: {names[inherited.type]}</p>}
    {auth.type === 'bearer' && <SecretField label="Token" name="token" value={auth.token} onChange={token => onChange({ ...auth, token })} onKeep={onKeep} />}
    {auth.type === 'basic' && <div className="n52-grid">{input(t('User name', 'Tên đăng nhập'), auth.username, username => onChange({ ...auth, username }))}<SecretField label={t('Password', 'Mật khẩu')} name="password" value={auth.password} onChange={password => onChange({ ...auth, password })} onKeep={onKeep} /></div>}
    {auth.type === 'apikey' && <div className="n52-grid">{input(t('Name', 'Tên'), auth.name, name => onChange({ ...auth, name }))}<SecretField label={t('Value', 'Giá trị')} name="api_key" value={auth.value} onChange={value => onChange({ ...auth, value })} onKeep={onKeep} />
      <Field label={t('Send in', 'Gửi trong')}><select value={auth.in} onChange={event => onChange({ ...auth, in: event.target.value as 'header' | 'query' })}><option value="header">Header</option><option value="query">{t('Address (query)', 'Địa chỉ (query)')}</option></select></Field></div>}
    {auth.type === 'oauth2' && <>
      <Field label={t('Kind of sign-in', 'Kiểu cấp quyền')}><select value={auth.grant} onChange={event => onChange({ ...auth, grant: event.target.value as OAuth['grant'] })}>
        <option value="client_credentials">Client credentials ({t('between servers', 'giữa các máy chủ')})</option><option value="authorization_code">Authorization code + PKCE ({t('sign in through a browser', 'đăng nhập qua trình duyệt')})</option><option value="password">Password</option></select></Field>
      <div className="n52-grid">
        {auth.grant === 'authorization_code' && input(t('Sign-in address', 'Địa chỉ đăng nhập'), auth.authorize_url, authorize_url => onChange({ ...auth, authorize_url }), 'https://…/authorize')}
        {input(t('Token address', 'Địa chỉ lấy token'), auth.token_url, token_url => onChange({ ...auth, token_url }), 'https://…/token')}
        {input('Client ID', auth.client_id, client_id => onChange({ ...auth, client_id }))}
        <SecretField label="Client secret" name="client_secret" value={auth.client_secret} onChange={client_secret => onChange({ ...auth, client_secret })} onKeep={onKeep} />
        {auth.grant === 'password' && <>{input(t('User name', 'Tên đăng nhập'), auth.username, username => onChange({ ...auth, username }))}<SecretField label={t('Password', 'Mật khẩu')} name="password" value={auth.password} onChange={password => onChange({ ...auth, password })} onKeep={onKeep} /></>}
        {input('Scope', auth.scope, scope => onChange({ ...auth, scope }))}
        <Field label={t('Send client data in', 'Gửi thông tin client trong')}><select value={auth.client_auth} onChange={event => onChange({ ...auth, client_auth: event.target.value as OAuth['client_auth'] })}><option value="header">Header (Basic)</option><option value="body">Body</option></select></Field>
      </div>
      {auth.grant === 'authorization_code' ? <>
        <p className="n52-note">{t('Register this address as the redirect URI', 'Đăng ký địa chỉ này làm redirect URI')}: <code>{location.origin}/oauth-callback.html</code></p>
        {onSignIn && <div className="n52-actions"><button type="button" className="n52-btn" disabled={state.busy} onClick={() => void signIn(auth)}>{state.busy ? t('Waiting for the sign-in…', 'Đang chờ đăng nhập…') : t('Sign in with OAuth 2.0', 'Đăng nhập OAuth 2.0')}</button>
          {state.done && <span role="status">{t('Signed in. You can send the request.', 'Đã đăng nhập. Bạn có thể gửi request.')}</span>}</div>}
        {state.error !== undefined && <RequestError error={state.error} />}</>
        : <p className="n52-note">{t('The token is fetched and renewed by itself. It stays on the server.', 'Token được tự lấy và tự gia hạn, chỉ nằm ở máy chủ của Portal.')}</p>}
    </>}
  </div>;
}

export function NameDialog({ title, value = '', action, onClose, onSave }: { title: string; value?: string; action?: string; onClose: () => void; onSave: (name: string) => Promise<unknown> }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name')).trim();
    setBusy(true);
    try { await onSave(name); onClose(); } catch (error) { setProblem({ error }); setBusy(false); }
  }
  return <Modal title={title} onClose={onClose}><form className="n52-stack" onSubmit={submit}>
    <Field label={t('Name', 'Tên')}><input name="name" autoFocus required maxLength={200} pattern=".*\S.*" defaultValue={value} /></Field>
    {problem && <RequestError error={problem.error} />}
    <div className="n52-actions"><button className="n52-btn n52-btn-primary" disabled={busy}>{action ?? t('Save', 'Lưu')}</button><button type="button" className="n52-btn" onClick={onClose}>{t('Cancel', 'Hủy')}</button></div></form></Modal>;
}

export const AddButton = ({ children, onClick }: { children: ReactNode; onClick: () => void }) => <button type="button" className="n52-btn" onClick={onClick}><Plus size={18} aria-hidden />{children}</button>;

export function download(name: string, content: string | Uint8Array<ArrayBuffer>, type = 'application/json') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const anchor = Object.assign(document.createElement('a'), { href: url, download: name });
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const fileName = (name: string) => name.replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '') || 'n52';
