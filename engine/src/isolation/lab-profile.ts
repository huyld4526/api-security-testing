// Profile nội bộ duy nhất được duyệt. Không lấy đích hoặc transport từ request.
export const localLab = Object.freeze({
  origin: "http://crapi-web",
  path: "/health",
  scopeMs: 1_800_000,
  transport: Object.freeze({ kind: "unix" as const, socketPath: "/ipc/backend/lab.sock" }),
  limits: Object.freeze({ maxRequests: 1, requestTimeoutMs: 10000, executionTimeoutMs: 25000 }),
} as const);
