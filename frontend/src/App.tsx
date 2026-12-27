import { lazy, Suspense, useEffect, useLayoutEffect, useState, type FormEvent } from 'react';
import { ApiError, changePassword, fetchMe, fetchReports, hasRole, signedOutEvent, signOut, type User } from './lib/api';
import { LanguageContext, useLanguage, type Language } from './lib/i18n';
import { useResource } from './lib/resource';
import { link, useRoute } from './lib/route';
import { UserContext } from './lib/session';
import { Check } from './pages/Check';
import { Compare } from './pages/Compare';
import { Home } from './pages/Home';
import { Guest } from './pages/Landing';
import { Results } from './pages/Results';
import { Tools } from './pages/tools/Tools';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { Modal, RequestError } from './ui/kit';
import { Footer, Header, projectLinks, type NavItem } from './ui/Shell';

const Client = lazy(() => import('./pages/client/Client').then(page => ({ default: page.Client })));

export default function App() {
  const [lang, setLanguage] = useState<Language>(() => localStorage.getItem('n52-language') === 'en' ? 'en' : 'vi');
  const session = useResource<User | null>(fetchMe);
  const { state, setState } = session;

  useLayoutEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => {
    const signedOut = () => setState({ status: 'ready', data: null });
    window.addEventListener(signedOutEvent, signedOut);
    return () => window.removeEventListener(signedOutEvent, signedOut);
  }, [setState]);
  const setLang = (value: Language) => { setLanguage(value); localStorage.setItem('n52-language', value); };
  const t = (en: string, vi: string) => lang === 'vi' ? vi : en;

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

  function signedIn(user: User) {
    // A shared link keeps its hash, so the person lands where the link pointed.
    if (location.hash === '#/login') history.replaceState(null, '', location.pathname + location.search);
    window.scrollTo(0, 0);
    setState({ status: 'ready', data: user });
  }

  const needsSignIn = state.status === 'ready' ? !state.data : state.status === 'error' && state.error instanceof ApiError && state.error.status === 401;
  return <LanguageContext.Provider value={{ lang, setLang, t }}>
    {needsSignIn ? <Guest onSignedIn={signedIn} />
      : state.status === 'ready' && state.data ? <UserContext.Provider value={state.data}>
        <Site key={state.data.id} user={state.data} onSignOut={() => void leave()} />
      </UserContext.Provider>
      : state.status === 'error' ? <main className="n52-wrap n52-page n52-alone"><RequestError error={state.error} onRetry={session.reload} /></main>
      : null}
  </LanguageContext.Provider>;
}

function PasswordDialog({ onDone }: { onDone: () => void }) {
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
  return <Modal title={t('Change your password', 'Đổi mật khẩu')} onClose={onDone}><form className="n52-stack" onSubmit={submit}>
    <label className="n52-field"><span>{t('Current password', 'Mật khẩu hiện tại')}</span><input name="current" type="password" autoComplete="current-password" required maxLength={128} /></label>
    <label className="n52-field"><span>{t('New password (12+ characters)', 'Mật khẩu mới (từ 12 ký tự)')}</span><input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label>
    <p className="n52-note">{t('Other devices will be signed out.', 'Các thiết bị khác sẽ bị đăng xuất.')}</p>
    {problem && (problem.error instanceof ApiError && problem.error.status === 403
      ? <div role="alert" className="n52-notice n52-notice-error">{t('The current password is incorrect.', 'Mật khẩu hiện tại chưa đúng.')}</div> : <RequestError error={problem.error} />)}
    <div className="n52-actions"><button className="n52-btn n52-btn-primary" disabled={busy}>{t('Save', 'Lưu')}</button></div>
  </form></Modal>;
}

function Site({ user, onSignOut }: { user: User; onSignOut: () => void }) {
  const { t } = useLanguage();
  const [passwordOpen, setPasswordOpen] = useState(false);
  const reports = useResource(fetchReports);
  const [screen, id = '', detail = ''] = useRoute();
  const canCheck = hasRole(user.role, 'ANALYST');
  const pages: NavItem[] = [
    { id: 'home', label: t('Home', 'Trang chủ'), href: link('home') },
    ...canCheck ? [{ id: 'check', label: t('Check', 'Kiểm tra'), href: link('check') }] : [],
    { id: 'client', label: t('Send requests', 'Gửi request'), href: link('client') },
    { id: 'results', label: t('Results', 'Kết quả'), href: link('results') },
    { id: 'compare', label: t('Compare', 'So sánh'), href: link('compare') },
    { id: 'tools', label: t('Tools', 'Công cụ'), href: link('tools') },
  ];
  const current = pages.find(item => item.id === screen)?.id ?? 'home';
  const title = pages.find(item => item.id === current)!.label;
  useEffect(() => { document.title = `${title} · N5.2 Security`; }, [title]);
  const pageId = current === 'check' || current === 'tools' ? id : '';
  useLayoutEffect(() => { window.scrollTo(0, 0); }, [current, pageId]);

  const accountName = user.display_name.trim().split(/\s+/).at(-1);
  const closeMenu = () => document.getElementById('account-menu')?.hidePopover();
  const toolLinks: NavItem[] = [
    { id: 'scopes', label: t('Permissions', 'Quyền kiểm tra'), href: link('tools', 'scopes') },
    { id: 'runs', label: t('Run history', 'Lịch sử chạy'), href: link('tools', 'runs') },
    { id: 'catalog', label: t('API catalog', 'Danh mục API'), href: link('tools', 'catalog') },
    ...canCheck ? [{ id: 'import', label: t('Import results', 'Nhập kết quả'), href: link('tools', 'import') }] : [],
    { id: 'kiwi', label: 'Kiwi TCMS', href: link('tools', 'kiwi') },
    ...hasRole(user.role, 'ADMIN') ? [{ id: 'admin', label: t('Accounts', 'Tài khoản'), href: link('tools', 'admin') }] : [],
  ];
  return <>
    <a className="n52-skip" href="#main" onClick={event => { event.preventDefault(); document.getElementById('main')!.focus(); }}>{t('Skip to content', 'Tới nội dung chính')}</a>
    <Header home={link('home')} items={pages} current={current}
      account={<button type="button" className="n52-btn n52-account" popoverTarget="account-menu" aria-label={`${t('Account', 'Tài khoản')}: ${user.display_name}`}>{accountName}</button>}
      mobileActions={close => <div className="n52-stack">
        <p className="n52-note">{user.display_name} · {user.email}</p>
        <button type="button" className="n52-btn" onClick={() => { close(); setPasswordOpen(true); }}>{t('Change password', 'Đổi mật khẩu')}</button>
        <button type="button" className="_6WDmGW_hamburger_menu_button n52-reset" onClick={onSignOut}>{t('Sign out', 'Đăng xuất')}</button>
      </div>} />
    <div id="account-menu" popover="auto" className="n52-menu">
      <div><strong>{user.display_name}</strong><small>{user.email}</small></div>
      <button type="button" onClick={() => { closeMenu(); setPasswordOpen(true); }}>{t('Change password', 'Đổi mật khẩu')}</button>
      <button type="button" onClick={onSignOut}>{t('Sign out', 'Đăng xuất')}</button>
    </div>
    <main id="main" className="n52-main" tabIndex={-1}>
      {passwordOpen && <PasswordDialog onDone={() => setPasswordOpen(false)} />}
      <ErrorBoundary key={current}>
      {current === 'client' && <Suspense fallback={<p className="n52-wrap n52-alone" role="status">{t('Loading…', 'Đang tải…')}</p>}><Client /></Suspense>}
      {current === 'home' && <Home versionId={id} reports={reports} />}
      {current === 'check' && <Check versionId={id} onFinished={reports.reload} />}
      {current === 'results' && <Results reports={reports} reportId={id} findingId={detail} />}
      {current === 'compare' && <Compare {...reports} />}
      {current === 'tools' && <Tools tool={id} id={detail} reports={reports} />}
      </ErrorBoundary>
    </main>
    <Footer columns={[
      { title: t('Product', 'Sản phẩm'), links: pages.filter(item => item.id !== 'tools') },
      { title: t('Expert tools', 'Công cụ chuyên gia'), links: toolLinks },
      { title: t('Project', 'Dự án'), links: projectLinks(t) },
    ]} />
  </>;
}
