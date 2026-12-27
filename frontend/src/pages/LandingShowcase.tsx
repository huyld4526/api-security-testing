import { useState } from 'react';
import { ArrowDown, ClipboardCheck, FileText, Fingerprint, Globe2, Layers3, LockKeyhole, Network, Pause, Play, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Terminal, type LucideIcon } from 'lucide-react';
import { useLanguage } from '../lib/i18n';
import { plain } from '../lib/plain';
import { Cta, ResultBadge } from '../ui/kit';
import { TechIcon, type TechIconName } from '../ui/TechIcon';
import { LandingAgentPrompt } from './LandingAgentPrompt';
import { jump, SectionHeading } from './LandingParts';
import './landing-showcase.css';

const coverage = [
  ['API1_BOLA', Fingerprint], ['AUTHN', LockKeyhole], ['API5_BFLA', ShieldCheck], ['API3_BOPLA', Layers3],
  ['API8_MISCONFIGURATION', Settings2], ['CORS', Globe2], ['INPUT_VALIDATION', SlidersHorizontal],
] as const;

// Homepage fragments: trusted-logo row, prebuilt UI, architecture comparison and framework icons.
export function LandingShowcase() {
  const { t } = useLanguage();
  return <>
    <section className="_9KsPCa_wrapper n52-anchor n52-coverage" id="coverage" tabIndex={-1} aria-labelledby="coverage-title">
      <div className="_9KsPCa_container">
        <span id="coverage-title">{t('What the automated checks look at', 'Các nội dung được kiểm tra tự động')}</span>
        <ul className="_9KsPCa_companies n52-coverage-items">{coverage.map(([category, Icon]) => <li key={category}>
          <Icon size={24} aria-hidden="true" /><b>{plain({ category, method: 'GET' }, t).topic}</b>
        </li>)}</ul>
      </div>
    </section>
    <ReportPreview />
    <LandingAgentPrompt />
    <Architecture />
    <TechnologyStrip />
  </>;
}

function ReportPreview() {
  const { t } = useLanguage();
  const [after, setAfter] = useState(false);
  const examples = (['API1_BOLA', 'AUTHN', 'API3_BOPLA'] as const).map((category, index) => ({
    category, ...plain({ category, method: 'GET' }, t), passed: after || index !== 0,
  }));
  const passed = examples.filter(item => item.passed).length;
  return <section className="XZwAfW_wrapper n52-anchor n52-showcase" id="sample" tabIndex={-1}>
    <SectionHeading title={t('See the results in the portal', 'Xem kết quả ngay trên portal')}
      description={t('Switch versions to see what changed and what still needs work.', 'Chuyển phiên bản để xem điểm đã sửa và phần còn cần xử lý.')} />
    <div className="XZwAfW_note XZwAfW_top">{t('Illustration only · not from a real scan', 'Dữ liệu minh họa · không phải kết quả quét thật')}</div>
    <div className="XZwAfW_mainContent n52-showcase-stage">
      <div className="XZwAfW_bar" aria-hidden="true" />
      <div className="_7TnBkG_container">
        <div className="_7TnBkG_mainContent n52-showcase-frame">
          <div className="_7TnBkG_themeWrapper n52-showcase-controls">
            <div className="_7TnBkG_themeContainer" role="group" aria-label={t('Sample version', 'Phiên bản mẫu')}>
              <button type="button" aria-pressed={!after} onClick={() => setAfter(false)}>{t('Before', 'Trước khi sửa')}</button>
              <button type="button" aria-pressed={after} onClick={() => setAfter(true)}>{t('After', 'Sau khi sửa')}</button>
            </div>
          </div>
          <div className="_7TnBkG_outputContainer">
            <div className="_7TnBkG_output n52-showcase-report" aria-live="polite">
              <h3>Mobile Backend · {after ? 'v2' : 'v1'}</h3>
              <p>{passed}/{examples.length} {t('passed', 'đạt')}</p>
              <hr />
              <ul>{examples.map(({ category, topic, good, bad, passed: isPassing }) => <li key={category}>
                <div><strong>{topic}</strong><small>{isPassing ? good : bad}</small></div>
                <ResultBadge result={isPassing ? 'PASS' : 'FAIL'} />
              </li>)}</ul>
            </div>
          </div>
          <div className="_7TnBkG_codeWrapper n52-showcase-code">
            <div className="_7TnBkG_codeContainer">
              <div className="_7TnBkG_codeHeader" aria-hidden="true"><span /><span /><span /></div>
              <pre className="_7TnBkG_codeBody" aria-label={t('Sample report summary', 'Tóm tắt báo cáo mẫu')}><code>{JSON.stringify({ version: after ? 'v2' : 'v1', passed, failed: examples.length - passed, total: examples.length }, null, 2)}</code></pre>
            </div>
          </div>
        </div>
      </div>
      <div className="XZwAfW_bar" aria-hidden="true" />
    </div>
    <div className="XZwAfW_note XZwAfW_bottom">{t('View findings, guidance and downloadable reports in one place.', 'Xem phát hiện, hướng khắc phục và xuất báo cáo ở cùng một nơi.')}</div>
    <Cta href="#/results">{t('Open the results screen', 'Mở màn hình kết quả')}</Cta>
  </section>;
}

type DiagramStep = { icon: LucideIcon | TechIconName; title: string; detail: string };
function Diagram({ title, steps }: { title: string; steps: DiagramStep[] }) {
  return <div className="n52-architecture-card">
    <h3>{title}</h3>
    <ol>{steps.map(({ icon: Icon, title: label, detail }, index) => <li key={label}>
      {index !== 0 && <ArrowDown size={16} aria-hidden="true" className="n52-flow-arrow" />}
      <div>{typeof Icon === 'string' ? <TechIcon name={Icon} size={23} /> : <Icon size={23} aria-hidden="true" />}<span><strong>{label}</strong><small>{detail}</small></span></div>
    </li>)}</ol>
  </div>;
}

function Architecture() {
  const { t } = useLanguage();
  const [view, setView] = useState<'inputs' | 'workflow'>('inputs');
  const inputs: { title: string; steps: DiagramStep[] } = { title: t('Inputs and evidence', 'Đầu vào và bằng chứng'), steps: [
    { icon: 'OpenAPI', title: t('OpenAPI', 'Tài liệu OpenAPI'), detail: t('Registered API operations', 'Danh mục thao tác API đã đăng ký') },
    { icon: Network, title: t('Mobile traffic', 'Lưu lượng Mobile'), detail: t('Compare HAR with documented APIs', 'Đối chiếu HAR với tài liệu API') },
    { icon: FileText, title: t('Existing results', 'Kết quả có sẵn'), detail: t('Import completed reports as JSON', 'Nhập báo cáo đã hoàn tất từ JSON') },
  ] };
  const workflow: { title: string; steps: DiagramStep[] } = { title: t('Approved testing flow', 'Luồng kiểm tra được phê duyệt'), steps: [
    { icon: ClipboardCheck, title: t('Scope approval', 'Duyệt phạm vi'), detail: t('Another administrator reviews the request', 'Quản trị viên khác duyệt yêu cầu') },
    { icon: Terminal, title: t('Runner and isolated lab', 'Runner và lab cô lập'), detail: t('pytest or Newman, inside the approved scope', 'pytest hoặc Newman trong phạm vi đã duyệt') },
    { icon: 'PostgresSQL', title: t('Reports and comparison', 'Báo cáo và so sánh'), detail: t('Save outcomes, then compare versions', 'Lưu kết quả và so sánh giữa các phiên bản') },
  ] };
  return <section className="A75H6G_container n52-anchor n52-architecture" id="process" tabIndex={-1}>
    <div className="A75H6G_bg" aria-hidden="true" />
    <div className="A75H6G_content">
      <SectionHeading title={t('How N5.2 fits together', 'Kiến trúc kiểm tra N5.2')}
        description={t('From API descriptions and mobile traffic to reviewed test evidence.', 'Từ tài liệu API và lưu lượng ứng dụng đến bằng chứng kiểm tra được duyệt.')} />
      <details className="n52-architecture-note">
        <summary><Sparkles size={18} aria-hidden="true" />{t('Where does AI help?', 'AI hỗ trợ ở đâu?')}</summary>
        <p>{t('AI suggests checks and explains findings. People decide what to accept; the runner determines the result from the observed response.', 'AI gợi ý ca kiểm thử và giải thích phát hiện. Người dùng quyết định ca được nhận; runner kết luận từ phản hồi quan sát được.')}</p>
      </details>
    </div>
    <div className="A75H6G_desktopImages A75H6G_desktopOnly">
      <Diagram {...inputs} />
      <div className="A75H6G_afterSuperTokens A75H6G_animatedGradient"><Diagram {...workflow} /></div>
    </div>
    <div className="A75H6G_nonDesktopContainer">
      <div className="A75H6G_buttons" role="group" aria-label={t('Architecture diagram', 'Sơ đồ kiến trúc')}>
        <button type="button" aria-pressed={view === 'inputs'} onClick={() => setView('inputs')}>{inputs.title}</button>
        <button type="button" aria-pressed={view === 'workflow'} onClick={() => setView('workflow')}>{workflow.title}</button>
      </div>
      <div className="A75H6G_imageContainer" aria-live="polite"><Diagram {...(view === 'inputs' ? inputs : workflow)} /></div>
    </div>
    <Cta href="#guides" onClick={jump('guides')}>{t('See the use case guides', 'Xem hướng dẫn theo tình huống')}</Cta>
  </section>;
}

const technologies: { title: string; icon: LucideIcon | TechIconName; href: string; color?: string }[] = [
  { title: 'React', icon: 'React', href: 'https://react.dev/' },
  { title: 'TypeScript', icon: 'TypeScript', href: 'https://www.typescriptlang.org/' },
  { title: 'PostgreSQL', icon: 'PostgresSQL', href: 'https://www.postgresql.org/' },
  { title: 'Docker', icon: 'Docker', href: 'https://docs.docker.com/' },
  { title: 'OpenAPI', icon: 'OpenAPI', href: 'https://www.openapis.org/' },
  { title: 'pytest', icon: 'pytest', href: 'https://docs.pytest.org/' },
  { title: 'Newman', icon: 'Postman', href: 'https://github.com/postmanlabs/newman' },
  { title: 'Kiwi TCMS', icon: ClipboardCheck, href: 'https://kiwitcms.org/', color: '#a6d968' },
  { title: 'Ollama', icon: Sparkles, href: 'https://ollama.com/', color: '#d6bdff' },
];

function TechnologyStrip() {
  const { t } = useLanguage();
  const [paused, setPaused] = useState(false);
  return <section className="vndyAW_container n52-anchor n52-tech" id="stack" tabIndex={-1} aria-labelledby="stack-title" data-paused={paused || undefined}>
    <h2 id="stack-title">{t('Technology used in N5.2', 'Công nghệ sử dụng trong N5.2')}</h2>
    <button type="button" className="n52-btn n52-tech-toggle" onClick={() => setPaused(value => !value)}>
      {paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />}
      {paused ? t('Resume scrolling', 'Tiếp tục chạy') : t('Pause scrolling', 'Tạm dừng')}
    </button>
    <div className="n52-tech-viewport">
      <div className="n52-tech-track">
        {[false, true].map(copy => <div key={Number(copy)} className="vndyAW_imagesContainer n52-tech-group" aria-hidden={copy || undefined}>
          {technologies.map(({ title, icon: Icon, href, color }) => <div className="vndyAW_imageContentContainer" key={title}>
            <a className="vndyAW_imageContainer" href={href} target="_blank" rel="noreferrer" aria-label={title}
              tabIndex={copy ? -1 : undefined} onMouseDown={copy ? event => event.preventDefault() : undefined}>
              {typeof Icon === 'string' ? <TechIcon name={Icon} size={29} /> : <Icon size={29} color={color} aria-hidden="true" />}
            </a>
            <span className="vndyAW_tooltip" aria-hidden="true">{title}</span>
          </div>)}
        </div>)}
      </div>
    </div>
  </section>;
}
