import assert from "node:assert/strict";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { origin, scope } from "../../src/isolation/contract.js";
import { maxRequests, type Batch } from "../../src/isolation/plan.js";
import {
  normalizeNewmanAssertions, normalizeNewmanResult, type NormalizedNewmanResult,
} from "../../src/results/newman.normalizer.js";
import { runNewman, summarize } from "../../src/engines/newman/newman.runner.js";
import { MAX_RESULT_ASSERTIONS, MAX_RESULT_BYTES, sanitizeResult } from "../../src/results/result.sanitizer.js";
import type { GatewayEvent } from "../../src/shared/gateway.types.js";
import { RunnerError } from "../../src/engines/newman/newman.types.js";
import { MAX_INPUT_BYTES, MAX_JSON_DEPTH, MAX_JSON_NODES } from "../../src/shared/input-limits.js";

// Chỉ dùng dấu thử giả. Không đưa object chứa dấu thử vào thông báo lỗi test.
const marker = "synthetic-only-rs-marker";
const fakeUrl = "http://mock:" + marker + "@127.0.0.1:30080/api?access_token=" + marker;

function fixture(decision: GatewayEvent["decision"] = "ALLOWED", backend: number | null = 200) {
  const plan: Batch = [{ method: "GET", key: "unused", path: "/api", headers: [] }];
  const events = [{ requestIndex: 0, decision, backendStatusCode: backend }];
  const statusCode = decision === "ALLOWED" ? backend ?? 504 : 403;
  const raw = summarize({
    observations: [{ requestIndex: 0, method: "GET", statusCode, responseTime: 8,
      matched: true, timedOut: false }],
    duration: 10, averageResponseTime: 8, failed: 0, failures: 0,
  }, events, plan);
  return normalizeNewmanResult(raw);
}

function equalSafe(input: unknown, expected: NormalizedNewmanResult) {
  const out = sanitizeResult(input);
  assert(out !== null, "Thiếu báo cáo đã lọc");
  assert(!JSON.stringify(out).includes(marker), "Đầu ra chứa dấu thử");
  assert(isDeepStrictEqual(out, expected), "Sai dữ liệu sau khi lọc");
  return out;
}

function reject(input: unknown) {
  assert(sanitizeResult(input) === null, "Phải từ chối toàn bộ báo cáo");
}

function withAssertions(statuses: ("PASSED" | "FAILED" | "SKIPPED")[]) {
  const input = fixture();
  const counts = {
    total: statuses.length, passed: statuses.filter(x => x === "PASSED").length,
    failed: statuses.filter(x => x === "FAILED").length,
    skipped: statuses.filter(x => x === "SKIPPED").length,
  };
  const reduced = normalizeNewmanAssertions(counts, statuses);
  assert(reduced);
  input.summary.assertions = reduced.summary;
  input.requests[0].assertions = reduced.items;
  return input;
}

test("TC-RS-01 giữ nguyên kết quả từ Normalizer và ID", () => {
  const clean = fixture();
  equalSafe(clean, clean);
});

test("TC-RS-02 giữ lỗi trước khi có report và thống kê null", () => {
  for (const input of [new RunnerError("ISOLATION_FAILED"), new RunnerError("EXECUTION_TIMEOUT"),
    new Error(marker), null]) {
    const clean = normalizeNewmanResult(input);
    equalSafe(clean, clean);
  }
});

test("TC-RS-03 cùng HTTP 403, phân biệt Backend với Gateway", () => {
  for (const clean of [fixture("ALLOWED", 403), fixture("BLOCKED", null)]) {
    const out = equalSafe(clean, clean);
    assert.equal(out.requests[0].response?.statusCode, 403);
  }
});

test("TC-RS-04 giữ nguyên redirect, timeout và INCOMPLETE có request", () => {
  for (const clean of [fixture("REDIRECT_BLOCKED", 302), fixture("ALLOWED", null),
    fixture("REDIRECT_BLOCKED", 200)]) equalSafe(clean, clean);
});

test("TC-RS-05 bảo toàn bằng chứng assertion mô phỏng", () => {
  for (const clean of [withAssertions(["PASSED", "FAILED", "SKIPPED"]),
    withAssertions(["SKIPPED"]), withAssertions(["PASSED", "SKIPPED"])]) equalSafe(clean, clean);
});

test("TC-RS-06 token, refresh token, password, session, API key, OTP và client secret", () => {
  const clean = fixture();
  const extra = { access_token: marker, refreshToken: marker, password: marker, sessionId: marker,
    apiKey: marker, otp: marker, client_secret: marker };
  equalSafe({ ...clean, ...extra }, clean);
});

test("TC-RS-07 bỏ Authorization, Cookie và Set-Cookie ở request và response", () => {
  const clean = fixture();
  const input = structuredClone(clean);
  Object.assign(input.requests[0], {
    headers: { Authorization: "Bearer " + marker, Cookie: marker, "X-API-Key": marker },
  });
  Object.assign(input.requests[0].response!, { headers: [{ key: "Set-Cookie", value: marker }] });
  equalSafe(input, clean);
});

test("TC-RS-08 bỏ URL có credentials, query, raw body và Location", () => {
  const clean = fixture("REDIRECT_BLOCKED", 307);
  const input = structuredClone(clean);
  Object.assign(input.requests[0], { url: fakeUrl, query: { token: marker }, body: { raw: marker } });
  Object.assign(input.requests[0].response!, { location: fakeUrl, body: marker });
  equalSafe(input, clean);
});

test("TC-RS-09 biến thể tên trường, Unicode, khóa chưa biết và khóa chứa dấu thử", () => {
  const clean = fixture();
  for (const key of ["ACCESS-TOKEN", "aPi_KeY", "paSSword", "session.id", "mật_khẩu",
    "x-custom", "ToKeN", "AUTHORIZATION", "constructor", marker]) {
    equalSafe({ ...clean, [key]: marker }, clean);
  }
});

test("TC-RS-10 loại message, stack trace và nguyên nhân lỗi lồng nhau", () => {
  const clean = fixture("BLOCKED", null);
  const input = structuredClone(clean);
  Object.assign(input.errors[0], { message: fakeUrl, stack: "Error " + marker, cause: [{ debug: marker }] });
  equalSafe(input, clean);
});

test("TC-RS-11 loại tên và lỗi assertion mà không mất trạng thái", () => {
  const clean = withAssertions(["FAILED"]);
  const input = structuredClone(clean);
  Object.assign(input.requests[0].assertions[0], { name: marker, error: { stack: marker }, actual: marker });
  equalSafe(input, clean);
});

test("TC-RS-12 lọc mọi cấp của summary, timing và scope", () => {
  const clean = fixture();
  const input = structuredClone(clean);
  for (const block of [input.summary, input.summary.scope, input.summary.requests, input.summary.assertions,
    input.timing, input.requests[0].scope]) {
    Object.assign(block!, { extension: [{ nested: { value: marker } }] });
  }
  equalSafe(input, clean);
});

test("TC-RS-13 giá trị tùy ý trong trường được phép làm báo cáo bị từ chối", () => {
  const input = fixture("BLOCKED", null);
  reject({ ...input, status: marker });
  reject({ ...input, errors: [{ requestIndex: 0, code: marker }] });
  const row = input.requests[0];
  for (const diff of [{ method: marker }, { status: marker }, { scope: { ...row.scope, decision: marker } }]) {
    reject({ ...input, requests: [{ ...row, ...diff }] });
  }
});

test("TC-RS-14 không thay ID sai bằng ID mới, không tự chấp nhận engine lạ", () => {
  const clean = fixture();
  for (const executionId of [marker, fakeUrl, null, "", "00000000-0000-0000-0000-000000000000"]) {
    reject({ ...clean, executionId });
  }
  for (const engine of ["unknown", "ZAP", "SCHEMATHESIS", marker]) reject({ ...clean, engine });
});

test("TC-RS-15 không nhận báo cáo thô, chuỗi, lỗi hoặc object thiếu trường", () => {
  for (const value of [null, undefined, marker, new Error(marker), [], {}, JSON.stringify(fixture()),
    { ...fixture(), summary: null }, { ...fixture(), errors: undefined }]) reject(value);
});

test("TC-RS-16 không tự sửa số đếm mâu thuẫn", () => {
  const input = fixture();
  for (const block of [input.summary.scope!, input.summary.requests!, input.summary.assertions!]) {
    Object.assign(block, "allowed" in block ? { allowed: 2 } : { total: 2 });
    reject(input);
    Object.assign(block, "allowed" in block ? { allowed: 1 } : { total: "passed" in block ? 0 : 1 });
  }
});

test("TC-RS-17 từ chối vị trí request, assertion và lỗi không hợp lệ", () => {
  const a = fixture();
  a.requests[0].index = 1;
  reject(a);
  const b = withAssertions(["PASSED"]);
  b.requests[0].assertions[0].index = -1;
  reject(b);
  const c = fixture("BLOCKED", null);
  c.errors[0].requestIndex = 1;
  reject(c);
});

test("TC-RS-18 số âm, vô hạn, sai kiểu, mã HTTP ngoài miền", () => {
  for (const invalid of [-1, NaN, Infinity, "10", Number.MAX_SAFE_INTEGER + 1]) {
    const input = fixture();
    reject({ ...input, timing: { ...input.timing, durationMs: invalid } });
  }
  for (const statusCode of [99, 600, 200.5]) {
    const input = fixture();
    input.requests[0].response!.statusCode = statusCode;
    reject(input);
  }
});

test("TC-RS-19 từ chối trạng thái, mã lỗi và HTTP mâu thuẫn với bằng chứng", () => {
  const clean = fixture();
  reject({ ...clean, requests: [] });
  reject({ ...clean, errors: [{ requestIndex: null, code: "GATEWAY_UNAVAILABLE" }] });
  for (const diff of [{ response: null }, { scope: null }, { status: "FAILED" }]) {
    reject({ ...clean, requests: [{ ...clean.requests[0], ...diff }] });
  }
  const denied = fixture("BLOCKED", null);
  reject({ ...denied, errors: [{ requestIndex: 0, code: "REDIRECT_BLOCKED" }] });
  denied.requests[0].response!.statusCode = 200;
  reject(denied);
});

test("TC-RS-20 không sửa nguồn đóng băng hoặc giữ tham chiếu lồng", () => {
  const clean = fixture();
  const source = { ...clean, meta: marker };
  const snapshot = JSON.stringify(source);
  Object.freeze(source.requests[0].response);
  Object.freeze(source.requests);
  Object.freeze(source);
  const output = equalSafe(source, clean);
  output.requests[0].response!.statusCode = 404;
  output.summary.scope!.allowed = 0;
  assert(JSON.stringify(source) === snapshot);
});

test("TC-RS-21 idempotent sau nhiều lần và sau khi đi qua JSON", () => {
  for (const original of [fixture(), fixture("BLOCKED", null), normalizeNewmanResult(null)]) {
    const once = equalSafe({ ...original, note: marker }, original);
    const twice = equalSafe(once, original);
    equalSafe(JSON.parse(JSON.stringify(twice)), original);
  }
});

test("TC-RS-22 JSON vòng bị từ chối, tham chiếu chung hợp lệ được phép", () => {
  const input = fixture();
  const extra = { data: marker };
  equalSafe({ ...input, a: extra, b: extra }, input);
  Object.assign(input.requests[0], { parent: input });
  reject(input);
});

test("TC-RS-23 không đọc getter kể cả khóa ẩn và trường sẽ bị bỏ", () => {
  let hits = 0;
  for (const key of ["engine", "extension", "then"]) {
    for (const enumerable of [true, false]) {
      const input = fixture();
      Object.defineProperty(key === "engine" ? input : input.requests[0], key, {
        enumerable, get() { hits++; throw new Error(marker); },
      });
      reject(input);
    }
  }
  assert.equal(hits, 0);
});

test("TC-RS-24 proxy không được kích hoạt trap khi lọc", () => {
  let hits = 0;
  const trap = () => { hits++; throw new Error(marker); };
  const value = new Proxy(fixture(), { get: trap, getPrototypeOf: trap, ownKeys: trap });
  reject(value);
  reject({ ...fixture(), extra: value });
  assert.equal(hits, 0);
});

test("TC-RS-25 khóa đặc biệt, symbol và prototype tùy chỉnh", () => {
  const input = fixture();
  reject({ ...input, ["__proto__"]: { x: marker } });
  reject({ ...input, [Symbol("test")]: marker });
  reject(Object.assign(Object.create({ x: marker }), input));
  assert(!Object.hasOwn(Object.prototype, "x"));
});

test("TC-RS-26 mảng thưa, thuộc tính mảng lạ, BigInt và hàm toJSON", () => {
  let calls = 0;
  for (const extra of [new Array(2), Object.assign([1], { other: marker }), 2n,
    { toJSON() { calls++; return marker; } }]) reject({ ...fixture(), extra });
  assert.equal(calls, 0);
});

test("TC-RS-27 giới hạn byte UTF-8 áp dụng cả trước khi loại trường mở rộng", () => {
  reject({ ...fixture(), extra: "đ".repeat(MAX_INPUT_BYTES / 2) });
});

test("TC-RS-28 từ chối vượt độ sâu", () => {
  let extra: unknown = marker;
  for (let i = 0; i < MAX_JSON_DEPTH; i++) extra = [extra];
  reject({ ...fixture(), extra });
});

test("TC-RS-29 từ chối vượt tổng số nút", () => {
  reject({ ...fixture(), extra: Array(MAX_JSON_NODES).fill(0) });
});

test("TC-RS-30 giới hạn request, lỗi và assertion, không cắt bớt report", () => {
  const input = fixture();
  reject({ ...input, requests: Array(maxRequests + 1).fill(input.requests[0]) });
  const failure = fixture("BLOCKED", null);
  reject({ ...failure, errors: Array(2 * maxRequests + 3).fill(failure.errors[0]) });
  reject(withAssertions(Array(MAX_RESULT_ASSERTIONS + 1).fill("SKIPPED")));
});

test("TC-RS-31 không xuất báo cáo vượt kích thước dù từng mảng hợp lệ", () => {
  const input = withAssertions(Array(MAX_RESULT_ASSERTIONS).fill("SKIPPED"));
  assert(Buffer.byteLength(JSON.stringify(input)) > MAX_RESULT_BYTES);
  reject(input);
});

test("TC-RS-32 không ghi console, stdout hoặc stderr cả khi thất bại", t => {
  let writes = 0;
  for (const key of ["log", "error", "warn", "info", "debug"] as const) {
    t.mock.method(console, key, () => { writes++; });
  }
  for (const stream of [process.stdout, process.stderr]) {
    t.mock.method(stream, "write", () => { writes++; return true; });
  }
  try {
    const input = fixture();
    equalSafe({ ...input, password: marker }, input);
    reject({ ...input, engine: marker });
    reject(new Error(marker));
  } finally {
    t.mock.restoreAll();
  }
  assert.equal(writes, 0);
});

test("TC-RS-33 COMPLETED có thời gian mâu thuẫn phải bị từ chối", () => {
  const input = fixture();
  reject({ ...input, timing: { durationMs: 1, averageResponseTimeMs: 8 } });
  reject({ ...input, timing: { durationMs: 10, averageResponseTimeMs: 1 } });
});

test("TC-RS-34 bảo toàn lô tối đa 256 request, không thay đổi thứ tự", () => {
  const input = fixture();
  const row = input.requests[0];
  input.requests = Array.from({ length: maxRequests }, (_, index) => ({ ...row, index }));
  input.timing.durationMs = 10 * maxRequests;
  input.summary.requests!.completed = input.summary.requests!.total = maxRequests;
  input.summary.scope!.allowed = maxRequests;
  equalSafe(input, input);
});

if (process.argv.includes("--docker")) {
  async function run(...paths: string[]) {
    const result = await runNewman({
      info: { name: "Mock" },
      item: paths.map(path => ({ name: "Mock", request: { method: "GET", url: "{{url}}/api/" + path } })),
    }, { values: [{ key: "url", value: origin }] }, scope);
    const normalized = normalizeNewmanResult(result);
    const safe = equalSafe(normalized, normalized);
    return equalSafe({ ...safe, debug: { token: marker } }, normalized);
  }

  test("TC-RS-35 Docker Runner → Normalizer → Sanitizer, HTTP 200 và 403", async () => {
    const safe = await run("main", "forbidden");
    assert.equal(safe.status, "COMPLETED");
    assert.equal(safe.summary.assertions?.status, "NO_TESTS");
    assert.equal(safe.summary.scope?.allowed, 2);
    assert.deepEqual(safe.requests.map(r => r.response?.statusCode), [200, 403]);
  });

  test("TC-RS-36 Docker giữ redirect, lỗi kết nối, timeout và phục hồi", async () => {
    const safe = await run("redirect", "drop", "slow", "main");
    assert.equal(safe.status, "FAILED");
    assert.equal(safe.summary.scope?.redirectBlocked, 1);
    assert.deepEqual(safe.requests.map(r => r.response?.statusCode), [403, 502, 504, 200]);
    assert.deepEqual(safe.errors.map(e => e.code),
      ["REDIRECT_BLOCKED", "UPSTREAM_ERROR", "REQUEST_TIMEOUT"]);
  });
}
