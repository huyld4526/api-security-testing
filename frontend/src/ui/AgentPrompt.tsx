import { useCallback, useMemo, useRef, useState } from 'react';
import { ClipboardCheck, Copy, EyeOff } from 'lucide-react';
import { buildAgentPrompt, goalsFor, type PromptGoal } from '../../../shared/agentPrompt.ts';
import { fetchSpec, type Finding, type Report } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { plain } from '../lib/plain';
import { useResource } from '../lib/resource';
import { Field, Tabs } from './kit';

// Copy button, masking switch and preview of a finished prompt. What is previewed is exactly what is copied.
export function PromptOutput({ prompt, mask, onMask, disabled }: {
  prompt: { text: string; hidden: number };
  mask: boolean;
  onMask: (mask: boolean) => void;
  disabled?: boolean;
}) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState<{ text: string; ok: boolean } | null>(null);
  const details = useRef<HTMLDetailsElement>(null);
  const preview = useRef<HTMLTextAreaElement>(null);
  const current = copied?.text === prompt.text ? copied : null;

  async function copy() {
    const { text } = prompt;
    try {
      await navigator.clipboard.writeText(text);
      setCopied({ text, ok: true });
    } catch {
      // Not available outside a secure context, or refused by the browser.
      details.current!.open = true;
      preview.current!.focus();
      preview.current!.select();
      setCopied({ text, ok: false });
    }
  }

  return <>
    <label className="n52-prompt-mask"><input type="checkbox" checked={mask} onChange={event => onMask(event.target.checked)} />
      <EyeOff size={16} aria-hidden /><span>{t('Hide tokens and sensitive data', 'Che token/dữ liệu nhạy cảm')}</span></label>
    {!mask && <p className="n52-notice n52-notice-error" role="alert">{t('Masking is off. Tokens, keys and passwords will be copied exactly as pasted.', 'Đang tắt che dữ liệu. Token, khóa và mật khẩu sẽ được copy nguyên văn.')}</p>}
    <div className="n52-actions">
      <button type="button" className="n52-btn n52-btn-primary" disabled={disabled} onClick={() => void copy()}>
        {current?.ok ? <ClipboardCheck size={16} aria-hidden /> : <Copy size={16} aria-hidden />}{t('Copy prompt for AI agent', 'Copy Prompt cho AI Agent')}</button>
      <span className="n52-note" role="status">{current?.ok ? t('Copied. Paste it into your IDE agent.', 'Đã copy. Dán vào IDE Agent của bạn.')
        : current ? t('The browser blocked copying. The prompt is selected: press Ctrl+C.', 'Trình duyệt chặn copy. Prompt đã được chọn sẵn, hãy nhấn Ctrl+C.')
        : mask && prompt.hidden ? t(`${prompt.hidden} sensitive value(s) hidden`, `Đã che ${prompt.hidden} giá trị nhạy cảm`) : ''}</span>
    </div>
    <details ref={details} className="n52-details"><summary>{t('Preview prompt', 'Xem trước prompt')}</summary>
      <textarea ref={preview} className="n52-prompt-preview" readOnly rows={14} spellCheck={false} value={prompt.text} aria-label={t('Prompt preview', 'Nội dung prompt')} />
    </details>
  </>;
}

const template = (path: string) => path.replace(/\{[^}]+\}/g, '{}');

export function AgentPrompt({ finding, report }: { finding: Finding; report: Report }) {
  const { t } = useLanguage();
  const goals = goalsFor(finding);
  const [goal, setGoal] = useState<PromptGoal>(goals[0]);
  const [mask, setMask] = useState(true);
  const [request, setRequest] = useState('');
  const [response, setResponse] = useState('');
  const [role, setRole] = useState<string | null>(null);
  const load = useCallback((signal: AbortSignal) => fetchSpec(report.target_version_id, signal), [report.target_version_id]);
  const { state: spec } = useResource(load);
  const operation = spec.status === 'ready'
    ? spec.data.operations.find(item => item.method === finding.method && template(item.path) === template(finding.endpoint)) ?? null : null;

  const recorded = [...new Set(finding.evidence.map(({ actor }) => ({
    USER_A: t('USER_A (test user A)', 'USER_A (người dùng thử A)'), USER_B: t('USER_B (test user B)', 'USER_B (người dùng thử B)'),
    SYSTEM: t('SYSTEM (no user recorded)', 'SYSTEM (không gắn với người dùng nào)') }[actor] ?? actor)))].join(', ');
  const authRole = role ?? recorded;
  const prompt = useMemo(() => buildAgentPrompt({
    target: report.target_name, version: report.version_label, sample: report.source === 'seed',
    method: finding.method, endpoint: finding.endpoint, authRole,
    suspicion: plain(finding, t).bad, category: finding.category, severity: finding.severity, result: finding.result,
    rule: finding.rule_id, expected: finding.expected_result, actual: finding.actual_result, remediation: finding.remediation,
    evidence: finding.evidence.map(item => [item.request, item.response].filter(Boolean).join(' · ')),
    operation, request, response,
  }, goal, t, mask), [report, finding, authRole, operation, request, response, goal, mask, t]);

  const labels: Record<PromptGoal, string> = {
    authz: t('Check access (BOLA/IDOR)', 'Kiểm tra phân quyền (BOLA/IDOR)'),
    triage: t('Filter false positive', 'Lọc false-positive'),
    fix: t('Test case and patch', 'Test case và bản vá'),
  };
  return <section className="n52-card n52-stack">
    <h3><Copy size={18} aria-hidden /> {t('Take it to your IDE agent', 'Chuyển sang IDE Agent')}</h3>
    <p className="n52-note">{t('Packs this finding into a Markdown prompt for Cursor, Windsurf, Claude Code and similar tools.', 'Đóng gói phát hiện này thành prompt Markdown cho Cursor, Windsurf, Claude Code và các công cụ tương tự.')}</p>
    <Tabs label={t('Goal of the prompt', 'Mục đích của prompt')} value={goal} onChange={setGoal} options={goals.map(id => ({ id, label: labels[id] }))} />
    <details className="n52-details"><summary>{t('Add role, request and response', 'Bổ sung vai trò, request, response')}</summary>
      <div className="n52-stack">
        <p className="n52-note">{t('The Portal stores outcome codes, not raw traffic. Paste what you captured in the lab; it stays in this browser tab and is not saved.', 'Portal chỉ lưu mã kết quả, không lưu nội dung gốc. Dán phần bạn ghi được trong lab; nội dung chỉ nằm trong tab này và không được lưu lại.')}</p>
        <Field label="authRole"><input value={authRole} maxLength={200} onChange={event => setRole(event.target.value)} /></Field>
        <Field label="Request"><textarea rows={5} spellCheck={false} value={request} onChange={event => setRequest(event.target.value)} placeholder={`${finding.method} ${finding.endpoint}`} /></Field>
        <Field label="Response"><textarea rows={5} spellCheck={false} value={response} onChange={event => setResponse(event.target.value)} placeholder="HTTP/1.1 200 OK" /></Field>
      </div>
    </details>
    <PromptOutput prompt={prompt} mask={mask} onMask={setMask} disabled={spec.status === 'loading'} />
    <p className="n52-note">{mask ? t('Masking follows known patterns. Check the preview before sending it to a cloud service.', 'Việc che dựa trên các mẫu đã biết. Hãy xem trước khi gửi tới dịch vụ cloud.') : ''}
      {spec.status === 'error' && ` ${t('The OpenAPI description could not be loaded, so it is not included.', 'Không tải được đặc tả OpenAPI nên prompt không có phần này.')}`}</p>
  </section>;
}
