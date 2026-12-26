import { randomUUID } from "node:crypto";
import { z } from "zod";
import { normalizeNewmanResult, type NormalizedNewmanResult } from "../results/newman.normalizer.js";
import { authorizeTcp, v2Input, type ApprovalDirectory } from "../security/tcp-approval.js";
import { runNewmanTcpV2 } from "./runtime-session.js";
import type { EvidenceStatus } from "../security/tcp-receiver.js";
import { runNewman } from "../engines/newman/newman.runner.js";
import { sanitizeResult } from "../results/result.sanitizer.js";
import type { PostmanCollection, PostmanEnvironment } from "../engines/newman/collection.types.js";
import { RunnerError } from "../engines/newman/newman.types.js";
import type { TestingScope } from "../shared/scope.types.js";
import { strictBoundedJson } from "../shared/input-limits.js";
import { validateInput } from "../engines/newman/input.validator.js";

export const EXECUTION_TIMEOUT_MS = 150_000;

// Không nhận đường dẫn file, ID, scope hay tùy chọn runtime từ HTTP.
const requestSchema = strictBoundedJson.pipe(z.strictObject({
  engine: z.literal("NEWMAN"),
  collection: z.looseObject({}),
  environment: z.looseObject({}),
}));

export type ExecutionErrorCode =
  | "INVALID_REQUEST" | "INPUT_REJECTED" | "PREFLIGHT_BLOCKED" | "EXECUTION_BUSY"
  | "RUNNER_UNAVAILABLE" | "RUNNER_FAILED" | "CLEANUP_FAILED" | "EXECUTION_TIMEOUT"
  | "RESULT_REJECTED" | "INTERNAL_ERROR";

type Outcome =
  | { result: NormalizedNewmanResult; evidence?: EvidenceStatus }
  | { error: { code: ExecutionErrorCode; executionId: string | null } };

function failure(code: ExecutionErrorCode, executionId: string | null = null): Outcome {
  return { error: { code, executionId } };
}

interface Dependencies {
  run?: typeof runNewman;
  normalize?: typeof normalizeNewmanResult;
  sanitize?: typeof sanitizeResult;
  timeoutMs?: number;
}

// Một service dùng chung cho mọi request của ứng dụng. Chỉ mã khởi tạo
// trên host cung cấp scope và các hàm phụ thuộc, không lấy từ request.
export function createExecutionService(
  approvedScope: TestingScope,
  { run = runNewman, normalize = normalizeNewmanResult, sanitize = sanitizeResult,
    timeoutMs = EXECUTION_TIMEOUT_MS }: Dependencies = {},
) {
  const scope = structuredClone(approvedScope);
  let busy = false;
  let cleanupFailed = false;

  async function perform(
    collection: PostmanCollection, environment: PostmanEnvironment, executionId: string,
  ): Promise<Outcome> {
    let raw;
    let rejected = false;
    try {
      raw = await run(collection, environment, scope);
    } catch (error) {
      rejected = true;
      if (error instanceof RunnerError && error.code === "CLEANUP_FAILED") cleanupFailed = true;
      // Không diễn giải object bị throw như một báo cáo thành công.
      raw = error instanceof Error ? error : new Error("UNKNOWN_RUNNER_ERROR");
    }

    const normalized = normalize(raw, executionId);
    const safe = sanitize(normalized);
    if (!safe || safe.executionId !== executionId) return failure("RESULT_REJECTED", executionId);
    if (!rejected) return { result: safe };

    // Chỉ ánh xạ lỗi khi Runner ném exception. Lô FAILED vẫn có thể
    // mang đầy đủ bằng chứng và cần được trả như một báo cáo.
    if (raw instanceof Error && raw.message === "PROXY_NOT_SUPPORTED") {
      return failure("RUNNER_UNAVAILABLE", executionId);
    }
    switch (safe.errors[0]?.code) {
      case "PREFLIGHT_BLOCKED": return failure("PREFLIGHT_BLOCKED", executionId);
      case "INPUT_REJECTED": return failure("INPUT_REJECTED", executionId);
      case "CLEANUP_FAILED": return failure("CLEANUP_FAILED", executionId);
      case "EXECUTION_TIMEOUT": case "SCRIPT_TIMEOUT": case "REQUEST_TIMEOUT":
        return failure("EXECUTION_TIMEOUT", executionId);
      case "ISOLATION_FAILED": case "GATEWAY_UNAVAILABLE":
        return failure("RUNNER_UNAVAILABLE", executionId);
      case "EVIDENCE_MISMATCH": case "INCOMPLETE_NEWMAN_RESULTS":
        return { result: safe };
      case "UNKNOWN_RUNNER_ERROR": return failure("INTERNAL_ERROR", executionId);
      default: return failure("RUNNER_FAILED", executionId);
    }
  }

  async function performV2(body: unknown, directory: ApprovalDirectory, id: string, signal: AbortSignal): Promise<Outcome> {
    const request = v2Input.safeParse(body);
    if (!request.success) return failure("INVALID_REQUEST");
    let approved;
    try { approved = authorizeTcp(request.data, directory, id); }
    catch { return failure("RUNNER_UNAVAILABLE", id); }
    if (!approved) return failure("PREFLIGHT_BLOCKED", id);
    const { input, network, context } = approved;
    const read = context.readScenarioGrant;
    context.readScenarioGrant = () => signal.aborted ? null : read();
    try {
      const output = await runNewmanTcpV2(input, context, network, signal);
      if (!output) return failure("INPUT_REJECTED", id);
      return output.result.executionId === id ? output : failure("RESULT_REJECTED", id);
    } catch (e) {
      if (e instanceof RunnerError && e.code === "CLEANUP_FAILED") {
        cleanupFailed = true;
        return failure("CLEANUP_FAILED", id);
      }
      return failure(e instanceof RunnerError && e.code === "INCOMPLETE_NEWMAN_RESULTS"
        ? "RESULT_REJECTED" : "RUNNER_UNAVAILABLE", id);
    }
  }

  async function execute(body: unknown, directory?: ApprovalDirectory, client?: AbortSignal): Promise<Outcome> {
    if (cleanupFailed) return failure("RUNNER_UNAVAILABLE");
    if (busy) return failure("EXECUTION_BUSY");
    const request = directory ? null : requestSchema.safeParse(body);
    if (request && !request.success) return failure("INVALID_REQUEST");
    const input = request?.success ? validateInput({ ...request.data, scope }) : null;
    if (input && !input.valid) return failure("INPUT_REJECTED");
    const controller = new AbortController();
    const signal = client ? AbortSignal.any([client, controller.signal]) : controller.signal;
    const executionId = randomUUID();
    busy = true;
    const work = (directory ? performV2(body, directory, executionId, signal)
      : perform(input!.data.collection, input!.data.environment, executionId))
      .catch(() => failure("INTERNAL_ERROR", executionId))
      .finally(() => { busy = false; });

    // Giới hạn thời gian chờ HTTP. Không giải phóng chỗ khi client rời đi
    // hoặc hết giờ. Runner vẫn chịu trách nhiệm down --volumes trong finally.
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<Outcome>(resolve => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(failure("EXECUTION_TIMEOUT", executionId));
      }, timeoutMs);
    });
    try {
      return await Promise.race([work, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }

  return { execute };
}

export type ExecutionService = ReturnType<typeof createExecutionService>;
