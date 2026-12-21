import { randomUUID } from "node:crypto";
import { z } from "zod";

import { maxRequests } from "../isolation/plan.js";
import type { AssertionResult, AssertionSummary, ExecutionResult, RequestResult } from "../types/execution.types.js";
import type { GatewayEvent } from "../types/gateway.types.js";
import {
  failureCodes, observationSchema, RunnerError, scenarioExecution, type NewmanScenarioResult,
  type NewmanExecution, type NewmanResult,
} from "../types/newman.types.js";
import { boundedJson, strictBoundedJson } from "../validators/input-limits.js";

export const newmanResultCodes = [
  ...failureCodes, "INVALID_RESULT", "MISSING_RESPONSE", "INPUT_REJECTED",
  "PREFLIGHT_BLOCKED", "UNKNOWN_RUNNER_ERROR", "UNSUPPORTED_FEATURE",
] as const;
export const newmanMethods = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
type ResultCode = typeof newmanResultCodes[number];
export type NormalizedNewmanResult = ExecutionResult<"NEWMAN", ResultCode>;

const count = z.number().int().nonnegative();
const time = z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER);
const failure = z.enum(failureCodes);
const assertionCounts = z.strictObject({ total: count, passed: count, failed: count, skipped: count });
const event = z.strictObject({
  requestIndex: count.nullable(),
  decision: z.enum(["ALLOWED", "BLOCKED", "REDIRECT_BLOCKED"]),
  backendStatusCode: observationSchema.shape.statusCode,
});
const execution = z.strictObject({
  name: z.string(),
  method: z.enum(newmanMethods),
  url: z.null(),
  statusCode: observationSchema.shape.statusCode,
  responseTime: time.nullable(),
  gateway: event.nullable(),
  status: z.enum(["NO_TESTS", "FAILED"]),
  failureCode: failure.nullable(),
  assertions: z.array(z.never()).max(0),
}) satisfies z.ZodType<NewmanExecution>;

const resultSchema = z.strictObject({
  status: z.enum(["PASSED", "FAILED"]),
  failureCode: failure.nullable(),
  requests: z.strictObject({ total: count, failed: count }),
  assertions: assertionCounts,
  duration: time,
  averageResponseTime: time.nullable(),
  gateway: z.strictObject({
    allowed: count, blocked: count, redirectBlocked: count,
    events: z.array(event).max(maxRequests),
  }),
  executions: z.array(execution).min(1).max(maxRequests),
}) satisfies z.ZodType<NewmanResult>;

// Chỉ nhận trạng thái tường minh và bộ đếm. Không nhận tên, mã script hoặc lỗi assertion.
// GĐ 5 chỉ sinh mảng rỗng. Có thể kiểm tra phép tổng hợp riêng bằng dữ liệu giả.
const assertionEvidence = boundedJson.pipe(z.strictObject({
  counts: assertionCounts,
  statuses: z.array(z.enum(["PASSED", "FAILED", "SKIPPED"])),
}));

export function normalizeNewmanAssertions(counts: unknown, statuses: unknown): {
  summary: AssertionSummary;
  items: AssertionResult[];
} | null {
  const parsed = assertionEvidence.safeParse({ counts, statuses });
  if (!parsed.success) return null;
  const { total, passed, failed, skipped } = parsed.data.counts;
  const items = parsed.data.statuses.map((status, index) => ({ index, status }));
  if (total !== items.length ||
      passed !== items.filter(a => a.status === "PASSED").length ||
      failed !== items.filter(a => a.status === "FAILED").length ||
      skipped !== items.filter(a => a.status === "SKIPPED").length) return null;

  const status = !total ? "NO_TESTS" : failed ? "FAILED" : skipped === total ? "SKIPPED"
    : skipped ? "PARTIAL" : "PASSED";
  return { summary: { status, total, passed, failed, skipped }, items };
}

function unavailable(code: ResultCode, executionId: string): NormalizedNewmanResult {
  const incomplete = code === "INVALID_RESULT" || code === "EVIDENCE_MISMATCH" ||
    code === "INCOMPLETE_NEWMAN_RESULTS";
  return {
    executionId, engine: "NEWMAN", status: incomplete ? "INCOMPLETE" : "FAILED",
    timing: { durationMs: null, averageResponseTimeMs: null },
    summary: { requests: null, assertions: null, scope: null },
    requests: [], errors: [{ requestIndex: null, code }],
  };
}

function fromError(error: Error): ResultCode {
  if (error instanceof RunnerError) {
    const code = failure.safeParse(error.code);
    return code.success ? code.data : "UNKNOWN_RUNNER_ERROR";
  }
  if (error.message === "PREFLIGHT_BLOCKED") return "PREFLIGHT_BLOCKED";
  if ([
    "INVALID_LOCAL_INPUT", "INPUT_VALIDATION_FAILED", "POSTMAN_SCRIPTS_DISABLED",
    "UNSUPPORTED_AUTH", "UNSUPPORTED_REQUEST_OPTIONS", "UNSUPPORTED_HEADERS", "INVALID_HEADER",
    "UNSUPPORTED_BODY", "PLAN_MISMATCH", "PROXY_NOT_SUPPORTED", "ISOLATED_SCOPE_REQUIRED",
    "INVALID_EXECUTION_PLAN",
  ].includes(error.message)) return "INPUT_REJECTED";
  return "UNKNOWN_RUNNER_ERROR";
}

// Đối chiếu theo giá trị để cả kết quả đã qua JSON vẫn kiểm tra được.
// Không suy ra quyết định từ mã 403 và không tự ghép lại một log sai thứ tự.
function sameDecision(local: GatewayEvent | null, logged: GatewayEvent | undefined, index: number) {
  return local?.requestIndex === index && logged?.requestIndex === index &&
    local.decision === logged.decision && local.backendStatusCode === logged.backendStatusCode;
}

export function matchesNewmanResponse(
  statusCode: number | null,
  responseTime: number | null,
  failureCode: ResultCode | null,
  gateway: Omit<GatewayEvent, "requestIndex">,
): boolean {
  if (statusCode === null) {
    return responseTime === null && gateway.decision === "ALLOWED" &&
      (failureCode === "REQUEST_TIMEOUT" || failureCode === "UPSTREAM_ERROR");
  }
  if (responseTime === null) return false;
  const backend = gateway.backendStatusCode;
  switch (gateway.decision) {
    case "BLOCKED":
      return backend === null && (statusCode === 400 || statusCode === 403) &&
        failureCode === "GATEWAY_BLOCKED";
    case "REDIRECT_BLOCKED":
      return backend !== null && backend >= 300 && backend < 400 &&
        statusCode === 403 && failureCode === "REDIRECT_BLOCKED";
    case "ALLOWED":
      if (backend === null) {
        return (statusCode === 502 && failureCode === "UPSTREAM_ERROR") ||
          (statusCode === 504 && failureCode === "REQUEST_TIMEOUT");
      }
      return backend >= 200 && statusCode === backend && failureCode === null;
  }
}

export function matchesNewmanTiming(times: number[], duration: number, average: number | null) {
  if (times.length === 0) return average === null;
  const sum = times.reduce((total, ms) => total + ms, 0);
  // Newman GĐ 5 chạy tuần tự. Chỉ chấp nhận trung bình chính xác
  // hoặc giá trị làm tròn đến mili giây nguyên khi có phần lẻ.
  if (average === null || sum > duration) return false;
  const expected = sum / times.length;
  return Math.abs(average - expected) < 1e-6 ||
    average === Math.round(expected) || average === Math.floor(expected);
}

function normalizeReport(result: NewmanResult, executionId: string): NormalizedNewmanResult {
  const { executions, gateway, requests: stats, failureCode } = result;
  const assertions = normalizeNewmanAssertions(result.assertions, executions.flatMap(e => e.assertions));
  const errors: NormalizedNewmanResult["errors"] = [];
  const scope = { allowed: 0, blocked: 0, redirectBlocked: 0, unknown: 0 };
  const requests: RequestResult[] = executions.map((row, index) => {
    const code = row.failureCode;
    const decision = sameDecision(row.gateway, gateway.events[index], index) ? row.gateway : null;
    if (!decision) scope.unknown++;
    else if (decision.decision === "ALLOWED") scope.allowed++;
    else if (decision.decision === "BLOCKED") scope.blocked++;
    else scope.redirectBlocked++;

    if (code) errors.push({ requestIndex: index, code });
    const missingResponse = row.statusCode === null;
    const consistent = row.name === `Request ${index + 1}` &&
      row.status === (code ? "FAILED" : "NO_TESTS") && decision !== null &&
      (row.responseTime === null || row.responseTime <= result.duration) &&
      matchesNewmanResponse(row.statusCode, row.responseTime, code, decision);
    if (!consistent && code !== "EVIDENCE_MISMATCH") {
      errors.push({ requestIndex: index, code: missingResponse && !code ? "MISSING_RESPONSE" : "EVIDENCE_MISMATCH" });
    }

    return {
      index, method: row.method,
      status: !consistent ? "INCOMPLETE" : code ? "FAILED" : "COMPLETED",
      response: row.statusCode === null ? null : { statusCode: row.statusCode, timeMs: row.responseTime },
      scope: decision && { decision: decision.decision, backendStatusCode: decision.backendStatusCode },
      assertions: [],
    };
  });

  const total = requests.length;
  const failed = requests.filter(r => r.status === "FAILED").length;
  const incomplete = requests.filter(r => r.status === "INCOMPLETE").length;
  const firstError = executions.find(e => e.failureCode)?.failureCode;
  // Newman đếm riêng lỗi vận chuyển, không cộng các lần Gateway trả HTTP 403.
  const countsMatch = stats.total === total && stats.failed <= stats.total &&
    gateway.events.length === total && scope.unknown === 0 &&
    scope.allowed === gateway.allowed && scope.blocked === gateway.blocked &&
    scope.redirectBlocked === gateway.redirectBlocked;
  const outcomeMatches = result.status === (failureCode ? "FAILED" : "PASSED") &&
    (firstError ? firstError === failureCode : failureCode === "NEWMAN_EXECUTION_FAILED" ||
      (failureCode === null && stats.failed === 0));

  const timesMatch = matchesNewmanTiming(
    executions.flatMap(e => e.responseTime === null ? [] : [e.responseTime]),
    result.duration, result.averageResponseTime,
  );
  const mismatch = !countsMatch || !assertions || !outcomeMatches || !timesMatch;
  if (failureCode && failureCode !== firstError) errors.push({ requestIndex: null, code: failureCode });
  if (mismatch && failureCode !== "EVIDENCE_MISMATCH") {
    errors.push({ requestIndex: null, code: "EVIDENCE_MISMATCH" });
  }

  return {
    executionId,
    engine: "NEWMAN",
    status: mismatch || incomplete ? "INCOMPLETE" : errors.length ? "FAILED" : "COMPLETED",
    timing: { durationMs: result.duration, averageResponseTimeMs: timesMatch ? result.averageResponseTime : null },
    summary: {
      requests: stats.failed > stats.total ? null : {
        total, completed: total - failed - incomplete, failed, incomplete, transportFailed: stats.failed,
      },
      assertions: assertions?.summary ?? null,
      scope,
    },
    requests,
    errors,
  };
}

// V2 chỉ cho phép một probe GET đã có bằng chứng độc lập và một assertion cố định.
// Không ép thành NewmanResult của v1 vì v1 chỉ có NO_TESTS hoặc FAILED.
export function normalizeVerifiedProbe(
  executionId: string, durationMs: number, observation: unknown,
): NormalizedNewmanResult | null {
  const checked = boundedJson.pipe(z.strictObject({
    index: z.literal(0), outcome: z.literal("RESPONSE"),
    statusCode: z.literal(200), backendStatusCode: z.literal(200),
    assertion: z.literal("PASSED"), responseTime: time,
  })).safeParse(observation);
  if (!checked.success || !z.uuidv4().safeParse(executionId).success ||
      !time.safeParse(durationMs).success || durationMs < checked.data.responseTime) return null;
  const { index, statusCode, backendStatusCode, assertion, responseTime } = checked.data;
  const assertions = normalizeNewmanAssertions(
    { total: 1, passed: 1, failed: 0, skipped: 0 }, [assertion],
  );
  if (!assertions) return null;
  return {
    executionId, engine: "NEWMAN", status: "COMPLETED", errors: [],
    timing: { durationMs, averageResponseTimeMs: responseTime },
    summary: {
      requests: { total: 1, completed: 1, failed: 0, incomplete: 0, transportFailed: 0 },
      assertions: assertions.summary,
      scope: { allowed: 1, blocked: 0, redirectBlocked: 0, unknown: 0 },
    },
    requests: [{
      index, method: "GET", status: "COMPLETED", response: { statusCode, timeMs: responseTime },
      scope: { decision: "ALLOWED", backendStatusCode }, assertions: assertions.items,
    }],
  };
}

export function unsupportedNewmanScenario(executionId: string) {
  return unavailable("UNSUPPORTED_FEATURE", executionId);
}

// The runner and the signed channel have already been compared, including
// the independent receiver record. Keep assertion failures separate from HTTP.
export function normalizeNewmanScenario(report: NewmanScenarioResult, id: string): NormalizedNewmanResult {
  const parsed = strictBoundedJson.pipe(z.strictObject({
    duration: time, planned: z.int().min(1).max(maxRequests),
    executions: z.array(scenarioExecution).min(1).max(maxRequests),
  })).safeParse(report);
  const incomplete = () => unavailable("EVIDENCE_MISMATCH", id);
  if (!parsed.success) return incomplete();
  const { duration, executions, planned } = parsed.data;
  const total = executions.length;
  const requests: RequestResult[] = [];
  const errors: NormalizedNewmanResult["errors"] = [];
  const scope = { allowed: 0, blocked: 0, redirectBlocked: 0, unknown: 0 };
  if (total > planned) return incomplete();
  for (const [index, row] of executions.entries()) {
    const { outcome, backendStatusCode, method, responseTime, statusCode } = row;
    const code = outcome === "DENIED" ? "GATEWAY_BLOCKED" : outcome === "REDIRECT_BLOCKED" ?
      "REDIRECT_BLOCKED" : outcome === "TIMEOUT" ? "REQUEST_TIMEOUT" :
      outcome === "UPSTREAM_ERROR" ? "UPSTREAM_ERROR" : null;
    const decision = outcome === "DENIED" ? "BLOCKED" : outcome === "REDIRECT_BLOCKED" ?
      "REDIRECT_BLOCKED" : "ALLOWED";
    if (row.index !== index || (code && index !== total - 1) ||
        (!code && (row.assertions.length !== row.expectedAssertions || (statusCode >= 300 && statusCode < 400))) ||
        (code && row.assertions.length) ||
        !matchesNewmanResponse(statusCode, responseTime, code, { decision, backendStatusCode })) return incomplete();
    if (code) errors.push({ requestIndex: index, code });
    if (decision === "ALLOWED") scope.allowed++;
    else if (decision === "BLOCKED") scope.blocked++;
    else scope.redirectBlocked++;
    requests.push({ index, method, status: code ? "FAILED" : "COMPLETED", scope: { decision, backendStatusCode },
      response: { statusCode, timeMs: responseTime },
      assertions: row.assertions.map((status, i) => ({ index: i, status })) });
  }
  const times = executions.map(e => e.responseTime);
  const average = times.reduce((a, b) => a + b, 0) / total;
  if ((!errors.length && total !== planned) || !matchesNewmanTiming(times, duration, average)) return incomplete();
  const statuses = executions.flatMap(e => e.assertions);
  const failed = statuses.filter(s => s === "FAILED").length;
  const assertions = normalizeNewmanAssertions({
    total: statuses.length, passed: statuses.length - failed, failed, skipped: 0,
  }, statuses);
  if (!assertions) return incomplete();
  return { engine: "NEWMAN", executionId: id, status: errors.length ? "FAILED" : "COMPLETED",
    timing: { durationMs: duration, averageResponseTimeMs: average },
    summary: { requests: { total, completed: total - errors.length, incomplete: 0, failed: errors.length,
      transportFailed: 0 }, assertions: assertions.summary, scope }, errors, requests };
}

// Chỉ nhận kết quả từ Runner hoặc exception khi gọi Runner.
// Không gọi Newman, Docker hoặc mạng trong bước chuẩn hóa.
export function normalizeNewmanResult(
  value: unknown,
  // Service cấp ID trước khi chạy. Các lời gọi độc lập GĐ 6 vẫn tự cấp ID.
  executionId: string = randomUUID(),
): NormalizedNewmanResult {
  if (!z.uuidv4().safeParse(executionId).success) throw new Error("INVALID_EXECUTION_ID");
  try {
    if (value instanceof Error) return unavailable(fromError(value), executionId);
    const parsed = boundedJson.pipe(resultSchema).safeParse(value);
    return parsed.success ? normalizeReport(parsed.data, executionId) : unavailable("INVALID_RESULT", executionId);
  } catch {
    // Không trả lỗi phân tích dữ liệu, thông báo hoặc stack trace gốc.
    return unavailable("INVALID_RESULT", executionId);
  }
}
