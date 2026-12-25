import { useEffect, useState, type FormEvent } from 'react';
import { Activity, ArrowDownLeft, CircleHelp, ListTree, Database, KeyRound, LayoutDashboard, LockKeyhole, LogOut, Menu, Moon, PanelLeftClose, Play, ScanLine, ShieldCheck, Sun, Target, Users } from 'lucide-react';
import { Dashboard } from './pages/Dashboard';
import { Findings } from './pages/Findings';
import { Retest } from './pages/Retest';
import { Kiwi } from './pages/Kiwi';
import { ReportImport } from './pages/ReportImport';
import { Login } from './pages/Login';
import { Scopes } from './pages/Scopes';
import { ApiCatalog } from './pages/ApiCatalog';
import { Runs } from './pages/Runs';
import { Admin } from './pages/Admin';
import { RequestError, useResource } from './components/ReportUI';
import { LanguageContext, useLanguage, type Language } from './lib/i18n';
import { UserContext } from './lib/session';
import { ApiError, changePassword, fetchHealth, fetchMe, fetchReports, hasRole, signedOutEvent, signOut, type User } from './lib/api';

type Screen = 'dashboard' | 'targets' | 'findings' | 'retest' | 'kiwi' | 'scopes' | 'runs' | 'catalog' | 'admin';

type Theme = 'dark' | 'light';

export default function App() {
  const [lang, setLanguage] = useState<Language>(() => localStorage.getItem('n52-language') === 'vi' ? 'vi' : 'en');
  const [theme, setTheme] = useState<Theme>(() => localStorage.getItem('n52-theme') === 'light' ? 'light' : 'dark');
  const session = useResource<User | null>(fetchMe);
  const { state, setState } = session;

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => {
    const signedOut = () => setState({ status: 'ready', data: null });
    window.addEventListener(signedOutEvent, signedOut);
    return () => window.removeEventListener(signedOutEvent, signedOut);
  }, [setState]);
  const setLang = (value: Language) => { setLanguage(value); localStorage.setItem('n52-language', value); };
  const t = (en: string, vi: string) => lang === 'vi' ? vi : en;

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    localStorage.setItem('n52-theme', next);
  }

  // A failed sign-out leaves the session open, so say nothing changed instead of hiding it.
  async function leave() {
    try { await signOut(); setState({ status: 'ready', data: null }); } catch (error) { setState({ status: 'error', error }); }
  }

  const needsSignIn = state.status === 'ready' ? !state.data : state.status === 'error' && state.error instanceof ApiError && state.error.status === 401;
  return <LanguageContext.Provider value={{ lang, setLang, t }}>
    <div className="app-shell" data-theme={theme}>
      {needsSignIn ? <Login onSignedIn={user => setState({ status: 'ready', data: user })} />
        : state.status === 'ready' && state.data ? <UserContext.Provider value={state.data}>
          <Workspace key={state.data.id} user={state.data} theme={theme} toggleTheme={toggleTheme} onSignOut={() => void leave()} />
        </UserContext.Provider>
        : state.status === 'error' ? <main className="sign-in"><RequestError error={state.error} onRetry={session.reload} /></main> : null}
    </div>
  </LanguageContext.Provider>;
}

function PasswordForm({ onDone }: { onDone: () => void }) {
  const { t } = useLanguage();
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setProblem(null);
    try {
      await changePassword(String(form.get('current')), String(form.get('password')));
      onDone();
    } catch (error) {
      setProblem({ error });
      setBusy(false);
    }
  }
  return <form className="flow-card report-section report-stack password-form" onSubmit={submit}>
    <h2>{t('Change your password', 'Đổi mật khẩu')}</h2>
    <div className="report-grid">
      <label className="report-field"><span className="flow-label">{t('Current password', 'Mật khẩu hiện tại')}</span><input name="current" type="password" autoComplete="current-password" required maxLength={128} /></label>
      <label className="report-field"><span className="flow-label">{t('New password (12+ characters)', 'Mật khẩu mới (từ 12 ký tự)')}</span><input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
    </div>
    <p className="report-note">{t('Other devices will be signed out.', 'Các thiết bị khác sẽ bị đăng xuất.')}</p>
    {problem && <RequestError error={problem.error} />}
    <div className="report-actions"><button className="report-button report-button-primary" disabled={busy}>{t('Save', 'Lưu')}</button><button type="button" className="report-button" onClick={onDone}>{t('Cancel', 'Hủy')}</button></div>
  </form>;
}

function Workspace({ user, theme, toggleTheme, onSignOut }: { user: User; theme: Theme; toggleTheme: () => void; onSignOut: () => void }) {
  const { lang, setLang, t } = useLanguage();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [screen, setScreen] = useState<Screen>('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const [chosenId, setChosenId] = useState('');
  const health = useResource(fetchHealth);
  const { state, reload } = useResource(fetchReports);
  const selectedId = state.status === 'ready'
    ? state.data.find(report => report.id === chosenId)?.id ?? state.data[0]?.id ?? ''
    : '';

  const apiStatus = {
    loading: t('Checking API', 'Đang kiểm tra API'),
    ready: t('API connected', 'Đã kết nối API'),
    error: t('API unavailable', 'Không thể kết nối API'),
  }[health.state.status];
  const navigation = [
    { id: 'dashboard', label: t('Overview', 'Tổng quan'), icon: LayoutDashboard, number: '01' },
    { id: 'targets', label: t('Targets & reports', 'Mục tiêu và báo cáo'), icon: Target, number: '02', role: 'ANALYST' },
    { id: 'findings', label: t('Report findings', 'Phát hiện trong báo cáo'), icon: ScanLine, number: '03' },
    { id: 'retest', label: t('Re-test comparison', 'So sánh kiểm thử lại'), icon: Activity, number: '04' },
    { id: 'kiwi', label: t('Kiwi TCMS sync', 'Đồng bộ Kiwi TCMS'), icon: ArrowDownLeft, number: '05' },
    { id: 'scopes', label: t('Scan scopes', 'Phạm vi quét'), icon: LockKeyhole, number: '06' },
    { id: 'runs', label: t('Test runs', 'Chạy kiểm thử'), icon: Play, number: '07' },
    { id: 'catalog', label: t('API catalog', 'Danh mục API'), icon: ListTree, number: '08' },
    { id: 'admin', label: t('Accounts & activity', 'Tài khoản và nhật ký'), icon: Users, number: '09', role: 'ADMIN' },
  ] as const satisfies { id: Screen; role?: User['role']; [key: string]: unknown }[];
  const visible = navigation.filter(item => !('role' in item) || hasRole(user.role, item.role));

  function navigate(next: Screen) {
    setScreen(next);
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openReport(id: string) {
    setChosenId(id);
    navigate('findings');
  }

  function openNewReport(id: string) {
    reload();
    openReport(id);
  }

  const selection = { state, reload, selectedId, onSelect: setChosenId };
  const current = visible.find(item => item.id === screen)!;
  const initials = user.display_name.split(/\s+/).map(word => word[0]).slice(0, 2).join('').toUpperCase();
  return <>
      {menuOpen && <button className="mobile-backdrop" aria-label={t('Close navigation', 'Đóng điều hướng')} onClick={() => setMenuOpen(false)} />}
      <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><ShieldCheck size={23} strokeWidth={1.8} /></div>
          <div><div className="brand-name">N5.2 <span>SECURITY</span></div><div className="brand-caption">API SECURITY PORTAL</div></div>
          <button className="close-menu" aria-label={t('Close navigation', 'Đóng điều hướng')} onClick={() => setMenuOpen(false)}><PanelLeftClose size={18} /></button>
        </div>
        <div className="workspace-switch"><div className="workspace-icon">N</div><div className="workspace-text">
          <strong>{t('Security workspace', 'Không gian bảo mật')}</strong><span>{t('Report workspace', 'Không gian báo cáo')}</span>
        </div></div>
        <div className="nav-heading">{t('WORKSPACE', 'KHÔNG GIAN')} <span>MENU</span></div>
        <nav className="navigation" aria-label={t('Main navigation', 'Điều hướng chính')}>
          {visible.map(({ id, label, icon: Icon, number }) => <button key={id} className={`nav-item ${screen === id ? 'active' : ''}`} onClick={() => navigate(id)} aria-current={screen === id ? 'page' : undefined}>
            <Icon size={17} strokeWidth={1.8} /><span>{label}</span><small>{number}</small>
          </button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-callout">
            <div className="callout-icon"><Database size={17} /></div><strong>{t('Saved reports', 'Báo cáo đã lưu')}</strong>
            <p>{t('Results from imported reports and from test runs inside approved scopes.', 'Kết quả từ báo cáo đã nhập và từ các lượt kiểm thử trong phạm vi được duyệt.')}</p>
            {health.state.status === 'error' && <button className="report-button" onClick={() => { health.reload(); reload(); }}>{t('Reconnect to API', 'Kết nối lại API')}</button>}
          </div>
          <div className="sidebar-footer"><div className="avatar">{initials}</div><div className="account-name"><strong>{user.display_name}</strong><span>{user.role}</span></div>
            <button className="theme-toggle" title={t('Change password', 'Đổi mật khẩu')} aria-label={t('Change password', 'Đổi mật khẩu')} onClick={() => { setPasswordOpen(!passwordOpen); setMenuOpen(false); }}><KeyRound size={15} /></button>
            <button className="theme-toggle" title={t('Sign out', 'Đăng xuất')} aria-label={t('Sign out', 'Đăng xuất')} onClick={onSignOut}><LogOut size={15} /></button></div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">
            <button className="menu-toggle" onClick={() => setMenuOpen(true)} aria-label={t('Open navigation', 'Mở điều hướng')}><Menu size={20} /></button>
            <span>{t('WORKSPACE', 'KHÔNG GIAN')}</span><span className="crumb-slash">/</span><strong>{current.label}</strong>
          </div>
          <div className="topbar-right">
            <button className="theme-toggle" aria-label={theme === 'dark' ? t('Switch to light mode', 'Chuyển sang giao diện sáng') : t('Switch to dark mode', 'Chuyển sang giao diện tối')} onClick={toggleTheme}>
              {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <div className="language-switch" aria-label={t('Language', 'Ngôn ngữ')}><button aria-pressed={lang === 'vi'} onClick={() => setLang('vi')}>VI</button><span>/</span><button aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button></div>
            <span className={`demo-pill report-api-${health.state.status}`} role="status"><i /> {apiStatus}</span>
            <span className="topbar-divider" /><a href="https://kiwitcms.org/" target="_blank" rel="noreferrer" className="help-link" aria-label={t('Kiwi TCMS documentation', 'Tài liệu Kiwi TCMS')}><CircleHelp size={17} /><span>{t('Help', 'Trợ giúp')}</span></a>
            <div className="top-avatar" title={user.display_name}>{initials}</div>
          </div>
        </header>
        <div className="content-wrap">
          {passwordOpen && <PasswordForm onDone={() => setPasswordOpen(false)} />}
          {screen === 'dashboard' && <Dashboard state={state} reload={reload} onImport={() => navigate('targets')} onOpenReport={openReport} />}
          {screen === 'targets' && <ReportImport onImported={openNewReport} />}
          {screen === 'findings' && <Findings {...selection} />}
          {screen === 'retest' && <Retest state={state} reload={reload} selectedId={selectedId} />}
          {screen === 'kiwi' && <Kiwi {...selection} />}
          {screen === 'scopes' && <Scopes />}
          {screen === 'runs' && <Runs onOpenReport={openNewReport} onFinished={reload} />}
          {screen === 'catalog' && <ApiCatalog />}
          {screen === 'admin' && <Admin />}
          <footer className="app-footer"><span>© 2026 N5.2 Security (UTH - Group 15)</span><span>{t('COMPLETED REPORTS', 'BÁO CÁO ĐÃ HOÀN TẤT')}</span></footer>
        </div>
      </main>
  </>;
}
