import { useEffect, useState } from 'react';
import { ArrowRight, ChevronDown, CirclePlay, ClipboardCheck, FileCheck2, Layers, ScanLine, Sparkles } from 'lucide-react';
import { Brand, LanguageSwitch } from '../components/Brand';
import { ResultBadge, ResultIcon } from '../components/ReportUI';
import type { User } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { plain } from '../lib/plain';
import { Login } from './Login';
import '../styles/welcome.css';

// Section navigation must not replace a shared report's hash before sign-in.
function jump(id: string) {
  const section = document.getElementById(id)!;
  section.focus({ preventScroll: true });
  section.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}

export function Welcome({ onSignedIn }: { onSignedIn: (user: User) => void }) {
  const { t } = useLanguage();
  const [login, setLogin] = useState(() => location.hash.startsWith('#/'));
  const preview = t('Sample report', 'Báo cáo mẫu');
  const how = t('How it works', 'Cách hoạt động');
  const faq = t('FAQ', 'Hỏi đáp');
  useEffect(() => {
    document.title = t('API security testing', 'Kiểm tra bảo mật API') + ' · N5.2 Security';
  }, [t]);
  const steps = [
    { icon: Layers, title: t('Choose an app', 'Chọn ứng dụng'), text: t('Pick a version and the checks you want. AI can suggest checks from your API description.', 'Chọn phiên bản và nội dung cần kiểm tra. AI có thể gợi ý dựa trên tài liệu API của bạn.') },
    { icon: ClipboardCheck, title: t('Agree on the scope', 'Duyệt phạm vi'), text: t('A separate administrator approves which APIs to check, when, and how many requests are allowed.', 'Một quản trị viên khác duyệt danh sách API, thời gian và số yêu cầu được phép gửi.') },
    { icon: FileCheck2, title: t('Review results', 'Xem kết quả'), text: t('Start with the most serious issue. After a fix, compare reports to see what changed.', 'Xem vấn đề nghiêm trọng nhất trước. Sau khi sửa, so sánh hai báo cáo để biết điều gì đã thay đổi.') },
  ];
  const questions = [
    [t('How do I get an account?', 'Làm sao để có tài khoản?'), t('Ask your team administrator to create an account and assign access for your role.', 'Liên hệ quản trị viên của nhóm để tạo tài khoản và cấp quyền phù hợp với công việc của bạn.')],
    [t('Can I check any website?', 'Tôi có thể kiểm tra trang web bất kỳ không?'), t('No. Automated checks only run on configured apps within an approved scope. You can also import existing reports.', 'Không. Hệ thống chỉ chạy kiểm tra tự động cho ứng dụng đã cấu hình, trong phạm vi được duyệt. Bạn cũng có thể nhập báo cáo có sẵn.')],
    [t('Does passing every check mean my app is safe?', 'Đạt tất cả kiểm tra nghĩa là ứng dụng đã an toàn?'), t('A pass only applies to the checks performed on that version. Other risks may remain.', 'Kết quả chỉ áp dụng cho những nội dung đã kiểm tra trên phiên bản đó. Các phần khác vẫn có thể có rủi ro.')],
  ];
  return <div className="welcome">
    <header className="site-header"><div className="site-bar">
      <Brand />
      <nav aria-label={t('Discover', 'Khám phá')}>
        <button onClick={() => jump('sample')}>{preview}</button>
        <button onClick={() => jump('process')}>{how}</button>
        <button onClick={() => jump('faq')}>{faq}</button>
      </nav>
      <LanguageSwitch />
      <button className="button enter" onClick={() => setLogin(true)}>{t('Sign in', 'Đăng nhập')}</button>
    </div></header>
    <main>
      <section className="intro">
        <span className="eyebrow"><Sparkles size={16} aria-hidden />{t('AI-assisted analysis', 'Phân tích với AI')}</span>
        <h1>{t('API security testing', 'Kiểm tra bảo mật API')}<br />{t('for your application', 'cho ứng dụng của bạn')}</h1>
        <p>{t('See which customer data is at risk, what to fix first and how to verify the fix.', 'Biết dữ liệu nào có nguy cơ bị lộ, nên sửa gì trước và cách kiểm tra lại sau khi sửa.')}</p>
        <div className="actions">
          <button className="button button-primary button-large" onClick={() => setLogin(true)}>{t('Get started', 'Bắt đầu ngay')}<ArrowRight size={19} aria-hidden /></button>
          <button className="button button-large" onClick={() => jump('sample')}><CirclePlay size={19} aria-hidden />{t('Explore sample report', 'Xem báo cáo mẫu')}</button>
        </div>
      </section>
      <SampleReport title={preview} />
      <section className="walkthrough" id="process" tabIndex={-1}>
        <h2>{how}</h2>
        <ol>{steps.map(({ icon: Icon, title, text }, i) => <li key={i}>
          <div><Icon size={24} aria-hidden /><span aria-hidden>0{i + 1}</span></div>
          <h3>{title}</h3><p>{text}</p>
        </li>)}</ol>
      </section>
      <section className="faq" id="faq" tabIndex={-1}>
        <h2>{faq}</h2>
        {questions.map(([question, answer], i) => <details key={i}><summary>{question}<ChevronDown size={18} aria-hidden /></summary><p>{answer}</p></details>)}
      </section>
    </main>
    {login && <Login onSignedIn={onSignedIn} onClose={() => setLogin(false)} />}
  </div>;
}

function SampleReport({ title }: { title: string }) {
  const { t } = useLanguage();
  const [after, setAfter] = useState(false);
  const [selected, setSelected] = useState(0);
  const examples = (['API1_BOLA', 'AUTHN', 'API3_BOPLA'] as const).map((category, index) => ({
    ...plain({ category, method: 'GET' }, t), passed: after || index !== 0,
  }));
  const item = examples[selected];
  return <section className="sample" id="sample" tabIndex={-1} aria-labelledby="sample-title">
    <div className="sample-head">
      <h2 id="sample-title"><ScanLine size={21} aria-hidden />{title}</h2>
      <div className="tabs" role="group" aria-label={t('Sample version', 'Phiên bản mẫu')}>
        <button aria-pressed={!after} onClick={() => setAfter(false)}>{t('Before', 'Trước khi sửa')}</button>
        <button aria-pressed={after} onClick={() => setAfter(true)}>{t('After', 'Sau khi sửa')}</button>
      </div>
    </div>
    <div className="sample-body">
      <div className="sample-topics">
        {examples.map(({ topic, passed }, i) => <button key={i} aria-pressed={selected === i} onClick={() => setSelected(i)}>
          <ResultIcon result={passed ? 'PASS' : 'FAIL'} /><span>{topic}</span><ArrowRight size={16} aria-hidden />
        </button>)}
      </div>
      <div className="sample-detail" aria-live="polite" aria-atomic="true">
        <ResultBadge result={item.passed ? 'PASS' : 'FAIL'} />
        <h3>{item.passed ? item.good : item.bad}</h3>
        <p><strong>{item.passed ? t('Keep it protected: ', 'Cách duy trì: ') : t('How to fix: ', 'Cách sửa: ')}</strong>{item.fix}</p>
      </div>
    </div>
  </section>;
}
