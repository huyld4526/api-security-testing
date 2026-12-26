import assert from "node:assert/strict";
import { staticInput, useCrApi } from "../fixtures/static-input.js";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";

import { defaultScope as scope } from "../../src/security/scope.config.js";
import type {
  PostmanCollection,
  PostmanItem,
  PostmanRequest,
} from "../../src/engines/newman/collection.types.js";
import { MAX_RESOLVED_BYTES } from "../../src/engines/newman/variable-resolver.js";
import { validateCollection } from "../../src/engines/newman/collection.validator.js";
import {
  MAX_FOLDER_DEPTH,
  MAX_INPUT_BYTES,
  MAX_JSON_DEPTH,
  MAX_JSON_NODES,
} from "../../src/shared/input-limits.js";
import { collectionSchema, validateInput } from "../../src/engines/newman/input.validator.js";

const base = scope.allowedOrigins[0];
const environment = { values: [{ key: "url", value: base }] };
const path = "/identity/api/users";

function fixture(url: PostmanRequest["url"] = "{{url}}" + path): PostmanCollection {
  return {
    info: { name: "Mock" },
    item: [{ name: "Users", request: { method: "GET", url } }],
  };
}

function check(collection: unknown) {
  return validateInput({ collection, environment, scope });
}

function preflight(collection: PostmanCollection) {
  return validateCollection(collection, environment, scope);
}

// Thống kê tĩnh trên fixture có mỗi lời gọi pm.test ở đầu dòng.
// Không import Newman, không nạp hoặc chạy mã nguồn của collection.
function countFixture(collection: PostmanCollection) {
  let requests = 0;
  let events = 0;
  let calls = 0;
  function visit(node: PostmanCollection | PostmanItem) {
    if (node.request) requests++;
    for (const { script } of node.event ?? []) {
      events++;
      const source = Array.isArray(script.exec) ? script.exec.join("\n") : script.exec;
      calls += source.match(/^\s*pm\.test\s*\(/gm)?.length ?? 0;
    }
    node.item?.forEach(visit);
  }
  visit(collection);
  return { requests, events, calls };
}

test(`TC-PV-01 ${useCrApi ? "crAPI" : "fixture tổng hợp"} giữ nguyên cả JSON, 49 request, 97 event, 58 pm.test`, () => {
  const original = staticInput().collection;
  const result = check(structuredClone(original));
  assert(result.valid);
  // Không dùng assertion in diff JSON có thể chứa dữ liệu nhạy cảm.
  assert(isDeepStrictEqual(original, result.data.collection));
  for (const data of [original, result.data.collection]) {
    assert.deepEqual(countFixture(data), { requests: 49, events: 97, calls: 58 });
  }
});

test("TC-PV-02 Giữ folder, metadata, auth, header, body và script ở ba cấp", () => {
  const event = [{
    listen: "prerequest",
    script: { type: "text/javascript", exec: ["throw new Error('must not run')"] },
  }];
  const collection = fixture();
  collection.auth = { type: "noauth" };
  collection.info.description = "description";
  collection.event = event;
  collection.variable = [{ key: "n", value: 1, type: "number" }];
  const leaf = collection.item[0];
  leaf.event = structuredClone(event);
  leaf.request!.header = [{ key: "X-Mock", value: "demo", disabled: false }];
  leaf.request!.auth = { type: "noauth" };
  leaf.request!.body = { mode: "raw", raw: "{}", options: { raw: { language: "json" } } };
  collection.item = [{
    name: "Folder",
    event: structuredClone(event),
    variable: [{ key: "local", value: "demo" }],
    item: [{ name: "Nested", item: [leaf] }],
  }];
  const input = {
    collection,
    scope,
    environment: { id: "demo", values: [{ key: "flag", value: false, type: "boolean" }] },
  };
  const result = validateInput(input);
  assert(result.valid);
  assert(isDeepStrictEqual(input, result.data));
  assert(preflight(collection).allowed);
});

test("TC-PV-03 Dữ liệu đã kiểm tra không chia sẻ metadata với nguồn", () => {
  const collection = fixture();
  const metadata = { nested: { count: 1 } };
  collection.metadata = metadata;
  const result = check(collection);
  assert(result.valid);
  metadata.nested.count++;
  assert.deepEqual(result.data.collection.metadata, { nested: { count: 1 } });
});

test("TC-PV-04 Từ chối header, body, auth sai kiểu", () => {
  for (const invalid of [
    { header: [{ key: "X", value: 1 }] },
    { body: { mode: "raw", raw: false } },
    { auth: { type: 123 } },
  ]) {
    const collection = fixture();
    Object.assign(collection.item[0].request!, invalid);
    assert(!check(collection).valid);
  }
});

test("TC-PV-05 Từ chối event, script và variable sai cấu trúc", () => {
  for (const invalid of [
    { event: {} },
    { event: [{ listen: "test", script: { exec: [42] } }] },
    { event: [{ listen: "test" }] },
    { variable: [{ key: "  ", value: "bad" }] },
    { variable: [{ key: "no-value" }] },
  ]) assert(!check({ ...fixture(), ...invalid }).valid);
});

test("TC-PV-06 Item phải là request hoặc folder", () => {
  const collection = fixture();
  collection.item[0].item = [];
  assert(!check(collection).valid);
  assert(!preflight(collection).allowed);
  collection.item = [{ name: "invalid" }];
  assert(!check(collection).valid);
  collection.item = [{ name: "empty folder", item: [] }];
  assert(!preflight(collection).allowed);
});

test("TC-PV-07 Biên kích thước tính cả ký tự UTF-8", () => {
  const collection = { ...fixture(), note: "é" };
  const size = Buffer.byteLength(JSON.stringify({ collection, environment, scope }));
  collection.note += "x".repeat(MAX_INPUT_BYTES - size);
  assert(check(collection).valid);
  collection.note += "a";
  assert(!check(collection).valid);
});

test("TC-PV-08 Giới hạn độ sâu folder trước khi preflight", () => {
  const collection = fixture();
  function wrap() {
    collection.item = [{ name: "Folder", item: collection.item }];
  }
  for (let i = 0; i < MAX_FOLDER_DEPTH; i++) wrap();
  assert(preflight(collection).allowed);
  wrap();
  assert(!check(collection).valid);
  assert(!preflight(collection).allowed);
});

test("TC-PV-09 Chặn JSON lồng sâu trước Zod kể cả trong metadata", () => {
  const collection = fixture();
  let nested: unknown = 0;
  for (let i = 0; i < MAX_JSON_DEPTH - 2; i++) nested = [nested];
  collection.extra = nested;
  assert(check(collection).valid);
  collection.extra = [nested];
  assert(!check(collection).valid);
  for (let i = 0; i < 10_000; i++) nested = [nested];
  collection.extra = nested;
  assert(!collectionSchema.safeParse(collection).success);
  assert(!preflight(collection).allowed);
});

test("TC-PV-10 Chặn số nút quá lớn và tham chiếu vòng", () => {
  const collection = fixture();
  collection.extra = Array(MAX_JSON_NODES).fill(0);
  assert(!check(collection).valid);
  collection.extra = collection;
  assert(!check(collection).valid);
});

const structured = {
  raw: base + path + "?id=1&id=2#part",
  protocol: "http",
  host: ["127", "0", "0", "1"],
  port: "30080",
  path: ["identity", "api", "users"],
  query: [
    { key: "id", value: "1" },
    { key: "off", value: "x", disabled: true },
    { key: "id", value: "2" },
  ],
  hash: "part",
};

test("TC-PV-11 URL có cấu trúc, query lặp, tham số tắt và fragment", () => {
  assert(preflight(fixture(structured)).allowed);
  assert(preflight(fixture({ raw: base + path })).allowed);
  assert(preflight(fixture({
    raw: "{{url}}" + path, host: "{{url}}", path,
  })).allowed);
});

test("TC-PV-12 Từ chối protocol, host, port, path, query và hash lệch raw", () => {
  for (const mismatch of [
    { protocol: "https" }, { host: ["localhost"] }, { port: "1" },
    { path: ["identity", "api"] }, { query: [] }, { hash: "different" },
    { host: ["127.0.0.1:30080"] }, { auth: { type: "noauth" } },
  ]) {
    const collection = fixture({ ...structured, ...mismatch });
    assert(!check(collection).valid);
    const result = preflight(collection);
    assert(!result.allowed && result.inputErrors?.length);
  }
});

test("TC-PV-13 Không chấp nhận path và host sai kiểu", () => {
  for (const invalid of [{ host: 12 }, { path: [12] }, { query: "x" }]) {
    assert(!check(fixture(Object.assign({}, structured, invalid))).valid);
  }
});

test("TC-PV-14 Resolve method và URL theo environment trước khi kiểm tra scope", () => {
  const collection = fixture();
  collection.variable = [
    { key: "url", value: "http://127.0.0.1:1" },
    { key: "method", value: "GET" },
  ];
  collection.item[0].request!.method = "{{method}}";
  assert(preflight(collection).allowed);
  collection.item[0].request!.method = "{{unknown}}";
  assert(!preflight(collection).allowed);
});

test("TC-PV-15 Từ chối biến thiếu, động, vòng, lồng và tham số path", () => {
  for (const name of ["{{missing}}", "{{$guid}}", "{{a}}", "{{b}}", "{{}}", ":id"]) {
    const collection = fixture("{{url}}" + path + "/" + name);
    collection.variable = [{ key: "a", value: "{{a}}" }, { key: "b", value: "{{url}}" }];
    assert(!preflight(collection).allowed);
  }
});

test("TC-PV-16 Giới hạn URL gốc và sau khi thay biến", () => {
  const prefix = base + path + "?q=";
  const value = "x".repeat(MAX_RESOLVED_BYTES - prefix.length);
  const collection = fixture(prefix + "{{q}}");
  collection.variable = [{ key: "q", value }];
  assert(preflight(collection).allowed);
  collection.variable[0].value = value + "x";
  assert(!preflight(collection).allowed);
  assert(!check(fixture(prefix + value + "x")).valid);
});

test("TC-PV-17 Từ chối URL mơ hồ trước khi URL parser chuẩn hóa", () => {
  for (const suffix of ["/../api", "/%2e%2e/api", "/./a", "/a\\b", "/x\ny"]) {
    assert(!preflight(fixture(base + path + suffix)).allowed);
  }
});

test("TC-PV-18 Thay biến không được tách thêm segment hoặc query", () => {
  const collection = fixture({
    raw: "{{url}}/identity/api/{{id}}?q={{q}}",
    host: ["{{url}}"],
    path: ["identity", "api", "{{id}}"],
    query: [{ key: "q", value: "{{q}}" }],
  });
  for (const [id, q, expected] of [
    ["users", "a", true],
    ["users/other", "a", false],
    ["users", "a&extra=1", false],
  ] as const) {
    collection.variable = [{ key: "id", value: id }, { key: "q", value: q }];
    assert(check(collection).valid);
    assert.equal(preflight(collection).allowed, expected);
  }
});

test("TC-PV-19 Biến folder không làm sai kết quả của request cùng cấp", () => {
  const collection = fixture();
  collection.item.push({
    name: "Nested",
    variable: [{ key: "url", value: "local" }],
    item: fixture().item,
  }, ...fixture().item);
  const result = preflight(collection);
  assert(!result.allowed);
  assert.deepEqual(result.results.map(r => r.allowed), [true, false, true]);
});

test("TC-PV-20 Từ chối URL tuyệt đối và method sai định dạng", () => {
  assert(!check(fixture("not a URL")).valid);
  const collection = fixture();
  collection.item[0].request!.method = "GET POST";
  assert(!check(collection).valid);
});

test("TC-PV-21 Từ chối dữ liệu ngoài JSON và không gọi getter", () => {
  const collection = fixture();
  let invoked = false;
  Object.defineProperty(collection, "metadata", {
    enumerable: true,
    get() { invoked = true; return "unexpected"; },
  });
  assert(!check(collection).valid);
  assert(!invoked);
  for (const extra of [Infinity, NaN, undefined, 1n, new Date()]) {
    assert(!check({ ...fixture(), extra }).valid);
  }
});
