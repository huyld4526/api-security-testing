import { useState, type FormEvent } from 'react';
import { changeUser, createUser, fetchAudit, fetchUsers, roles, type Account, type Role } from '../../lib/api';
import { useLanguage } from '../../lib/i18n';
import { formatDate, useResource } from '../../lib/resource';
import { useUser } from '../../lib/session';
import { EmptyState, Field, RequestError, ResourceView, SectionTitle, Table } from '../../ui/kit';

export function Admin() {
  const { t } = useLanguage();
  const users = useResource(fetchUsers);
  const audit = useResource(fetchAudit);
  const refresh = () => { users.reload(); audit.reload(); };
  return <>
    <NewAccount onCreated={refresh} />
    <SectionTitle>{t('Accounts', 'Tài khoản')}</SectionTitle>
    <ResourceView state={users.state} reload={users.reload}>{accounts =>
      <Table head={[t('Name', 'Tên'), t('Role', 'Vai trò'), t('Status', 'Trạng thái'), t('Actions', 'Thao tác')]}>
        {accounts.map(account => <AccountRow key={account.id} account={account} onChanged={refresh} />)}
      </Table>}</ResourceView>
    <AuditLog {...audit} />
  </>;
}

function AccountRow({ account, onChanged }: { account: Account; onChanged: () => void }) {
  const { t } = useLanguage();
  const own = useUser().id === account.id;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  const [resetting, setResetting] = useState(false);

  async function change(input: Parameters<typeof changeUser>[1]) {
    setBusy(true);
    setProblem(null);
    try {
      await changeUser(account.id, input);
      onChanged();
    } catch (error) {
      setProblem({ error });
      setBusy(false);
    }
  }

  return <tr>
    <td><strong>{account.display_name}</strong><small>{account.email}</small></td>
    <td data-label={t('Role', 'Vai trò')}><select className="n52-inline" aria-label={`${t('Role', 'Vai trò')}: ${account.email}`} value={account.role} disabled={own || busy} onChange={event => void change({ role: event.target.value as Role })}>
      {roles.map(role => <option key={role}>{role}</option>)}</select></td>
    <td data-label={t('Status', 'Trạng thái')}>{account.is_active ? t('Active', 'Hoạt động') : t('Disabled', 'Đã khóa')}</td>
    <td>{own ? <span className="n52-note">{t('Your account', 'Tài khoản của bạn')}</span> : <div className="n52-actions">
      <button type="button" className="n52-btn" disabled={busy} onClick={() => void change({ is_active: !account.is_active })}>{account.is_active ? t('Disable', 'Khóa') : t('Enable', 'Mở khóa')}</button>
      <button type="button" className="n52-btn" disabled={busy} onClick={() => setResetting(!resetting)}>{t('Reset password', 'Đặt lại mật khẩu')}</button>
      {resetting && <form className="n52-actions" onSubmit={event => { event.preventDefault(); void change({ password: String(new FormData(event.currentTarget).get('password')) }); }}>
        <Field label={t('New password (12+ characters)', 'Mật khẩu mới (từ 12 ký tự)')}>
          <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></Field>
        <button className="n52-btn n52-btn-primary" disabled={busy}>{t('Save', 'Lưu')}</button>
      </form>}
    </div>}{problem && <RequestError error={problem.error} />}</td>
  </tr>;
}

function NewAccount({ onCreated }: { onCreated: () => void }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const text = (name: string) => String(form.get(name));
    setBusy(true);
    setProblem(null);
    try {
      await createUser({ email: text('email'), display_name: text('display_name'), role: text('role') as Role, password: text('password') });
      element.reset();
      onCreated();
    } catch (error) {
      setProblem({ error });
    } finally {
      setBusy(false);
    }
  }

  return <details className="n52-card n52-details n52-fold">
    <summary>{t('Create an account', 'Tạo tài khoản')}</summary>
    <form className="n52-stack" onSubmit={submit}>
      <div className="n52-grid">
        <Field label="Email"><input name="email" type="email" autoComplete="off" required /></Field>
        <Field label={t('Display name', 'Tên hiển thị')}><input name="display_name" maxLength={80} required /></Field>
        <Field label={t('Role', 'Vai trò')}><select name="role">{roles.map(role => <option key={role}>{role}</option>)}</select></Field>
        <Field label={t('Password (12+ characters)', 'Mật khẩu (từ 12 ký tự)')}><input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></Field>
      </div>
      {problem && <RequestError error={problem.error} />}
      <div className="n52-actions"><button className="n52-btn n52-btn-primary" disabled={busy}>{t('Create account', 'Tạo tài khoản')}</button></div>
    </form>
  </details>;
}

function AuditLog({ state, reload }: ReturnType<typeof useResource<Awaited<ReturnType<typeof fetchAudit>>>>) {
  const { lang, t } = useLanguage();
  return <>
    <SectionTitle action={<button type="button" className="n52-btn" onClick={reload}>{t('Refresh', 'Làm mới')}</button>}>{t('Activity log', 'Nhật ký hoạt động')}</SectionTitle>
    <p className="n52-note">{t('Latest 200 entries.', '200 mục gần nhất.')}</p>
    <ResourceView state={state} reload={reload}>{entries => !entries.length ? <EmptyState>{t('No activity yet.', 'Chưa có hoạt động.')}</EmptyState>
      : <Table head={[t('Time', 'Thời gian'), t('Person', 'Người thực hiện'), t('Action', 'Hành động'), t('Resource', 'Đối tượng')]}>
        {entries.map(entry => <tr key={entry.id}><td>{formatDate(entry.created_at, lang)}</td><td data-label={t('Person', 'Người thực hiện')}>{entry.actor ?? '–'}</td><td data-label={t('Action', 'Hành động')}><code>{entry.action}</code></td>
          <td data-label={t('Resource', 'Đối tượng')}>{entry.resource_type}{entry.resource_id && <small>{entry.resource_id.slice(0, 8)}</small>}</td></tr>)}
      </Table>}</ResourceView>
  </>;
}
