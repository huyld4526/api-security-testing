import type { ApprovedRoute, ApprovedScope } from "./target.types.js";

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

// Chỉ mô tả thứ tự và đích của lô ngoại tuyến. GĐ 10.5 từ chối mọi query.
export interface ExecutionPlan {
  readonly policy: ExecutionPolicy;
  readonly requests: readonly (ApprovedRoute & {
    readonly index: number;
    readonly origin: string;
    readonly query: "";
  })[];
}
