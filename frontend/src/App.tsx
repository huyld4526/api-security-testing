import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeftRight, ChevronDown, House, KeyRound, ListChecks, LogOut, Moon, Play, Sun, Wrench } from 'lucide-react';
import { Brand, LanguageSwitch } from './components/Brand';
import { RequestError, useResource } from './components/ReportUI';
import { ApiError, changePassword, fetchMe, fetchReports, hasRole, signedOutEvent, signOut, type User } from './lib/api';
import { LanguageContext, useLanguage, type Language } from './lib/i18n';
import { link, useRoute } from './lib/route';
import { UserContext } from './lib/session';
import { Check } from './pages/Check';
import { Compare } from './pages/Compare';
import { Home } from './pages/Home';
import { Welcome } from './pages/Welcome';
import { Results } from './pages/Results';
import { Tools } from './pages/Tools';

type Theme = 'dark' | 'light';

export default function App() {
  const [lang, setLanguage] = useState<Language>(() => localStorage.getItem('n52-language') === 'en' ? 'en' : 'vi');
  const [theme, setTheme] = useState<Theme>(() => localStorage.getItem('n52-theme') === 'light' ? 'light' : 'dark');
  const session = useResource<User | null>(fetchMe);
  const { state, setState } = session;

  useLayoutEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue('--bg').trim());
  }, [theme]);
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
    try {
      await signOut();
      history.replaceState(null, '', location.pathname + location.search);
      window.scrollTo(0, 0);
      setState({ status: 'ready', data: null });
    } catch (error) {
      setState({ status: 'error', error });
    }
  }

  const needsSignIn = state.status === 'ready' ? !state.data : state.status === 'error' && state.error instanceof ApiError && state.error.status === 401;
  return <LanguageContext.Provider value={{ lang, setLang, t }}>
    <div className="shell">
      <div className="contours" aria-hidden="true"><i /><i /><i /></div>
      {needsSignIn ? <Welcome onSignedIn={user => setState({ status: 'ready', data: user })} />
        : state.status === 'ready' && state.data ? <UserContext.Provider value={state.data}>
          <Site key={state.data.id} user={state.data} theme={theme} toggleTheme={toggleTheme} onSignOut={() => void leave()} />
        </UserContext.Provider>
        : state.status === 'error' ? <main className="content"><RequestError error={state.error} onRetry={session.reload} /></main> : null}
      <footer className="site-footer"><Brand /><small>© 2026 UTH · {t('Group', 'Nhóm')} 15</small></footer>
    </div>
  </LanguageContext.Provider>;
}

function PasswordDialog({ onDone }: { onDone: () => void }) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [problem, setProblem] = useState<{ error: unknown } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { dialog.current!.showModal(); }, []);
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
  return <dialog ref={dialog} className="modal" aria-labelledby="password-title" onClose={onDone}><form className="stack" onSubmit={submit}>
    <h2 id="password-title">{t('Change your password', 'Đổi mật khẩu')}</h2>
    <label className="field"><span className="label">{t('Current password', 'Mật khẩu hiện tại')}</span><input name="current" type="password" autoComplete="current-password" required maxLength={128} /></label>
    <label className="field"><span className="label">{t('New password (12+ characters)', 'Mật khẩu mới (từ 12 ký tự)')}</span><input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
    <p className="note">{t('Other devices will be signed out.', 'Các thiết bị khác sẽ bị đăng xuất.')}</p>
    {problem && (problem.error instanceof ApiError && problem.error.status === 403
      ? <div role="alert" className="notice notice-error">{t('The current password is incorrect.', 'Mật khẩu hiện tại chưa đúng.')}</div> : <RequestError error={problem.error} />)}
    <div className="actions"><button className="button button-primary" disabled={busy}>{t('Save', 'Lưu')}</button><button type="button" className="button" onClick={() => dialog.current!.close()}>{t('Cancel', 'Hủy')}</button></div>
  </form></dialog>;
}

function Site({ user, theme, toggleTheme, onSignOut }: { user: User; theme: Theme; toggleTheme: () => void; onSignOut: () => void }) {
  const { t } = useLanguage();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const reports = useResource(fetchReports);
  const [screen, id = '', detail = ''] = useRoute();
  const canCheck = hasRole(user.role, 'ANALYST');
  const pages = [
    { id: 'home', label: t('Home', 'Trang chủ'), icon: House },
    ...canCheck ? [{ id: 'check', label: t('Check', 'Kiểm tra'), icon: Play }] : [],
    { id: 'results', label: t('Results', 'Kết quả'), icon: ListChecks },
    { id: 'compare', label: t('Compare', 'So sánh'), icon: ArrowLeftRight },
  ];
  const current = screen === 'tools' ? 'tools' : pages.find(item => item.id === screen)?.id ?? 'home';
  const title = current === 'tools' ? t('Expert tools', 'Công cụ chuyên gia') : pages.find(item => item.id === current)!.label;
  useEffect(() => { document.title = `${title} · N5.2 Security`; }, [title]);
  const pageId = current === 'check' || current === 'tools' ? id : '';
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [current, pageId]);

  const accountName = user.display_name.trim().split(/\s+/).at(-1);
  const closeMenu = () => menu.current?.hidePopover();
  return <>
    <a className="skip" href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')!.focus(); }}>{t('Skip to content', 'Tới nội dung chính')}</a>
    <header className="site-header"><div className="site-bar">
      <a href={link('home')} aria-label={t('N5.2 Security, home', 'N5.2 Security, trang chủ')}><Brand /></a>
      <nav className="site-nav" aria-label={t('Main', 'Chính')}>{pages.map(({ id: page, label, icon: Icon }) =>
        <a key={page} href={link(page)} aria-current={current === page ? 'page' : undefined}><Icon size={20} aria-hidden /><span>{label}</span></a>)}</nav>
      <LanguageSwitch />
      <button type="button" className="account" popoverTarget="account-menu" aria-label={`${t('Account', 'Tài khoản')}: ${user.display_name}`}><span>{accountName}</span><ChevronDown size={16} aria-hidden /></button>
    </div></header>
    <div ref={menu} id="account-menu" popover="auto" className="account-menu">
      <div className="account-who"><strong>{user.display_name}</strong><small>{user.email}</small></div>
      <a href={link('tools')} onClick={closeMenu}><Wrench size={18} aria-hidden />{t('Expert tools', 'Công cụ chuyên gia')}</a>
      <button type="button" onClick={toggleTheme}>{theme === 'dark' ? <Sun size={18} aria-hidden /> : <Moon size={18} aria-hidden />}{theme === 'dark' ? t('Light appearance', 'Giao diện sáng') : t('Dark appearance', 'Giao diện tối')}</button>
      <button type="button" onClick={() => { closeMenu(); setPasswordOpen(true); }}><KeyRound size={18} aria-hidden />{t('Change password', 'Đổi mật khẩu')}</button>
      <button type="button" onClick={onSignOut}><LogOut size={18} aria-hidden />{t('Sign out', 'Đăng xuất')}</button>
    </div>
    <main id="main" className="content" tabIndex={-1}>
      {passwordOpen && <PasswordDialog onDone={() => setPasswordOpen(false)} />}
      {current === 'home' && <Home versionId={id} reports={reports} />}
      {current === 'check' && <Check versionId={id} onFinished={reports.reload} />}
      {current === 'results' && <Results reports={reports} reportId={id} findingId={detail} />}
      {current === 'compare' && <Compare {...reports} />}
      {current === 'tools' && <Tools tool={id} id={detail} reports={reports} />}
    </main>
  </>;
}
