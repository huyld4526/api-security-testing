import assert from "node:assert/strict";
import { test } from "node:test";
import type { ScopeRecord, ScopeReference } from "../../src/shared/target.types.js";
import { createApprovalFixture } from "../fixtures/approved-targets.js";
import { createMockApprovalSource } from "../fixtures/mock-approval-source.js";

function referenceOf(record: ScopeRecord): ScopeReference {
  const { projectId, targetId, targetRevision, scopeId, scopeRevision } = record;
  return { projectId, targetId, targetRevision, scopeId, scopeRevision };
}

test("TC-TS-01 Đọc đúng một Target và Scope hiện hành theo đủ ba ID", async () => {
  const { targets: [target], scopes: [scope] } = createApprovalFixture();
  const another = { ...target, targetId: "other-api" };
  const { source } = createMockApprovalSource({
    targets: [another, target],
    scopes: [{ ...scope, ...another }, { ...scope, scopeId: "other-scope" }, scope],
  });
  const ref = referenceOf(scope);
  assert.deepEqual(await source.readCurrent(ref), { status: "FOUND", target, scope });
  for (const key of ["projectId", "targetId", "scopeId"]) {
    assert.deepEqual(await source.readCurrent({ ...ref, [key]: "missing" }), { status: "NOT_FOUND" });
  }
});

test("TC-TS-02 Hai dự án trùng ID cục bộ và revision vẫn trả đúng dữ liệu riêng", async () => {
  const { targets, scopes } = createApprovalFixture();
  const { source } = createMockApprovalSource({ targets, scopes });
  const first = referenceOf(scopes[0]);
  const second = referenceOf(scopes[1]);
  assert.notEqual(first.projectId, second.projectId);
  assert.deepEqual({ ...first, projectId: second.projectId }, second);
  const results = await Promise.all([source.readCurrent(second), source.readCurrent(first)]);
  assert.deepEqual(results, [
    { status: "FOUND", target: targets[1], scope: scopes[1] },
    { status: "FOUND", target: targets[0], scope: scopes[0] },
  ]);
});

test("TC-TS-03 Thiếu, mất nguồn hoặc mâu thuẫn không trả bản mặc định hay bản cũ", async () => {
  const { targets, scopes } = createApprovalFixture();
  const [target] = targets;
  const [scope] = scopes;
  const ref = referenceOf(scope);
  const { source, replaceSnapshot } = createMockApprovalSource({ targets, scopes });
  assert.equal((await source.readCurrent(ref)).status, "FOUND");
  replaceSnapshot(null);
  assert.deepEqual(await source.readCurrent(ref), { status: "UNAVAILABLE" });
  for (const missing of [{ targets: [], scopes }, { targets, scopes: [] }]) {
    replaceSnapshot(missing);
    assert.deepEqual(await source.readCurrent(ref), { status: "NOT_FOUND" });
  }
  const revoked: ScopeRecord = { ...ref, status: "REVOKED", revokedAt: "2026-12-18T08:30:00.000Z" };
  for (const conflict of [
    { targets: [...targets, { ...target, targetRevision: "3" }], scopes },
    { targets, scopes: [...scopes, { ...scope, scopeRevision: "8" }] },
    { targets, scopes: [revoked, scope] },
    { targets, scopes: [scope, revoked] },
    { targets, scopes: [{ ...scope, targetRevision: "1" }] },
    { targets, scopes: [{ ...scope, baseUrl: targets[1].baseUrl }] },
  ]) {
    replaceSnapshot(conflict);
    assert.deepEqual(await source.readCurrent(ref), { status: "CONFLICT" });
  }
});

test("TC-TS-04 Portal không thể tự khai APPROVED hoặc cấp thêm quyền", async () => {
  const data = createApprovalFixture();
  const { source } = createMockApprovalSource(data);
  const [scope] = data.scopes;
  const ref = referenceOf(scope);
  const forged = { ...ref, status: "APPROVED", routes: [{ method: "DELETE", path: "/api/demo" }] };
  const unexpected = { ...ref, get baseUrl() { throw new Error("Không được gọi getter"); } };
  for (const input of [scope, forged, { ...forged, scopeId: "missing" }, unexpected]) {
    assert.deepEqual(await source.readCurrent(input), { status: "INVALID_REFERENCE" });
  }
  assert.deepEqual(await source.readCurrent(ref), { status: "FOUND", target: data.targets[0], scope });
});

test("TC-TS-05 Bản gốc, bản công bố và kết quả đọc không dùng chung tham chiếu", async () => {
  const data = createApprovalFixture();
  const expected = structuredClone(data);
  const ref = referenceOf(data.scopes[0]);
  const { source, replaceSnapshot } = createMockApprovalSource(data);
  // Mô phỏng mã JavaScript sửa dữ liệu dù TypeScript đã khai báo readonly.
  Object.assign(data.scopes[0].routes[0], { path: "/changed" });
  const first = await source.readCurrent(ref);
  assert.equal(first.status, "FOUND");
  assert.deepEqual(first.scope, expected.scopes[0]);
  Object.assign(first.target, { targetId: "changed" });
  Object.assign(first.scope.routes[0], { method: "DELETE" });
  assert.deepEqual(await source.readCurrent(ref), {
    status: "FOUND", target: expected.targets[0], scope: expected.scopes[0],
  });
  assert.equal(data.targets[0].targetId, ref.targetId);
  assert.equal(data.scopes[0].routes[0].method, "GET");
  replaceSnapshot(expected);
  expected.scopes.length = 0;
  assert.equal((await source.readCurrent(ref)).status, "FOUND");
});

test("TC-TS-06 Đổi phiên bản Target, Scope rồi thu hồi không dùng lại quyền cũ", async () => {
  const data = createApprovalFixture();
  const { source, replaceSnapshot } = createMockApprovalSource(data);
  const [scope] = data.scopes;
  const old = referenceOf(scope);
  assert.equal((await source.readCurrent(old)).status, "FOUND");

  const revised = { ...scope, scopeRevision: "8" };
  replaceSnapshot({ targets: data.targets, scopes: [revised] });
  assert.deepEqual(await source.readCurrent(old), { status: "REVISION_MISMATCH" });
  assert.equal((await source.readCurrent(referenceOf(revised))).status, "FOUND");

  const target = { ...data.targets[0], targetRevision: "3", baseUrl: "http://127.0.0.1:30082" };
  const updated = { ...revised, ...target, scopeRevision: "9" };
  const ref = referenceOf(updated);
  replaceSnapshot({ targets: [target], scopes: [updated] });
  assert.deepEqual(await source.readCurrent({ ...ref, targetRevision: old.targetRevision }),
    { status: "REVISION_MISMATCH" });
  assert.deepEqual(await source.readCurrent(ref), { status: "FOUND", target, scope: updated });

  const revoked: ScopeRecord = { ...ref, status: "REVOKED", revokedAt: "2026-12-18T08:30:00.000Z" };
  replaceSnapshot({ targets: [target], scopes: [revoked] });
  assert.deepEqual(await source.readCurrent(ref), { status: "REVOKED", scope: revoked });
  assert.deepEqual(await source.readCurrent(old), { status: "REVISION_MISMATCH" });
});
