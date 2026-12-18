import type { ApprovedScope } from "./target.types.js";

// Bản chụp do Engine lập cho một phiên sau khi xác minh chủ thể và Scope.
// Chỉ mô tả dữ liệu nội bộ, không dùng làm request body của Execution API.
export interface ExecutionPolicy {
  readonly runId: string;
  readonly executionId: string;
  readonly subjectId: string;
  readonly scope: ApprovedScope;
  readonly limits: {
    readonly maxRequests: number;
    readonly requestTimeoutMs: number;
    readonly executionTimeoutMs: number;
  };
}
