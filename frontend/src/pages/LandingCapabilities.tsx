import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { ArrowRight, Braces, CalendarDays, ClipboardCheck, Copy, FileCode2, Files, GitCompare, ListChecks, ShieldCheck } from 'lucide-react';
import { maxScopeDays, maxScopeRoutes, roles } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { link } from '../lib/route';
import { projectLinks } from '../ui/Shell';
import { Cta, ResultBadge } from '../ui/kit';
import { jump, LandingLink, SectionHeading } from './LandingParts';
import './landing-capabilities.css';

const startCommand = 'npm start';
const localPortal = 'http://127.0.0.1:5176';

function TerminalDots() {
  return <span className="n52-cap-dots" aria-hidden="true"><i /><i /><i /></span>;
}

function Modules() {
  const { t } = useLanguage();
  return <section className="A16hCG_pluginsContainer n52-cap n52-anchor" id="modules" tabIndex={-1} aria-label={t('N5.2 modules', 'Các mô-đun N5.2')}>
    <SectionHeading title={t('N5.2 modules', 'Các mô-đun N5.2')}
      description={t('Catalog the API, agree on what can be checked, and track the fixes.', 'Lập danh mục API, thống nhất phạm vi kiểm tra và theo dõi việc khắc phục.')} />
    <div className="A16hCG_pluginsWrapper">
      <div>
        <div className="A16hCG_tenantDiscoveryPluginWrapper">
          <article className="A16hCG_container A16hCG_active">
            <h3><ShieldCheck aria-hidden="true" size={19} />{t('Scope approval', 'Duyệt phạm vi')}</h3>
            <p>{t('A different administrator approves the lab endpoints, request limit and time window before a run.', 'Một quản trị viên khác duyệt các endpoint trong lab, giới hạn yêu cầu và thời hạn trước khi chạy.')}</p>
          </article>
          <span className="A16hCG_tenantDiscoveryPointer n52-cap-connector" aria-hidden="true" />
        </div>
      </div>
      <div className="A16hCG_pluginsWrapperHorizontal">
        <div className="A16hCG_captchaPluginWrapper">
          <article className="A16hCG_container">
            <h3><FileCode2 aria-hidden="true" size={19} />{t('API catalog', 'Danh mục API')}</h3>
            <p>{t('Import OpenAPI JSON and compare it with captured lab traffic to see what is missing from the spec.', 'Nhập OpenAPI dạng JSON và đối chiếu với lưu lượng lab để tìm endpoint chưa có trong tài liệu.')}</p>
          </article>
          <span className="A16hCG_captchaPointer n52-cap-connector" aria-hidden="true" />
        </div>
        <div className="n52-cap-module-hub" aria-hidden="true"><ShieldCheck size={43} /></div>
        <div className="A16hCG_userBanPluginWrapper">
          <span className="A16hCG_userBanPointer n52-cap-connector" aria-hidden="true" />
          <article className="A16hCG_container">
            <h3><GitCompare aria-hidden="true" size={19} />{t('Results and re-tests', 'Kết quả và kiểm tra lại')}</h3>
            <p>{t('Compare results before and after a fix, export reports, or sync with Kiwi TCMS when configured.', 'So sánh kết quả trước và sau khi sửa, xuất báo cáo hoặc đồng bộ với Kiwi TCMS nếu đã cấu hình.')}</p>
          </article>
        </div>
      </div>
    </div>
    <div className="A16hCG_codeWrapper">
      <div className="A16hCG_codeContainer">
        <div className="A16hCG_codeHeader"><span /><span /><span /><strong>{t('Terminal · separate processes', 'Terminal · chạy từng tiến trình riêng')}</strong></div>
        <div className="A16hCG_codeBody">
          <pre><code><span># {t('After local setup, use a terminal for each process:', 'Sau khi cài đặt, dùng một terminal cho mỗi tiến trình:')}</span>{'\n'}npm run dev:api{'\n'}npm run runner{'\n'}npm run dev</code></pre>
        </div>
      </div>
    </div>
    <Cta href="#process" onClick={jump('process')}>{t('See how it works', 'Xem cách hoạt động')}<ArrowRight size={16} aria-hidden="true" /></Cta>
  </section>;
}

function KeyNumbers() {
  const { t, lang } = useLanguage();
  const facts = [
    [roles.length, t('Account roles', 'Vai trò tài khoản')],
    [2, t('Mobile lab versions', 'Phiên bản lab Mobile')],
    [4, t('Export formats', 'Định dạng xuất báo cáo')],
  ] as const;
  const limits = [
    [CalendarDays, 'TQXiSG_github', maxScopeDays, t('days per approval at most', 'ngày tối đa cho một lượt duyệt')],
    [ListChecks, 'TQXiSG_ross', maxScopeRoutes, t('routes per scope at most', 'endpoint tối đa mỗi phạm vi')],
    [Files, 'TQXiSG_yc', 1000, t('checks per imported report at most', 'mục kiểm tra tối đa mỗi báo cáo nhập')],
  ] as const;
  return <section className="U9inDG_container n52-cap n52-anchor" id="numbers" tabIndex={-1} aria-label={t('Key numbers', 'Những con số chính')}>
    <SectionHeading title={t('Key numbers', 'Những con số chính')} />
    <ul className="U9inDG_marquee n52-cap-facts" aria-label={t('What is included', 'Tính năng hiện có')}>
      {facts.map(([value, name]) => <li className="U9inDG_item" key={name}>
        <span className="U9inDG_value">{value}</span> <span className="U9inDG_name">{name}</span>
      </li>)}
    </ul>
    <div className="TQXiSG_wrapper">
      <ul className="TQXiSG_container" aria-label={t('System limits', 'Giới hạn của hệ thống')}>
        {limits.map(([Icon, style, value, label]) => <li className={`TQXiSG_item ${style}`} key={label}>
          <Icon size={20} aria-hidden="true" />
          <span><strong className="TQXiSG_value">{value.toLocaleString(lang)}</strong>{' '}<span className="TQXiSG_title">{label}</span></span>
        </li>)}
      </ul>
      <Cta href="#team" onClick={jump('team')}>{t('Meet the team', 'Gặp nhóm thực hiện')}<ArrowRight size={16} aria-hidden="true" /></Cta>
    </div>
  </section>;
}

function QuickStart({ handbook }: { handbook: string }) {
  const { t } = useLanguage();
  const [copyResult, setCopyResult] = useState<'copied' | 'manual'>();
  const start = useRef<HTMLElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(startCommand);
      setCopyResult('copied');
    } catch {
      const selection = window.getSelection();
      if (selection && start.current) selection.selectAllChildren(start.current);
      setCopyResult('manual');
    }
  }
  return <section className="Aoqgla_wrapper n52-cap n52-anchor" id="quickstart" tabIndex={-1} aria-label={t('Local setup', 'Cài đặt trên máy')}>
    <SectionHeading title={t('Get started locally', 'Bắt đầu trên máy của bạn')}
      description={t('Use Node.js 24 and Docker Desktop. Install Python 3.12 to run the pytest suite.', 'Cần Node.js 24 và Docker Desktop. Cài Python 3.12 nếu chạy bộ kiểm tra pytest.')} />
    <div className="Aoqgla_mainContainer">
      <div className="n52-cap-terminal-frame">
        <div className="Aoqgla_loadingContainer n52-cap-terminal">
          <div className="Aoqgla_playerLoadingHeader">
            <TerminalDots />
            <span>{t('Terminal · project folder', 'Terminal · thư mục dự án')}</span>
          </div>
          <div className="Aoqgla_playerLoadingBody">
            <p>{t('With Docker running, use the project folder. On a fresh installation:', 'Mở Docker rồi vào thư mục dự án. Nếu đây là lần cài đặt đầu tiên:')}</p>
            <pre><code>npm ci{'\n'}npm run setup{'\n'}npm run user:set -- --email admin@example.com --name "Lab Admin" --role ADMIN{'\n'}npm run user:set -- --email analyst@example.com --name "Lab Analyst" --role ANALYST</code></pre>
            <p>{t('Replace the example emails and set passwords when prompted. The separate ADMIN account approves the ANALYST’s scope. Run npm run runner:install if you want pytest.', 'Thay email mẫu và đặt mật khẩu khi được hỏi. Tài khoản ADMIN riêng sẽ duyệt phạm vi cho ANALYST. Chạy npm run runner:install nếu cần pytest.')}</p>
          </div>
          <div className="Aoqgla_mobileContainer n52-cap-command">
            <code ref={start}>{startCommand}</code>
            <button className="n52-btn" type="button" onClick={() => void copy()} aria-label={t('Copy npm start', 'Sao chép npm start')}>
              {copyResult === 'copied' ? <ClipboardCheck size={17} aria-hidden="true" /> : <Copy size={17} aria-hidden="true" />}
              {t('Copy', 'Sao chép')}
            </button>
          </div>
          <p className="n52-cap-copy-status" role="status">{copyResult === 'copied' ? t('Command copied.', 'Đã sao chép lệnh.') : copyResult === 'manual' ? t('Clipboard unavailable. Select and copy npm start manually.', 'Không truy cập được bộ nhớ tạm. Hãy chọn và sao chép npm start thủ công.') : ''}</p>
          <p className="n52-cap-terminal-note">{t('After starting, open', 'Sau khi khởi động, mở')} <a className="n52-link" href={localPortal}>{localPortal}</a>.{' '}
            <a className="n52-link" href={handbook}>{t('Read the full instructions', 'Đọc hướng dẫn đầy đủ')}</a>.</p>
        </div>
      </div>
    </div>
  </section>;
}

function Features() {
  const { t } = useLanguage();
  return <section className="-wB3aq_wrapper n52-cap n52-anchor" id="features" tabIndex={-1} aria-label={t('Feature overview', 'Tổng quan tính năng')}>
    <SectionHeading title={t('Everything you need to verify a fix', 'Mọi thứ cần để kiểm chứng bản sửa')} />
    <div className="-wB3aq_mainContent">
      <div>
        <div className="-wB3aq_container">
          <div className="-wB3aq_playerLoading n52-cap-window">
            <header className="n52-cap-window-bar"><TerminalDots /><strong>N5.2 Security</strong><span>{t('Workflow', 'Quy trình')}</span></header>
            <ol className="n52-cap-flow">
              <li><FileCode2 size={23} aria-hidden="true" /><div><strong>{t('Map the API', 'Lập danh mục API')}</strong><p>{t('Import OpenAPI and lab traffic.', 'Nhập OpenAPI và lưu lượng lab.')}</p></div><a href={link('tools', 'catalog')} className="n52-link">{t('Catalog', 'Danh mục')}</a></li>
              <li><ShieldCheck size={23} aria-hidden="true" /><div><strong>{t('Run approved checks', 'Chạy kiểm tra đã duyệt')}</strong><p>{t('Only in the authorized, isolated lab.', 'Chỉ trong lab cô lập được cấp phép.')}</p></div><LandingLink to="process" className="n52-link">{t('Workflow', 'Quy trình')}</LandingLink></li>
              <li><GitCompare size={23} aria-hidden="true" /><div><strong>{t('Verify the change', 'Kiểm chứng bản sửa')}</strong><p>{t('Compare findings across versions.', 'So sánh vấn đề giữa các phiên bản.')}</p></div><LandingLink to="sample" className="n52-link">{t('Sample', 'Báo cáo mẫu')}</LandingLink></li>
            </ol>
          </div>
        </div>
      </div>
    </div>
    <Cta href="#guides" onClick={jump('guides')}>{t('Explore use cases', 'Khám phá các tình huống sử dụng')}<ArrowRight size={16} aria-hidden="true" /></Cta>
  </section>;
}

function Guides({ handbook }: { handbook: string }) {
  const { t } = useLanguage();
  const [selected, setSelected] = useState(0);
  const tabs = useRef<HTMLDivElement>(null);
  const guides = [
    { id: 'catalog', color: 'email', icon: Braces, label: t('Catalog APIs', 'Lập danh mục API'), title: t('Match traffic to OpenAPI', 'Đối chiếu lưu lượng với OpenAPI'),
      text: t('Upload an OpenAPI JSON file and compare it with captured lab traffic before deciding what to check.', 'Tải tệp OpenAPI dạng JSON và đối chiếu với lưu lượng lab trước khi chọn nội dung cần kiểm tra.'),
      href: link('tools', 'catalog'), action: t('Open API Catalog', 'Mở Danh mục API'),
      view: <div className="n52-cap-mock-catalog">
        <span><code>openapi.json</code> <small>{t('Specification', 'Tài liệu')}</small></span>
        <span><code>traffic.har</code> <small>{t('Observed in the lab', 'Ghi nhận trong lab')}</small></span>
        <span><code>GET /profile</code> <small>{t('Documented', 'Đã có trong tài liệu')}</small></span>
      </div> },
    { id: 'scope', color: 'passwordless', icon: ShieldCheck, label: t('Approve a scope', 'Duyệt phạm vi'), title: t('Review the lab scope', 'Kiểm tra phạm vi lab'),
      text: t('An analyst requests a scope. A different administrator reviews it before any run can start.', 'Chuyên viên gửi yêu cầu phạm vi. Một quản trị viên khác xem xét trước khi lượt chạy được bắt đầu.'),
      href: link('tools', 'scopes'), action: t('Open Permissions', 'Mở Quyền kiểm tra'),
      view: <dl className="n52-cap-mock-scope">
        <div><dt>{t('Target', 'Mục tiêu')}</dt><dd>Mobile v2 · {t('local lab', 'lab trên máy')}</dd></div>
        <div><dt>{t('Request state', 'Trạng thái yêu cầu')}</dt><dd>{t('Awaiting approval', 'Chờ duyệt')}</dd></div>
      </dl> },
    { id: 'compare', color: 'social', icon: GitCompare, label: t('Compare fixes', 'So sánh bản sửa'), title: t('Compare before and after', 'So sánh trước và sau'),
      text: t('Use the same check on both versions to see whether a specific finding was fixed.', 'Dùng cùng một mục kiểm tra trên hai phiên bản để xem vấn đề cụ thể đã được khắc phục chưa.'),
      href: link('compare'), action: t('Open Compare', 'Mở So sánh'),
      view: <div className="n52-cap-mock-compare">
        <div><strong>Mobile v1</strong><ResultBadge result="FAIL" /></div>
        <ArrowRight size={20} aria-hidden="true" />
        <div><strong>Mobile v2</strong><ResultBadge result="PASS" /></div>
      </div> },
  ] as const;

  function navigate(event: KeyboardEvent<HTMLButtonElement>, current: number) {
    let next: number;
    switch (event.key) {
      case 'ArrowRight': next = (current + 1) % guides.length; break;
      case 'ArrowLeft': next = (current + guides.length - 1) % guides.length; break;
      case 'Home': next = 0; break;
      case 'End': next = guides.length - 1; break;
      default: return;
    }
    event.preventDefault();
    setSelected(next);
    (tabs.current?.children[next] as HTMLButtonElement | undefined)?.focus();
  }

  return <section className="Q09oba_wrapper n52-cap n52-anchor" id="guides" tabIndex={-1} aria-label={t('Use case guides', 'Hướng dẫn theo tình huống')}>
    <SectionHeading title={t('Guides for common use cases', 'Hướng dẫn cho các tình huống thường gặp')} />
    <div ref={tabs} className="Q09oba_buttons" role="tablist" aria-label={t('Use cases', 'Tình huống sử dụng')}>
      {guides.map(({ id, color, icon: Icon, label }, index) => <button key={id} type="button" role="tab" id={`guide-tab-${id}`}
        aria-controls={`guide-panel-${id}`} aria-selected={selected === index} tabIndex={selected === index ? 0 : -1}
        className={`Q09oba_btn Q09oba_button_${color}${selected === index ? ' Q09oba_activeBtn' : ''}`}
        onClick={() => setSelected(index)} onKeyDown={event => navigate(event, index)}>
        <Icon size={21} aria-hidden="true" />{label}
      </button>)}
    </div>
    {guides.map(({ id, color, icon: Icon, title, text, view, href, action }, index) => <div key={id}
      className={`Q09oba_imageContainer Q09oba_${color}`} role="tabpanel" id={`guide-panel-${id}`} aria-labelledby={`guide-tab-${id}`} tabIndex={0} hidden={selected !== index}>
      <GuideWindow title={title} icon={<Icon size={21} aria-hidden="true" />}>
        {view}
        <p>{text}</p>
        <a href={href} className="n52-link">{action}<ArrowRight size={16} aria-hidden="true" /></a>
      </GuideWindow>
    </div>)}
    <Cta href={handbook}>{t('Read the project guide', 'Đọc hướng dẫn của dự án')}<ArrowRight size={16} aria-hidden="true" /></Cta>
  </section>;
}

function GuideWindow({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
  const { t } = useLanguage();
  return <div className="n52-cap-window n52-cap-guide">
    <header className="n52-cap-window-bar"><TerminalDots /><span>{t('Illustrative view', 'Giao diện minh họa')}</span></header>
    <div className="n52-cap-guide-body"><h3>{icon}{title}</h3>{children}</div>
  </div>;
}

export function LandingCapabilities() {
  const { t } = useLanguage();
  const [, source] = projectLinks(t);
  return <>
    <Modules />
    <KeyNumbers />
    <QuickStart handbook={source.href} />
    <Features />
    <Guides handbook={source.href} />
  </>;
}
