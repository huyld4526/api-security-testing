import { useMemo, useState } from 'react';
import { ArrowRight, Braces, EyeOff, Wrench } from 'lucide-react';
import { buildAgentPrompt } from '../../../shared/agentPrompt.ts';
import { useLanguage } from '../lib/i18n';
import { plain } from '../lib/plain';
import { PromptOutput } from '../ui/AgentPrompt';
import { Cta } from '../ui/kit';
import { SectionHeading } from './LandingParts';
import './landing-agent-prompt.css';

// Made-up traffic: the token decodes to {"sub":"demo-user-a"} and has a fake signature.
const request = `GET /api/users/2 HTTP/1.1
Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJkZW1vLXVzZXItYSJ9.ZGVtby1vbmx5`;
const response = `HTTP/1.1 200 OK

{"id":2,"email":"user-b@example.com","phone":"0900 000 000","password":"demo-only"}`;

export function LandingAgentPrompt() {
  const { t } = useLanguage();
  const [mask, setMask] = useState(true);
  // The same builder as in the portal, so this sample cannot promise something else.
  const prompt = useMemo(() => {
    const finding = { category: 'API1_BOLA', method: 'GET' } as const;
    const words = plain(finding, t);
    return buildAgentPrompt({
      ...finding, target: 'Mobile Backend', version: 'v1', sample: true, endpoint: '/api/users/{user_id}', authRole: t('USER_A (test user A)', 'USER_A (người dùng thử A)'),
      suspicion: words.bad, severity: 'HIGH', result: 'FAIL', rule: 'mob-bola-001', expected: 'DENIED', actual: 'ALLOWED', remediation: words.fix,
      evidence: ['HTTP 200 · ALLOWED'], operation: null, request, response,
    }, 'fix', t, mask);
  }, [t, mask]);
  const excerpt = prompt.text.split('\n');
  const shown = excerpt.slice(excerpt.indexOf('## Request'), excerpt.findIndex(row => /^## (?:Task|Nhiệm vụ)$/.test(row))).join('\n').trim();

  const points = [
    { icon: Braces, title: t('The full API context, packed', 'Đóng gói trọn vẹn ngữ cảnh API thực tế'),
      text: t('Method, endpoint, version, authRole and outcome come from the scan, plus the OpenAPI description if imported. Add the request and response you captured.', 'Method, endpoint, phiên bản, authRole và kết quả lấy từ lần quét, kèm đặc tả OpenAPI nếu đã nhập. Bổ sung request, response bạn đã ghi được.') },
    { icon: EyeOff, title: t('Tokens and PII anonymized', 'Tự động ẩn danh hóa Token/PII'),
      text: t('JWTs, Bearer tokens, API keys, passwords, emails and phone numbers are hidden in the browser before copying. On by default.', 'JWT, Bearer token, API key, mật khẩu, email và số điện thoại được che ngay trên trình duyệt trước khi copy. Mặc định bật.') },
    { icon: Wrench, title: t('From scan result to IDE agent', 'Từ kết quả quét sang thẳng IDE Agent'),
      text: t('Paste into Cursor, Windsurf or Claude Code to review access, filter false positives, or write the test and patch.', 'Dán vào Cursor, Windsurf hoặc Claude Code để kiểm tra phân quyền, lọc false-positive, sinh test case và vá lỗi nhanh.') },
  ];
  return <section className="n52-cap n52-anchor n52-bridge" id="agent-prompt" tabIndex={-1} aria-label="1-Click Agent Prompt Bridge">
    <SectionHeading title="1-Click Agent Prompt Bridge"
      description={t('One click turns a finding into a prompt your IDE agent can act on.', 'Một lần bấm biến phát hiện bảo mật thành prompt để IDE Agent bắt tay vào sửa.')} />
    <div className="n52-bridge-body">
      <ol className="n52-bridge-points">{points.map(({ icon: Icon, title, text }) => <li key={title}>
        <Icon size={24} aria-hidden="true" /><div><h3>{title}</h3><p>{text}</p></div>
      </li>)}</ol>
      <div className="n52-cap-window">
        <header className="n52-cap-window-bar"><span className="n52-cap-dots" aria-hidden="true"><i /><i /><i /></span><strong>agent-prompt.md</strong><span>{t('Illustrative data', 'Dữ liệu minh họa')}</span></header>
        <div className="n52-bridge-demo n52-stack">
          <pre aria-live="polite"><code>{shown}</code></pre>
          <PromptOutput prompt={prompt} mask={mask} onMask={setMask} />
        </div>
      </div>
    </div>
    <Cta href="#/results">{t('Use it on your results', 'Dùng với kết quả của bạn')}<ArrowRight size={16} aria-hidden="true" /></Cta>
  </section>;
}
