import type { ApiOperation } from '../../../shared/openapi.ts';
import type { AccessInput, AccessPlan, NewApi } from '../../../shared/apiAccess.ts';
import type { NewUser, Role, ScopeRequest, UserChange } from '../../../shared/access.ts';
import type { categories, severities, results, ReportInput } from '../../../shared/report.ts';
export { methods, categories, severities, results, observations } from '../../../shared/report.ts';
export { hasRole, maxScopeDays, maxScopeRequests, maxScopeRoutes, roles, scopeRequestSchema, type Role } from '../../../shared/access.ts';

const API_BASE = '/api';

export type Severity = typeof severities[number];
export type Result = typeof results[number];

export type Target = {
  id: string;
  name: string;
  application_type: string;
  versions: { id: string; version_label: string; environment: string; base_url: string }[];
};

export type ReportSummary = {
  id: string;
  target_id: string;
  target_version_id: string;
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
  source: 'seed' | 'imported' | 'executed';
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
  explanation: { explanation: string; impact: string; steps: string[]; model: string; external: boolean } | null;
};

// The last known outcome of one check, across all runs of a version.
export type CheckStatus = Pick<Finding, 'method' | 'endpoint' | 'category' | 'severity' | 'result'> & { finding_id: string; run_id: string; checked_at: string };

export type Report = ReportSummary & { findings: Finding[] };

export type KiwiSnapshot = {
  configured: boolean;
  run_id: string | null;
  run_url: string | null;
  job_status: string | null;
  cases: { id: string; status: string; case_id: string }[];
};

export type User = { id: string; email: string; display_name: string; role: Role };
export type Account = User & { is_active: boolean; created_at: string };
export type AuditEntry = {
  id: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  actor: string | null;
  created_at: string;
};
export type Scope = Omit<ScopeRequest, 'routes'> & {
  id: string;
  target_id: string;
  target_name: string;
  version_label: string;
  environment: string;
  base_url: string;
  routes: { method: string; path: string }[];
  state: 'PENDING' | 'SCHEDULED' | 'ACTIVE' | 'OUTDATED' | 'EXPIRED' | 'REJECTED' | 'REVOKED';
  requested_by: string;
  requested_by_name: string;
  decided_by_name: string | null;
  revoked_by_name: string | null;
  decision_note: string | null;
};

export type TestRun = {
  id: string;
  suite: string;
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  error_message: string | null;
  created_at: string;
  requested_by: string | null;
  requested_by_name: string | null;
  target_name: string;
  version_label: string;
  purpose: string;
  total: number;
  passed: number;
  failed: number;
};

export type Spec = { source: { id: string; file_name: string; created_at: string } | null; operations: ApiOperation[] };

export type LlmProvider = { id: string; external: boolean; model: string; problem: string | null };
export type Proposal = {
  id: string;
  method: string;
  path: string;
  category: typeof categories[number];
  severity: Severity;
  title: string;
  reason: string;
  expected: string;
  status: 'PROPOSED' | 'ACCEPTED' | 'REJECTED';
  model: string;
  external: boolean;
  decided_by_name: string | null;
};
export type ProposalList = {
  batch: { id: string; model: string; status: 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED'; operations_total: number; operations_done: number; error_message: string | null } | null;
  proposals: Proposal[];
};

export type GeneratedPlan = {
  tests: { name: string; routes: { method: string; path: string }[]; accounts: string[]; requests: number; checks: unknown[] }[];
  skipped: { method: string; path: string; category: string; reason: string }[];
};

export type TrafficReport = {
  source: { id: string; file_name: string; created_at: string } | null;
  operations: { method: string; path: string; calls: number; statuses: number[]; documented: boolean }[];
  unused: { method: string; path: string }[];
  documented: boolean;
};

export class ApiError extends Error {
  constructor(readonly status: number, readonly detail: string | null) {
    super(detail ?? `HTTP ${status}`);
  }
}

// Fired when the server no longer accepts the session, so the app can ask to sign in again.
export const signedOutEvent = 'n52:signed-out';

export async function request<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, init);
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event(signedOutEvent));
    const body = await response.json().catch(() => null);
    throw new ApiError(response.status, typeof body?.error === 'string' ? body.error : null);
  }
  return response.json();
}

export const send = <T>(path: string, body: unknown, method = 'POST') => request<T>(path, {
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const signIn = (email: string, password: string) => send<User>('/auth/login', { email, password });
export const signOut = () => send<{ ok: true }>('/auth/logout', {});
export const fetchMe = (signal: AbortSignal) => request<User>('/auth/me', { signal });
export const changePassword = (current: string, password: string) => send<{ ok: true }>('/auth/password', { current, password });
export const fetchUsers = (signal: AbortSignal) => request<Account[]>('/users', { signal });
export const createUser = (user: NewUser) => send<Account>('/users', user);
export const changeUser = (id: string, change: UserChange) => send<Account>(`/users/${encodeURIComponent(id)}`, change, 'PATCH');
export const fetchAudit = (signal: AbortSignal) => request<AuditEntry[]>('/audit', { signal });
export const fetchScopes = (signal: AbortSignal) => request<Scope[]>('/scopes', { signal });
export const requestScope = (scope: ScopeRequest) => send<Scope>('/scopes', scope);
export const decideScope = (id: string, decision: 'approve' | 'reject' | 'revoke') =>
  send<Scope>(`/scopes/${encodeURIComponent(id)}/${decision}`, {});

export const fetchSpec = (versionId: string, signal?: AbortSignal) => request<Spec>(`/specs/${encodeURIComponent(versionId)}`, { signal });
export const importSpec = (target_version_id: string, file_name: string, document: unknown) => send<Spec>('/specs', { target_version_id, file_name, document });
export const fetchProviders = (signal: AbortSignal) => request<LlmProvider[]>('/proposals/providers', { signal });
export const fetchProposals = (versionId: string, signal: AbortSignal) => request<ProposalList>(`/proposals/${encodeURIComponent(versionId)}`, { signal });
export const requestProposals = (target_version_id: string, provider: string, language: 'vi' | 'en', confirm_external: boolean) =>
  send<ProposalList['batch']>('/proposals', { target_version_id, provider, language, confirm_external });
export const cancelProposals = (batchId: string) => send<{ ok: true }>(`/proposals/batches/${encodeURIComponent(batchId)}/cancel`, {});
export const decideProposal = (id: string, status: 'ACCEPTED' | 'REJECTED') => send<Proposal>(`/proposals/${encodeURIComponent(id)}`, { status }, 'PATCH');
export const fetchGeneratedPlan = (versionId: string, signal?: AbortSignal) => request<GeneratedPlan>(`/runs/generated/${encodeURIComponent(versionId)}`, { signal });
export const explainFinding = (run: string, finding: string, provider: string, language: 'vi' | 'en', confirm_external: boolean) =>
  send<Report>(`/scans/${encodeURIComponent(run)}/findings/${encodeURIComponent(finding)}/explain`, { provider, language, confirm_external });
export const exportUrl = (run: string, format: 'html' | 'sarif', lang: 'vi' | 'en') => `${API_BASE}/scans/${encodeURIComponent(run)}/export?format=${format}&lang=${lang}`;
export const fetchTraffic = (versionId: string, signal?: AbortSignal) => request<TrafficReport>(`/traffic/${encodeURIComponent(versionId)}`, { signal });
export const importTraffic = (target_version_id: string, file_name: string, document: unknown) => send<TrafficReport>('/traffic', { target_version_id, file_name, document });
export const fetchRuns = (signal: AbortSignal) => request<{ runner_online: boolean; runs: TestRun[] }>('/runs', { signal });
export const requestRun = (scope_id: string, suite: string) => send<TestRun>('/runs', { scope_id, suite });
export const cancelRun = (id: string) => send<TestRun>(`/runs/${encodeURIComponent(id)}/cancel`, {});

export const fetchTargets = (signal: AbortSignal) => request<Target[]>('/targets', { signal });
export const createTarget = (api: NewApi) => send<{ id: string }>('/targets', api);
export const changeAddress = (versionId: string, base_url: string) => send<{ id: string }>(`/targets/versions/${encodeURIComponent(versionId)}`, { base_url }, 'PATCH');
export const archiveTarget = (id: string) => send<{ ok: true }>(`/targets/${encodeURIComponent(id)}/archive`, {});
export const fetchAccess = (versionId: string, signal?: AbortSignal) => request<AccessPlan>(`/access/${encodeURIComponent(versionId)}`, { signal });
export const saveAccess = (versionId: string, input: AccessInput) => send<AccessPlan>(`/access/${encodeURIComponent(versionId)}`, input, 'PUT');
export const fetchReports = (signal: AbortSignal) => request<ReportSummary[]>('/scans', { signal });
export const fetchStatus = (versionId: string, signal: AbortSignal) => request<CheckStatus[]>(`/status/${encodeURIComponent(versionId)}`, { signal });
export const fetchReport = (id: string, signal: AbortSignal) => request<Report>(`/scans/${encodeURIComponent(id)}`, { signal });
export const createReport = (target_version_id: string, input: ReportInput) => send<Report>('/reports', { ...input, target_version_id });

export const fetchKiwi = (id: string, signal: AbortSignal) => request<KiwiSnapshot>(`/kiwi/${encodeURIComponent(id)}`, { signal });
export const fetchKiwiCaseMapping = (id: string, signal: AbortSignal) =>
  request<{ id: string; endpoint: string; method: string; summary: string }[]>(`/kiwi/${encodeURIComponent(id)}/case-mapping`, { signal });
export const createKiwiCases = (id: string) => send<{ created: number; added: number }>(`/kiwi/${encodeURIComponent(id)}/cases`, {});
export const updateKiwi = (id: string, action: 'push' | 'pull') => send<KiwiSnapshot>(`/kiwi/${encodeURIComponent(id)}/${action}`, {});
