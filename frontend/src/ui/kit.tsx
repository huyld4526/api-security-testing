// Building blocks made from the class names of the mirrored stylesheets (public/theme).
import { useEffect, useId, useRef, type MouseEvent, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, CircleDashed, CircleHelp, X } from 'lucide-react';
import { ApiError, type ReportSummary, type Result, type Severity } from '../lib/api';
import { useLanguage } from '../lib/i18n';
import { reportLabel, type ReportHistory, type Resource } from '../lib/resource';

export function PageHero({ title, description, above, children }: { title: ReactNode; description?: ReactNode; above?: ReactNode; children?: ReactNode }) {
  return <section className="ueA1QG_hero n52-hero">
    {above}
    <h1>{title}</h1>
    {description && <p>{description}</p>}
    {children}
  </section>;
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="n52-section-title"><h2 className="TcDH6G_heading n52-h2">{children}</h2>{action}</div>;
}

// The framed call-to-action of the marketing site.
export function Cta({ href, onClick, primary, children }: { href: string; onClick?: (event: MouseEvent) => void; primary?: boolean; children: ReactNode }) {
  const active = primary ? 'OzpH2q_active' : '';
  return <a className={`OzpH2q_ctaContainer ${active}`} href={href} onClick={onClick}>
    <span className="OzpH2q_ctaFrame"><span className={`OzpH2q_ctaContentContainer ${active}`}>
      <span className={`OzpH2q_ctaContent OzpH2q_spaced ${active}`}><span>{children}</span></span>
    </span></span>
  </a>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="n52-empty">{children}</p>;
}

// Always an icon and a word, never colour alone.
export function ResultIcon({ result, size = 18 }: { result: Result; size?: number }) {
  const Icon = { PASS: CheckCircle2, FAIL: AlertTriangle, ERROR: CircleHelp, SKIPPED: CircleDashed }[result];
  return <Icon size={size} className={`n52-icon-${result.toLowerCase()}`} aria-hidden />;
}

export function Badge({ tone = '', children }: { tone?: string; children: ReactNode }) {
  return <span className={`_8pRcMa_sticker n52-badge ${tone}`}>{children}</span>;
}

export function ResultBadge({ result }: { result: Result }) {
  const { t } = useLanguage();
  const label = {
    PASS: t('Good', 'Đạt'), FAIL: t('Needs fixing', 'Cần sửa'),
    ERROR: t('Unclear', 'Chưa rõ'), SKIPPED: t('Not checked', 'Chưa kiểm tra'),
  }[result];
  return <Badge tone={`n52-${result.toLowerCase()}`}><ResultIcon result={result} size={14} />{label}</Badge>;
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const { t } = useLanguage();
  const label = {
    CRITICAL: t('Critical', 'Rất nghiêm trọng'), HIGH: t('Serious', 'Nghiêm trọng'),
    MEDIUM: t('Medium', 'Trung bình'), LOW: t('Minor', 'Nhẹ'),
  }[severity];
  return <Badge tone={`n52-${severity.toLowerCase()}`}>{label}</Badge>;
}

export function RequestError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useLanguage();
  const status = error instanceof ApiError ? error.status : 0;
  const message = !status ? t('We cannot reach the server. Check your connection and try again.', 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.')
    : status === 403 ? t('Your account is not allowed to do this.', 'Tài khoản của bạn chưa được phép làm việc này.')
    : status === 404 ? t('We could not find this. It may have been removed.', 'Không tìm thấy nội dung này. Có thể nó đã bị xóa.')
    : status >= 500 ? t('Something went wrong on our side. Please try again.', 'Hệ thống đang gặp trục trặc. Vui lòng thử lại.')
    : t('This could not be completed.', 'Chưa thực hiện được yêu cầu này.');
  return <div className="n52-notice n52-notice-error" role="alert">
    <span>{message}{error instanceof ApiError && error.detail && <small>{error.detail}</small>}</span>
    {onRetry && <button type="button" className="n52-btn" onClick={onRetry}>{t('Try again', 'Thử lại')}</button>}
  </div>;
}

export function ResourceView<T>({ state, reload, children }: { state: Resource<T>; reload: () => void; children: (data: T) => ReactNode }) {
  const { t } = useLanguage();
  if (state.status === 'error') return <RequestError error={state.error} onRetry={reload} />;
  if (state.status === 'loading') return <div role="status" className="n52-loading"><span className="priUiq_skeleton" /><span className="priUiq_skeleton" /><span className="priUiq_skeleton" /><span className="n52-sr">{t('Loading…', 'Đang tải…')}</span></div>;
  return children(state.data);
}

export function Field({ label, children }: { label: ReactNode; children: ReactNode }) {
  return <label className="n52-field"><span>{label}</span>{children}</label>;
}

export function Table({ head, children }: { head: string[]; children: ReactNode }) {
  return <div className="n52-table-wrap"><table className="_8pRcMa_table n52-table">
    <thead><tr className="_8pRcMa_section">{head.map(title => <th key={title} scope="col"><span className="_8pRcMa_section-text">{title}</span></th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>;
}

export function Tabs<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { id: T; label: ReactNode }[]; onChange: (id: T) => void }) {
  return <div className="E1Qapa_core__toggler__wrapper n52-tabs" role="group" aria-label={label}>
    {options.map(option => <button key={option.id} type="button" aria-pressed={value === option.id} className={value === option.id ? 'E1Qapa_active' : ''} onClick={() => onChange(option.id)}>{option.label}</button>)}
  </div>;
}

export function Modal({ title, above, onClose, children }: { title: string; above?: ReactNode; onClose: () => void; children: ReactNode }) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { dialog.current!.showModal(); }, []);
  return <dialog ref={dialog} className="n52-modal" aria-labelledby={titleId} onClose={onClose}
    onClick={event => { if (event.target === dialog.current) dialog.current.close(); }}>
    <div className="n52-glow n52-stack">
      <div className="n52-modal-top"><div className="n52-actions">{above}</div>
        <button type="button" className="n52-close" aria-label={t('Close', 'Đóng')} onClick={() => dialog.current!.close()}><X size={20} aria-hidden /></button></div>
      <h2 id={titleId}>{title}</h2>
      {children}
    </div>
  </dialog>;
}

export function ReportPicker({ label, reports, selectedId, onSelect }: { label: string; reports: ReportSummary[]; selectedId: string; onSelect: (id: string) => void }) {
  const language = useLanguage();
  return <Field label={label}>
    <select value={selectedId} onChange={event => onSelect(event.target.value)} disabled={!reports.length}>
      {!selectedId && <option value="">{language.t('Choose a result', 'Chọn một lần kiểm tra')}</option>}
      {reports.map(report => <option key={report.id} value={report.id}>{reportLabel(report, language)}</option>)}
    </select>
  </Field>;
}

export function SelectedReport({ state, reload, selectedId, onSelect, children }: ReportHistory & { selectedId: string; onSelect: (id: string) => void; children: (report: ReportSummary) => ReactNode }) {
  const { t } = useLanguage();
  return <ResourceView state={state} reload={reload}>{reports => {
    if (!reports.length) return <section className="n52-card"><EmptyState>{t('No results yet. Run a check to get started.', 'Chưa có kết quả nào. Hãy chạy một lần kiểm tra để bắt đầu.')}</EmptyState></section>;
    const selected = reports.find(report => report.id === selectedId);
    return <>
      <ReportPicker label={t('Check', 'Lần kiểm tra')} reports={reports} selectedId={selected?.id ?? ''} onSelect={onSelect} />
      {selected && children(selected)}
    </>;
  }}</ResourceView>;
}
