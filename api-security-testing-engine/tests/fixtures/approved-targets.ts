import type { ApprovedScope, Target } from "../../src/shared/target.types.js";
import type { MockApprovalSnapshot } from "./mock-approval-source.js";

// Tạo dữ liệu mới cho từng ca. Hai dự án cố ý trùng ID cục bộ và revision.
// Các origin chỉ dùng để so sánh chuỗi, không khởi tạo kết nối.
export function createApprovalFixture() {
  const first: Target = {
    projectId: "demo-project",
    targetId: "demo-api",
    targetRevision: "2",
    baseUrl: "http://127.0.0.1:30080",
  };
  const second: Target = {
    ...first,
    projectId: "other-project",
    baseUrl: "http://127.0.0.1:30081",
  };
  const scope: ApprovedScope = {
    ...first,
    scopeId: "demo-scope",
    scopeRevision: "7",
    status: "APPROVED",
    validFrom: "2026-12-18T08:00:00.000Z",
    expiresAt: "2026-12-18T09:00:00.000Z",
    routes: [
      { method: "GET", path: "/api/demo" },
      { method: "POST", path: "/api/sample" },
    ],
  };
  const otherScope: ApprovedScope = {
    ...scope,
    ...second,
    routes: [{ method: "GET", path: "/api/other" }],
  };
  return { targets: [first, second], scopes: [scope, otherScope] } satisfies MockApprovalSnapshot;
}
