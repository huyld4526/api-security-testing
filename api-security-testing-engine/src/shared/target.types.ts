// Hợp đồng nội bộ GĐ 10.1. Tham chiếu từ Portal không tự cấp quyền thực thi.
export interface TargetReference {
  readonly projectId: string;
  readonly targetId: string;
  readonly targetRevision: string;
}

export interface Target extends TargetReference {
  // Chỉ origin chuẩn. Đường dẫn thuộc từng ApprovedRoute.
  readonly baseUrl: string;
}

export interface ScopeReference extends TargetReference {
  readonly scopeId: string;
  readonly scopeRevision: string;
}

export interface ApprovedRoute {
  readonly method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  readonly path: string;
}

// Một bản duyệt gắn các cặp method và path với đúng một phiên bản Target.
// Hiệu lực tại thời điểm sử dụng phải được xác minh từ nguồn tin cậy.
export interface ApprovedScope extends Target, ScopeReference {
  readonly status: "APPROVED";
  readonly validFrom: string;
  readonly expiresAt: string;
  readonly routes: readonly [ApprovedRoute, ...ApprovedRoute[]];
}

export type ScopeRecord = ApprovedScope | (ScopeReference & {
  readonly status: "REVOKED";
  readonly revokedAt: string;
});
