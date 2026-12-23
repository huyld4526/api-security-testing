import { useState, type FormEvent } from 'react';
import { changeUser, createUser, fetchAudit, fetchUsers, roles, type Account, type Role } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { useUser } from '../lib/session';
import { EmptyState, formatDate, PageHeading, RequestError, ResourceView, useResource } from '../components/ReportUI';

export function Admin() {
  const { t } = useLanguage();
  const users = useResource(fetchUsers);
  const audit = useResource(fetchAudit);
  const refresh = () => { users.reload(); audit.reload(); };
  return <div className="flow-page">
    <PageHeading section={t('ADMINISTRATION', 'QUẢN TRỊ')} title={t('Accounts and activity', 'Tài khoản và nhật ký')}
      description={t('Viewers read, analysts also import and request scopes, administrators also approve scopes and manage accounts.', 'VIEWER chỉ xem; ANALYST được nhập báo cáo và yêu cầu phạm vi; ADMIN được duyệt phạm vi và quản lý tài khoản.')} />
    <NewAccount onCreated={refresh} />
    <section className="flow-card">
      <div className="flow-card-head"><h2>{t('Accounts', 'Tài khoản')}</h2></div>
      <ResourceView state={users.state} reload={users.reload}>{accounts => <div className="flow-table-wrap"><table className="flow-table">
        <thead><tr><th scope="col">{t('Name', 'Tên')}</th><th scope="col">{t('Role', 'Vai trò')}</th><th scope="col">{t('Status', 'Trạng thái')}</th><th scope="col">{t('Actions', 'Thao tác')}</th></tr></thead>
        <tbody>{accounts.map(account => <AccountRow key={account.id} account={account} onChanged={refresh} />)}</tbody>
      </table></div>}</ResourceView>
    </section>
    <AuditLog {...audit} />
  </div>;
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
    <td><select aria-label={`${t('Role', 'Vai trò')}: ${account.email}`} value={account.role} disabled={own || busy} onChange={event => void change({ role: event.target.value as Role })}>
      {roles.map(role => <option key={role}>{role}</option>)}</select></td>
    <td>{account.is_active ? t('Active', 'Hoạt động') : t('Disabled', 'Đã khóa')}</td>
    <td>{own ? <span className="report-note">{t('Your account', 'Tài khoản của bạn')}</span> : <div className="report-actions">
      <button className="report-button" disabled={busy} onClick={() => void change({ is_active: !account.is_active })}>{account.is_active ? t('Disable', 'Khóa') : t('Enable', 'Mở khóa')}</button>
      <button className="report-button" disabled={busy} onClick={() => setResetting(!resetting)}>{t('Reset password', 'Đặt lại mật khẩu')}</button>
      {resetting && <form className="report-actions" onSubmit={event => { event.preventDefault(); void change({ password: String(new FormData(event.currentTarget).get('password')) }); }}>
        <label className="report-field"><span className="flow-label">{t('New password (12+ characters)', 'Mật khẩu mới (từ 12 ký tự)')}</span>
          <input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
        <button className="report-button report-button-primary" disabled={busy}>{t('Save', 'Lưu')}</button>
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

  return <details className="flow-card report-section scope-form">
    <summary>{t('Create an account', 'Tạo tài khoản')}</summary>
    <form className="report-stack" onSubmit={submit}>
      <div className="report-grid">
        <label className="report-field"><span className="flow-label">Email</span><input name="email" type="email" autoComplete="off" required /></label>
        <label className="report-field"><span className="flow-label">{t('Display name', 'Tên hiển thị')}</span><input name="display_name" maxLength={80} required /></label>
        <label className="report-field"><span className="flow-label">{t('Role', 'Vai trò')}</span><select name="role">{roles.map(role => <option key={role}>{role}</option>)}</select></label>
        <label className="report-field"><span className="flow-label">{t('Password (12+ characters)', 'Mật khẩu (từ 12 ký tự)')}</span><input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
      </div>
      {problem && <RequestError error={problem.error} />}
      <div className="report-actions"><button className="report-button report-button-primary" disabled={busy}>{t('Create account', 'Tạo tài khoản')}</button></div>
    </form>
  </details>;
}

function AuditLog({ state, reload }: ReturnType<typeof useResource<Awaited<ReturnType<typeof fetchAudit>>>>) {
  const { lang, t } = useLanguage();
  return <section className="flow-card">
    <div className="flow-card-head"><div><h2>{t('Activity log', 'Nhật ký hoạt động')}</h2><p>{t('Latest 200 entries.', '200 mục gần nhất.')}</p></div>
      <button className="report-button" onClick={reload}>{t('Refresh', 'Làm mới')}</button></div>
    <ResourceView state={state} reload={reload}>{entries => !entries.length ? <EmptyState>{t('No activity yet.', 'Chưa có hoạt động.')}</EmptyState> : <div className="flow-table-wrap"><table className="flow-table">
      <thead><tr><th scope="col">{t('Time', 'Thời gian')}</th><th scope="col">{t('Person', 'Người thực hiện')}</th><th scope="col">{t('Action', 'Hành động')}</th><th scope="col">{t('Resource', 'Đối tượng')}</th></tr></thead>
      <tbody>{entries.map(entry => <tr key={entry.id}><td>{formatDate(entry.created_at, lang)}</td><td>{entry.actor ?? '–'}</td><td><code>{entry.action}</code></td>
        <td>{entry.resource_type}{entry.resource_id && <small>{entry.resource_id.slice(0, 8)}</small>}</td></tr>)}</tbody>
    </table></div>}</ResourceView>
  </section>;
}
