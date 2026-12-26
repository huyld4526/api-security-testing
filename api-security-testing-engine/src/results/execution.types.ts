import type { GatewayDecision } from "../shared/gateway.types.js";

// Trạng thái thực thi độc lập với kết quả kiểm thử và mã HTTP.
export type ExecutionStatus = "COMPLETED" | "FAILED" | "INCOMPLETE";
export type AssertionStatus = "PASSED" | "FAILED" | "SKIPPED";

export interface AssertionResult {
  index: number;
  status: AssertionStatus;
}

export interface AssertionSummary {
  status: AssertionStatus | "NO_TESTS" | "PARTIAL";
  total: number;
  passed: number;
  failed: number;
  skipped: number;
}

export interface RequestResult {
  index: number;
  method: string;
  status: ExecutionStatus;
  response: { statusCode: number; timeMs: number | null } | null;
  scope: { decision: GatewayDecision; backendStatusCode: number | null } | null;
  assertions: AssertionResult[];
}

// Mỗi adapter giới hạn tên engine và mã lỗi bằng kiểu riêng.
// null nghĩa là không có số liệu, khác với số đếm 0 đã xác nhận.
export interface ExecutionResult<Engine extends string, Code extends string> {
  executionId: string;
  engine: Engine;
  status: ExecutionStatus;
  timing: { durationMs: number | null; averageResponseTimeMs: number | null };
  summary: {
    requests: {
      total: number;
      completed: number;
      failed: number;
      incomplete: number;
      transportFailed: number;
    } | null;
    assertions: AssertionSummary | null;
    scope: { allowed: number; blocked: number; redirectBlocked: number; unknown: number } | null;
  };
  requests: RequestResult[];
  errors: { requestIndex: number | null; code: Code }[];
}
