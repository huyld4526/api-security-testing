import { useEffect } from 'react';
import { BookOpen, ClipboardList, MessageCircle } from 'lucide-react';
import { TechIcon } from '../ui/TechIcon';
import type { User } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { useRoute } from '../lib/route';
import { Footer, Header, projectLinks, type NavItem } from '../ui/Shell';
import { LandingCapabilities } from './LandingCapabilities';
import { LandingHero } from './LandingHero';
import { jump } from './LandingParts';
import { LandingShowcase } from './LandingShowcase';
import { LandingStories } from './LandingStories';
import { Login } from './Login';
import './landing.css';

// Signed out: the landing page, or the sign-in form when a portal screen was requested.
export function Guest({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const { t } = useLanguage();
  const [screen] = useRoute();
  const signingIn = location.hash.startsWith('#/') && screen !== '';
  useEffect(() => {
    document.title = `${signingIn ? t('Sign in', 'Đăng nhập') : t('API security testing', 'Kiểm tra bảo mật API')} · N5.2 Security`;
  }, [signingIn, t]);
  useEffect(() => {
    const section = !signingIn && document.getElementById(screen);
    if (section) section.scrollIntoView();
    else window.scrollTo({ top: 0, behavior: 'instant' });
  }, [screen, signingIn]);

  const section = (id: string, label: string): NavItem => ({ id, label, href: `#${id}`, onClick: jump(id) });
  const sample = section('sample', t('Sample report', 'Báo cáo mẫu'));
  const process = section('process', t('How it works', 'Cách hoạt động'));
  const faq = section('faq', t('FAQ', 'Hỏi đáp'));
  const coverage = section('coverage', t('Check coverage', 'Phạm vi kiểm tra'));
  const guides = section('guides', t('Use case guides', 'Hướng dẫn theo tình huống'));
  const quickstart = section('quickstart', t('Local setup', 'Chạy cục bộ'));
  const imports = section('import-guide', t('Import evidence', 'Nhập bằng chứng'));
  const features = section('features', t('Features', 'Tính năng'));
  const bridge = section('agent-prompt', 'Agent Prompt Bridge');
  const team = section('team', t('About the team', 'Về nhóm thực hiện'));
  const signIn: NavItem = { id: 'login', label: t('Sign in', 'Đăng nhập'), href: '#/login' };
  const about: NavItem = { id: 'intro', label: t('About', 'Giới thiệu'), href: '#' };
  const project = projectLinks(t);
  const navigation = signingIn ? [about] : [
    sample,
    { ...process, label: t('Guide', 'Hướng dẫn'), children: [process, guides, quickstart] },
    { ...coverage, label: t('Product', 'Sản phẩm'), children: [coverage, bridge, features, sample] },
    { id: 'project', label: t('Resources', 'Tài nguyên'), href: project[0].href, children: [imports, team, ...project] },
    faq,
  ];
  const columns = signingIn ? [
    { title: t('Product', 'Sản phẩm'), links: [about, signIn] },
    { title: t('Project', 'Dự án'), links: project },
  ] : [
    { title: t('Product', 'Sản phẩm'), links: [sample, coverage, bridge, features, signIn] },
    { title: t('Guides', 'Hướng dẫn'), links: [process, guides, quickstart] },
    { title: t('Resources', 'Tài nguyên'), links: [imports, faq, project[0]] },
    { title: t('Project', 'Dự án'), links: [team, project[1]] },
  ];

  return <>
    <Header home="#" items={navigation} landing={!signingIn}
      account={<a className="n52-btn" href={signIn.href}>{signIn.label}</a>}
      mobileActions={close => <a className="_6WDmGW_hamburger_menu_button" href={signIn.href} onClick={close}>{signIn.label}</a>} />
    <main id="main" className="n52-main">
      {signingIn ? <Login onSignedIn={onSignedIn} /> : <Landing />}
    </main>
    <Footer columns={columns} />
  </>;
}

function Landing() {
  const { t } = useLanguage();
  return <>
    <LandingHero onExample={jump('sample')} />
    <nav className="sleI8W_side_nav n52-landing-rail" aria-label={t('Quick links', 'Liên kết nhanh')}>
      <a href="https://github.com/huyld4526/api-security-testing" target="_blank" rel="noreferrer" aria-label={t('Source code', 'Mã nguồn')}><TechIcon name="GitHub" size={25} /></a>
      <a href="#process" onClick={jump('process')} aria-label={t('How it works', 'Cách hoạt động')}><BookOpen size={23} /></a>
      <a href="#sample" onClick={jump('sample')} aria-label={t('Sample report', 'Báo cáo mẫu')}><ClipboardList size={23} /></a>
      <a href="#faq" onClick={jump('faq')} aria-label={t('FAQ', 'Hỏi đáp')}><MessageCircle size={24} /></a>
    </nav>
    <div className="n52-landing-below">
      <LandingShowcase />
      <LandingCapabilities />
      <LandingStories />
    </div>
  </>;
}
