import assert from "node:assert/strict";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { createExecutionPlan, isExecutionPlan, type ExecutionPlanResult } from "../../src/services/execution-plan.js";
import {
  validateIntegratedInput, type InputIntegrationContext,
} from "../../src/validators/input-integration.validator.js";
import { integratedExample, postmanItem } from "../fixtures/integrated-input.js";

type Failure = Extract<ExecutionPlanResult, { valid: false }>["code"];

async function accept(input: unknown, context: InputIntegrationContext) {
  const result = await createExecutionPlan(input, context);
  assert(result.valid && isExecutionPlan(result.plan));
  return result.plan;
}

async function reject(input: unknown, context: InputIntegrationContext, code: Failure) {
  const result = await createExecutionPlan(input, context);
  assert(isDeepStrictEqual(result, { valid: false, code }), "Sai mã lỗi hoặc trả dữ liệu thừa");
}

test("TC-EP-01 Một lần xét toàn lô, giữ Policy, định danh, revision và tuyến đã phân giải", async () => {
  const { input, context, target, policy } = integratedExample();
  input.collection.variable = [{ key: "verb", value: "GET" }, { key: "part", value: "old" }];
  input.environment.values = [{ key: "part", value: "demo" }];
  input.collection.item[0] = postmanItem({
    raw: "{{url}}/api/{{part}}", host: ["{{url}}"], path: ["api", "{{part}}"],
  }, "{{verb}}");
  const before = structuredClone({ input, policy });
  let reads = 0, grants = 0, clocks = 0;
  const plan = await accept(input, {
    ...context,
    source: { readCurrent(ref) { reads++; return context.source.readCurrent(ref); } },
    readSubjectGrant() { grants++; return context.readSubjectGrant(); },
    now() { clocks++; return context.now(); },
  });
  assert.deepEqual([reads, grants, clocks], [1, 1, 1]);
  assert(isDeepStrictEqual({ input, policy }, before));
  assert(isDeepStrictEqual(plan, {
    policy: before.policy,
    requests: [
      { index: 0, method: "GET", origin: target.baseUrl, path: "/api/demo", query: "" },
      { index: 1, method: "POST", origin: target.baseUrl, path: "/api/sample", query: "" },
    ],
  }));
});

test("TC-EP-02 Từ chối quyết định rời, plan tự khai và bản sao kể cả khi đã đóng băng", async () => {
  const { input, context } = integratedExample();
  const decision = await validateIntegratedInput(input, context);
  const plan = await accept(input, context);
  for (const candidate of [
    decision, input.collection, plan, { valid: true, plan }, Object.freeze(structuredClone(plan)),
    { ...input, requests: plan.requests }, Object.create(plan), new Proxy(plan, {}),
  ]) {
    if (candidate !== plan) assert(!isExecutionPlan(candidate));
    await reject(candidate, context, "INVALID_INPUT");
  }
  assert(!isExecutionPlan(null));
});

test("TC-EP-03 Target khác ID hoặc thay địa chỉ cùng revision", async () => {
  const { input, context, scope, target, replaceSnapshot } = integratedExample();
  await reject({ ...input, scopeReference: { ...input.scopeReference, targetId: "other" } },
    context, "REFERENCE_MISMATCH");
  const moved = { ...target, baseUrl: "http://127.0.0.1:30082" };
  replaceSnapshot({ targets: [moved], scopes: [{ ...scope, ...moved }] });
  await reject(input, context, "BASE_URL_MISMATCH");
});

test("TC-EP-04 Tách hai dự án trùng ID cục bộ và revision, không hoán đổi quyền", async () => {
  const first = integratedExample();
  const second = integratedExample(1);
  const plan = await accept(second.input, second.context);
  assert.equal(plan.policy.scope.projectId, second.target.projectId);
  assert.equal(plan.requests[0].origin, second.target.baseUrl);
  await reject(first.input, second.context, "REFERENCE_MISMATCH");
  await reject(second.input, { ...second.context, readSubjectGrant: first.context.readSubjectGrant },
    "SUBJECT_DENIED");
});

test("TC-EP-05 Policy không khớp, thay revision, thu hồi, hết hạn và mất nguồn sau lần đạt", async () => {
  const { input, context, scope, target, policy, replaceSnapshot } = integratedExample();
  await accept(input, context);
  await reject(input, { ...context, policy: { ...policy, subjectId: "other" } }, "SUBJECT_DENIED");
  await reject(input, { ...context, policy: { ...policy, scope: { ...scope, routes: [scope.routes[0]] } } },
    "SCOPE_MISMATCH");
  await reject(input, { ...context, now: () => Date.parse(scope.expiresAt) }, "EXPIRED");
  const next = { ...target, targetRevision: "3" };
  replaceSnapshot({ targets: [next], scopes: [{ ...scope, ...next }] });
  await reject(input, context, "REVISION_MISMATCH");
  replaceSnapshot({ targets: [target], scopes: [{ ...scope, scopeRevision: "8" }] });
  await reject(input, context, "REVISION_MISMATCH");
  replaceSnapshot({ targets: [target], scopes: [
    { ...input.scopeReference, status: "REVOKED", revokedAt: scope.validFrom },
  ] });
  await reject(input, context, "REVOKED");
  replaceSnapshot(null);
  await reject(input, context, "UNAVAILABLE");
});

test("TC-EP-06 Phân biệt đúng method, origin, path và query. Không cắt query để khớp", async () => {
  const { input, context } = integratedExample();
  const plan = await accept(input, context);
  for (const change of [
    { method: "POST" }, { origin: "https://demo.test" }, { path: "/api/sample" }, { query: "?a=1" },
  ]) {
    const requests = [{ ...plan.requests[0], ...change }, plan.requests[1]];
    assert(!isExecutionPlan({ ...plan, requests }));
  }
  for (const [url, method, code] of [
    ["{{url}}/api/demo", "POST", "ROUTE_DENIED"],
    ["https://demo.test/api/demo", "GET", "BASE_URL_MISMATCH"],
    ["{{url}}/api/Demo", "GET", "ROUTE_DENIED"],
    ["{{url}}/api/demo?", "GET", "INVALID_URL"],
    ["{{url}}/api/demo?a=1", "GET", "INVALID_URL"],
  ] as const) {
    input.collection.item[0] = postmanItem(url, method);
    await reject(input, context, code);
  }
  input.collection.item[0] = postmanItem({
    raw: "{{url}}/api/demo?a=1", host: "{{url}}", path: ["api", "demo"], query: [{ key: "a", value: "1" }],
  });
  await reject(input, context, "UNSUPPORTED_FEATURE");
});

test("TC-EP-07 Một request vượt Scope làm hỏng cả lô, không ghép quyền giữa các route", async () => {
  const { input, context } = integratedExample();
  for (const path of ["/api/sample", "/api/other", "/api/demo/child"]) {
    input.collection.item[1] = { name: "Folder", item: [postmanItem("{{url}}" + path)] };
    await reject(input, context, "ROUTE_DENIED");
  }
});

test("TC-EP-08 Áp dụng trần Engine, Policy, quyền chủ thể và thời gian còn lại", async () => {
  const { input, context, policy, grant, scope } = integratedExample();
  const { limits } = policy;
  for (const change of [
    { maxRequests: 1 }, { maxRequests: 257 }, { requestTimeoutMs: 10_001 },
    { executionTimeoutMs: 90_001 }, { executionTimeoutMs: 4_999 },
  ]) {
    await reject(input, { ...context, policy: { ...policy, limits: { ...limits, ...change } } }, "INVALID_LIMITS");
  }
  const last = Date.parse(scope.expiresAt) - limits.executionTimeoutMs;
  await accept(input, { ...context, now: () => last });
  await reject(input, { ...context, now: () => last + 1 }, "INVALID_LIMITS");
  const full = { ...context, policy: { ...policy, limits: { ...grant.limits } } };
  input.collection.item = Array(256).fill(input.collection.item[0]);
  const plan = await accept(input, full);
  assert.equal(plan.requests.length, 256);
  assert.equal(plan.requests[255].index, 255);
  grant.limits.maxRequests = 255;
  await reject(input, full, "INVALID_LIMITS");
  grant.limits.maxRequests = 256;
  input.collection.item.push(input.collection.item[0]);
  await reject(input, full, "INVALID_LIMITS");
});

test("TC-EP-09 Giữ thứ tự folder và lần lặp, không nhận bản đảo, cắt hoặc chèn request", async () => {
  const { input, context, policy } = integratedExample();
  const [get, post] = input.collection.item;
  input.collection.item = [{ name: "Outer", item: [post, { name: "Inner", item: [get] }] }, get];
  const plan = await accept(input, {
    ...context, policy: { ...policy, limits: { ...policy.limits, maxRequests: 3 } },
  });
  assert(isDeepStrictEqual(plan.requests.map(r => [r.index, r.method, r.path]), [
    [0, "POST", "/api/sample"], [1, "GET", "/api/demo"], [2, "GET", "/api/demo"],
  ]));
  const { requests } = plan;
  for (const changed of [[...requests].reverse(), requests.slice(1), [...requests, requests[0]]]) {
    assert(!isExecutionPlan({ policy: plan.policy, requests: changed }));
  }
  assert.throws(() => Array.prototype.reverse.call(requests), TypeError);
});

test("TC-EP-10 Không đọc lại nguồn gốc sau await, khóa sâu dữ liệu kế hoạch", async () => {
  const { input, context, policy, target } = integratedExample();
  const original = structuredClone(policy);
  input.environment.values = [{ key: "part", value: "demo" }];
  input.collection.item[0] = postmanItem("{{url}}/api/{{part}}");
  const plan = await accept(input, {
    ...context, source: {
      async readCurrent(ref) {
        input.collection.item.reverse();
        input.environment.values[0].value = "changed";
        input.scopeReference.scopeRevision = "8";
        Object.assign(policy.limits, { maxRequests: 1 });
        Object.assign(policy.scope, { baseUrl: "https://other.test" });
        return context.source.readCurrent(ref);
      },
    },
  });
  input.collection.item.length = 0;
  Object.assign(policy.scope.routes[0], { path: "/changed" });
  Object.assign(policy, { runId: "changed" });
  assert(isDeepStrictEqual(plan.policy, original));
  assert.equal(plan.requests.length, 2);
  assert.equal(plan.requests[0].path, "/api/demo");
  assert.equal(plan.requests[0].origin, target.baseUrl);
  for (const value of [
    plan, plan.policy, plan.policy.scope, plan.policy.scope.routes, ...plan.policy.scope.routes,
    plan.policy.limits, plan.requests, ...plan.requests,
  ]) assert(Object.isFrozen(value));
  assert(!Reflect.set(plan.requests[0], "path", "/changed"));
  assert(!Reflect.set(plan.policy.scope.routes[0], "method", "DELETE"));
});

test("TC-EP-11 Thiếu dữ liệu, URL mâu thuẫn, getter và vòng tham chiếu", async () => {
  const { input, context, policy } = integratedExample();
  const { collection } = input;
  let accesses = 0;
  const getter = Object.defineProperty({}, "item", { get() { accesses++; return []; } });
  const cycle: Record<string, unknown> = {};
  cycle.self = cycle;
  const bad = postmanItem({ raw: "{{url}}/api/demo", host: "{{url}}", path: ["api", "sample"] });
  for (const candidate of [
    null, {}, { collection, environment: input.environment }, { ...input, collection: getter },
    { ...input, collection: { ...collection, cycle } }, { ...input, collection: { ...collection, item: [bad] } },
    { ...input, collection: { ...collection, item: [{ name: "Empty", item: [] }] } },
  ]) await reject(candidate, context, "INVALID_INPUT");
  assert.equal(accesses, 0);
  await reject(input, { ...context, policy: { ...policy, executionId: "" } }, "INVALID_INPUT");
});

test("TC-EP-12 Không chọn, ghép hoặc dự phòng bằng profile mock và engine", async () => {
  const { input, context, policy } = integratedExample();
  const plan = await accept(input, context);
  assert(!Object.hasOwn(plan, "profile"));
  for (const profile of ["mock", "engine"]) {
    await reject({ ...input, profile }, context, "INVALID_INPUT");
  }
  input.collection.item[1] = postmanItem("{{url}}/identity/api/demo");
  await reject(input, context, "ROUTE_DENIED");
  await reject(input, { ...context, policy: { ...policy, scope: {
    ...policy.scope, routes: [...policy.scope.routes, { method: "GET", path: "/identity/api/demo" }],
  } } }, "SCOPE_MISMATCH");
});

test("TC-EP-13 Chỉ giữ trường định tuyến và Policy, lỗi không phản chiếu bí mật giả", async () => {
  const { input, context } = integratedExample();
  const marker = "SYNTHETIC_EP_MARKER";
  const expected = await accept(input, context);
  input.collection.info.name = marker;
  input.environment.values.push({ key: "private", value: marker });
  const request = input.collection.item[1].request!;
  request.header = [{ key: "Content-Language", value: marker }];
  request.body = { mode: "raw", raw: marker };
  const plan = await accept(input, context);
  assert(isDeepStrictEqual(plan, expected));
  assert(!JSON.stringify(plan).includes(marker));
  await reject(input, { ...context, source: {
    async readCurrent() { throw new Error(marker); },
  } }, "UNAVAILABLE");
  request.header = [{ key: "Authorization", value: marker }];
  await reject(input, context, "UNSUPPORTED_FEATURE");
});
