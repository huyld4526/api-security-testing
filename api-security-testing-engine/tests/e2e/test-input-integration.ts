import assert from "node:assert/strict";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { scope as mockScope } from "../../src/isolation/contract.js";
import type { PostmanItem } from "../../src/engines/newman/collection.types.js";
import { MAX_RESOLVED_BYTES } from "../../src/engines/newman/variable-resolver.js";
import { validateCollection } from "../../src/engines/newman/collection.validator.js";
import {
  validateIntegratedInput, type InputIntegrationContext, type InputIntegrationResult,
} from "../../src/engines/newman/input-integration.validator.js";
import {
  MAX_FOLDER_DEPTH, MAX_INPUT_BYTES, MAX_JSON_DEPTH, MAX_JSON_NODES,
} from "../../src/shared/input-limits.js";
import { integratedExample, postmanItem } from "../fixtures/integrated-input.js";

type Failure = Extract<InputIntegrationResult, { valid: false }>["code"];
async function check(input: unknown, context: InputIntegrationContext, code?: Failure) {
  const result = await validateIntegratedInput(input, context);
  const expected = code ? { valid: false, code } : { valid: true };
  // Không in kết quả hay input thô nếu phát hiện dữ liệu thừa.
  assert(isDeepStrictEqual(result, expected), "Sai quyết định hoặc có trường ngoài hợp đồng");
}

test("TC-II-01 Lô tĩnh hợp lệ, hai dự án, folder, header và body, không đổi dữ liệu", async () => {
  for (const index of [0, 1]) {
    const { input, context } = integratedExample(index);
    const items = input.collection.item;
    Object.assign(items[0].request!, {
      auth: { type: "noauth" }, header: [{ key: "Accept", value: "application/json" }],
    });
    if (items[1]) items[1].request!.body = { mode: "raw", raw: '{"demo":1}' };
    input.collection.item = [{ name: "A", item: [{ name: "B", item: items }] }];
    const before = structuredClone(input);
    await check(input, context);
    assert(isDeepStrictEqual(input, before));
  }
});

test("TC-II-02 URL và method tĩnh, thứ tự ưu tiên, raw khớp cấu trúc trước và sau thay biến", async () => {
  const { input, context, target } = integratedExample(0, "https://demo.test");
  input.collection.variable = [{ key: "part", value: "wrong" }, { key: "verb", value: "GET" }];
  input.environment.values = [
    { key: "part", value: "old" }, { key: "part", value: "demo" },
    { key: "part", value: "off", disabled: true }, { key: "part", value: "off", enabled: false },
  ];
  const url = { raw: "{{url}}/api/{{part}}", host: ["{{url}}"], path: ["api", "{{part}}"] };
  input.collection.item = [postmanItem(url, "{{verb}}"), postmanItem(target.baseUrl + "/api/sample", "POST")];
  await check(input, context);
  input.collection.item = [postmanItem({ ...url, path: ["api", "demo"] })];
  await check(input, context, "INVALID_INPUT");
  input.collection.item = [postmanItem({ raw: "{{url}}/{{part}}", host: "{{url}}", path: ["{{part}}"] })];
  input.environment.values.push({ key: "part", value: "api/demo" });
  await check(input, context, "INVALID_URL");
  input.environment.values.push({ key: "alias", value: target.baseUrl + "/api" });
  input.collection.item = [postmanItem({ raw: "{{alias}}/demo", host: "{{alias}}", path: ["demo"] })];
  await check(input, context, "INVALID_URL");
  input.collection.item = [postmanItem({
    raw: "https://demo.test/api/demo", protocol: "https", host: ["demo", "test"], path: ["api", "demo"],
  })];
  await check(input, context);
});

test("TC-II-03 Origin khác sau resolve, prefix giả, cổng, userinfo và URL không chuẩn", async () => {
  const { input, context } = integratedExample(0, "https://demo.test");
  for (const value of ["http://demo.test", "https://demo.test.other", "https://demo.test:444",
    "http://127.0.0.1:30081"]) {
    input.environment.values = [{ key: "other", value }];
    input.collection.item = [postmanItem("{{other}}/api/demo")];
    await check(input, context, "BASE_URL_MISMATCH");
  }
  for (const value of [
    "https://@demo.test/api/demo", "https://actor@demo.test/api/demo", "https://DEMO.test/api/demo",
    "https://demo.test:443/api/demo", "https:///demo.test/api/demo", "{{url}}/api/../api/demo",
    "{{url}}/api/%64emo", "{{url}}\\api\\demo", "{{url}}/api/demo?", "{{url}}/api/demo#",
    "{{url}}/api/demo?q=x", "{{url}}/api/demo#part",
  ]) {
    input.collection.item = [postmanItem(value)];
    await check(input, context, "INVALID_URL");
  }
});

test("TC-II-04 Cấm khai báo biến Target từ mọi nguồn, kể cả biến tắt và giá trị trùng", async () => {
  const { input, context, target } = integratedExample();
  const { collection } = input;
  for (const key of ["url", "url_mail", " URL ", "Url_Mail"]) {
    const variable = [{ key, value: "http://127.0.0.1:30081" }];
    await check({ ...input, environment: { values: variable } }, context, "PROTECTED_TARGET_VARIABLE");
    await check({ ...input, environment: { values: [{ key, value: target.baseUrl, disabled: true }] } },
      context, "PROTECTED_TARGET_VARIABLE");
    await check({ ...input, collection: { ...collection, variable } }, context, "PROTECTED_TARGET_VARIABLE");
    for (const item of [
      { name: "Folder", variable, item: collection.item },
      { ...collection.item[0], variable }, postmanItem({ raw: "{{url}}/api/demo", variable }),
    ]) {
      await check({ ...input, collection: { ...collection, item: [item] } }, context, "PROTECTED_TARGET_VARIABLE");
    }
  }
});

test("TC-II-05 Thiếu biến, biến lồng, vòng, động, mail và biến cục bộ", async () => {
  const { input, context } = integratedExample();
  input.collection.variable = [
    { key: "a", value: "{{a}}" }, { key: "b", value: "{{url}}" }, { key: "c", value: "demo" },
  ];
  input.environment.values = [{ key: "c", value: {} }, { key: "$guid", value: "demo" }];
  for (const name of ["missing", "a", "b", "c", "$guid", "url_mail", ""]) {
    input.collection.item = [postmanItem("{{url}}/api/{{" + name + "}}")];
    await check(input, context, "UNRESOLVED_VARIABLE");
  }
  input.collection.item = [postmanItem("{{url}}/api/demo", "{{missing}}")];
  await check(input, context, "UNRESOLVED_VARIABLE");
  input.collection.item = [{ ...postmanItem("{{url}}/api/{{part}}"), variable: [{ key: "part", value: "demo" }] }];
  await check(input, context, "UNSUPPORTED_FEATURE");
});

test("TC-II-06 Cặp method và path chính xác, không chuẩn hóa chữ hoa hoặc khớp path con", async () => {
  const { input, context } = integratedExample();
  for (const [method, path] of [["POST", "demo"], ["GET", "sample"], ["DELETE", "demo"],
    ["GET", "demo/child"], ["GET", "Demo"], ["GET", "demo/"], ["GET", "*"]]) {
    input.collection.item = [postmanItem("{{url}}/api/" + path, method)];
    await check(input, context, "ROUTE_DENIED");
  }
  for (const method of ["get", "HEAD", "OPTIONS"]) {
    input.collection.item = [postmanItem("{{url}}/api/demo", method)];
    await check(input, context, "INVALID_INPUT");
  }
});

test("TC-II-07 Một quyết định cho cả lô, một lần đọc nguồn, không trả phần đạt", async () => {
  const { input, context } = integratedExample();
  let reads = 0;
  const counted = { ...context, source: {
    async readCurrent(ref: typeof input.scopeReference) {
      reads++;
      return context.source.readCurrent(ref);
    },
  } };
  await check(input, counted);
  assert.equal(reads, 1);
  input.collection.item[1] = { name: "Folder", item: [postmanItem("{{url}}/api/sample")] };
  await check(input, counted, "ROUTE_DENIED");
  assert.equal(reads, 2);
  input.collection.item[1] = postmanItem("http://127.0.0.1:30081/api/other");
  await check(input, counted, "BASE_URL_MISMATCH");
  assert.equal(reads, 2);
});

test("TC-II-08 Đổi revision, thu hồi, hết hạn, mâu thuẫn hoặc mất nguồn giữa hai lần", async () => {
  const { input, context, policy, scope, target, replaceSnapshot } = integratedExample();
  const ref = input.scopeReference;
  await check(input, context);
  await check(input, { ...context, now: () => Date.parse(scope.expiresAt) }, "EXPIRED");
  for (const key of ["projectId", "targetId", "targetRevision"]) {
    await check({ ...input, scopeReference: { ...ref, [key]: "changed" } }, context, "REFERENCE_MISMATCH");
  }
  await check({ ...input, scopeReference: { ...ref, scopeRevision: "8" } }, context, "REVISION_MISMATCH");
  const forged = { ...scope, baseUrl: "http://127.0.0.1:30081" };
  await check(input, { ...context, policy: { ...policy, scope: forged } }, "BASE_URL_MISMATCH");
  replaceSnapshot({ targets: [target], scopes: [{ ...scope, routes: [scope.routes[0]] }] });
  await check(input, context, "SCOPE_MISMATCH");
  replaceSnapshot({ targets: [target], scopes: [{ ...scope, scopeRevision: "8" }] });
  await check(input, context, "REVISION_MISMATCH");
  replaceSnapshot({ targets: [target], scopes: [
    { ...ref, status: "REVOKED", revokedAt: scope.validFrom },
  ] });
  await check(input, context, "REVOKED");
  replaceSnapshot(null);
  await check(input, context, "UNAVAILABLE");
});

test("TC-II-09 Quyền dự án độc lập, không nhận Policy, Target hoặc Grant tự khai", async () => {
  const { input, context, policy, grant, target } = integratedExample();
  const denied = { ...context, readSubjectGrant: () => null };
  await check(input, denied, "SUBJECT_DENIED");
  await check(input, { ...context, readSubjectGrant: integratedExample(1).context.readSubjectGrant }, "SUBJECT_DENIED");
  for (const extra of [{ policy }, { target }, { grant }, { now: 0 }, { subjectId: grant.subjectId }]) {
    await check({ ...input, ...extra }, denied, "INVALID_INPUT");
    await check({ ...input, collection: { ...input.collection, ...extra } }, denied, "UNSUPPORTED_FEATURE");
  }
});

test("TC-II-10 Ngân sách JSON, số request, timeout, cấu trúc và tính năng không hỗ trợ", async () => {
  const { input, context, policy, grant, target } = integratedExample();
  const { collection } = input;
  const item = collection.item[0];
  const withItems = (items: PostmanItem[]) => ({ ...input, collection: { ...collection, item: items } });
  const full = { ...context, policy: { ...policy, limits: grant.limits } };
  await check(withItems(Array(256).fill(item)), full);
  await check(withItems(Array(257).fill(item)), full, "INVALID_LIMITS");
  await check(withItems([item, item, item]), context, "INVALID_LIMITS");
  for (const limits of [
    { ...policy.limits, requestTimeoutMs: 10_001 }, { ...policy.limits, executionTimeoutMs: 90_001 },
    { ...policy.limits, executionTimeoutMs: 4_999 },
  ]) await check(input, { ...context, policy: { ...policy, limits } }, "INVALID_LIMITS");

  let folder: PostmanItem = item;
  for (let i = 0; i < MAX_FOLDER_DEPTH; i++) folder = { name: "Folder", item: [folder] };
  await check(withItems([folder]), context);
  let deep: unknown = {};
  for (let i = 0; i < MAX_JSON_DEPTH; i++) deep = { nested: deep };
  const cyclic: Record<string, unknown> = {};
  cyclic.self = cyclic;
  let accesses = 0;
  const trap = () => { accesses++; throw new Error("demo-marker"); };
  for (const invalid of [
    null, {}, { ...input, collection: "file.json" }, { ...input, environment: { values: [{}] } },
    withItems([]), withItems([{ name: "Empty", item: [] }]), withItems([{ name: "Deep", item: [folder] }]),
    withItems([postmanItem({ raw: "{{url}}/api/demo", host: "{{url}}", path: ["api", "sample"] })]),
    { ...input, collection: new Proxy(collection, { ownKeys: trap }) },
    ...[deep, cyclic, Array(MAX_JSON_NODES).fill(0), "a".repeat(MAX_INPUT_BYTES),
      Object.defineProperty({}, "hidden", { get: trap })].map(extra => ({
      ...input, collection: { ...collection, extra },
    })),
  ]) await check(invalid, context, "INVALID_INPUT");
  assert.equal(accesses, 0);
  // Hai giá trị thay thế cộng lại vượt ngân sách. Với origin literal chỉ
  // thay big, khi đó URL sau thay biến mới vượt giới hạn.
  const environment = { values: [{ key: "big", value: "a".repeat(MAX_RESOLVED_BYTES) }] };
  await check({ ...withItems([postmanItem("{{url}}/{{big}}")]), environment }, context, "UNRESOLVED_VARIABLE");
  await check({ ...withItems([postmanItem(target.baseUrl + "/{{big}}")]), environment }, context, "INVALID_URL");

  const event = [{ listen: "test", script: { exec: ["/* inert fixture */"] } }];
  await check({ ...input, collection: { ...collection, event } }, context, "UNSUPPORTED_FEATURE");
  await check(withItems([{ name: "Folder", item: [item], event }]), context, "UNSUPPORTED_FEATURE");
  for (const patch of [
    { auth: { type: "bearer" } }, { event }, { script: {} }, { proxy: {} }, { certificate: {} },
    { protocolProfileBehavior: {} }, { header: "text" }, { header: [{ key: "Host", value: "demo" }] },
    { header: [{ key: "Accept", value: "x\r\n" }] }, { header: [{ key: "Accept", value: "{{name}}" }] },
    { body: { mode: "file", file: {} } }, { body: { mode: "raw", raw: "{{name}}" } },
  ]) {
    await check(withItems([{ ...item, request: { ...item.request!, ...patch } }]), context, "UNSUPPORTED_FEATURE");
  }
});

test("TC-II-11 Lỗi chỉ trả mã cố định, không phản chiếu input, bí mật giả hoặc exception", async () => {
  const { input, context } = integratedExample();
  const marker = "SYNTHETIC_MARKER";
  const result = await validateIntegratedInput(input, { ...context, source: {
    async readCurrent() { throw new Error(marker); },
  } });
  assert(isDeepStrictEqual(result, { valid: false, code: "UNAVAILABLE" }));
  input.collection.info.name = marker;
  const item = postmanItem("{{url}}/api/demo");
  item.request.header = [{ key: "Authorization", value: marker }];
  input.collection.item = [item];
  await check(input, context, "UNSUPPORTED_FEATURE");
  input.collection.item = [postmanItem("{{url}}/api/demo?token=" + marker)];
  await check(input, context, "INVALID_URL");
  input.collection.item = [postmanItem("{{url}}/api/" + marker)];
  await check(input, context, "ROUTE_DENIED");
  input.collection.item = [postmanItem("{{" + marker + "}}")];
  await check(input, context, "UNRESOLVED_VARIABLE");
});

test("TC-II-12 Profile mock cũ giữ prefix và biến Environment, G10.5 xét cặp chính xác", async () => {
  const { input, context, target } = integratedExample();
  const environment = { values: [{ key: "url", value: target.baseUrl }] };
  input.collection.item = [postmanItem("{{url}}/api/demo/child")];
  assert.equal(validateCollection(input.collection, environment, mockScope).allowed, true);
  await check(input, context, "ROUTE_DENIED");
  await check({ ...input, environment }, context, "PROTECTED_TARGET_VARIABLE");
  input.collection.item = [postmanItem("{{url}}/api/sample", "POST")];
  assert.equal(validateCollection(input.collection, environment, mockScope).allowed, false);
  await check(input, context);
});
