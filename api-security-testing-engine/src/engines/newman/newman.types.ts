import { z } from "zod";
import type { GatewayEvent } from "../../shared/gateway.types.js";

// Separate from the static G10 report. Only host-verified observations,
// never Newman SDK objects, assertion labels, response data or credentials.
export const scenarioExecution = z.strictObject({
  index: z.int().nonnegative(), method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]),
  outcome: z.enum(["RESPONSE", "DENIED", "REDIRECT_BLOCKED", "UPSTREAM_ERROR", "TIMEOUT"]),
  statusCode: z.int().min(200).max(599), backendStatusCode: z.int().min(200).max(599).nullable(),
  responseTime: z.number().finite().nonnegative(), expectedAssertions: z.int().min(0).max(16),
  assertions: z.array(z.enum(["PASSED", "FAILED"])).max(16),
});
export type ScenarioExecution = z.infer<typeof scenarioExecution>;
export interface NewmanScenarioResult {
  duration: number;
  planned: number;
  executions: ScenarioExecution[];
}

// Hợp đồng riêng cho Newman. Không chứa URL, nội dung request hay mã dùng một lần.
export const observationSchema = z.strictObject({
  requestIndex: z.number().int().nonnegative(),
  method: z.string().regex(/^[A-Z]{1,16}$/),
  statusCode: z.number().int().min(100).max(599).nullable(),
  responseTime: z.number().finite().nonnegative().nullable(),
  matched: z.boolean(),
  timedOut: z.boolean(),
});

export const reportSchema = z.strictObject({
  observations: z.array(observationSchema),
  duration: z.number().finite().nonnegative(),
  averageResponseTime: z.number().finite().nonnegative().nullable(),
  failed: z.number().int().nonnegative(),
  failures: z.number().int().nonnegative(),
});

export type StaticReport = z.infer<typeof reportSchema>;

// Dùng cùng danh sách cho TypeScript và kiểm tra kết quả tại runtime.
export const failureCodes = [
  "GATEWAY_BLOCKED", "REDIRECT_BLOCKED", "GATEWAY_UNAVAILABLE",
  "EVIDENCE_MISMATCH", "UPSTREAM_ERROR", "REQUEST_TIMEOUT",
  "EXECUTION_TIMEOUT", "SCRIPT_TIMEOUT", "NEWMAN_EXECUTION_FAILED",
  "ISOLATION_FAILED", "CLEANUP_FAILED", "INCOMPLETE_NEWMAN_RESULTS",
] as const;
export type FailureCode = typeof failureCodes[number];

export class RunnerError extends Error {
  constructor(readonly code: FailureCode) {
    super(code);
    this.name = "RunnerError";
  }
}

export interface NewmanExecution {
  name: string;
  method: string;
  url: null;
  statusCode: number | null;
  responseTime: number | null;
  gateway: GatewayEvent | null;
  status: "NO_TESTS" | "FAILED";
  failureCode: FailureCode | null;
  assertions: never[];
}

export interface NewmanResult {
  status: "PASSED" | "FAILED";
  failureCode: FailureCode | null;
  requests: { total: number; failed: number };
  assertions: { total: number; passed: number; failed: number; skipped: number };
  duration: number;
  averageResponseTime: number | null;
  gateway: {
    allowed: number;
    blocked: number;
    redirectBlocked: number;
    events: GatewayEvent[];
  };
  executions: NewmanExecution[];
}
