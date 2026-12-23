import type { ApprovedScope, ScopeRecord, ScopeReference, Target } from "./target.types.js";

// FOUND chỉ xác nhận bản hiện hành. Quyền chủ thể, thời hạn và route cần xét riêng.
export type ApprovalLookup =
  | { readonly status: "FOUND"; readonly target: Target; readonly scope: ApprovedScope }
  | { readonly status: "REVOKED"; readonly scope: Extract<ScopeRecord, { status: "REVOKED" }> }
  | { readonly status: "INVALID_REFERENCE" | "NOT_FOUND" | "CONFLICT" | "UNAVAILABLE" | "REVISION_MISMATCH" };

// Bên gọi chỉ được đọc. Nguồn thật sau này phải xác minh xuất xứ và độ mới của dữ liệu.
export interface TrustedApprovalSource {
  readCurrent(reference: ScopeReference): Promise<ApprovalLookup>;
}
