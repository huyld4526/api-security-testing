import assert from "node:assert/strict";
import { test } from "node:test";
import type { ApprovalLookup } from "../../src/shared/approval-source.types.js";
import type { ExecutionPolicy } from "../../src/shared/execution-policy.types.js";
import type { ApprovedScope, ScopeRecord } from "../../src/shared/target.types.js";
import { MAX_RESOLVED_BYTES } from "../../src/engines/newman/variable-resolver.js";
import { MAX_INPUT_BYTES, MAX_JSON_DEPTH, MAX_JSON_NODES } from "../../src/shared/input-limits.js";
import {
  validateScopePolicy, type ScopePolicyContext, type ScopePolicyValidationResult,
} from "../../src/security/scope-policy.validator.js";
import { createApprovalFixture } from "../fixtures/approved-targets.js";
import { createMockApprovalSource } from "../fixtures/mock-approval-source.js";

type Failure = Extract<ScopePolicyValidationResult, { valid: false }>["code"];
const now = Date.parse("2026-12-18T08:10:00.000Z");
const ceilings = { maxRequests: 256, requestTimeoutMs: 10_000, executionTimeoutMs: 90_000 };

function example(index = 0) {
  const data = createApprovalFixture();
  const { source, replaceSnapshot } = createMockApprovalSource(data);
  const target = data.targets[index];
  const scope = data.scopes[index];
  const { projectId, targetId, targetRevision, scopeId, scopeRevision } = scope;
  const scopeReference = { projectId, targetId, targetRevision, scopeId, scopeRevision };
  const revoked: ScopeRecord = {
    ...scopeReference, status: "REVOKED", revokedAt: "2026-12-18T08:30:00.000Z",
  };
  const policy: ExecutionPolicy = {
    runId: "run-demo-01", executionId: "ed34dace-14d0-4933-af85-b7e260b367bf",
    subjectId: "actor-demo", scope,
    limits: { maxRequests: 2, requestTimeoutMs: 5_000, executionTimeoutMs: 15_000 },
  };
  const requests = scope.routes.map(route => ({ ...route, target }));
  const input = { scopeReference, policy, requests };
  // Quyền giả độc lập với policy. Không lấy subjectId hoặc hạn mức từ input.
  const grant = {
    ...scopeReference, subjectId: "actor-demo", limits: { ...ceilings },
    validFrom: "2026-01-01T00:00:00.000Z", expiresAt: "2027-01-01T00:00:00.000Z",
  };
  const context: ScopePolicyContext = { source, readSubjectGrant: () => grant, now: () => now };
  return { input, context, grant, data, target, scope, revoked, replaceSnapshot };
}

// Đối chiếu toàn bộ kết quả để phát hiện cả dữ liệu ngoài mã cố định.
async function check(input: unknown, context: ScopePolicyContext, code?: Failure) {
  assert.deepEqual(await validateScopePolicy(input, context), code ? { valid: false, code } : { valid: true });
}

// Phản hồi sai hợp đồng từ adapter được mô phỏng tại biên đọc.
function returning(context: ScopePolicyContext, value: unknown): ScopePolicyContext {
  return { ...context, source: { async readCurrent() { return value as ApprovalLookup; } } };
}

test("TC-SP-01 Đúng chủ thể, dự án, bản duyệt và mọi cặp method, path", async () => {
  for (const index of [0, 1]) {
    const { input, context } = example(index);
    const original = structuredClone(input);
    let reads = 0;
    await check(input, { ...context, source: {
      async readCurrent(ref) {
        reads++;
        assert.deepEqual(ref, original.scopeReference);
        return context.source.readCurrent(ref);
      },
    } });
    assert.equal(reads, 1);
    assert.deepEqual(input, original);
  }
  const { input, context, scope, target, grant, replaceSnapshot } = example();
  const updated: ApprovedScope = { ...scope, scopeRevision: "8", routes: [
    { method: "GET", path: "/" }, { method: "POST", path: "/" },
    { method: "PATCH", path: "/api/v1.0/item_~1" }, { method: "PUT", path: "/api/item-1" },
    { method: "DELETE", path: "/api/item-1" },
  ] };
  replaceSnapshot({ targets: [target], scopes: [updated] });
  const scopeReference = { ...input.scopeReference, scopeRevision: "8" };
  await check({
    scopeReference, policy: { ...input.policy, scope: updated, limits: ceilings },
    requests: updated.routes.map(route => ({ target, ...route })),
  }, { ...context, readSubjectGrant: () => ({ ...grant, ...scopeReference }) });
});

test("TC-SP-02 Không có quyền chủ thể độc lập đúng dự án và Target thì từ chối", async () => {
  const { input, context, grant } = example();
  await check(input, { ...context, readSubjectGrant: () => null }, "SUBJECT_DENIED");
  await check(input, { ...context, readSubjectGrant() { throw new Error("demo-marker"); } }, "SUBJECT_DENIED");
  for (const key of ["subjectId", ...Object.keys(input.scopeReference)]) {
    await check(input, { ...context, readSubjectGrant: () => ({ ...grant, [key]: "other" }) }, "SUBJECT_DENIED");
  }
  await check(input, { ...context, readSubjectGrant: example(1).context.readSubjectGrant }, "SUBJECT_DENIED");
  for (const patch of [
    { validFrom: "2026-12-18T08:10:00.001Z" }, { expiresAt: new Date(now).toISOString() },
    { validFrom: "invalid" }, { expiresAt: "invalid" }, { approved: true },
  ]) {
    await check(input, { ...context, readSubjectGrant: () => ({ ...grant, ...patch }) }, "SUBJECT_DENIED");
  }
  await check({ ...input, policy: { ...input.policy, subjectId: "other" } }, context, "SUBJECT_DENIED");
  await check({ ...input, grant }, { ...context, readSubjectGrant: () => null }, "INVALID_INPUT");
  await check({ ...input, policy: { ...input.policy, authorized: true } }, context, "INVALID_INPUT");
});

test("TC-SP-03 Thiếu duyệt, trạng thái lạ, thu hồi và xung đột đều dừng", async () => {
  const { input, context, target, scope, revoked, replaceSnapshot } = example();
  const found = { status: "FOUND", target, scope };
  for (const status of [undefined, "PENDING", "REJECTED", "OTHER", "REVOKED"]) {
    const invalid = { ...scope, status };
    await check(input, returning(context, { ...found, scope: invalid }), "INVALID_SOURCE_RECORD");
    await check({ ...input, policy: { ...input.policy, scope: invalid } }, context, "INVALID_INPUT");
  }
  await check(input, returning(context, { status: "UNKNOWN" }), "INVALID_SOURCE_RECORD");
  await check(input, returning(context, { status: "INVALID_REFERENCE" }), "INVALID_REFERENCE");
  replaceSnapshot({ targets: [target], scopes: [] });
  await check(input, context, "NOT_FOUND");
  for (const scopes of [[scope, revoked], [revoked, scope], [scope, scope]]) {
    replaceSnapshot({ targets: [target], scopes });
    await check(input, context, "CONFLICT");
  }
  // Thu hồi ngay dù revokedAt muộn hơn đồng hồ hiện tại.
  replaceSnapshot({ targets: [target], scopes: [revoked] });
  await check(input, context, "REVOKED");
  replaceSnapshot(null);
  await check(input, context, "UNAVAILABLE");
  await check(input, { ...context, source: {
    async readCurrent() { throw new Error("demo-marker"); },
  } }, "UNAVAILABLE");
});

test("TC-SP-04 Cửa sổ hiệu lực tính cả đầu và loại đúng mốc cuối", async () => {
  const { input, context, scope } = example();
  const start = Date.parse(scope.validFrom);
  const end = Date.parse(scope.expiresAt);
  const at = (time: number) => ({ ...context, now: () => time });
  await check(input, at(start - 1), "NOT_YET_VALID");
  await check(input, at(start));
  await check(input, at(end - input.policy.limits.executionTimeoutMs));
  await check(input, at(end - 1), "INVALID_LIMITS");
  await check({ ...input, policy: { ...input.policy,
    limits: { maxRequests: 2, requestTimeoutMs: 1, executionTimeoutMs: 1 },
  } }, at(end - 1));
  await check(input, at(end), "EXPIRED");
  await check(input, at(end + 1), "EXPIRED");
});

test("TC-SP-05 UTC chuẩn, ngày thực, khoảng tăng và đồng hồ hợp lệ", async () => {
  const { input, context, target, scope, replaceSnapshot } = example();
  const invalid = [
    "", "2026-02-29T08:00:00.000Z", "2026-02-30T08:00:00.000Z", "2026-12-18T24:00:00.000Z",
    "2026-12-18T08:00:00Z", "2026-12-18T08:00:00.000+00:00", "2026-12-18t08:00:00.000z",
    "2026-12-18T08:00:00.000Z ", "2026-12-18T08:00:60.000Z",
  ];
  for (const patch of [
    ...invalid.flatMap(value => [{ validFrom: value }, { expiresAt: value }]),
    { expiresAt: scope.validFrom }, { validFrom: scope.expiresAt, expiresAt: scope.validFrom },
  ]) {
    const changed = { ...scope, ...patch };
    replaceSnapshot({ targets: [target], scopes: [changed] });
    await check({ ...input, policy: { ...input.policy, scope: changed } }, context, "INVALID_WINDOW");
  }
  replaceSnapshot({ targets: [target], scopes: [scope] });
  for (const time of [NaN, Infinity, now + 0.5, Number.MAX_SAFE_INTEGER]) {
    await check(input, { ...context, now: () => time }, "CLOCK_UNAVAILABLE");
  }
  await check(input, { ...context, now() { throw new Error("demo-marker"); } }, "CLOCK_UNAVAILABLE");
});

test("TC-SP-06 Sai khóa, revision hoặc bản chụp không được tự chuyển phiên bản", async () => {
  const { input, context, target, scope } = example();
  const ref = input.scopeReference;
  await check({ ...input, scopeReference: { ...ref, scopeId: "missing" } }, context, "NOT_FOUND");
  for (const scopeRevision of ["6", "8", "07"]) {
    await check({ ...input, scopeReference: { ...ref, scopeRevision } }, context, "REVISION_MISMATCH");
  }
  for (const key of Object.keys(ref)) {
    const changed = { ...scope, [key]: "other" };
    await check({ ...input, policy: { ...input.policy, scope: changed } }, context, "SCOPE_MISMATCH");
    await check(input, returning(context, { status: "FOUND", target, scope: changed }), "APPROVAL_MISMATCH");
  }
  for (const key of ["projectId", "targetId", "targetRevision"]) {
    await check({ ...input, scopeReference: { ...ref, [key]: "other" } }, context, "REFERENCE_MISMATCH");
  }
  for (const patch of [
    { baseUrl: "http://127.0.0.1:30082" }, { expiresAt: "2026-12-18T10:00:00.000Z" },
    { routes: [...scope.routes].reverse() }, { routes: [...scope.routes, { method: "GET", path: "/mail" }] },
  ]) {
    await check({ ...input, policy: { ...input.policy, scope: { ...scope, ...patch } } }, context, "SCOPE_MISMATCH");
  }
});

test("TC-SP-07 Không ghép method, path hoặc quyền của Target mail và dự án khác", async () => {
  const { input, context, target, scope, replaceSnapshot } = example();
  const mail = { ...target, targetId: "mail", baseUrl: "http://127.0.0.1:30082" };
  replaceSnapshot({ targets: [target, mail], scopes: [
    scope, { ...scope, ...mail, routes: [{ method: "GET", path: "/api/mail" }] },
  ] });
  const [get, post] = input.requests;
  for (const request of [
    { ...get, method: post.method }, { ...post, method: get.method }, { ...get, path: "/api/mail" },
    { ...get, target: mail, path: "/api/mail" }, { ...get, target: example(1).target },
    { ...get, target: { ...target, baseUrl: mail.baseUrl } },
    ...["projectId", "targetId", "targetRevision"].map(key => ({ ...get, target: { ...target, [key]: "other" } })),
  ]) {
    await check({ ...input, requests: [get, request] }, context, "ROUTE_DENIED");
  }
  await check({ ...input, requests: [{ ...get, target: mail }] }, context, "REFERENCE_MISMATCH");
  await check({ ...input, requests: [{ ...get, target: { ...target, baseUrl: mail.baseUrl } }] },
    context, "BASE_URL_MISMATCH");
});

test("TC-SP-08 Path chính xác, phân biệt hoa thường, không giải mã hay khớp mẫu", async () => {
  const { input, context, target, scope, replaceSnapshot } = example();
  const get = input.requests[0];
  const longest = "/" + "a".repeat(MAX_RESOLVED_BYTES - Buffer.byteLength(target.baseUrl) - 1);
  const ambiguous = [
    "", "api/demo", "//api/demo", "/api//demo", "/api/demo/", "/api/./demo", "/api/../demo",
    "/api\\demo", "/api/%64emo", "/api/%2Fdemo", "/api/%252e", "/api/demo?", "/api/demo?q=x",
    "/api/demo#", "/api/demo#part", "/api/*", "/api/:id", "/api/{id}", "/api/{{id}}",
    "/api/[id]", "/api/demo;v=1", "/api/demo\n", "/api/ demo", "/api/đ", longest + "a",
  ];
  for (const path of ["/api", "/api/demo/child", "/api/Demo", "/api/demo2", ...ambiguous]) {
    await check({ ...input, requests: [{ ...get, path }] }, context, "ROUTE_DENIED");
  }
  for (const path of [...ambiguous, longest]) {
    const changed: ApprovedScope = { ...scope, routes: [scope.routes[0], { method: "GET", path }] };
    replaceSnapshot({ targets: [target], scopes: [changed] });
    // Một route sai chưa được yêu cầu vẫn làm hỏng cả bản duyệt.
    await check({ ...input, policy: { ...input.policy, scope: changed }, requests: [get] },
      context, path === longest ? undefined : "INVALID_ROUTES");
  }
});

test("TC-SP-09 Từ chối cả bản sai schema, route trùng, dữ liệu lạ hoặc quá giới hạn", async () => {
  const { input, context, scope, target, grant } = example();
  const { policy, requests } = input;
  const [first, second] = scope.routes;
  const found = { status: "FOUND", target, scope };
  const duplicate = { ...scope, routes: [first, second, first] };
  await check({ ...input, policy: { ...policy, scope: duplicate } },
    returning(context, { ...found, scope: duplicate }), "INVALID_ROUTES");

  for (const patch of [
    { routes: [] }, { routes: null }, { routes: [first, { ...second, extra: true }] },
    { routes: [first, { path: "/" }] }, { routes: [first, { method: "GET" }] },
    ...["get", "HEAD", "OPTIONS", "*", "POST "].map(method => ({ routes: [first, { ...second, method }] })),
    { secret: "demo-marker" },
  ]) {
    const invalid = { ...scope, ...patch };
    await check(input, returning(context, { ...found, scope: invalid }), "INVALID_SOURCE_RECORD");
    await check({ ...input, policy: { ...policy, scope: invalid } }, context, "INVALID_INPUT");
  }
  let accesses = 0;
  const getter = () => { accesses++; throw new Error("demo-marker"); };
  const hidden = Object.defineProperty({ ...grant }, "subjectId", { get: getter });
  await check(input, { ...context, readSubjectGrant: () => hidden }, "SUBJECT_DENIED");
  const oversized = { ...grant, subjectId: "a".repeat(MAX_INPUT_BYTES) };
  await check(input, { ...context, readSubjectGrant: () => oversized }, "SUBJECT_DENIED");
  const invalidScope = Object.defineProperty({ ...scope }, "routes", { get: getter });
  await check(input, returning(context, { ...found, scope: invalidScope }), "INVALID_SOURCE_RECORD");
  const cyclic: Record<string, unknown> = { ...input };
  cyclic.self = cyclic;
  let deep: unknown = {};
  for (let i = 0; i <= MAX_JSON_DEPTH; i++) deep = { nested: deep };
  for (const invalid of [
    null, {}, cyclic, { ...input, policy: { ...policy, scope: invalidScope } },
    new Proxy(input, { ownKeys: getter }), { ...input, requests: [] }, { ...input, requests: deep },
    { ...input, requests: Array(MAX_JSON_NODES).fill(0) },
    { ...input, requests: [{ ...requests[0], method: "get" }] },
    { ...input, requests: [{ ...requests[0], query: "demo-marker" }] },
    { ...input, now }, { ...input, scopeReference: { ...input.scopeReference, status: "APPROVED" } },
    ...[
      { runId: "" }, { subjectId: " actor" }, { executionId: "invalid" }, { scope: null },
      { executionId: "ed34dace-14d0-1933-af85-b7e260b367bf" }, { runId: "a".repeat(MAX_INPUT_BYTES) },
      { limits: { ...policy.limits, extra: true } }, { limits: { ...policy.limits, maxRequests: "2" } },
    ].map(patch => ({ ...input, policy: { ...policy, ...patch } })),
  ]) {
    await check(invalid, context, "INVALID_INPUT");
  }
  assert.equal(accesses, 0);
});

test("TC-SP-10 Đọc lại quyền, nguồn và đồng hồ sau mỗi thay đổi", async () => {
  const { input, context, data, scope, target, revoked, grant, replaceSnapshot } = example();
  let active = true;
  let time = now;
  const current = { ...context, readSubjectGrant: () => active ? grant : null, now: () => time };
  // Mỗi vòng bắt đầu từ cùng fixture để thử một thay đổi độc lập.
  for (const [scopes, code] of [
    [[revoked], "REVOKED"],
    [[{ ...scope, scopeRevision: "8" }], "REVISION_MISMATCH"],
    [[{ ...scope, routes: [scope.routes[0]] }], "SCOPE_MISMATCH"],
  ] as const) {
    replaceSnapshot(data);
    await check(input, current);
    replaceSnapshot({ targets: [target], scopes });
    await check(input, current, code);
  }
  replaceSnapshot(data);
  await check(input, current);
  const next = { ...target, targetRevision: "3", baseUrl: "http://127.0.0.1:30082" };
  replaceSnapshot({ targets: [next], scopes: [{ ...scope, ...next, scopeRevision: "9" }] });
  await check(input, current, "REVISION_MISMATCH");
  replaceSnapshot(data);
  await check(input, current);
  active = false;
  await check(input, current, "SUBJECT_DENIED");
  active = true;
  await check(input, current);
  replaceSnapshot(null);
  await check(input, current, "UNAVAILABLE");
  replaceSnapshot(data);
  await check(input, current);
  // Thời gian trôi trong lúc đọc nguồn. Không dùng giờ lấy trước await.
  await check(input, { ...current, source: { async readCurrent(ref) {
    time = Date.parse(scope.expiresAt);
    return context.source.readCurrent(ref);
  } } }, "EXPIRED");
  await check(input, current, "EXPIRED");
});

test("TC-SP-11 Trần Engine, quyền hẹp hơn, số request và timeout còn lại", async () => {
  const { input, context, grant } = example();
  const withLimits = (limits: ExecutionPolicy["limits"]) => ({ ...input, policy: { ...input.policy, limits } });
  const full = { ...withLimits(ceilings), requests: Array(256).fill(input.requests[0]) };
  await check(full, context);
  await check({ ...full, requests: [...full.requests, input.requests[0]] }, context, "INVALID_INPUT");
  for (const key of ["maxRequests", "requestTimeoutMs", "executionTimeoutMs"] as const) {
    for (const value of [0, -1, 1.5, ceilings[key] + 1]) {
      const limits = { ...ceilings, [key]: value };
      await check(withLimits(limits), context, "INVALID_LIMITS");
      await check(input, { ...context, readSubjectGrant: () => ({ ...grant, limits }) }, "SUBJECT_DENIED");
    }
    const limits = { ...ceilings, [key]: input.policy.limits[key] - 1 };
    const restricted = { ...context, readSubjectGrant: () => ({ ...grant, limits }) };
    const requests = [input.requests[0]];
    await check({ ...input, requests }, restricted, "INVALID_LIMITS");
    await check({ ...withLimits(limits), requests }, restricted);
  }
  await check(withLimits({ ...ceilings, requestTimeoutMs: 2, executionTimeoutMs: 1 }), context, "INVALID_LIMITS");
  await check(withLimits({ ...ceilings, maxRequests: 1 }), context, "INVALID_LIMITS");
  const expiresAt = new Date(now + input.policy.limits.executionTimeoutMs - 1).toISOString();
  await check(input, { ...context, readSubjectGrant: () => ({ ...grant, expiresAt }) }, "INVALID_LIMITS");
});
