import { useEffect, useState } from 'react';
import { Activity, ArrowDownLeft, CircleHelp, Database, LayoutDashboard, Menu, Moon, PanelLeftClose, ScanLine, ShieldCheck, Sun, Target } from 'lucide-react';
import { Dashboard } from './pages/Dashboard';
import { Findings } from './pages/Findings';
import { Retest } from './pages/Retest';
import { Kiwi } from './pages/Kiwi';
import { ReportImport } from './pages/ReportImport';
import { useResource } from './components/ReportUI';
import { LanguageContext, type Language } from './lib/i18n';
import { fetchHealth, fetchReports } from './lib/api';

type Screen = 'dashboard' | 'targets' | 'findings' | 'retest' | 'kiwi';

export default function App() {
  const [screen, setScreen] = useState<Screen>('dashboard');
  const [menuOpen, setMenuOpen] = useState(false);
  const [chosenId, setChosenId] = useState('');
  const [lang, setLanguage] = useState<Language>(() => localStorage.getItem('n52-language') === 'vi' ? 'vi' : 'en');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => localStorage.getItem('n52-theme') === 'light' ? 'light' : 'dark');
  const health = useResource(fetchHealth);
  const { state, reload } = useResource(fetchReports);
  const selectedId = state.status === 'ready'
    ? state.data.find(report => report.id === chosenId)?.id ?? state.data[0]?.id ?? ''
    : '';

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  const setLang = (value: Language) => { setLanguage(value); localStorage.setItem('n52-language', value); };
  const t = (en: string, vi: string) => lang === 'vi' ? vi : en;
  const apiStatus = {
    loading: t('Checking API', 'Đang kiểm tra API'),
    ready: t('API connected', 'Đã kết nối API'),
    error: t('API unavailable', 'Không thể kết nối API'),
  }[health.state.status];
  const navigation = [
    { id: 'dashboard', label: t('Overview', 'Tổng quan'), icon: LayoutDashboard, number: '01' },
    { id: 'targets', label: t('Targets & reports', 'Mục tiêu và báo cáo'), icon: Target, number: '02' },
    { id: 'findings', label: t('Report findings', 'Phát hiện trong báo cáo'), icon: ScanLine, number: '03' },
    { id: 'retest', label: t('Re-test comparison', 'So sánh kiểm thử lại'), icon: Activity, number: '04' },
    { id: 'kiwi', label: t('Kiwi TCMS sync', 'Đồng bộ Kiwi TCMS'), icon: ArrowDownLeft, number: '05' },
  ] as const;

  function navigate(next: Screen) {
    setScreen(next);
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openReport(id: string) {
    setChosenId(id);
    navigate('findings');
  }

  function reportImported(id: string) {
    reload();
    openReport(id);
  }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    localStorage.setItem('n52-theme', next);
  }

  const selection = { state, reload, selectedId, onSelect: setChosenId };
  const current = navigation.find(item => item.id === screen)!;
  return <LanguageContext.Provider value={{ lang, setLang, t }}>
    <div className="app-shell" data-theme={theme}>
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
          {navigation.map(({ id, label, icon: Icon, number }) => <button key={id} className={`nav-item ${screen === id ? 'active' : ''}`} onClick={() => navigate(id)} aria-current={screen === id ? 'page' : undefined}>
            <Icon size={17} strokeWidth={1.8} /><span>{label}</span><small>{number}</small>
          </button>)}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-callout">
            <div className="callout-icon"><Database size={17} /></div><strong>{t('Saved reports', 'Báo cáo đã lưu')}</strong>
            <p>{t('Review results from completed runs. The portal does not run tests against targets.', 'Xem kết quả từ các lần kiểm thử đã hoàn tất. Cổng thông tin không trực tiếp kiểm thử mục tiêu.')}</p>
            {health.state.status === 'error' && <button className="report-button" onClick={() => { health.reload(); reload(); }}>{t('Reconnect to API', 'Kết nối lại API')}</button>}
          </div>
          <div className="sidebar-footer"><div className="avatar">SA</div><div><strong>{t('Security Analyst', 'Chuyên viên bảo mật')}</strong><span>{t('Report workspace', 'Không gian báo cáo')}</span></div></div>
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
            <div className="top-avatar">SA</div>
          </div>
        </header>
        <div className="content-wrap">
          {screen === 'dashboard' && <Dashboard state={state} reload={reload} onImport={() => navigate('targets')} onOpenReport={openReport} />}
          {screen === 'targets' && <ReportImport onImported={reportImported} />}
          {screen === 'findings' && <Findings {...selection} />}
          {screen === 'retest' && <Retest state={state} reload={reload} selectedId={selectedId} />}
          {screen === 'kiwi' && <Kiwi {...selection} />}
          <footer className="app-footer"><span>© 2026 N5.2 Security (UTH - Group 15)</span><span>{t('COMPLETED REPORTS', 'BÁO CÁO ĐÃ HOÀN TẤT')}</span></footer>
        </div>
      </main>
    </div>
  </LanguageContext.Provider>;
}
