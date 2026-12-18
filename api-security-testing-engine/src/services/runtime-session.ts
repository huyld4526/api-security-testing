import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import {
  canonicalJson, decodeRuntimeFrame, encodeRuntimeFrame, planDigest, type ExpectedMessage,
} from "../isolation/runtime-policy.js";
import type { ExecutionPolicy } from "../types/execution-policy.types.js";
import { strictBoundedJson } from "../validators/input-limits.js";
import { policySchema } from "../validators/scope-policy.validator.js";
import { isRouteOnlyPlan } from "./execution-plan.js";

const expectedPolicy = strictBoundedJson.pipe(policySchema);
// Giữ cả ID đã đóng hoặc hủy trong tiến trình host. Không loại ID cũ
// để nhận phiên mới khi đầy vì làm vậy sẽ cho phép phát lại.
const spent = new Set<string>();
const maxExecutions = 4096;

type State = "VERIFIED" | "PENDING" | "REGISTERED" | "ABORTED" | "CLOSED";

export interface RuntimeSession {
  readonly state: State;
  issue(): string | null;
  register(frame: unknown): boolean;
  close(): void;
}

// Engine phải giữ Policy dự kiến riêng từ trước khi lập plan. Không nhận
// trường do Portal cấp làm bằng chứng. Chưa xác minh lại quyền hiện hành.
export function bindRuntimeSession(plan: unknown, expected: ExecutionPolicy): RuntimeSession | null {
  let key: Buffer | undefined;
  try {
    if (!isRouteOnlyPlan(plan) || expected === plan.policy) return null;
    const checked = expectedPolicy.safeParse(expected);
    if (!checked.success || !isDeepStrictEqual(checked.data, plan.policy)) return null;
    const { executionId, scope, limits } = checked.data;
    if (spent.size >= maxExecutions || spent.has(executionId)) return null;

    key = randomBytes(32);
    const sessionId = randomUUID();
    // Mô phỏng challenge khởi động nội bộ. Chưa truyền khóa sang tiến trình khác.
    const challenge = randomBytes(32).toString("hex");
    const policyBinding = createHmac("sha256", key).update("vnpt/runtime/v1/POLICY\n")
      .update(canonicalJson({ sessionId, challenge, policy: checked.data })).digest("hex");
    const routes = plan.requests.map(route => ({ ...route, requestKey: randomUUID() }));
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
    return offlineSession(key, binding, frame);
  } catch {
    key?.fill(0);
    return null;
  }
}

function offlineSession(
  key: Buffer, binding: ExpectedMessage, frame: string | null,
): RuntimeSession {
  let state: State = "VERIFIED";
  function stop(next: "CLOSED" | "ABORTED") {
    key.fill(0);
    frame = null;
    if (state !== "CLOSED") state = next;
  }

  return Object.freeze({
    get state() { return state; },
    issue() {
      if (state !== "VERIFIED") {
        stop("ABORTED");
        return null;
      }
      state = "PENDING";
      const issued = frame;
      frame = null;
      return issued;
    },
    register(input: unknown) {
      if (state !== "PENDING" || !decodeRuntimeFrame(key, binding, input)) {
        stop("ABORTED");
        return false;
      }
      state = "REGISTERED";
      return true;
    },
    close() { stop("CLOSED"); },
  });
}
