import { isDeepStrictEqual } from "node:util";
import type { ExecutionPlan } from "../types/execution-policy.types.js";
import type { InputIntegrationContext } from "../validators/input-integration.validator.js";
import { strictBoundedJson } from "../validators/input-limits.js";
import { assessCurrentScope, parsePolicyUtc } from "../validators/scope-policy.validator.js";
import { readValidatedScope } from "../validators/target.validator.js";
import { isRouteOnlyPlan } from "./execution-plan.js";

export interface RuntimeContext extends InputIntegrationContext {
  // Mili giây đơn điệu do host cấp, độc lập với UTC của now().
  monotonic(): number;
}

type Time = { utc: number; mono: number };

function deadline(start: Time, duration: number): Time {
  return { utc: start.utc + duration, mono: start.mono + duration };
}

function left(end: Time, now: Time): number {
  return Math.min(end.utc - now.utc, end.mono - now.mono);
}

// Trả về ngay cả khi nguồn không phản hồi. Chỉ lần kết thúc đầu tiên
// có hiệu lực. Không chờ nguồn khi phiên bị đóng hoặc hủy.
async function boundedRead<T>(
  read: () => Promise<T>, remaining: number, signal: AbortSignal,
): Promise<T | null> {
  if (signal.aborted || remaining <= 0) return null;
  let cancel!: () => void;
  const stopped = new Promise<null>(resolve => { cancel = () => resolve(null); });
  const timer = setTimeout(cancel, Math.ceil(remaining));
  signal.addEventListener("abort", cancel, { once: true });
  try {
    return await Promise.race([stopped, read()]);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

// Nội bộ host. Chỉ kiểm tra thời gian và bằng chứng hiện hành.
// RuntimeSession giữ khóa, vị trí, nonce và quyền phát DECISION.
export function createRuntimeChecks(plan: ExecutionPlan, context: RuntimeContext, signal: AbortSignal) {
  if (!isRouteOnlyPlan(plan)) throw new Error("INVALID_PLAN");
  const { policy } = plan;
  const { scope, limits } = policy;
  const { projectId, targetId, targetRevision, scopeId, scopeRevision, baseUrl } = scope;
  const target = { projectId, targetId, targetRevision, baseUrl };
  const scopeReference = { projectId, targetId, targetRevision, scopeId, scopeRevision };
  const requests = plan.requests.map(({ method, path }) => ({ target, method, path }));
  let last: Time | undefined;
  let execution: Time;
  let request: Time;

  function sample(): Time {
    const utc = context.now();
    const mono = context.monotonic();
    if (signal.aborted || !Number.isSafeInteger(utc) || !Number.isFinite(new Date(utc).getTime()) ||
        !Number.isFinite(mono) || mono < 0 || mono > Number.MAX_SAFE_INTEGER - limits.executionTimeoutMs ||
        (last && (utc < last.utc || mono < last.mono))) throw new Error("INVALID_CLOCK");
    last = { utc, mono };
    return last;
  }

  function matchesHost() {
    const actual = strictBoundedJson.safeParse(context.policy);
    return actual.success && isDeepStrictEqual(actual.data, policy);
  }

  // Giới hạn cả hai đồng hồ. Thời hạn mới chỉ có thể rút ngắn phiên.
  function constrain(expiresAt: number, now: Time) {
    execution.utc = Math.min(execution.utc, expiresAt);
    execution.mono = Math.min(execution.mono, now.mono + (expiresAt - now.utc));
  }

  function remaining() {
    const now = sample();
    return Math.min(left(execution, now), left(request, now));
  }

  function begin() {
    const now = sample();
    request = deadline(now, limits.requestTimeoutMs);
    return left(execution, now) > 0;
  }

  // null chỉ cho lần kích hoạt. Các lần sau chỉ xét tuyến của vị trí
  // hiện tại và toàn bộ bản duyệt, không tính lại timeout từ đầu.
  async function review(index: number | null): Promise<boolean> {
    if (index !== null && (!Number.isInteger(index) || !requests[index])) return false;
    if (!matchesHost()) return false;
    const current = await boundedRead(
      () => readValidatedScope({ target, scopeReference }, context.source), remaining(), signal,
    );
    if (signal.aborted || !current || remaining() <= 0) throw new Error("CHECK_STOPPED");
    if (!current.valid || !matchesHost()) return false;
    const result = assessCurrentScope({
      scopeReference, policy, requests: index === null ? requests : [requests[index]],
    }, current.scope, {
      source: context.source,
      readSubjectGrant: () => context.readSubjectGrant(),
      now: () => sample().utc,
    });
    if (!result.valid) return false;
    constrain(result.expiresAt, sample());
    return matchesHost() && remaining() > 0;
  }

  // Giữ mốc ngay khi kích hoạt, kể cả thời gian xác minh lần đầu.
  const start = sample();
  const end = parsePolicyUtc(scope.expiresAt);
  if (end === null) throw new Error("INVALID_WINDOW");
  execution = deadline(start, limits.executionTimeoutMs);
  constrain(end, start);
  request = deadline(start, limits.requestTimeoutMs);
  // Sau khi xét quyền, ACTIVATE mang hạn phiên, không mang hạn chờ nguồn.
  return { begin, review, remaining, matchesHost, remainingExecution: () => left(execution, sample()) };
}
