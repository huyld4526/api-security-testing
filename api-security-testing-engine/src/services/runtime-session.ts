import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  canonicalJson, decodeRuntimeDecision, decodeRuntimeFrame, encodeRuntimeFrame, planDigest, registrationFields,
  type ExpectedMessage, type GatewayPlanRegistration,
} from "../isolation/runtime-policy.js";
import {
  createRuntimeCodecV2, planDigestV2, runtimeHelloV2, type RuntimeBootstrapV2, type RuntimeCodecV2,
} from "../isolation/runtime-contract.js";
import type { ExecutionPlan, ExecutionPolicy } from "../types/execution-policy.types.js";
import { strictBoundedJson } from "../validators/input-limits.js";
import { policySchema } from "../validators/scope-policy.validator.js";
import { isRouteOnlyPlan } from "./execution-plan.js";
import { createRuntimeChecks, type RuntimeContext } from "./runtime-authorization.js";

const expectedPolicy = strictBoundedJson.pipe(policySchema);
// Giữ cả ID đã đóng hoặc hủy trong tiến trình host. Không loại ID cũ
// để nhận phiên mới khi đầy vì làm vậy sẽ cho phép phát lại.
const spent = new Set<string>();
const spentChallenges = new Set<string>();
const maxExecutions = 4096;

type State = "VERIFIED" | "PENDING" | "REGISTERED" | "ACTIVATING" | "ACTIVE"
  | "AWAITING_VERIFY" | "VERIFYING" | "DECIDED" | "COMPLETED" | "ABORTED" | "CLOSED";

export interface RuntimeAuthorization {
  begin(route: unknown): string | null;
  verify(frame: unknown): Promise<string | null>;
  consume(frame: unknown): "ALLOW" | "DENY" | null;
}

type Activate = (context: RuntimeContext) => Promise<RuntimeAuthorization | null>;
const managed = new WeakMap<object, Activate>();

// Chỉ handle gốc mới kích hoạt được. Không gọi phương thức do bên gửi tự khai.
export async function activateRuntimeSession(
  session: unknown, context: RuntimeContext,
): Promise<RuntimeAuthorization | null> {
  const activate = typeof session === "object" && session !== null && managed.get(session);
  return activate ? activate(context) : null;
}

export interface RuntimeSession {
  readonly state: State;
  issue(): string | null;
  register(frame: unknown): boolean;
  abort(): void;
  close(): void;
}

// Hai phiên bản dùng cùng một sổ ID và cùng điều kiện về nguồn gốc plan.
function eligible(plan: unknown, expected: ExecutionPolicy): plan is ExecutionPlan {
  if (!isRouteOnlyPlan(plan) || expected === plan.policy) return false;
  const checked = expectedPolicy.safeParse(expected);
  return checked.success && isDeepStrictEqual(checked.data, plan.policy) &&
    spent.size < maxExecutions && !spent.has(plan.policy.executionId);
}

function keyedRoutes(plan: ExecutionPlan) {
  return plan.requests.map(route => ({ ...route, requestKey: randomUUID() }));
}

// Engine phải giữ Policy dự kiến riêng từ trước khi lập plan. Không nhận
// trường do Portal cấp làm bằng chứng. Chưa xác minh lại quyền hiện hành.
export function bindRuntimeSession(plan: unknown, expected: ExecutionPolicy): RuntimeSession | null {
  let key: Buffer | undefined;
  try {
    if (!eligible(plan, expected)) return null;
    const { executionId, scope, limits } = plan.policy;

    key = randomBytes(32);
    const sessionId = randomUUID();
    // Mô phỏng challenge khởi động nội bộ. Chưa truyền khóa sang tiến trình khác.
    const challenge = randomBytes(32).toString("hex");
    const policyBinding = createHmac("sha256", key).update("vnpt/runtime/v1/POLICY\n")
      .update(canonicalJson({ sessionId, challenge, policy: plan.policy })).digest("hex");
    const routes = keyedRoutes(plan);
    const binding: ExpectedMessage = {
      kind: "REGISTER", version: 1, sessionId, challenge, executionId,
      planDigest: planDigest(policyBinding, routes),
    };
    const frame = encodeRuntimeFrame(key, {
      ...binding, policyBinding, origin: scope.baseUrl, validFrom: scope.validFrom,
      expiresAt: scope.expiresAt, limits, routes,
    });
    if (frame === null) {
      key.fill(0);
      return null;
    }

    // Không có await giữa kiểm tra ID và giữ chỗ. Mỗi lần lập lại plan
    // cùng executionId cũng bị từ chối ngay cả khi chưa lấy frame.
    spent.add(executionId);
    return offlineSession(key, binding, frame, plan);
  } catch {
    key?.fill(0);
    return null;
  }
}

export interface RuntimeBindingV2 {
  readonly state: "RESERVED" | "BOUND" | "REGISTERED" | "ABORTED" | "CLOSED";
  bind(hello: unknown): { readonly bootstrap: Readonly<RuntimeBootstrapV2>; readonly registration: string } | null;
  confirm(registration: unknown): boolean;
  abort(): void;
  close(): void;
}

// Hai đầu v2 chỉ được mô phỏng trong bộ nhớ. Handle này không nằm trong
// managed của v1, không có thao tác kích hoạt, cấp ALLOW hay mở kênh Docker.
export function reserveRuntimeSessionV2(plan: unknown, expected: ExecutionPolicy): RuntimeBindingV2 | null {
  try {
    if (!eligible(plan, expected)) return null;
    const { policy } = plan;
    const { executionId, scope, limits } = policy;
    const routes = registrationFields.shape.routes.parse(keyedRoutes(plan));
    const sessionId = randomUUID();
    spent.add(executionId);
    let state: RuntimeBindingV2["state"] = "RESERVED";
    let host: RuntimeCodecV2 | undefined;
    let gateway: RuntimeCodecV2 | undefined;

    function dispose() {
      host?.close();
      gateway?.close();
      host = gateway = undefined;
    }
    function abort() {
      dispose();
      if (state !== "CLOSED") state = "ABORTED";
      return null;
    }
    function bind(input: unknown) {
      if (state !== "RESERVED") return abort();
      let policyKey: Buffer | undefined;
      let seed: Buffer | undefined;
      try {
        const hello = runtimeHelloV2.parse(input);
        const { challenge } = hello;
        if (spentChallenges.has(challenge)) return abort();
        spentChallenges.add(challenge);
        policyKey = randomBytes(32);
        const policyBinding = createHmac("sha256", policyKey).update("vnpt/runtime/v2/POLICY\n")
          .update(canonicalJson({ sessionId, challenge, policy })).digest("hex");
        const bootstrap: RuntimeBootstrapV2 = Object.freeze({
          version: 2, kind: "BOOTSTRAP", sessionId, executionId, challenge,
          planDigest: planDigestV2(policyBinding, routes),
        });
        // Seed độc lập với policyKey. Chỉ sau khi có digest mới dẫn xuất khóa kênh.
        seed = randomBytes(32);
        host = createRuntimeCodecV2("HOST", hello, bootstrap, seed) ?? undefined;
        gateway = createRuntimeCodecV2("GATEWAY", hello, bootstrap, seed) ?? undefined;
        if (!host || !gateway) return abort();
        const registration = host.encode({
          kind: "REGISTER", policyBinding, origin: scope.baseUrl,
          validFrom: scope.validFrom, expiresAt: scope.expiresAt, limits, routes,
        });
        if (!registration) return abort();
        state = "BOUND";
        return Object.freeze({ bootstrap, registration });
      } catch {
        return abort();
      } finally {
        policyKey?.fill(0);
        seed?.fill(0);
      }
    }
    function confirm(frame: unknown) {
      if (state !== "BOUND" || !host || !gateway || gateway.decode(frame)?.kind !== "REGISTER" ||
          host.decode(gateway.encode({ kind: "REGISTERED" }))?.kind !== "REGISTERED") {
        abort();
        return false;
      }
      state = "REGISTERED";
      dispose();
      return true;
    }
    return Object.freeze({
      get state() { return state; },
      bind, confirm, abort,
      close() { dispose(); state = "CLOSED"; },
    });
  } catch {
    return null;
  }
}

function offlineSession(
  key: Buffer, binding: ExpectedMessage, frame: string | null, plan: ExecutionPlan,
): RuntimeSession {
  let state: State = "VERIFIED";
  const controller = new AbortController();
  const { signal } = controller;
  let registered: GatewayPlanRegistration | undefined;

  function stop(next: "CLOSED" | "ABORTED") {
    if (state !== "CLOSED") state = next;
    controller.abort();
    key.fill(0);
    frame = null;
    registered = undefined;
  }

  function abort() {
    stop("ABORTED");
    return null;
  }

  async function activate(context: RuntimeContext): Promise<RuntimeAuthorization | null> {
    if (state !== "REGISTERED" || !registered) return abort();
    state = "ACTIVATING";
    try {
      const checks = createRuntimeChecks(plan, context, signal);
      if (!await checks.review(null) || signal.aborted || checks.remaining() <= 0) return abort();
      state = "ACTIVE";
      let index = 0;
      const used = new Set<string>();
      let pending: { nonce: string; index: number; requestKey: string } | undefined;
      let issued: "ALLOW" | "DENY" | undefined;

      // Mô phỏng đầu gửi VERIFY. Bắt đầu tính timeout trước cả khi đọc route.
      function begin(input: unknown) {
        if (state !== "ACTIVE" || !registered) return abort();
        state = "AWAITING_VERIFY";
        try {
          if (!checks.begin() || index >= plan.policy.limits.maxRequests) return abort();
          const route = registered.routes[index];
          const actual = strictBoundedJson.safeParse(input);
          if (!route || !actual.success || !isDeepStrictEqual(actual.data, route)) return abort();
          const nonce = randomBytes(32).toString("hex");
          if (used.has(nonce)) return abort();
          used.add(nonce);
          pending = { index, requestKey: route.requestKey, nonce };
          const verify = encodeRuntimeFrame(key, { ...binding, kind: "VERIFY", nonce, route });
          return verify && checks.remaining() > 0 ? verify : abort();
        } catch {
          return abort();
        }
      }

      async function verify(input: unknown) {
        if (state !== "AWAITING_VERIFY" || !registered || !pending) return abort();
        state = "VERIFYING";
        try {
          const data = decodeRuntimeFrame(key, { ...binding, kind: "VERIFY" }, input);
          if (data?.kind !== "VERIFY" || data.nonce !== pending.nonce ||
              !isDeepStrictEqual(data.route, registered.routes[index]) || checks.remaining() <= 0) return abort();
          const allowed = await checks.review(index);
          if (signal.aborted || checks.remaining() <= 0) return abort();
          issued = allowed && checks.matchesHost() ? "ALLOW" : "DENY";
          const decision = encodeRuntimeFrame(key, { ...binding, kind: "DECISION", ...pending, decision: issued });
          if (!decision || checks.remaining() <= 0) return abort();
          state = "DECIDED";
          return decision;
        } catch {
          return abort();
        }
      }

      function consume(input: unknown) {
        if (state !== "DECIDED" || !pending) return abort();
        const expected = pending;
        pending = undefined;
        try {
          const decision = decodeRuntimeDecision(key, binding, input, expected);
          if (!decision || decision !== issued || checks.remaining() <= 0) return abort();
          if (decision === "DENY") {
            abort();
            return decision;
          }
          if (!checks.matchesHost() || checks.remaining() <= 0) return abort();
          issued = undefined;
          index++;
          state = index === plan.requests.length ? "COMPLETED" : "ACTIVE";
          return decision;
        } catch {
          return abort();
        }
      }

      return Object.freeze({ begin, verify, consume });
    } catch {
      return abort();
    }
  }

  const session = Object.freeze({
    get state() { return state; },
    issue() {
      if (state !== "VERIFIED") return abort();
      state = "PENDING";
      const issued = frame;
      frame = null;
      return issued;
    },
    register(input: unknown) {
      const data = state === "PENDING" && decodeRuntimeFrame(key, binding, input);
      if (!data || data.kind !== "REGISTER" || data.routes.length !== plan.requests.length ||
          !data.routes.every(({ requestKey, ...route }, i) => isDeepStrictEqual(route, plan.requests[i]))) {
        abort();
        return false;
      }
      registered = data;
      state = "REGISTERED";
      return true;
    },
    abort,
    close() { stop("CLOSED"); },
  });
  managed.set(session, activate);
  return session;
}
