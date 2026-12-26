import { useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, CircleDashed, CircleHelp } from 'lucide-react';
import { ApiError, type ReportSummary, type Result, type Severity } from '../lib/api';
import { useLanguage, type Language, type LanguageContextValue } from '../lib/i18n';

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
  en: new Intl.DateTimeFormat('en', { dateStyle: 'medium', timeStyle: 'short' }),
  vi: new Intl.DateTimeFormat('vi', { dateStyle: 'short', timeStyle: 'short' }),
};

export const formatDate = (value: string, lang: Language) => formatters[lang].format(new Date(value));

export const reportDate = (report: ReportSummary, lang: Language) => formatDate(report.finished_at ?? report.created_at, lang);

export function reportLabel(report: ReportSummary, { lang, t }: LanguageContextValue) {
  const outcome = report.failed ? t(`${report.failed} to fix`, `${report.failed} cần sửa`) : t(`${report.passed}/${report.total} passed`, `đạt ${report.passed}/${report.total}`);
  return `${report.target_name} ${report.version_label} · ${reportDate(report, lang)} · ${outcome}${report.source === 'seed' ? ` · ${t('sample', 'dữ liệu mẫu')}` : ''}`;
}

export function PageHeading({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <header className="page-heading">
    <div><h1>{title}</h1><p>{description}</p></div>
    {action}
  </header>;
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

// Always an icon and a word, never colour alone.
export function ResultIcon({ result, size = 18 }: { result: Result; size?: number }) {
  const Icon = { PASS: CheckCircle2, FAIL: AlertTriangle, ERROR: CircleHelp, SKIPPED: CircleDashed }[result];
  return <Icon size={size} className={`icon-${result.toLowerCase()}`} aria-hidden />;
}

export function ResultBadge({ result }: { result: Result }) {
  const { t } = useLanguage();
  const label = {
    PASS: t('Good', 'Đạt'), FAIL: t('Needs fixing', 'Cần sửa'),
    ERROR: t('Unclear', 'Chưa rõ'), SKIPPED: t('Not checked', 'Chưa kiểm tra'),
  }[result];
  return <span className={`badge result-${result.toLowerCase()}`}><ResultIcon result={result} size={14} />{label}</span>;
}

export function SeverityBadge({ severity }: { severity: Severity }) {
  const { t } = useLanguage();
  const label = {
    CRITICAL: t('Critical', 'Rất nghiêm trọng'), HIGH: t('Serious', 'Nghiêm trọng'),
    MEDIUM: t('Medium', 'Trung bình'), LOW: t('Minor', 'Nhẹ'),
  }[severity];
  return <span className={`badge severity-${severity.toLowerCase()}`}>{label}</span>;
}

export function RequestError({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useLanguage();
  const status = error instanceof ApiError ? error.status : 0;
  const message = !status ? t('We cannot reach the server. Check your connection and try again.', 'Không kết nối được máy chủ. Hãy kiểm tra mạng rồi thử lại.')
    : status === 403 ? t('Your account is not allowed to do this.', 'Tài khoản của bạn chưa được phép làm việc này.')
    : status === 404 ? t('We could not find this. It may have been removed.', 'Không tìm thấy nội dung này. Có thể nó đã bị xóa.')
    : status >= 500 ? t('Something went wrong on our side. Please try again.', 'Hệ thống đang gặp trục trặc. Vui lòng thử lại.')
    : t('This could not be completed.', 'Chưa thực hiện được yêu cầu này.');
  return <div className="notice notice-error" role="alert">
    <span>{message}{error instanceof ApiError && error.detail && <small>{error.detail}</small>}</span>
    {onRetry && <button type="button" className="button" onClick={onRetry}>{t('Try again', 'Thử lại')}</button>}
  </div>;
}

export function ResourceView<T>({ state, reload, children }: { state: Resource<T>; reload: () => void; children: (data: T) => ReactNode }) {
  const { t } = useLanguage();
  if (state.status === 'error') return <RequestError error={state.error} onRetry={reload} />;
  if (state.status === 'loading') return <div role="status" className="skeleton"><span className="sr-only">{t('Loading…', 'Đang tải…')}</span></div>;
  return children(state.data);
}

export function ReportPicker({ label, reports, selectedId, onSelect, disabled }: {
  label: string;
  reports: ReportSummary[];
  selectedId: string;
  onSelect: (id: string) => void;
  disabled?: boolean;
}) {
  const language = useLanguage();
  return <label className="field">
    <span className="label">{label}</span>
    <select value={selectedId} onChange={event => onSelect(event.target.value)} disabled={disabled || !reports.length}>
      {!selectedId && <option value="">{language.t('Choose a result', 'Chọn một lần kiểm tra')}</option>}
      {reports.map(report => <option key={report.id} value={report.id}>{reportLabel(report, language)}</option>)}
    </select>
  </label>;
}

export function SelectedReport({ state, reload, selectedId, onSelect, children }: ReportSelection & { children: (report: ReportSummary) => ReactNode }) {
  const { t } = useLanguage();
  return <ResourceView state={state} reload={reload}>{reports => {
    if (!reports.length) return <section className="card"><EmptyState>{t('No results yet. Run a check to get started.', 'Chưa có kết quả nào. Hãy chạy một lần kiểm tra để bắt đầu.')}</EmptyState></section>;
    const selected = reports.find(report => report.id === selectedId);
    return <>
      <div className="picker"><ReportPicker label={t('Check', 'Lần kiểm tra')} reports={reports} selectedId={selected?.id ?? ''} onSelect={onSelect} /></div>
      {selected && children(selected)}
    </>;
  }}</ResourceView>;
}
