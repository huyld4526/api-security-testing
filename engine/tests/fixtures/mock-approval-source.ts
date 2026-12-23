import { z } from "zod";
import type { TrustedApprovalSource } from "../../src/types/approval-source.types.js";
import type { ScopeRecord, ScopeReference, Target } from "../../src/types/target.types.js";
import { strictBoundedJson } from "../../src/validators/input-limits.js";

// Chỉ bộ kiểm thử cung cấp bản chụp này. Không nhận bản ghi phê duyệt từ Portal.
export interface MockApprovalSnapshot {
  readonly targets: readonly Target[];
  readonly scopes: readonly ScopeRecord[];
}

// ApprovedScope cũng có đủ năm trường của ScopeReference trong TypeScript.
// Kiểm tra đúng các khóa tại biên đọc để từ chối dữ liệu tự khai thêm.
const referenceSchema = strictBoundedJson.pipe(z.strictObject({
  projectId: z.string(),
  targetId: z.string(),
  targetRevision: z.string(),
  scopeId: z.string(),
  scopeRevision: z.string(),
})) satisfies z.ZodType<ScopeReference>;

export function createMockApprovalSource(initial: MockApprovalSnapshot) {
  let current: MockApprovalSnapshot | null = structuredClone(initial);

  const source: TrustedApprovalSource = {
    async readCurrent(reference) {
      const snapshot = current;
      if (!snapshot) return { status: "UNAVAILABLE" };
      const parsed = referenceSchema.safeParse(reference);
      if (!parsed.success) return { status: "INVALID_REFERENCE" };
      const ref = parsed.data;

      // Kiểm tra tính duy nhất trước khi so revision. Không để người gọi chọn
      // một bản trong số nhiều bản đang cùng được công bố là hiện hành.
      const sameTarget = (row: Target | ScopeRecord) =>
        row.projectId === ref.projectId && row.targetId === ref.targetId;
      const targets = snapshot.targets.filter(sameTarget);
      const scopes = snapshot.scopes.filter(row => sameTarget(row) && row.scopeId === ref.scopeId);
      if (targets.length > 1 || scopes.length > 1) return { status: "CONFLICT" };
      const [target] = targets;
      const [scope] = scopes;
      if (!target || !scope) return { status: "NOT_FOUND" };
      if (target.targetRevision !== scope.targetRevision) return { status: "CONFLICT" };
      if (ref.targetRevision !== target.targetRevision || ref.scopeRevision !== scope.scopeRevision) {
        return { status: "REVISION_MISMATCH" };
      }
      if (scope.status === "REVOKED") return { status: "REVOKED", scope: structuredClone(scope) };
      if (scope.status !== "APPROVED" || target.baseUrl !== scope.baseUrl) return { status: "CONFLICT" };
      return { status: "FOUND", target: structuredClone(target), scope: structuredClone(scope) };
    },
  };

  // Điều khiển riêng của test. null mô phỏng mất nguồn, không dùng lại dữ liệu cũ.
  function replaceSnapshot(next: MockApprovalSnapshot | null) {
    current = null;
    if (next) current = structuredClone(next);
  }

  return { source, replaceSnapshot };
}
