import { useEffect, useState, type ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import { ApiError, type ReportSummary, type Result, type Severity } from '../lib/api';
import { useLanguage, type Language } from '../lib/i18n';
import '../styles/flows.css';
import '../styles/reports.css';

export type Resource<T> = { status: 'loading' } | { status: 'ready'; data: T } | { status: 'error'; error: unknown };

export function useResource<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [state, setState] = useState<Resource<T>>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      data => { if (!controller.signal.aborted) setState({ status: 'ready', data }); },
      error => { if (!controller.signal.aborted) setState({ status: 'error', error }); },
    );
    return () => controller.abort();
  }, [load, attempt]);

  function reload() {
    setState({ status: 'loading' });
    setAttempt(previous => previous + 1);
  }

  return { state, reload, setState };
}

export type ReportHistory = {
  state: Resource<ReportSummary[]>;
  reload: () => void;
};

export type ReportSelection = ReportHistory & {
  selectedId: string;
  onSelect: (id: string) => void;
};

const formatters = {
  en: new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'medium' }),
  vi: new Intl.DateTimeFormat('vi', { dateStyle: 'medium', timeStyle: 'medium' }),
};

export const formatDate = (value: string, lang: Language) => formatters[lang].format(new Date(value));

export const reportDate = (report: ReportSummary, lang: Language) => formatDate(report.finished_at ?? report.created_at, lang);

export function reportLabel(report: ReportSummary, lang: Language) {
  return `${report.target_name} · ${report.version_label} · ${reportDate(report, lang)} · ${report.id.slice(0, 8)}`;
}

export function PageHeading({ section, title, description, action }: { section: string; title: string; description: string; action?: ReactNode }) {
  const { t } = useLanguage();
  return <header className="flow-heading">
    <div>
      <div className="flow-eyebrow">{t('REPORT WORKSPACE', 'KHÔNG GIAN BÁO CÁO')} <ChevronRight size={13} /> {section}</div>
      <h1>{title}</h1>
      <p>{description}</p>
    </div>
    {action}
  </header>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="flow-empty">{children}</p>;
}

export function ResultBadge({ result }: { result: Result }) {
  const { t } = useLanguage();
  const label = {
    PASS: t('PASS', 'ĐẠT'), FAIL: t('FAIL', 'KHÔNG ĐẠT'),
    ERROR: t('ERROR', 'LỖI'), SKIPPED: t('SKIPPED', 'BỎ QUA'),
  }[result];
  return <span className={`flow-result result-${result.toLowerCase()}`}>{label}</span>;
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const { t } = useLanguage();
  const label = {
    CRITICAL: t('Critical', 'Nghiêm trọng'), HIGH: t('High', 'Cao'),
    MEDIUM: t('Medium', 'Trung bình'), LOW: t('Low', 'Thấp'),
  }[severity];
  return <span className={`flow-severity severity-${severity.toLowerCase()}`}>{label}</span>;
}

export function SourceBadge({ source }: Pick<ReportSummary, 'source'>) {
  const { t } = useLanguage();
  return <span className="flow-tag">{{ seed: t('Seed data', 'Dữ liệu khởi tạo'), imported: t('Imported', 'Đã nhập'), executed: t('Portal run', 'Portal chạy') }[source]}</span>;
}

export function RequestError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useLanguage();
  const message = error instanceof ApiError
    ? `${t('API request failed', 'Yêu cầu API thất bại')} (HTTP ${error.status}).${error.detail ? ` ${error.detail}` : ''}`
    : t('Could not reach the report API or read its response.', 'Không thể kết nối API báo cáo hoặc đọc phản hồi.');
  return <div className="report-message" role="alert">
    <span>{message}</span>
    {onRetry && <button type="button" className="report-button" onClick={onRetry}>{t('Retry', 'Thử lại')}</button>}
  </div>;
}

export function ResourceView<T>({ state, reload, children }: { state: Resource<T>; reload: () => void; children: (data: T) => ReactNode }) {
  const { t } = useLanguage();
  if (state.status === 'error') return <RequestError error={state.error} onRetry={reload} />;
  if (state.status === 'loading') return <p role="status" className="report-message">{t('Loading saved data…', 'Đang tải dữ liệu đã lưu…')}</p>;
  return children(state.data);
}

export function ReportPicker({ label, reports, selectedId, onSelect, disabled }: {
  label: string;
  reports: ReportSummary[];
  selectedId: string;
  onSelect: (id: string) => void;
  disabled?: boolean;
}) {
  const { lang, t } = useLanguage();
  return <label className="report-field">
    <span className="flow-label">{label}</span>
    <select value={selectedId} onChange={event => onSelect(event.target.value)} disabled={disabled || !reports.length}>
      {!selectedId && <option value="">{t('Choose a saved report', 'Chọn báo cáo đã lưu')}</option>}
      {reports.map(report => <option key={report.id} value={report.id}>{reportLabel(report, lang)}</option>)}
    </select>
  </label>;
}

export function SelectedReport({ state, reload, selectedId, onSelect, children }: ReportSelection & { children: (report: ReportSummary) => ReactNode }) {
  const { t } = useLanguage();
  return <ResourceView state={state} reload={reload}>{reports => {
    if (!reports.length) return <EmptyState>{t('No saved reports. Run the tests or import a completed report to get started.', 'Chưa có báo cáo đã lưu. Hãy chạy kiểm thử hoặc nhập một báo cáo đã hoàn tất để bắt đầu.')}</EmptyState>;
    const selected = reports.find(report => report.id === selectedId);
    return <>
      <section className="flow-card report-section">
        <ReportPicker label={t('Saved report', 'Báo cáo đã lưu')} reports={reports} selectedId={selected?.id ?? ''} onSelect={onSelect} />
      </section>
      {selected && children(selected)}
    </>;
  }}</ResourceView>;
}
