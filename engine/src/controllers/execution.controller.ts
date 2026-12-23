import type { RequestHandler, Response } from "express";
import type { ApprovalDirectory } from "../services/tcp-approval.js";
import type { ExecutionErrorCode, ExecutionService } from "../services/execution.service.js";

type HttpErrorCode = "LOCAL_ONLY" | "API_DISABLED" | "UNAUTHORIZED" | "METHOD_NOT_ALLOWED"
  | "INVALID_JSON" | "PAYLOAD_TOO_LARGE" | "UNSUPPORTED_MEDIA_TYPE";

const errorStatus = {
  INVALID_REQUEST: 400, INPUT_REJECTED: 422, PREFLIGHT_BLOCKED: 403, EXECUTION_BUSY: 429,
  RUNNER_UNAVAILABLE: 503, RUNNER_FAILED: 502, CLEANUP_FAILED: 503, EXECUTION_TIMEOUT: 504,
  RESULT_REJECTED: 500, INTERNAL_ERROR: 500,
  LOCAL_ONLY: 403, API_DISABLED: 503, UNAUTHORIZED: 401, METHOD_NOT_ALLOWED: 405,
  INVALID_JSON: 400, PAYLOAD_TOO_LARGE: 413, UNSUPPORTED_MEDIA_TYPE: 415,
} as const satisfies Record<ExecutionErrorCode | HttpErrorCode, number>;

export function sendExecutionError(
  res: Response, code: keyof typeof errorStatus, executionId: string | null = null,
) {
  if (res.destroyed || res.headersSent) return;
  res.status(errorStatus[code]).json({ error: { code, executionId } });
}

export function executionController(service: ExecutionService, directory?: ApprovalDirectory): RequestHandler {
  return async (req, res) => {
    if (req.aborted || res.destroyed) return;
    if (req.body === undefined) return sendExecutionError(res, "INVALID_REQUEST");
    // Không buộc vòng đời phiên Docker vào vòng đời socket HTTP.
    const controller = new AbortController();
    if (directory) res.once("close", () => controller.abort());
    const outcome = directory ? await service.execute(req.body, directory, controller.signal)
      : await service.execute(req.body);
    if (res.destroyed || res.headersSent) return;
    if ("error" in outcome) {
      return sendExecutionError(res, outcome.error.code, outcome.error.executionId);
    }
    if (directory && !outcome.evidence) return sendExecutionError(res, "RESULT_REJECTED");
    res.status(200).json(directory ? { result: outcome.result, evidenceStatus: outcome.evidence }
      : { result: outcome.result });
  };
}
