import { useRef, useState } from 'react';
import {
  ArrowRight, Braces, ChevronLeft, ChevronRight, ClipboardCheck, FileUp,
  GitCompare, ListTree, Monitor, ShieldCheck, Smartphone, Users, Workflow,
} from 'lucide-react';
import { useLanguage } from '../lib/i18n';
import { link } from '../lib/route';
import { projectLinks } from '../ui/Shell';
import { Cta } from '../ui/kit';
import { TechIcon } from '../ui/TechIcon';
import { jump, LandingLink, SectionHeading } from './LandingParts';
import './landing-stories.css';

function ProjectScenarios() {
  const { t } = useLanguage();
  const scenarios = [
    {
      id: 'scope', tone: 'green', icon: ShieldCheck, artwork: t('Authorized lab', 'Lab được phép'),
      title: t('Check access rules in an isolated lab', 'Kiểm tra quyền truy cập trong lab cô lập'),
      description: t('Select a registered API version and review the approved endpoints, time window and request limit before running checks.', 'Chọn phiên bản API đã đăng ký và xem lại endpoint, khung thời gian và giới hạn yêu cầu đã duyệt trước khi kiểm tra.'),
      to: 'process', action: t('See the approval workflow', 'Xem quy trình phê duyệt'),
    },
    {
      id: 'inventory', tone: 'blue', icon: Smartphone, artwork: t('Mobile API inventory', 'Danh mục API di động'),
      title: t('Find calls missing from the API inventory', 'Tìm lời gọi còn thiếu trong danh mục API'),
      description: t('Compare recorded traffic from a lab app with its OpenAPI specification to see which observed operations are not documented.', 'Đối chiếu lưu lượng ghi từ app trong lab với đặc tả OpenAPI để biết thao tác nào chưa được ghi trong tài liệu.'),
      to: 'import-guide', action: t('See how to import traffic', 'Xem cách nhập lưu lượng'),
    },
    {
      id: 'compare', tone: 'violet', icon: GitCompare, artwork: t('Before and after', 'Trước và sau'),
      title: t('Verify a fix against an earlier report', 'Đối chiếu bản sửa với báo cáo trước'),
      description: t('Read the original finding and compare it with a later report to see what was fixed and what still needs attention.', 'Xem phát hiện ban đầu và đối chiếu với báo cáo sau để biết vấn đề nào đã sửa và vấn đề nào vẫn cần xử lý.'),
      to: 'sample', action: t('Open the example comparison', 'Mở ví dụ so sánh'),
    },
  ];

  return <section id="stories" className="n52-anchor n52-project-stories" aria-labelledby="n52-stories-title" tabIndex={-1}>
    <h2 id="n52-stories-title" className="CZN3ua_header">{t('N5.2 in', 'N5.2 qua')} <span className="CZN3ua_next">{t('real lab', 'tình huống')}</span> <span className="CZN3ua_story">{t('scenarios', 'thực hành')}</span></h2>
    <div className="Qecjaa_caseStudyWrapper">
      <div className="Qecjaa_caseStudyContainer noScrollBar" role="region" aria-labelledby="n52-stories-title" tabIndex={0}>
        {scenarios.map(({ id, tone, icon: Icon, artwork, title, description, to, action }) => <article key={id} className={`Qecjaa_caseStudy n52-story-${tone}`}>
          <div className="Qecjaa_caseStudyLogo" aria-hidden="true">
            <div className="n52-story-art"><Icon strokeWidth={1.4} /><span>{artwork}</span></div>
          </div>
          <h3>{title}</h3>
          <p>{description}</p>
          <LandingLink to={to} className="Qecjaa_cta">{action} <ArrowRight size={15} aria-hidden="true" /></LandingLink>
        </article>)}
      </div>
    </div>
  </section>;
}

// The dots represent positions across the track, so every position works at every viewport width.
const teamPositions = [0, 0.25, 0.5, 0.75, 1];

function ProjectTeam() {
  const { t } = useLanguage();
  const track = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(0);
  const roles = [
    {
      id: 'analyst', icon: ListTree, width: 'F4AT9W_md', role: 'ANALYST', title: t('API inventory and checks', 'Danh mục API và kiểm tra'),
      text: t('Imports API specifications and recorded traffic, reviews coverage gaps and prepares requests for an authorized test scope.', 'Nhập đặc tả API và lưu lượng đã ghi, xem phần còn thiếu kiểm tra và chuẩn bị yêu cầu phạm vi kiểm thử.'),
    },
    {
      id: 'approval', icon: ClipboardCheck, width: 'F4AT9W_md', role: 'ADMIN', title: t('Independent scope approval', 'Phê duyệt phạm vi độc lập'),
      text: t('Reviews the target version, endpoints, test window and request limit. The requester cannot approve their own scope.', 'Duyệt phiên bản mục tiêu, endpoint, khung thời gian và giới hạn yêu cầu. Người đề nghị không thể tự duyệt phạm vi của mình.'),
    },
    {
      id: 'viewer', icon: Monitor, width: '', role: 'VIEWER', title: t('Results review', 'Đọc và đối chiếu kết quả'),
      text: t('Reads results and compares reports to track changes without permission to import evidence or start a run.', 'Đọc kết quả và so sánh báo cáo để theo dõi thay đổi, không có quyền nhập bằng chứng hoặc chạy kiểm thử.'),
    },
    {
      id: 'test-management', icon: Workflow, width: '', role: 'Kiwi TCMS', title: t('Test management integration', 'Tích hợp quản lý kiểm thử'),
      text: t('Links portal results to test management, where teams can track the recorded execution status.', 'Kết nối kết quả trên cổng với hệ thống quản lý kiểm thử để nhóm theo dõi trạng thái thực hiện đã ghi.'),
    },
    {
      id: 'accounts', icon: Users, width: 'F4AT9W_md', role: 'ADMIN', title: t('Accounts and activity', 'Tài khoản và nhật ký'),
      text: t('Manages accounts, assigns portal roles and reviews the activity log.', 'Quản lý tài khoản, phân quyền trên cổng và xem nhật ký hoạt động.'),
    },
  ];

  function scrollToPosition(index: number) {
    const list = track.current!;
    list.scrollTo({ left: (list.scrollWidth - list.clientWidth) * teamPositions[index] });
  }

  return <section id="team" className="F4AT9W_wrapper n52-anchor n52-project-team" aria-label={t('Project roles', 'Vai trò dự án')} tabIndex={-1}>
    <SectionHeading title={t('How the project team works', 'Nhóm dự án vận hành ra sao?')} />
    <div className="F4AT9W_mainContainer">
      <div ref={track} id="n52-team-track" className="F4AT9W_main noScrollBar" role="region" aria-label={t('Project responsibilities', 'Trách nhiệm trong dự án')}
        tabIndex={0} onScroll={event => {
          const list = event.currentTarget;
          const range = list.scrollWidth - list.clientWidth;
          if (range > 0) setPosition(Math.max(0, Math.min(teamPositions.length - 1, Math.round(list.scrollLeft / range * (teamPositions.length - 1)))));
        }}>
        {roles.map(({ id, icon: Icon, width, role, title, text }) => <article key={id} className={`F4AT9W_teamMember ${width}`}>
          <div className="F4AT9W_teamMemberHeading">
            <span className="F4AT9W_teamMemberAvatar" aria-hidden="true"><Icon size={24} /></span>
            <div className="F4AT9W_title"><h3 className="F4AT9W_teamMemberName">{title}</h3><span className="F4AT9W_teamMemberTitle">{role}</span></div>
          </div>
          <p className="F4AT9W_teamMemberQuote">{text}</p>
        </article>)}
      </div>
      <div className="F4AT9W_scrollers" role="group" aria-label={t('Project role slider controls', 'Điều khiển thanh vai trò')}>
        <button type="button" className="n52-team-arrow" aria-label={t('Scroll roles left', 'Cuộn vai trò sang trái')} aria-controls="n52-team-track" aria-disabled={position === 0}
          onClick={() => { if (position > 0) scrollToPosition(position - 1); }}><ChevronLeft size={16} aria-hidden="true" /></button>
        {teamPositions.map((offset, index) => <button type="button" key={offset} className={`n52-team-dot${index === position ? ' F4AT9W_activeScroll' : ''}`}
          aria-label={`${t('Slider position', 'Vị trí cuộn')} ${index + 1}/${teamPositions.length}`} aria-controls="n52-team-track"
          aria-current={index === position ? 'true' : undefined} onClick={() => scrollToPosition(index)} />)}
        <button type="button" className="n52-team-arrow" aria-label={t('Scroll roles right', 'Cuộn vai trò sang phải')} aria-controls="n52-team-track" aria-disabled={position === teamPositions.length - 1}
          onClick={() => { if (position < teamPositions.length - 1) scrollToPosition(position + 1); }}><ChevronRight size={16} aria-hidden="true" /></button>
      </div>
    </div>
    <div className="F4AT9W_companies">
      <h3>{t('Technologies and standards used in the project', 'Công nghệ và tiêu chuẩn của dự án')}</h3>
      <div className="F4AT9W_divider" />
      <div className="F4AT9W_logos">{['OWASP API Security', 'OpenAPI 3', 'HAR', 'Kiwi TCMS'].map(name => <span className="F4AT9W_companyLogo" key={name}>{name}</span>)}</div>
    </div>
  </section>;
}

function ImportGuide() {
  const { t } = useLanguage();
  const sources = [
    {
      id: 'evidence', icon: FileUp, to: 'import', title: t('Report evidence', 'Bằng chứng kiểm thử'),
      text: t('Choose a target version under Import results. Upload or paste JSON using the example format. Exclude credentials and raw evidence; importing does not start a run.', 'Chọn phiên bản mục tiêu trong mục Nhập kết quả. Tải lên hoặc dán JSON theo định dạng mẫu. Không gửi thông tin đăng nhập hoặc bằng chứng thô; thao tác nhập không chạy kiểm thử.'),
      action: t('Open Import results', 'Mở Nhập kết quả'),
    },
    {
      id: 'openapi', icon: 'OpenAPI' as const, to: 'catalog', title: t('OpenAPI 3 specification', 'Đặc tả OpenAPI 3'),
      text: t('Choose the matching version in API catalog and upload the specification as JSON, not YAML. Review which operations have no checks.', 'Chọn đúng phiên bản trong Danh mục API và tải đặc tả dạng JSON, không dùng YAML. Xem thao tác nào chưa có mục kiểm tra.'),
      action: t('Open API catalog', 'Mở Danh mục API'),
    },
    {
      id: 'har', icon: Smartphone, to: 'catalog', title: t('HAR or lab proxy export', 'Tệp HAR hoặc tệp xuất từ proxy lab'),
      text: t('Under Mobile app traffic, choose a HAR or lab proxy JSON export. Import the OpenAPI file for the same version to compare recorded calls with the documentation.', 'Trong mục Lưu lượng từ app di động, chọn tệp HAR hoặc JSON xuất từ proxy lab. Nhập OpenAPI của cùng phiên bản để đối chiếu lời gọi đã ghi với tài liệu.'),
      action: t('Open catalog for traffic import', 'Mở Danh mục để nhập lưu lượng'),
    },
  ];

  return <section id="import-guide" className="d3UWPq_wrapper n52-anchor n52-import-guide" aria-labelledby="n52-import-title" tabIndex={-1}>
    <div className="d3UWPq_headingContainer">
      <div className="d3UWPq_subHeading">{t('Already have', 'Đã có')} <span>{t('lab data?', 'dữ liệu lab?')}</span></div>
      <h2 id="n52-import-title" className="d3UWPq_heading">{t('Bring your evidence into N5.2', 'Nhập bằng chứng vào N5.2')}</h2>
      <p>{t('Sign in as an analyst or administrator to import materials for a registered target version.', 'Đăng nhập với quyền phân tích hoặc quản trị để nhập tài liệu cho một phiên bản mục tiêu đã đăng ký.')}</p>
    </div>
    <div className="d3UWPq_migrationsContainer">
      {sources.map(({ id, icon: Icon, to, title, text, action }) => <article key={id} className="d3UWPq_migrationContainer">
        <h3>{typeof Icon === 'string' ? <TechIcon name={Icon} size={22} /> : <Icon size={22} aria-hidden="true" />}<span>{title}</span></h3>
        <p>{text}</p>
        <a href={link('tools', to)}>{action} <ArrowRight size={15} aria-hidden="true" /></a>
      </article>)}
    </div>
    <Cta href="#faq" onClick={jump('faq')}>{t('Explore the walkthrough', 'Xem hướng dẫn từng bước')}</Cta>
  </section>;
}

function Walkthrough() {
  const { t } = useLanguage();
  const [step, setStep] = useState(0);
  const steps = [
    {
      id: 'version', icon: ListTree, title: t('Choose a lab version', 'Chọn phiên bản lab'),
      text: t('Start with a registered app version. Import its OpenAPI specification to review the operations and see where checks are missing.', 'Bắt đầu từ một phiên bản ứng dụng đã đăng ký. Nhập đặc tả OpenAPI để xem các thao tác và biết mục nào còn thiếu kiểm tra.'),
      to: 'import-guide', action: t('See the import guide', 'Xem hướng dẫn nhập'),
    },
    {
      id: 'approval', icon: ShieldCheck, title: t('Confirm the test scope', 'Xác nhận phạm vi kiểm tra'),
      text: t('Another administrator must approve the allowed endpoints, time window and request limit before an automated run can start.', 'Trước khi chạy tự động, một quản trị viên khác phải duyệt endpoint, khung thời gian và giới hạn yêu cầu.'),
      to: 'process', action: t('See the workflow', 'Xem quy trình'),
    },
    {
      id: 'review', icon: GitCompare, title: t('Review and compare results', 'Xem và đối chiếu kết quả'),
      text: t('Open the highest-priority finding first. Once a fix is tested, compare reports to see which checks changed.', 'Mở phát hiện có mức ưu tiên cao nhất trước. Sau khi kiểm tra bản sửa, so sánh báo cáo để biết mục kiểm tra nào đã thay đổi.'),
      to: 'sample', action: t('View the sample report', 'Xem báo cáo mẫu'),
    },
  ];
  const questions = [
    [t('How do I get an account?', 'Làm sao để có tài khoản?'), t('Ask your team administrator to create an account and assign access for your role.', 'Liên hệ quản trị viên của nhóm để tạo tài khoản và cấp quyền phù hợp với công việc của bạn.')],
    [t('Can I check any website?', 'Tôi có thể kiểm tra trang web bất kỳ không?'), t('No. Automated checks only run on configured apps within an approved scope. You can also import existing reports.', 'Không. Hệ thống chỉ chạy kiểm tra tự động cho ứng dụng đã cấu hình, trong phạm vi được duyệt. Bạn cũng có thể nhập báo cáo có sẵn.')],
    [t('Does passing every check mean my app is safe?', 'Đạt tất cả kiểm tra nghĩa là ứng dụng đã an toàn?'), t('A pass only applies to the checks performed on that version. Other risks may remain.', 'Kết quả chỉ áp dụng cho những nội dung đã kiểm tra trên phiên bản đó. Các phần khác vẫn có thể có rủi ro.')],
  ];
  const { icon: Icon, title, text, to, action } = steps[step];
  const lastStep = step === steps.length - 1;

  return <section id="faq" className="pxodpG_container n52-anchor n52-walkthrough" aria-label={t('Walkthrough and questions', 'Hướng dẫn và hỏi đáp')} tabIndex={-1}>
    <SectionHeading title={t('A walkthrough of N5.2 Security', 'Hướng dẫn sử dụng N5.2 Security')}
      description={t('Follow a lab review from API inventory to the final report.', 'Theo dõi một lần rà soát trong lab, từ danh mục API đến báo cáo cuối cùng.')} />
    <div className="pxodpG_spacer" />
    <div className="GfzDQW_iframe_container">
      <div>
        <div className="n52-walkthrough-frame">
          <div className="n52-walkthrough-header"><span><Monitor size={17} aria-hidden="true" /> {t('Interactive walkthrough', 'Hướng dẫn tương tác')}</span><span>N5.2</span></div>
          <div className="n52-walkthrough-stage" id="n52-walkthrough-stage" aria-live="polite" aria-atomic="true">
            <div className="n52-walkthrough-art" aria-hidden="true"><Icon strokeWidth={1.4} /></div>
            <div>
              <p className="n52-walkthrough-index">{t('Step', 'Bước')} {step + 1}/{steps.length}</p>
              <h3>{title}</h3>
              <p>{text}</p>
              <LandingLink to={to}>{action} <ArrowRight size={15} aria-hidden="true" /></LandingLink>
            </div>
          </div>
          <div className="n52-walkthrough-controls">
            <button type="button" className="n52-walkthrough-nav" aria-disabled={step === 0} aria-controls="n52-walkthrough-stage"
              onClick={() => { if (step > 0) setStep(step - 1); }}><ChevronLeft size={17} aria-hidden="true" />{t('Back', 'Quay lại')}</button>
            <div className="n52-walkthrough-steps" role="group" aria-label={t('Walkthrough steps', 'Các bước hướng dẫn')}>
              {steps.map((item, index) => <button type="button" key={item.id} aria-label={`${index + 1}. ${item.title}`}
                aria-current={index === step ? 'step' : undefined} aria-controls="n52-walkthrough-stage" onClick={() => setStep(index)} />)}
            </div>
            <button type="button" className="n52-walkthrough-nav" aria-controls="n52-walkthrough-stage"
              onClick={() => setStep(lastStep ? 0 : step + 1)}>{lastStep ? t('Restart', 'Bắt đầu lại') : t('Next', 'Tiếp theo')} <ChevronRight size={17} aria-hidden="true" /></button>
          </div>
        </div>
      </div>
    </div>
    <h3 className="pxodpG_contactUsHeading">{t('Still have questions?', 'Bạn còn thắc mắc?')}</h3>
    <div className="n52-walkthrough-faq">
      {questions.map(([question, answer]) => <details key={question} className="n52-card n52-faq"><summary>{question}</summary><p>{answer}</p></details>)}
    </div>
    <LandingLink to="join" className="pxodpG_seeMore">{t('Find project resources', 'Xem tài nguyên dự án')} <ArrowRight size={15} aria-hidden="true" /></LandingLink>
  </section>;
}

function Community() {
  const { t } = useLanguage();
  return <section id="join" className="_5X-IGa_wrapper n52-anchor n52-project-join" aria-label={t('N5.2 project links', 'Liên kết dự án N5.2')} tabIndex={-1}>
    <div className="_5X-IGa_container">
      <SectionHeading title={t('Explore the N5.2 project', 'Khám phá dự án N5.2')} />
      <p>{t('N5.2 Security is a lab project by UTH – VNPT NET, Group 15. Sign in with a team-issued account, or explore the source and project resources.', 'N5.2 Security là dự án lab của nhóm 15, UTH – VNPT NET. Đăng nhập bằng tài khoản do nhóm cấp hoặc khám phá mã nguồn và tài nguyên dự án.')}</p>
      <div className="_5X-IGa_btnContainer">
        <LandingLink to="sample">{t('See a sample report', 'Xem báo cáo mẫu')}</LandingLink>
        <a className="_5X-IGa_active" href={link('login')}>{t('Sign in to N5.2', 'Đăng nhập N5.2')}</a>
      </div>
      <div className="_5X-IGa_navItems">
        <LandingLink to="import-guide" className="_5X-IGa_navItem"><Braces size={18} aria-hidden="true" />{t('Import guide', 'Hướng dẫn nhập')}</LandingLink>
        {projectLinks(t).map(({ id, href, label }) => <a className="_5X-IGa_navItem" key={id} href={href}>
          {id === 'source' ? <TechIcon name="GitHub" size={18} /> : <ShieldCheck size={18} aria-hidden="true" />}{label}
        </a>)}
      </div>
    </div>
  </section>;
}

export function LandingStories() {
  return <>
    <ProjectScenarios />
    <ProjectTeam />
    <ImportGuide />
    <Walkthrough />
    <Community />
  </>;
}
