import assert from "node:assert/strict";
import { test } from "node:test";
import type { ApprovalLookup, TrustedApprovalSource } from "../../src/types/approval-source.types.js";
import { MAX_INPUT_BYTES, MAX_JSON_DEPTH, MAX_JSON_NODES } from "../../src/validators/input-limits.js";
import { validateTarget } from "../../src/validators/target.validator.js";
import { createApprovalFixture } from "../fixtures/approved-targets.js";
import { createMockApprovalSource } from "../fixtures/mock-approval-source.js";

function example(index = 0) {
  const data = createApprovalFixture();
  const target = data.targets[index];
  const scope = data.scopes[index];
  const { projectId, targetId, targetRevision, scopeId, scopeRevision } = scope;
  const scopeReference = { projectId, targetId, targetRevision, scopeId, scopeRevision };
  return { ...createMockApprovalSource(data), target, scope, scopeReference, input: { target, scopeReference } };
}

// Mô phỏng adapter độc lập, kể cả dữ liệu trả về sai kiểu ở runtime.
function returning(value: unknown): TrustedApprovalSource {
  return { async readCurrent() { return value as ApprovalLookup; } };
}

// Phải từ chối tại biên input, không được dựa vào việc nguồn không tìm thấy ID.
async function rejectBeforeLookup(inputs: unknown[], code = "INVALID_INPUT") {
  let reads = 0;
  const source: TrustedApprovalSource = {
    async readCurrent() { reads++; return { status: "UNAVAILABLE" }; },
  };
  for (const input of inputs) {
    assert.deepEqual(await validateTarget(input, source), { valid: false, code });
  }
  assert.equal(reads, 0);
}

test("TC-TV-01 Target và ScopeReference hợp lệ, chỉ xác nhận cấu trúc và bản hiện hành", async () => {
  for (const index of [0, 1]) {
    const { input, source, scopeReference } = example(index);
    let reads = 0;
    const result = await validateTarget(input, {
      async readCurrent(ref) {
        reads++;
        assert.deepEqual(ref, scopeReference);
        assert.notEqual(ref, scopeReference);
        return source.readCurrent(ref);
      },
    });
    assert.equal(reads, 1);
    assert.deepEqual(result, { valid: true });
  }
  const { input, target, scope } = example();
  const longestHost = [63, 63, 63, 61].map(size => "a".repeat(size)).join(".");
  for (const baseUrl of ["https://demo.test", "http://localhost:1", "https://[::1]:65535",
    "https://" + longestHost]) {
    const updated = { ...target, baseUrl };
    const source = returning({ status: "FOUND", target: updated, scope: { ...scope, baseUrl } });
    assert.deepEqual(await validateTarget({ ...input, target: updated }, source), { valid: true });
  }
});

test("TC-TV-02 Từ chối ID, revision, cấu trúc và khóa ngoài hợp đồng trước khi đọc nguồn", async () => {
  const { input, target, scopeReference } = example();
  const invalid: unknown[] = [null, [], "text", {}, { target }, { scopeReference },
    { ...input, status: "APPROVED" }, { ...input, target: { ...target, routes: [] } },
    { ...input, scopeReference: { ...scopeReference, baseUrl: target.baseUrl } }];
  for (const part of ["target", "scopeReference"] as const) {
    for (const key of Object.keys(input[part])) {
      const fields = Object.entries(input[part]).filter(([name]) => name !== key);
      invalid.push({ ...input, [part]: Object.fromEntries(fields) });
      for (const value of ["", " ", " id", "id ", "a\u0000b", 2, null, false, [], {}]) {
        invalid.push({ ...input, [part]: { ...input[part], [key]: value } });
      }
    }
  }
  await rejectBeforeLookup(invalid);
});

test("TC-TV-03 Kiểm tra giao thức, hostname, cổng và biểu diễn origin chuẩn", async () => {
  const { input, target } = example();
  const invalid = [
    "ftp://demo.test", "//demo.test", "http://", "http:///demo.test", "https://.",
    "http://bad_label.test", "http://a..test", "http://-a.test", "http://a-.test", "http://a.test.",
    "https://" + "a".repeat(64) + ".test", "https://" + ("a".repeat(63) + ".").repeat(3) + "a".repeat(62),
    "http://127.1", "http://256.0.0.1", "http://[::1", "http://[0:0:0:0:0:0:0:1]",
    "https://DEMO.test", "HTTP://demo.test", " http://demo.test", "http://demo.test\n",
    "https://demo.test:443", "http://demo.test:80", "http://demo.test:",
    "http://demo.test:0", "http://demo.test:01", "http://demo.test:65536", "http://demo.test:abc",
  ];
  await rejectBeforeLookup(invalid.map(baseUrl => ({ ...input, target: { ...target, baseUrl } })));
});

test("TC-TV-04 Không nhận userinfo, path, query, fragment hoặc phản chiếu dữ liệu", async () => {
  const { input, target } = example();
  const invalid = [
    "https://mock:synthetic-marker@demo.test", "http://@demo.test", "http://user@demo.test",
    "http://demo.test/", "http://demo.test/api", "http://demo.test/..", "http://demo.test\\api",
    "http://demo.test?", "http://demo.test?key=synthetic-marker", "http://demo.test#",
    "http://demo.test#synthetic-marker", "http://%64emo.test", "http://{{url}}",
  ];
  await rejectBeforeLookup(invalid.map(baseUrl => ({ ...input, target: { ...target, baseUrl } })));
});

test("TC-TV-05 Địa chỉ đổi phải khớp bản Target và bản duyệt của phiên bản mới", async () => {
  const { input, target, scope, source, replaceSnapshot } = example();
  const changed = { ...target, baseUrl: "http://127.0.0.1:30082" };
  const mismatch = { valid: false, code: "BASE_URL_MISMATCH" };
  assert.deepEqual(await validateTarget({ ...input, target: changed }, source), mismatch);
  for (const record of [
    { target: changed, scope }, { target, scope: { ...scope, ...changed } },
  ]) {
    assert.deepEqual(await validateTarget(input, returning({ status: "FOUND", ...record })), mismatch);
  }

  const next = { ...changed, targetRevision: "3" };
  replaceSnapshot({ targets: [next], scopes: [{ ...scope, ...next, scopeRevision: "8" }] });
  assert.deepEqual(await validateTarget(input, source), { valid: false, code: "REVISION_MISMATCH" });
  const scopeReference = { ...input.scopeReference, targetRevision: "3", scopeRevision: "8" };
  assert.deepEqual(await validateTarget({ target: next, scopeReference }, source), { valid: true });
});

test("TC-TV-06 Không tin FOUND khi sai định danh, revision hoặc thiếu bằng chứng nguồn", async () => {
  const { input, target, scope, scopeReference, source, replaceSnapshot } = example();
  const keys = ["projectId", "targetId", "targetRevision"] as const;
  await rejectBeforeLookup(keys.map(key => ({
    ...input, target: { ...target, [key]: "other" },
  })), "REFERENCE_MISMATCH");
  const found = { status: "FOUND", target, scope };
  for (const field of ["target", "scope"] as const) {
    for (const key of field === "target" ? keys : [...keys, "scopeId", "scopeRevision"]) {
      const changed = { ...found, [field]: { ...found[field], [key]: "other" } };
      assert.deepEqual(await validateTarget(input, returning(changed)),
        { valid: false, code: "APPROVAL_MISMATCH" });
    }
  }
  for (const invalid of [null, { status: "UNKNOWN" }, { status: "FOUND", target },
    { ...found, scope: { ...scope, status: "REVOKED" } }, { ...found, extra: true }]) {
    assert.deepEqual(await validateTarget(input, returning(invalid)),
      { valid: false, code: "INVALID_SOURCE_RECORD" });
  }
  for (const status of ["UNAVAILABLE", "CONFLICT", "NOT_FOUND", "INVALID_REFERENCE"]) {
    assert.deepEqual(await validateTarget(input, returning({ status })), { valid: false, code: status });
  }
  replaceSnapshot({ targets: [target], scopes: [
    { ...scopeReference, status: "REVOKED", revokedAt: "2026-12-18T08:30:00.000Z" },
  ] });
  assert.deepEqual(await validateTarget(input, source), { valid: false, code: "REVOKED" });
  assert.deepEqual(await validateTarget(input, {
    async readCurrent() { throw new Error("synthetic-marker"); },
  }), { valid: false, code: "UNAVAILABLE" });
});

test("TC-TV-07 Giới hạn JSON, dữ liệu vòng, getter và tính bất biến qua lần đọc", async () => {
  const { input, target, scope, scopeReference, source } = example();
  const original = structuredClone(input);
  const cyclic: Record<string, unknown> = { ...target };
  cyclic.self = cyclic;
  let accesses = 0;
  const getter = () => { accesses++; throw new Error("synthetic-marker"); };
  const accessor = Object.defineProperty({ ...target }, "baseUrl", { get: getter });
  const hidden = Object.defineProperty({ ...scopeReference }, "hidden", { get: getter });
  let deep: unknown = {};
  for (let i = 0; i <= MAX_JSON_DEPTH; i++) deep = { nested: deep };
  const huge = "đ".repeat(MAX_INPUT_BYTES / 2);
  await rejectBeforeLookup([
    { ...input, target: cyclic }, { ...input, target: accessor }, { ...input, scopeReference: hidden },
    { ...input, target: new Proxy(target, { ownKeys: getter }) },
    { ...input, scopeReference: { ...scopeReference, scopeId: huge } },
    { ...input, target: deep }, { ...input, target: Array(MAX_JSON_NODES).fill(0) },
  ]);
  const found = { status: "FOUND", target, scope };
  for (const record of [
    { ...found, target: accessor }, { ...found, scope: cyclic },
    { ...found, scope: { ...scope, validFrom: huge } },
  ]) {
    assert.deepEqual(await validateTarget(input, returning(record)),
      { valid: false, code: "INVALID_SOURCE_RECORD" });
  }
  assert.equal(accesses, 0);
  assert.deepEqual(input, original);
  Object.freeze(input);
  Object.freeze(target);
  Object.freeze(scopeReference);
  assert.deepEqual(await validateTarget(input, source), { valid: true });
  assert.deepEqual(await validateTarget(input, {
    async readCurrent(ref) {
      Object.assign(ref, { scopeRevision: "changed" });
      return { status: "FOUND", target, scope: { ...scope, ...ref } };
    },
  }), { valid: false, code: "APPROVAL_MISMATCH" });
  assert.deepEqual(input, original);
});
