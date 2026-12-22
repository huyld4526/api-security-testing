import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { MAX_INPUT_BYTES, strictBoundedJson } from "../validators/input-limits.js";
import { localLab } from "./lab-profile.js";
import { tcpOrigin } from "./tcp-policy.js";
import { scenarioResponse, scenarioRoute, tcpRoute, tcpFields } from "./scenario-wire.js";
import { origin } from "./contract.js";
import { helloSchema } from "./control-channel.js";
import { limits, maxRequests, routeFingerprint } from "./plan.js";
import type { BackendRecord } from "./runtime-evidence.js";
import { canonicalJson, registrationFields, runtimeBindingSchema, validRegistration } from "./runtime-policy.js";

// V2 dùng challenge duy nhất từ HELLO. Xác minh danh tính tiến trình là
// trách nhiệm của bên gọi tin cậy trước khi cung cấp HELLO cho hợp đồng.
const version = z.literal(2);
const hello = helloSchema.extend({ version });
const binding = runtimeBindingSchema.extend({ version });
const bootstrap = binding.extend({ kind: z.literal("BOOTSTRAP") });
export const runtimeHelloV2 = strictBoundedJson.pipe(hello);
export const runtimeBootstrapV2 = strictBoundedJson.pipe(bootstrap);
export type RuntimeBootstrapV2 = z.infer<typeof bootstrap>;

export function planDigestV2(policyBinding: string, routes: unknown): string {
  return createHash("sha256").update("vnpt/runtime/v2/PLAN\n")
    .update(canonicalJson({ policyBinding, routes })).digest("hex");
}

const route = registrationFields.shape.routes.element;
const labRoute = route.extend({
  origin: z.literal(localLab.origin), path: z.literal(localLab.path),
  index: route.shape.index.refine(i => i === 0),
});
export const runtimeRouteV2 = z.union([route, labRoute, scenarioRoute, tcpRoute]);
export const labRoutes = z.array(labRoute).length(1);
const hash = binding.shape.challenge;
const common = { ...binding.shape, seq: z.int().positive() };
const host = { ...common, from: z.literal("HOST") };
const gateway = { ...common, from: z.literal("GATEWAY") };
const pending = { nonce: hash, index: route.shape.index, requestKey: route.shape.requestKey };
const executionMs = z.int().min(0).max(limits.execution).refine(n => !Object.is(n, -0));
const requestMs = z.int().min(0).max(limits.request).refine(n => !Object.is(n, -0));

const registration = z.strictObject({
  ...host, ...registrationFields.shape,
  origin: z.union([z.enum([origin, localLab.origin]), tcpOrigin]),
  routes: z.array(runtimeRouteV2).min(1).max(maxRequests),
})
  .refine(data => data.routes.every(item => item.origin === data.origin &&
    ("scenario" in item) === ("scenario" in data.routes[0])) &&
    (data.origin !== localLab.origin || (data.routes.length === 1 &&
      isDeepStrictEqual(data.limits, localLab.limits) &&
      Date.parse(data.expiresAt) - Date.parse(data.validFrom) === localLab.scopeMs)))
  .refine(validRegistration)
  .refine(data => planDigestV2(data.policyBinding, data.routes) === data.planDigest);
export type RuntimeRegistrationV2 = z.infer<typeof registration>;
const decision = z.strictObject({
  ...host, kind: z.literal("DECISION"), ...pending, decision: z.enum(["ALLOW", "DENY"]),
  remainingRequestMs: requestMs, remainingExecutionMs: executionMs,
}).refine(d => d.decision === "DENY"
  ? d.remainingRequestMs === 0 && d.remainingExecutionMs === 0
  : d.remainingRequestMs > 0 && d.remainingRequestMs <= d.remainingExecutionMs);

const result = z.strictObject({
  ...gateway, kind: z.literal("REQUEST_RESULT"), ...pending,
  outcome: z.enum(["RESPONSE", "REDIRECT_BLOCKED", "UPSTREAM_ERROR", "TIMEOUT", "DENIED"]),
  fields: tcpFields.optional(),
  backendStatusCode: z.int().min(100).max(599).nullable(),
}).refine(r => {
  if (r.outcome === "RESPONSE") return r.backendStatusCode !== null &&
    r.backendStatusCode >= 200 && (r.backendStatusCode < 300 || r.backendStatusCode >= 400);
  if (r.outcome === "REDIRECT_BLOCKED") {
    return r.backendStatusCode !== null && r.backendStatusCode >= 300 && r.backendStatusCode < 400;
  }
  return r.backendStatusCode === null;
});

const message = z.discriminatedUnion("kind", [
  registration,
  z.strictObject({ ...gateway, kind: z.literal("REGISTERED") }),
  z.strictObject({
    ...host, kind: z.literal("ACTIVATE"), remainingExecutionMs: executionMs.positive(),
    mode: z.enum(["CONTROLLED_MOCK", "CONTROLLED_LAB", "CONTROLLED_SCENARIO", "CONTROLLED_TCP"]).optional(),
  }),
  z.strictObject({ ...gateway, kind: z.literal("READY") }),
  z.strictObject({ ...gateway, kind: z.literal("VERIFY"), nonce: hash, route: runtimeRouteV2, content: hash.optional() }),
  decision, result,
  z.strictObject({ ...gateway, kind: z.literal("COMPLETE"), requestCount: z.int().min(1).max(maxRequests) }),
  z.strictObject({ ...common, from: z.enum(["HOST", "GATEWAY"]), kind: z.literal("ABORT") }),
]);
const envelope = strictBoundedJson.pipe(z.strictObject({ message, integrityTag: hash }));
type Message = z.infer<typeof message>;
export type RuntimeDecisionV2 = z.infer<typeof decision>;
export type RuntimeResultV2 = Pick<z.infer<typeof result>, "outcome" | "backendStatusCode" | "fields">;
type Role = Message["from"];

export interface RuntimeCodecV2 {
  encode(body: unknown): string | null;
  decode(frame: unknown): Message | null;
  evidence(index: number): BackendRecord | null;
  close(): void;
}

type RegisteredRoute = RuntimeRegistrationV2["routes"][number];

// Chỉ cấp trong tiến trình Gateway, khi codec đã đối chiếu chữ ký, phiên
// và chuỗi REGISTER → VERIFY → DECISION. Không nhận route từ bên gọi.
const dispatches = new WeakMap<RuntimeCodecV2, {
  decision: RuntimeDecisionV2; content?: string; route: RegisteredRoute; record: BackendRecord; until: number;
}>();

export function takeMockDispatch(codec: RuntimeCodecV2, decision: RuntimeDecisionV2) {
  return takeDispatch(codec, decision, origin);
}

export function takeDispatch(codec: RuntimeCodecV2, decision: RuntimeDecisionV2, expected: RegisteredRoute["origin"]) {
  const pending = dispatches.get(codec);
  dispatches.delete(codec);
  if (!pending || pending.route.origin !== expected || pending.decision !== decision) return null;
  return pending;
}

// Chỉ kiểm tra thứ tự và tính nhất quán của thông điệp. Không đọc quyền,
// không chạy timer, không tiêu thụ ALLOW và không thực hiện HTTP.
function transcript(profile: "mock" | "lab" | "tcp") {
  const lab = profile === "lab";
  let next: Message["kind"] = "REGISTER";
  let plan: z.infer<typeof registration> | undefined;
  let execution = 0;
  let index = 0;
  let nonce: string | undefined;
  let denied = false;
  const used = new Set<string>();

  return (data: Message): boolean => {
    if (data.kind === "ABORT") return true;
    if (data.kind !== next) return false;
    if (data.kind === "REGISTER") {
      if (profile === "tcp" ? !data.routes.every(r => "tcp" in r) :
          data.origin !== (lab ? localLab.origin : origin)) return false;
      plan = structuredClone(data);
      execution = data.limits.executionTimeoutMs;
      next = "REGISTERED";
      return true;
    }
    if (!plan) return false;
    switch (data.kind) {
      case "REGISTERED":
        next = "ACTIVATE";
        break;
      case "ACTIVATE":
        if ((profile === "tcp") !== (data.mode === "CONTROLLED_TCP") ||
            ("scenario" in plan.routes[0]) !== (data.mode === "CONTROLLED_SCENARIO" || data.mode === "CONTROLLED_TCP") ||
            data.remainingExecutionMs > execution || lab !== (data.mode === "CONTROLLED_LAB")) return false;
        execution = data.remainingExecutionMs;
        next = "READY";
        break;
      case "READY":
        next = "VERIFY";
        break;
      case "VERIFY":
        if (("scenario" in data.route) !== (data.content !== undefined) ||
            used.has(data.nonce) || !isDeepStrictEqual(data.route, plan.routes[index])) return false;
        nonce = data.nonce;
        used.add(nonce);
        next = "DECISION";
        break;
      case "DECISION":
      case "REQUEST_RESULT":
        if (data.index !== index || data.requestKey !== plan.routes[index]?.requestKey ||
            data.nonce !== nonce) return false;
        if (data.kind === "DECISION") {
          if (data.remainingExecutionMs > execution ||
              data.remainingRequestMs > plan.limits.requestTimeoutMs) return false;
          execution = data.remainingExecutionMs;
          denied = data.decision === "DENY";
          next = "REQUEST_RESULT";
        } else {
          if (denied !== (data.outcome === "DENIED") ||
              (data.fields !== undefined) !== ("scenario" in plan.routes[index] && data.outcome === "RESPONSE") ||
              (data.fields && ((profile !== "tcp" && !scenarioResponse.safeParse(data.fields).success) ||
                (data.fields.method !== undefined && data.fields.method !== plan.routes[index].method)))) return false;
          index++;
          next = data.outcome !== "RESPONSE" ? "ABORT" :
            index === plan.routes.length ? "COMPLETE" : "VERIFY";
        }
        break;
      case "COMPLETE":
        return data.requestCount === plan.routes.length && data.requestCount === index;
    }
    return true;
  };
}

// Seed chỉ là đối số nội bộ, không nằm trong metadata. Bên cấp seed
// xóa buffer sau khi hai đầu đã dẫn xuất khóa riêng trong bộ nhớ.
export function createRuntimeCodecV2(
  role: Role, localHello: unknown, metadata: unknown, seed: Buffer, profile: "mock" | "lab" | "tcp" = "mock",
): RuntimeCodecV2 | null {
  let channelKey: Buffer | undefined;
  try {
    if ((role !== "HOST" && role !== "GATEWAY") || !Buffer.isBuffer(seed) || seed.length !== 32) return null;
    const peer = runtimeHelloV2.safeParse(localHello);
    const init = runtimeBootstrapV2.safeParse(metadata);
    if (!peer.success || !init.success || peer.data.challenge !== init.data.challenge) return null;
    const { kind, ...bound } = init.data;
    channelKey = createHmac("sha256", seed).update("vnpt/runtime/v2/CHANNEL\n")
      .update(canonicalJson(init.data)).digest();
    let sent = 0;
    let received = 0;
    let records: BackendRecord[] = [];
    const accept = transcript(profile);
    const codec = Object.freeze({ encode, decode, evidence, close });
    let controlled = false;
    let verifying: RegisteredRoute | undefined;
    let verifiedAt = 0;
    let content: string | undefined;

    function close() {
      dispatches.delete(codec);
      verifying = undefined;
      records = [];
      channelKey?.fill(0);
      channelKey = undefined;
    }
    function evidence(index: number) {
      return Number.isSafeInteger(index) ? records[index] ?? null : null;
    }
    function reject() { close(); return null; }
    function tag(key: Buffer, data: Message) {
      return createHmac("sha256", key).update("vnpt/runtime/v2/" + data.from + "/" + data.kind + "\n")
        .update(canonicalJson(data)).digest();
    }
    function advance(data: Message) {
      dispatches.delete(codec);
      if (!accept(data)) return false;
      if (role === "GATEWAY") {
        if (data.kind === "ACTIVATE") controlled = data.mode !== undefined;
        if (controlled && data.kind === "VERIFY") {
          verifiedAt = performance.now();
          verifying = Object.freeze(data.route);
          content = data.content;
        }
        if (controlled && data.kind === "DECISION") {
          const record = evidence(data.index);
          if (!verifying || !record) return false;
          if (data.decision === "ALLOW") {
            dispatches.set(codec, {
              decision: Object.freeze(data), route: verifying, record, ...(content ? { content } : {}), until: verifiedAt + data.remainingRequestMs,
            });
          }
          verifying = undefined;
        }
      }
      if (data.kind === "REGISTER") {
        // Hai đầu tính độc lập từ đúng phiên và vị trí đã xác thực.
        // Không đưa requestKey vào Backend hoặc thay đổi frame v2.
        const key = channelKey;
        if (!key) return false;
        records = data.routes.map(({ index, requestKey, method, path, query }) => Object.freeze({
          evidenceId: createHmac("sha256", key).update("vnpt/runtime/v2/EVIDENCE\n")
            .update(canonicalJson({ ...bound, index, requestKey })).digest("hex"),
          fingerprint: routeFingerprint(method, path + query),
        }));
      }
      if (data.kind === "ABORT" || data.kind === "COMPLETE") close();
      return true;
    }

    function encode(input: unknown) {
      try {
        if (!channelKey) return null;
        const body = strictBoundedJson.parse(input);
        const fixed = { ...bound, from: role, seq: sent + 1 };
        if (!body || typeof body !== "object" || Array.isArray(body) ||
            Object.keys(fixed).some(k => Object.hasOwn(body, k))) return reject();
        const data = message.parse({ ...fixed, ...body });
        const frame = canonicalJson({ message: data, integrityTag: tag(channelKey, data).toString("hex") });
        if (Buffer.byteLength(frame) > MAX_INPUT_BYTES || !advance(data)) return reject();
        sent++;
        return frame;
      } catch { return reject(); }
    }

    function decode(frame: unknown) {
      try {
        if (!channelKey || typeof frame !== "string" || frame.length > MAX_INPUT_BYTES ||
            Buffer.byteLength(frame) > MAX_INPUT_BYTES) return reject();
        const parsed = envelope.parse(JSON.parse(frame));
        const data = parsed.message;
        if (canonicalJson(parsed) !== frame || data.from === role || data.seq !== received + 1 ||
            data.sessionId !== bound.sessionId || data.executionId !== bound.executionId ||
            data.challenge !== bound.challenge || data.planDigest !== bound.planDigest ||
            !timingSafeEqual(tag(channelKey, data), Buffer.from(parsed.integrityTag, "hex")) ||
            !advance(data)) return reject();
        received++;
        return data;
      } catch { return reject(); }
    }
    return codec;
  } catch {
    channelKey?.fill(0);
    return null;
  }
}
