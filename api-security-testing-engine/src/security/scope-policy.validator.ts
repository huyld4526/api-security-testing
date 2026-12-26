import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { limits as engineTimeouts, maxRequests } from "../isolation/plan.js";
import type { TrustedApprovalSource } from "../shared/approval-source.types.js";
import type { ExecutionPolicy } from "../shared/execution-policy.types.js";
import type { ApprovedRoute, ApprovedScope, ScopeReference, Target } from "../shared/target.types.js";
import { MAX_RESOLVED_BYTES } from "../engines/newman/variable-resolver.js";
import { strictBoundedJson } from "../shared/input-limits.js";
import {
  approvedScopeSchema, identifierSchema, readValidatedScope, referenceSchema,
  routeSchema, targetSchema, type TargetValidationResult,
} from "./target.validator.js";

// Bên gọi nội bộ gắn hàm đọc với chủ thể đã xác minh. Không tra quyền
// theo subjectId do bên gửi đề xuất và không nhận bằng chứng trong input.
type SubjectGrant = ScopeReference & Pick<ExecutionPolicy, "subjectId" | "limits"> &
  Pick<ApprovedScope, "validFrom" | "expiresAt">;

export interface ScopePolicyContext {
  readonly source: TrustedApprovalSource;
  readSubjectGrant(): SubjectGrant | null;
  now(): number;
}

export type ScopePolicyValidationResult = TargetValidationResult | {
  valid: false;
  code: "SUBJECT_DENIED" | "SCOPE_MISMATCH" | "INVALID_ROUTES" | "ROUTE_DENIED"
    | "CLOCK_UNAVAILABLE" | "INVALID_WINDOW" | "NOT_YET_VALID" | "EXPIRED" | "INVALID_LIMITS";
};

const limitsSchema = z.strictObject({
  maxRequests: z.number(),
  requestTimeoutMs: z.number(),
  executionTimeoutMs: z.number(),
});
export const policySchema = z.strictObject({
  runId: identifierSchema,
  executionId: z.uuidv4(),
  subjectId: identifierSchema,
  scope: approvedScopeSchema,
  limits: limitsSchema,
}) satisfies z.ZodType<ExecutionPolicy>;
const inputSchema = strictBoundedJson.pipe(z.strictObject({
  scopeReference: referenceSchema,
  policy: policySchema,
  requests: z.array(routeSchema.extend({ target: targetSchema })).min(1).max(maxRequests),
}));
const grantSchema = strictBoundedJson.pipe(referenceSchema.extend({
  subjectId: identifierSchema,
  validFrom: z.string(),
  expiresAt: z.string(),
  limits: limitsSchema,
})) satisfies z.ZodType<SubjectGrant>;

type Limits = ExecutionPolicy["limits"];
const engineLimits: Limits = {
  maxRequests,
  requestTimeoutMs: engineTimeouts.request,
  executionTimeoutMs: engineTimeouts.execution,
};

function within(value: Limits, ceiling: Limits = engineLimits): boolean {
  return Number.isInteger(value.maxRequests) && value.maxRequests > 0 &&
    value.maxRequests <= ceiling.maxRequests &&
    Number.isInteger(value.requestTimeoutMs) && value.requestTimeoutMs > 0 &&
    value.requestTimeoutMs <= ceiling.requestTimeoutMs &&
    Number.isInteger(value.executionTimeoutMs) && value.executionTimeoutMs > 0 &&
    value.executionTimeoutMs <= ceiling.executionTimeoutMs &&
    value.requestTimeoutMs <= value.executionTimeoutMs;
}

function readGrant(context: ScopePolicyContext, subjectId: string, ref: ScopeReference) {
  try {
    const parsed = grantSchema.safeParse(context.readSubjectGrant());
    if (!parsed.success) return null;
    const { subjectId: actor, limits, validFrom, expiresAt, ...binding } = parsed.data;
    if (actor !== subjectId || !isDeepStrictEqual(binding, ref) || !within(limits, engineLimits)) return null;
    return { limits, validFrom, expiresAt };
  } catch {
    return null;
  }
}

// Đối chiếu ngược để loại ngày được Date.parse tự chuyển sang tháng sau,
// múi giờ khác UTC, thiếu phần nghìn giây và cách viết không chuẩn.
function utc(value: string): number | null {
  if (value.length !== 24) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString() === value ? time : null;
}

export { within as withinPolicyLimits, utc as parsePolicyUtc };

function readTime(context: ScopePolicyContext): number | null {
  try {
    const time = context.now();
    return Number.isSafeInteger(time) && Number.isFinite(new Date(time).getTime()) ? time : null;
  } catch {
    return null;
  }
}

function routeKey(route: ApprovedRoute) {
  return route.method + " " + route.path;
}

export function isExactPath(path: string, pathBudget: number): boolean {
  if (!path.startsWith("/") || Buffer.byteLength(path) > pathBudget) return false;
  return path === "/" || path.slice(1).split("/").every(segment =>
    segment !== "." && segment !== ".." && /^[A-Za-z0-9._~-]+$/.test(segment));
}

function exactRoutes(scope: ApprovedScope): Set<string> | null {
  const keys = new Set<string>();
  const pathBudget = MAX_RESOLVED_BYTES - Buffer.byteLength(scope.baseUrl);
  for (const route of scope.routes) {
    // So khớp trực tiếp path tĩnh trước mọi bước giải mã hay chuẩn hóa URL.
    if (!isExactPath(route.path, pathBudget)) return null;
    const key = routeKey(route);
    if (keys.has(key)) return null;
    keys.add(key);
  }
  return keys;
}

// Cùng quy tắc cho bản hiện hành vừa đọc. Chỉ GĐ 10.4 đòi đủ thời gian
// cho toàn bộ lô mới. Khi đang chạy, host giữ deadline riêng không gia hạn.
export function assessCurrentScope(
  input: {
    scopeReference: ScopeReference;
    policy: ExecutionPolicy;
    requests: readonly (ApprovedRoute & { target: Target })[];
  },
  scope: ApprovedScope,
  context: ScopePolicyContext,
): Extract<ScopePolicyValidationResult, { valid: false }> |
  { valid: true; checkedAt: number; expiresAt: number } {
  const { scopeReference, policy, requests } = input;
  const target = requests[0].target;
  if (!isDeepStrictEqual(scope, policy.scope)) return { valid: false, code: "SCOPE_MISMATCH" };

  const grant = readGrant(context, policy.subjectId, scopeReference);
  if (!grant) return { valid: false, code: "SUBJECT_DENIED" };
  const routes = exactRoutes(scope);
  if (!routes) return { valid: false, code: "INVALID_ROUTES" };
  for (const request of requests) {
    if (!isDeepStrictEqual(target, request.target) || !routes.has(routeKey(request))) {
      return { valid: false, code: "ROUTE_DENIED" };
    }
  }

  const start = utc(scope.validFrom);
  const end = utc(scope.expiresAt);
  if (start === null || end === null || start >= end) return { valid: false, code: "INVALID_WINDOW" };
  const grantStart = utc(grant.validFrom);
  const grantEnd = utc(grant.expiresAt);
  const now = readTime(context);
  if (now === null) return { valid: false, code: "CLOCK_UNAVAILABLE" };
  if (now < start) return { valid: false, code: "NOT_YET_VALID" };
  if (now >= end) return { valid: false, code: "EXPIRED" };
  if (grantStart === null || grantEnd === null || now < grantStart || now >= grantEnd) {
    return { valid: false, code: "SUBJECT_DENIED" };
  }
  if (!within(policy.limits, grant.limits) || requests.length > policy.limits.maxRequests) {
    return { valid: false, code: "INVALID_LIMITS" };
  }
  return { valid: true, checkedAt: now, expiresAt: Math.min(end, grantEnd) };
}

// Chỉ đánh giá ngoại tuyến. Không cấp quyền thực thi hay lưu lại quyết định.
export async function validateScopePolicy(
  input: unknown,
  context: ScopePolicyContext,
): Promise<ScopePolicyValidationResult> {
  try {
    const parsed = inputSchema.safeParse(input);
    if (!parsed.success) return { valid: false, code: "INVALID_INPUT" };
    const { scopeReference, requests } = parsed.data;
    // Lô không rỗng. Đối chiếu Target đầu với nguồn, rồi yêu cầu mọi
    // request có cùng dự án, Target, revision và origin với bản đã kiểm tra.
    const target = requests[0].target;
    const current = await readValidatedScope({ target, scopeReference }, context.source);
    if (!current.valid) return current;
    const result = assessCurrentScope(parsed.data, current.scope, context);
    if (!result.valid) return result;
    if (parsed.data.policy.limits.executionTimeoutMs > result.expiresAt - result.checkedAt) {
      return { valid: false, code: "INVALID_LIMITS" };
    }
    return { valid: true };
  } catch {
    return { valid: false, code: "UNAVAILABLE" };
  }
}
