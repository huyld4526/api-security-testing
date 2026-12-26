import { z } from "zod";
import type { ApprovalLookup, TrustedApprovalSource } from "../shared/approval-source.types.js";
import type { ApprovedScope, ScopeReference, Target, TargetReference } from "../shared/target.types.js";
import { MAX_RESOLVED_BYTES } from "../engines/newman/variable-resolver.js";
import { strictBoundedJson } from "../shared/input-limits.js";
import { isStaticHttpUrl } from "../engines/newman/postman-url.validator.js";

// So sánh nguyên chuỗi để không âm thầm chuẩn hóa địa chỉ của một revision.
function isCanonicalOrigin(value: string): boolean {
  if (Buffer.byteLength(value) > MAX_RESOLVED_BYTES || !isStaticHttpUrl(value)) return false;
  const url = URL.parse(value);
  if (!url || url.origin !== value || url.port === "0") return false;

  // URL.parse đã kiểm tra IPv6 trong ngoặc vuông và giới hạn trên của cổng.
  // Với tên host, bộ phân tích URL vẫn chấp nhận một số nhãn không hợp lệ.
  const host = url.hostname;
  if (host.startsWith("[")) return true;
  return host.length <= 253 && host.split(".").every(label =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
}

const id = z.string().min(1).refine(value =>
  value === value.trim() && !/[\u0000-\u001f\u007f-\u009f]/.test(value));
const targetKey = { projectId: id, targetId: id, targetRevision: id };
export const targetSchema = z.strictObject({
  ...targetKey,
  baseUrl: z.string().refine(isCanonicalOrigin),
}) satisfies z.ZodType<Target>;
export const referenceSchema = z.strictObject({
  ...targetKey,
  scopeId: id,
  scopeRevision: id,
}) satisfies z.ZodType<ScopeReference>;
const inputSchema = strictBoundedJson.pipe(z.strictObject({
  target: targetSchema,
  scopeReference: referenceSchema,
}));

// Chỉ kiểm tra hình dạng dữ liệu nguồn. Quyền chủ thể, cửa sổ thời gian
// và quyết định cho từng route thuộc Scope Policy Validator ở GĐ 10.4.
const route = z.strictObject({
  method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  path: z.string(),
});
export { id as identifierSchema, route as routeSchema };
export const approvedScopeSchema = referenceSchema.extend({
  baseUrl: targetSchema.shape.baseUrl,
  status: z.literal("APPROVED"),
  validFrom: z.string(),
  expiresAt: z.string(),
  routes: z.tuple([route]).rest(route),
}) satisfies z.ZodType<ApprovedScope>;
const lookupSchema = strictBoundedJson.pipe(z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("FOUND"),
    target: targetSchema,
    scope: approvedScopeSchema,
  }),
  z.strictObject({
    status: z.literal("REVOKED"),
    scope: referenceSchema.extend({ status: z.literal("REVOKED"), revokedAt: z.string() }),
  }),
  z.strictObject({
    status: z.enum(["INVALID_REFERENCE", "NOT_FOUND", "CONFLICT", "UNAVAILABLE", "REVISION_MISMATCH"]),
  }),
])) satisfies z.ZodType<ApprovalLookup>;

function sameTarget(a: TargetReference, b: TargetReference): boolean {
  return a.projectId === b.projectId && a.targetId === b.targetId &&
    a.targetRevision === b.targetRevision;
}

export type TargetValidationResult =
  | { valid: true }
  | { valid: false; code: Exclude<ApprovalLookup["status"], "FOUND">
      | "INVALID_INPUT" | "REFERENCE_MISMATCH" | "INVALID_SOURCE_RECORD"
      | "APPROVAL_MISMATCH" | "BASE_URL_MISMATCH" };

// Kết quả chỉ xác nhận tính nhất quán tại lần đọc này, không cấp quyền chạy.
export async function validateTarget(
  input: unknown,
  source: TrustedApprovalSource,
): Promise<TargetValidationResult> {
  const result = await readValidatedScope(input, source);
  return result.valid ? { valid: true } : result;
}

// Nội bộ hai validator dùng cùng một lần đọc. Không xuất bản chụp ra API.
export async function readValidatedScope(
  input: unknown,
  source: TrustedApprovalSource,
): Promise<Extract<TargetValidationResult, { valid: false }> | { valid: true; scope: ApprovedScope }> {
  try {
    const parsed = inputSchema.safeParse(input);
    if (!parsed.success) return { valid: false, code: "INVALID_INPUT" };
    const { target, scopeReference: ref } = parsed.data;
    if (!sameTarget(target, ref)) return { valid: false, code: "REFERENCE_MISMATCH" };

    // Giữ bản đối chiếu độc lập cả khi nguồn sửa đối số trong lúc chờ.
    const lookup = lookupSchema.safeParse(await source.readCurrent({ ...ref }));
    if (!lookup.success) return { valid: false, code: "INVALID_SOURCE_RECORD" };
    const record = lookup.data;
    if (record.status !== "FOUND") return { valid: false, code: record.status };

    const { scope } = record;
    if (!sameTarget(record.target, ref) || !sameTarget(scope, ref) ||
        scope.scopeId !== ref.scopeId || scope.scopeRevision !== ref.scopeRevision) {
      return { valid: false, code: "APPROVAL_MISMATCH" };
    }
    if (target.baseUrl !== record.target.baseUrl || target.baseUrl !== scope.baseUrl) {
      return { valid: false, code: "BASE_URL_MISMATCH" };
    }
    return { valid: true, scope };
  } catch {
    // Không phản chiếu dữ liệu nguồn, URL, lỗi Zod hoặc exception của adapter.
    return { valid: false, code: "UNAVAILABLE" };
  }
}
