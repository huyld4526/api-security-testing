const API_BASE = '/api';

import type { categories, severities, results, ReportInput } from '../../../shared/report.ts';
export { methods, categories, severities, results, observations } from '../../../shared/report.ts';

export type Severity = typeof severities[number];
export type Result = typeof results[number];

export type Target = {
  id: string;
  name: string;
  application_type: string;
  versions: { id: string; version_label: string; environment: string }[];
};

export type ReportSummary = {
  id: string;
  target_id: string;
  target_name: string;
  application_type: string;
  version_label: string;
  created_at: string;
  source_run_id: string | null;
  started_at: string | null;
  finished_at: string | null;
  passed: number;
  failed: number;
  total: number;
  source: 'seed' | 'imported';
};

export type Finding = {
  id: string;
  rule_id: string | null;
  fingerprint: string;
  method: string;
  endpoint: string;
  category: typeof categories[number];
  severity: Severity;
  result: Result;
  title: string;
  description: string;
  expected_result: string;
  actual_result: string;
  remediation: string | null;
  evidence: { actor: string; request: string; response: string }[];
};

export type Report = ReportSummary & { findings: Finding[] };

export type KiwiSnapshot = {
  configured: boolean;
  run_id: string | null;
  run_url: string | null;
  job_status: string | null;
  cases: { id: string; status: string; case_id: string }[];
};

export class ApiError extends Error {
  constructor(readonly status: number, readonly detail: string | null) {
    super(detail ?? `HTTP ${status}`);
  }
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, typeof body?.error === 'string' ? body.error : null);
  }
  return response.json();
}

export async function fetchHealth(signal: AbortSignal): Promise<void> {
  const data = await request<{ ok: true }>('/health', { signal });
  if (data.ok !== true) throw new Error('Unexpected health response');
}

export const fetchTargets = (signal: AbortSignal) => request<Target[]>('/targets', { signal });
export const fetchReports = (signal: AbortSignal) => request<ReportSummary[]>('/scans', { signal });
export const fetchReport = (id: string, signal: AbortSignal) => request<Report>(`/scans/${encodeURIComponent(id)}`, { signal });
export const createReport = (target_version_id: string, input: ReportInput) => request<Report>('/reports', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ ...input, target_version_id }),
});

export const fetchKiwi = (id: string, signal: AbortSignal) => request<KiwiSnapshot>(`/kiwi/${encodeURIComponent(id)}`, { signal });
export const fetchKiwiCaseMapping = (id: string, signal: AbortSignal) =>
  request<{ id: string; endpoint: string; method: string; summary: string }[]>(`/kiwi/${encodeURIComponent(id)}/case-mapping`, { signal });
export const updateKiwi = (id: string, action: 'push' | 'pull') => request<KiwiSnapshot>(`/kiwi/${encodeURIComponent(id)}/${action}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: '{}',
});
