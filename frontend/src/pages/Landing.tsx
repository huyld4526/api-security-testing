import { useEffect, useState, type MouseEvent } from 'react';
import { ShieldCheck, Sparkles } from 'lucide-react';
import type { User } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { plain } from '../lib/plain';
import { useRoute } from '../lib/route';
import { Cta, ResultBadge, SectionTitle, Table, Tabs } from '../ui/kit';
import { Footer, Header, projectLinks, type NavItem } from '../ui/Shell';
import { Login } from './Login';

// Section navigation must not replace a shared report's hash before sign-in.
function jump(id: string) {
  return (event: MouseEvent) => {
    event.preventDefault();
    const section = document.getElementById(id)!;
    section.focus({ preventScroll: true });
    section.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  };
}

// Signed out: the landing page, or the sign-in form when a screen was asked for.
export function Guest({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const { t } = useLanguage();
  const [screen] = useRoute();
  const signingIn = screen !== '';
  useEffect(() => {
    document.title = `${signingIn ? t('Sign in', 'Đăng nhập') : t('API security testing', 'Kiểm tra bảo mật API')} · N5.2 Security`;
  }, [signingIn, t]);
  useEffect(() => { window.scrollTo(0, 0); }, [signingIn]);

  const sections: NavItem[] = signingIn
    ? [{ id: 'intro', label: t('About', 'Giới thiệu'), href: '#' }]
    : [
      { id: 'sample', label: t('Sample report', 'Báo cáo mẫu'), href: '#sample', onClick: jump('sample') },
      { id: 'process', label: t('How it works', 'Cách hoạt động'), href: '#process', onClick: jump('process') },
      { id: 'faq', label: t('FAQ', 'Hỏi đáp'), href: '#faq', onClick: jump('faq') },
    ];
  const signInLabel = t('Sign in', 'Đăng nhập');

  return <>
    <Header home="#" items={sections}
      account={<a className="_6WDmGW_nav_button" href="#/login">{signInLabel}</a>}
      mobileActions={close => <a className="_6WDmGW_hamburger_menu_button" href="#/login" onClick={close}>{signInLabel}</a>} />
    <main id="main" className="n52-main">
      {signingIn ? <Login onSignedIn={onSignedIn} /> : <Landing />}
    </main>
    <Footer columns={[
      { title: t('Product', 'Sản phẩm'), links: [...sections, { id: 'login', label: signInLabel, href: '#/login' }] },
      { title: t('Project', 'Dự án'), links: projectLinks(t) },
    ]} />
  </>;
}

function Landing() {
  const { t } = useLanguage();
  // Exactly what the automated suites check; see shared/suite.ts.
  const covered = (['API1_BOLA', 'AUTHN', 'API5_BFLA', 'API3_BOPLA', 'API8_MISCONFIGURATION', 'CORS', 'INPUT_VALIDATION'] as const)
    .map(category => plain({ category, method: 'GET' }, t).topic);
  const steps = [
    [t('1. Choose an app', '1. Chọn ứng dụng'), t('Pick a version and the checks you want. AI can suggest checks from your API description.', 'Chọn phiên bản và nội dung cần kiểm tra. AI có thể gợi ý dựa trên tài liệu API của bạn.')],
    [t('2. Agree on the scope', '2. Duyệt phạm vi'), t('A separate administrator approves which APIs to check, when, and how many requests are allowed.', 'Một quản trị viên khác duyệt danh sách API, thời gian và số yêu cầu được phép gửi.')],
    [t('3. Review results', '3. Xem kết quả'), t('Start with the most serious issue. After a fix, compare reports to see what changed.', 'Xem vấn đề nghiêm trọng nhất trước. Sau khi sửa, so sánh hai báo cáo để biết điều gì đã thay đổi.')],
  ];
  const questions = [
    [t('How do I get an account?', 'Làm sao để có tài khoản?'), t('Ask your team administrator to create an account and assign access for your role.', 'Liên hệ quản trị viên của nhóm để tạo tài khoản và cấp quyền phù hợp với công việc của bạn.')],
    [t('Can I check any website?', 'Tôi có thể kiểm tra trang web bất kỳ không?'), t('No. Automated checks only run on configured apps within an approved scope. You can also import existing reports.', 'Không. Hệ thống chỉ chạy kiểm tra tự động cho ứng dụng đã cấu hình, trong phạm vi được duyệt. Bạn cũng có thể nhập báo cáo có sẵn.')],
    [t('Does passing every check mean my app is safe?', 'Đạt tất cả kiểm tra nghĩa là ứng dụng đã an toàn?'), t('A pass only applies to the checks performed on that version. Other risks may remain.', 'Kết quả chỉ áp dụng cho những nội dung đã kiểm tra trên phiên bản đó. Các phần khác vẫn có thể có rủi ro.')],
  ];

  return <>
    <div className="fGSamG_wrapper n52-intro">
      <div className="fGSamG_homepage_wrapper">
        <section className="fGSamG_landing_section">
          <div className="fGSamG_main_content_container">
            <div className="fGSamG_info_container">
              <a className="fGSamG_github" href="https://owasp.org/API-Security/" target="_blank" rel="noreferrer">
                <span className="fGSamG_github_icon"><ShieldCheck size={18} aria-hidden /></span>
                <span className="fGSamG_github_count">OWASP API Top 10</span>
              </a>
              <span className="fGSamG_yc_backed"><Sparkles size={16} aria-hidden /><span className="fGSamG_yc_text">AI</span><span className="fGSamG_backed_text">{t('assisted analysis', 'hỗ trợ phân tích')}</span></span>
            </div>
            <h1 className="fGSamG_title">{t('API security testing', 'Kiểm tra bảo mật API')}<br /><span>{t('for your app', 'cho ứng dụng')}</span></h1>
            <div className="fGSamG_hero_code_container">
              <div className="LERM7a_cli_container">
                <h2 className="LERM7a_subtitle">{t('Find the hole. Fix it. Check again.', 'Biết lỗ hổng. Biết cách sửa. Kiểm tra lại.')}</h2>
                <div className="LERM7a_create_app_wrapper">
                  <a className="LERM7a_create_app_container" href="#/login"><span>{t('Sign in to start a check →', 'Đăng nhập để bắt đầu kiểm tra →')}</span></a>
                </div>
                <p className="n52-center"><a className="n52-link" href="#sample" onClick={jump('sample')}>{t('Or look at a sample report first', 'Hoặc xem báo cáo mẫu trước')}</a></p>
              </div>
            </div>
            <section className="_9KsPCa_wrapper">
              <div className="_9KsPCa_container">
                <span>{t('What the automated checks look at', 'Các nội dung được kiểm tra tự động')}</span>
                <div className="_9KsPCa_companies n52-topics">{covered.map(topic => <b key={topic}>{topic}</b>)}</div>
              </div>
            </section>
          </div>
        </section>
      </div>
      <div className="fGSamG_gradientBg" aria-hidden="true">
        <svg xmlns="http://www.w3.org/2000/svg"><defs><filter id="goo">
          <feGaussianBlur in="SourceGraphic" stdDeviation="10" result="blur" />
          <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -8" result="goo" />
          <feBlend in="SourceGraphic" in2="goo" />
        </filter></defs></svg>
        <div className="fGSamG_gradientsContainer">
          <div className="fGSamG_g1" /><div className="fGSamG_g2" /><div className="fGSamG_g3" /><div className="fGSamG_g4" /><div className="fGSamG_g5" />
        </div>
      </div>
    </div>

    <SampleReport />

    <section className="d3UWPq_wrapper n52-anchor" id="process" tabIndex={-1}>
      <div className="d3UWPq_headingContainer">
        <h2 className="d3UWPq_heading">{t('How it works', 'Cách hoạt động')}</h2>
        <p>{t('Nothing runs until another person has approved it.', 'Không lần kiểm tra nào chạy khi chưa có người khác phê duyệt.')}</p>
      </div>
      <div className="d3UWPq_migrationsContainer">{steps.map(([title, text]) => <div key={title} className="d3UWPq_migrationContainer"><h4>{title}</h4><p>{text}</p></div>)}</div>
    </section>

    <section className="n52-wrap n52-narrow n52-anchor" id="faq" tabIndex={-1}>
      <SectionTitle>{t('Questions', 'Hỏi đáp')}</SectionTitle>
      {questions.map(([question, answer]) => <details key={question} className="n52-card n52-faq"><summary>{question}</summary><p>{answer}</p></details>)}
    </section>

    <div className="_5X-IGa_wrapper n52-join">
      <div className="_5X-IGa_container">
        <h2 className="TcDH6G_heading n52-h2">{t('Ready to check your app?', 'Sẵn sàng kiểm tra ứng dụng của bạn?')}</h2>
        <p>{t('Sign in with the account your administrator gave you.', 'Đăng nhập bằng tài khoản do quản trị viên cấp.')}</p>
        <div className="n52-actions n52-center">
          <Cta href="#/login" primary>{t('Sign in', 'Đăng nhập')}</Cta>
          <Cta href="#sample" onClick={jump('sample')}>{t('Sample report', 'Báo cáo mẫu')}</Cta>
        </div>
      </div>
    </div>
  </>;
}

function SampleReport() {
  const { t } = useLanguage();
  const [version, setVersion] = useState<'before' | 'after'>('before');
  const examples = (['API1_BOLA', 'AUTHN', 'API3_BOPLA'] as const).map((category, index) => ({
    category, ...plain({ category, method: 'GET' }, t), passed: version === 'after' || index !== 0,
  }));
  return <section className="n52-wrap n52-anchor" id="sample" tabIndex={-1}>
    <SectionTitle>{t('Sample report', 'Báo cáo mẫu')}</SectionTitle>
    <p className="n52-note n52-center">{t('Illustration only. These rows are not results of a real scan.', 'Chỉ để minh họa. Đây không phải kết quả của một lần quét thật.')}</p>
    <Tabs label={t('Sample version', 'Phiên bản mẫu')} value={version} onChange={setVersion}
      options={[{ id: 'before', label: t('Before', 'Trước khi sửa') }, { id: 'after', label: t('After', 'Sau khi sửa') }]} />
    <div aria-live="polite">
      <Table head={[t('What was checked', 'Nội dung'), t('Result', 'Kết quả'), t('How to fix', 'Cách sửa')]}>
        {examples.map(item => <tr key={item.category}>
          <td><strong>{item.passed ? item.good : item.bad}</strong><small>{item.topic}</small></td>
          <td data-label={t('Result', 'Kết quả')}><ResultBadge result={item.passed ? 'PASS' : 'FAIL'} /></td>
          <td data-label={item.passed ? t('Keep it protected', 'Cách duy trì') : t('How to fix', 'Cách sửa')}>{item.fix}</td>
        </tr>)}
      </Table>
    </div>
  </section>;
}
