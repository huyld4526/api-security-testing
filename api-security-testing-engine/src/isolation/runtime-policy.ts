import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { MAX_RESOLVED_BYTES } from "../engines/newman/variable-resolver.js";
import { MAX_INPUT_BYTES, strictBoundedJson } from "../shared/input-limits.js";
import {
  isExactPath, parsePolicyUtc, policySchema, withinPolicyLimits,
} from "../security/scope-policy.validator.js";
import { origin } from "./contract.js";
import { maxRequests } from "./plan.js";

const uuid = z.uuidv4().refine(id => id === id.toLowerCase());
const hex256 = z.string().length(64).regex(/^[a-f0-9]+$/);
const index = z.int().min(0).lt(maxRequests).refine(i => !Object.is(i, -0));
const binding = {
  version: z.literal(1),
  sessionId: uuid,
  challenge: hex256,
  executionId: uuid,
  planDigest: hex256,
};
export const runtimeBindingSchema = z.strictObject(binding);
const route = z.strictObject({
  index,
  requestKey: uuid,
  method: z.literal("GET"),
  origin: z.literal(origin),
  path: z.string().refine(path => (path === "/api" || path.startsWith("/api/")) &&
    isExactPath(path, MAX_RESOLVED_BYTES - Buffer.byteLength(origin))),
  query: z.literal(""),
});
// Các giới hạn và thứ tự tuyến giống nhau ở v1 và v2. Mỗi phiên bản
// kiểm tra digest trong miền riêng trước khi chấp nhận REGISTER.
export const registrationFields = z.strictObject({
  kind: z.literal("REGISTER"),
  policyBinding: hex256,
  origin: z.literal(origin),
  validFrom: z.string(),
  expiresAt: z.string(),
  limits: policySchema.shape.limits.refine(value => withinPolicyLimits(value)),
  routes: z.array(route).min(1).max(maxRequests),
});

export function validRegistration({ validFrom, expiresAt, limits, routes }:
  Pick<z.infer<typeof registrationFields>, "validFrom" | "expiresAt" | "limits"> &
  { routes: readonly { index: number; requestKey: string }[] }) {
  const start = parsePolicyUtc(validFrom);
  const end = parsePolicyUtc(expiresAt);
  return start !== null && end !== null && start < end &&
    limits.executionTimeoutMs <= end - start && routes.length <= limits.maxRequests &&
    routes.every((entry, i) => entry.index === i) &&
    new Set(routes.map(entry => entry.requestKey)).size === routes.length;
}

const registration = z.strictObject({ ...binding, ...registrationFields.shape })
  .refine(validRegistration)
  .refine(data => planDigest(data.policyBinding, data.routes) === data.planDigest);

// Định dạng trên dây. Nonce và hạn dùng thuộc trạng thái chờ của phiên.
const verification = z.strictObject({
  ...binding, kind: z.literal("VERIFY"), nonce: hex256, route,
});
const decision = z.strictObject({
  ...binding, kind: z.literal("DECISION"), nonce: hex256, index, requestKey: uuid,
  decision: z.enum(["ALLOW", "DENY"]),
});
const message = z.discriminatedUnion("kind", [registration, verification, decision]);
const checkedMessage = strictBoundedJson.pipe(message);
const envelope = strictBoundedJson.pipe(z.strictObject({ message, integrityTag: hex256 }));

export type GatewayPlanRegistration = z.infer<typeof registration>;
export type RuntimeMessage = z.infer<typeof message>;
export type ExpectedMessage = Pick<RuntimeMessage, "kind" | keyof typeof binding>;

// Chỉ dùng với dữ liệu nội bộ đã kiểm tra. JSON gọn UTF-8, sắp khóa
// object theo thứ tự mã UTF-16 ở mọi cấp, không sắp phần tử mảng.
export function canonicalJson(data: unknown): string {
  return JSON.stringify(data, (_key, value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
  });
}

export function planDigest(policyBinding: string, routes: unknown): string {
  return createHash("sha256").update("vnpt/runtime/v1/PLAN\n")
    .update(canonicalJson({ policyBinding, routes }), "utf8").digest("hex");
}

function tag(key: Buffer, data: RuntimeMessage): Buffer {
  return createHmac("sha256", key)
    .update("vnpt/runtime/v1/" + data.kind + "\n")
    .update(canonicalJson(data), "utf8").digest();
}

// Codec nội bộ. Khóa do bên tin cậy giữ riêng, không giải mã khóa từ frame.
// Việc ký đúng cấu trúc không chứng minh đã có quyền thực thi.
export function encodeRuntimeFrame(key: Buffer, input: unknown): string | null {
  try {
    if (!Buffer.isBuffer(key) || key.length !== 32) return null;
    const parsed = checkedMessage.safeParse(input);
    if (!parsed.success) return null;
    const data = parsed.data;
    const frame = canonicalJson({ message: data, integrityTag: tag(key, data).toString("hex") });
    return Buffer.byteLength(frame) <= MAX_INPUT_BYTES ? frame : null;
  } catch {
    return null;
  }
}

export function decodeRuntimeFrame(
  key: Buffer, expected: ExpectedMessage, frame: unknown,
): RuntimeMessage | null {
  try {
    if (!Buffer.isBuffer(key) || key.length !== 32 || typeof frame !== "string" ||
        frame.length > MAX_INPUT_BYTES || Buffer.byteLength(frame) > MAX_INPUT_BYTES) return null;
    const parsed = envelope.safeParse(JSON.parse(frame));
    // Chỉ nhận đúng một biểu diễn, kể cả với khóa JSON trùng hoặc số làm tròn.
    if (!parsed.success || canonicalJson(parsed.data) !== frame) return null;
    const { message: data, integrityTag } = parsed.data;
    if (data.kind !== expected.kind || data.version !== expected.version ||
        data.sessionId !== expected.sessionId || data.challenge !== expected.challenge ||
        data.executionId !== expected.executionId || data.planDigest !== expected.planDigest) return null;
    return timingSafeEqual(tag(key, data), Buffer.from(integrityTag, "hex")) ? data : null;
  } catch {
    return null;
  }
}

// Đầu nhận đã giữ độc lập yêu cầu đang chờ, không lấy nonce hoặc
// vị trí dự kiến từ chính DECISION. Chưa tiêu thụ hoặc chuyển tiếp ở đây.
export function decodeRuntimeDecision(
  key: Buffer, expected: ExpectedMessage, frame: unknown,
  pending: { nonce: string; index: number; requestKey: string },
): "ALLOW" | "DENY" | null {
  const data = decodeRuntimeFrame(key, { ...expected, kind: "DECISION" }, frame);
  if (data?.kind !== "DECISION" || data.nonce !== pending.nonce ||
      data.index !== pending.index || data.requestKey !== pending.requestKey) return null;
  return data.decision;
}
