import { z } from "zod";
import { maxRequests } from "../isolation/plan.js";
import {
  matchesNewmanResponse, matchesNewmanTiming, newmanMethods, newmanResultCodes, normalizeNewmanAssertions,
  type NormalizedNewmanResult,
} from "../normalizers/newman.normalizer.js";
import { observationSchema } from "../types/newman.types.js";
import { strictBoundedJson } from "../validators/input-limits.js";

// G11 imports only the ordered methods, never the plan or payload. A
// terminal error may stop the batch early, a successful run never may.
export function sanitizeScenarioResult(value: unknown, methods: readonly string[]) {
  const result = sanitizeResult(value);
  if (!result || methods.length === 0 || methods.length > maxRequests ||
      result.requests.length > methods.length ||
      (result.status === "COMPLETED" && result.requests.length !== methods.length)) return null;
  for (const [index, row] of result.requests.entries()) {
    if (row.method !== methods[index] || row.assertions.length > 16 ||
        (row.status !== "COMPLETED" && (row.assertions.length || index !== result.requests.length - 1)) ||
        (row.status === "COMPLETED" && (row.scope?.decision !== "ALLOWED" ||
          row.scope.backendStatusCode == null || (row.scope.backendStatusCode >= 300 && row.scope.backendStatusCode < 400)))) {
      return null;
    }
  }
  return result;
}

export const MAX_RESULT_BYTES = 128 * 1024;
export const MAX_RESULT_ASSERTIONS = 4096;
const count = z.number().int().nonnegative();
const time = z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER).nullable();
const status = z.enum(["COMPLETED", "FAILED", "INCOMPLETE"]);
const http = observationSchema.shape.statusCode.unwrap();
const assertion = z.object({ index: count, status: z.enum(["PASSED", "FAILED", "SKIPPED"]) });

// z.object dựng lại từng cấp và bỏ mọi khóa không khai báo, kể cả trong mảng.
// Không có trường văn bản tự do hay vùng metadata được chuyển nguyên sang đầu ra.
const summary = z.object({
  requests: z.object({
    total: count, completed: count, failed: count, incomplete: count, transportFailed: count,
  }).nullable(),
  assertions: z.object({
    status: z.enum(["NO_TESTS", "PASSED", "FAILED", "PARTIAL", "SKIPPED"]),
    total: count, passed: count, failed: count, skipped: count,
  }).nullable(),
  scope: z.object({
    allowed: count, blocked: count, redirectBlocked: count, unknown: count,
  }).nullable(),
});

const request = z.object({
  index: count,
  status,
  response: z.object({ statusCode: http, timeMs: time }).nullable(),
  scope: z.object({
    decision: z.enum(["ALLOWED", "BLOCKED", "REDIRECT_BLOCKED"]),
    backendStatusCode: http.nullable(),
  }).nullable(),
  assertions: z.array(assertion).max(MAX_RESULT_ASSERTIONS),
});

// Mỗi engine phải khai báo chính sách riêng cho method, mã lỗi và giới hạn.
// Chỉ đăng ký Newman ở GĐ 7.
const newmanOutput = z.object({
  executionId: z.uuidv4(),
  engine: z.literal("NEWMAN"),
  status,
  timing: z.object({ durationMs: time, averageResponseTimeMs: time }),
  summary,
  requests: z.array(request.extend({ method: z.enum(newmanMethods) })).max(maxRequests),
  errors: z.array(z.object({
    requestIndex: count.nullable(), code: z.enum(newmanResultCodes),
  })).max(2 * maxRequests + 2),
}) satisfies z.ZodType<NormalizedNewmanResult>;

// Kiểm tra bản đã lọc. Không sửa số liệu, tự thêm bằng chứng hoặc đổi trạng thái.
function consistent(result: NormalizedNewmanResult): boolean {
  const { requests, errors, status, timing, summary } = result;
  const { requests: totals, scope, assertions } = summary;
  const size = requests.length;
  const codes = new Map<number, typeof errors[number]["code"]>();
  for (const { requestIndex, code } of errors) {
    if (requestIndex === null) continue;
    if (requestIndex >= size) return false;
    if (codes.has(requestIndex) && requests[requestIndex].status !== "INCOMPLETE") return false;
    codes.set(requestIndex, code);
  }
  if ((status === "COMPLETED") !== (errors.length === 0)) return false;
  if (!size) {
    // GĐ 6 có thể trả một lỗi trước khi có báo cáo từ Runner.
    return status !== "COMPLETED" && !totals && !scope && !assertions &&
      timing.durationMs === null && timing.averageResponseTimeMs === null;
  }

  if (!scope || timing.durationMs === null) return false;
  if (status !== "INCOMPLETE" && (!totals || !assertions)) return false;
  const states = { COMPLETED: 0, FAILED: 0, INCOMPLETE: 0 };
  const decisions = { ALLOWED: 0, BLOCKED: 0, REDIRECT_BLOCKED: 0, UNKNOWN: 0 };
  const statuses: string[] = [];
  const times: number[] = [];
  for (const [index, row] of requests.entries()) {
    if (row.index !== index) return false;
    states[row.status]++;
    decisions[row.scope?.decision ?? "UNKNOWN"]++;
    if (row.response?.timeMs != null) times.push(row.response.timeMs);
    if (row.status !== "INCOMPLETE") {
      const code = codes.get(index) ?? null;
      if (!row.scope || (row.status === "FAILED") !== (code !== null)) return false;
      if (!matchesNewmanResponse(row.response?.statusCode ?? null,
        row.response?.timeMs ?? null, code, row.scope)) return false;
    }
    for (const [position, item] of row.assertions.entries()) {
      if (item.index !== position || statuses.length >= MAX_RESULT_ASSERTIONS) return false;
      statuses.push(item.status);
    }
  }

  if (status === "COMPLETED" && (states.COMPLETED !== size || totals?.transportFailed !== 0 ||
      timing.averageResponseTimeMs === null)) return false;
  if (status === "FAILED" && states.INCOMPLETE > 0) return false;
  // INCOMPLETE có thể giữ lại chính số liệu mâu thuẫn làm bằng chứng.
  if (status !== "INCOMPLETE" &&
      !matchesNewmanTiming(times, timing.durationMs, timing.averageResponseTimeMs)) return false;
  if (totals && (totals.total !== size || totals.transportFailed > size ||
      totals.completed !== states.COMPLETED || totals.failed !== states.FAILED ||
      totals.incomplete !== states.INCOMPLETE)) return false;
  if (scope.allowed !== decisions.ALLOWED || scope.blocked !== decisions.BLOCKED ||
      scope.redirectBlocked !== decisions.REDIRECT_BLOCKED || scope.unknown !== decisions.UNKNOWN) return false;

  if (!assertions) return !statuses.length;
  const { status: expected, ...counts } = assertions;
  return normalizeNewmanAssertions(counts, statuses)?.summary.status === expected;
}

// null buộc nơi gọi dừng xuất báo cáo. Không dùng dữ liệu nguồn làm phương án dự phòng.
export function sanitizeResult(input: unknown): NormalizedNewmanResult | null {
  try {
    const snapshot = strictBoundedJson.safeParse(input);
    if (!snapshot.success) return null;
    const output = newmanOutput.safeParse(snapshot.data);
    if (!output.success || !consistent(output.data)) return null;
    if (Buffer.byteLength(JSON.stringify(output.data)) > MAX_RESULT_BYTES) return null;
    return output.data;
  } catch {
    // Không xuất exception, nội dung nguồn, khóa, giá trị hoặc lỗi Zod.
    return null;
  }
}
