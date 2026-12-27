import { useEffect, useState } from 'react';
import { fetchRuns, type ReportSummary, type TestRun } from './api';
import type { Language, LanguageContextValue } from './i18n';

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

export type ReportHistory = { state: Resource<ReportSummary[]>; reload: () => void };

export const isActive = (run: TestRun) => run.status === 'PENDING' || run.status === 'RUNNING';

// Refreshes by itself while something is queued or running.
export function useRuns(onFinished: () => void) {
  const { state, setState, reload } = useResource(fetchRuns);
  const active = state.status === 'ready' && state.data.runs.some(isActive);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      fetchRuns(controller.signal).then(data => {
        if (controller.signal.aborted) return;
        setState({ status: 'ready', data });
        if (!data.runs.some(isActive)) onFinished();
      }, () => { /* The next tick tries again; a lost session is handled by the app. */ });
    }, 2000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, [active, setState]);
  return { state, reload };
}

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
