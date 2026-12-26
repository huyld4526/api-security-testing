import assert from "node:assert/strict";
import { test } from "node:test";
import { origin, scope } from "../../src/isolation/contract.js";
import { maxRequests, type Batch } from "../../src/isolation/plan.js";
import {
  normalizeNewmanAssertions, normalizeNewmanResult,
} from "../../src/results/newman.normalizer.js";
import { runNewman, summarize } from "../../src/engines/newman/newman.runner.js";
import type { GatewayEvent } from "../../src/shared/gateway.types.js";
import { failureCodes, RunnerError, type NewmanResult, type StaticReport } from "../../src/engines/newman/newman.types.js";

// Tạo dữ liệu từ chính summarize của GĐ 5. Không gọi SDK hoặc mạng ở các ca cục bộ.
function fixture(...codes: number[]) {
  const plan: Batch = codes.map(() => ({ key: "unused", method: "GET", path: "/api", headers: [] }));
  const report: StaticReport = {
    observations: codes.map((statusCode, requestIndex) => ({
      requestIndex, method: "GET", statusCode, responseTime: 12, matched: true, timedOut: false,
    })),
    failed: 0, failures: 0, duration: 25 * codes.length, averageResponseTime: 12,
  };
  const events: GatewayEvent[] = codes.map((backendStatusCode, requestIndex) => ({
    requestIndex, decision: "ALLOWED", backendStatusCode,
  }));
  return { plan, events, report };
}

type Fixture = ReturnType<typeof fixture>;
function result({ plan, events, report }: Fixture) {
  return summarize(report, events, plan);
}
function ok() {
  return result(fixture(200));
}
function checkIncomplete(value: unknown) {
  const normalized = normalizeNewmanResult(value);
  assert.equal(normalized.status, "INCOMPLETE");
  assert(normalized.errors.length > 0);
  return normalized;
}

test("TC-RN-01 lô tĩnh hoàn tất, không có assertion và không suy luận lỗ hổng", () => {
  const normalized = normalizeNewmanResult(ok());
  assert.equal(normalized.engine, "NEWMAN");
  assert.match(normalized.executionId, /^[a-f0-9-]{36}$/);
  assert.equal(normalized.status, "COMPLETED");
  assert.deepEqual(normalized.errors, []);
  assert.deepEqual(normalized.summary.assertions,
    { status: "NO_TESTS", total: 0, passed: 0, failed: 0, skipped: 0 });
  assert.deepEqual(normalized.timing, { durationMs: 25, averageResponseTimeMs: 12 });
  assert.deepEqual(normalized.requests[0], {
    index: 0, method: "GET", status: "COMPLETED", assertions: [],
    response: { statusCode: 200, timeMs: 12 },
    scope: { decision: "ALLOWED", backendStatusCode: 200 },
  });
  assert(!("vulnerabilities" in normalized));
});

test("TC-RN-02 HTTP 403, 404, 500, 502 và 504 do Backend trả vẫn là ALLOWED", () => {
  const normalized = normalizeNewmanResult(result(fixture(403, 404, 500, 502, 504)));
  assert.equal(normalized.status, "COMPLETED");
  assert.equal(normalized.summary.scope?.allowed, 5);
  assert.deepEqual(normalized.requests.map(r => r.response?.statusCode), [403, 404, 500, 502, 504]);
  assert.equal(normalized.errors.length, 0);
});

test("TC-RN-03 thời gian bằng 0 hợp lệ và giữ thứ tự request", () => {
  const f = fixture(200, 204);
  f.report.observations[0].responseTime = 0;
  f.report.averageResponseTime = 6;
  const normalized = normalizeNewmanResult(result(f));
  assert.equal(normalized.status, "COMPLETED");
  assert.equal(normalized.requests[0].response?.timeMs, 0);
  assert.equal(normalized.requests[1].index, 1);
});

test("TC-RN-04 Gateway chặn 400 hoặc 403 tách biệt lỗi vận chuyển", () => {
  for (const http of [400, 403]) {
    const f = fixture(http);
    f.events[0] = { decision: "BLOCKED", requestIndex: 0, backendStatusCode: null };
    const normalized = normalizeNewmanResult(result(f));
    assert.equal(normalized.status, "FAILED");
    assert.equal(normalized.summary.scope?.blocked, 1);
    assert.equal(normalized.summary.requests?.failed, 1);
    assert.equal(normalized.summary.requests?.transportFailed, 0);
    assert.deepEqual(normalized.errors, [{ requestIndex: 0, code: "GATEWAY_BLOCKED" }]);
  }
});

test("TC-RN-05 redirect bị chặn giữ mã gốc, 403 quan sát và vị trí lỗi", () => {
  const f = fixture(403, 403, 403);
  f.events[1] = { decision: "REDIRECT_BLOCKED", requestIndex: 1, backendStatusCode: 302 };
  f.events[2] = { decision: "REDIRECT_BLOCKED", requestIndex: 2, backendStatusCode: 307 };
  const normalized = normalizeNewmanResult(result(f));
  assert.equal(normalized.status, "FAILED");
  assert.deepEqual(normalized.requests.map(r => r.scope?.backendStatusCode), [403, 302, 307]);
  assert.deepEqual(normalized.errors.map(e => e.requestIndex), [1, 2]);
  assert.equal(normalized.summary.scope?.redirectBlocked, 2);
});

test("TC-RN-06 502 do mất kết nối Backend", () => {
  const f = fixture(502);
  f.events[0].backendStatusCode = null;
  const normalized = normalizeNewmanResult(result(f));
  assert.equal(normalized.status, "FAILED");
  assert.equal(normalized.errors[0].code, "UPSTREAM_ERROR");
  assert.equal(normalized.requests[0].scope?.decision, "ALLOWED");
});

test("TC-RN-07 504 do Gateway timeout và request tiếp theo thành công", () => {
  const f = fixture(504, 200);
  f.events[0].backendStatusCode = null;
  const normalized = normalizeNewmanResult(result(f));
  assert.equal(normalized.status, "FAILED");
  assert.equal(normalized.errors[0].code, "REQUEST_TIMEOUT");
  assert.deepEqual(normalized.requests.map(r => r.status), ["FAILED", "COMPLETED"]);
});

test("TC-RN-08 timeout trước khi nhận được HTTP response", () => {
  const f = fixture(200);
  f.events[0].backendStatusCode = null;
  f.report.failed = 1;
  f.report.averageResponseTime = null;
  Object.assign(f.report.observations[0], { timedOut: true, statusCode: null, responseTime: null });
  const normalized = normalizeNewmanResult(result(f));
  assert.equal(normalized.status, "FAILED");
  assert.equal(normalized.requests[0].response, null);
  assert.equal(normalized.summary.requests?.transportFailed, 1);
  assert.equal(normalized.errors[0].code, "REQUEST_TIMEOUT");
});

test("TC-RN-09 thiếu response dù Runner khai PASSED", () => {
  const input = ok();
  input.executions[0].statusCode = null;
  const normalized = checkIncomplete(input);
  assert.equal(normalized.requests[0].response, null);
  assert.equal(normalized.errors[0].code, "MISSING_RESPONSE");
});

test("TC-RN-10 thiếu quyết định Gateway, không suy ra từ HTTP", () => {
  const f = fixture(200);
  f.events.length = 0;
  const normalized = checkIncomplete(result(f));
  assert.equal(normalized.summary.scope?.unknown, 1);
  assert.equal(normalized.requests[0].scope, null);
  assert(normalized.errors.some(e => e.code === "GATEWAY_UNAVAILABLE"));
});

test("TC-RN-11 log đảo thứ tự, trùng, thiếu, thừa và không có index", () => {
  const input = result(fixture(200, 201));
  const [a, b] = input.gateway.events;
  for (const events of [[b, a], [a, a], [a], [a, b, a], [a, { ...b, requestIndex: null }]]) {
    checkIncomplete({ ...input, gateway: { ...input.gateway, events } });
  }
});

test("TC-RN-12 quyết định trên request mâu thuẫn với log độc lập", () => {
  const input = ok();
  input.executions[0].gateway = { ...input.gateway.events[0], backendStatusCode: 201 };
  assert.equal(checkIncomplete(input).requests[0].scope, null);
});

test("TC-RN-13 số đếm request, quyết định hoặc lỗi sai", () => {
  const input = ok();
  for (const diff of [{ requests: { total: 2, failed: 0 } },
    { requests: { total: 1, failed: 2 } }, { requests: { total: 1, failed: 1 } },
    { gateway: { ...input.gateway, blocked: 1 } }, { gateway: { ...input.gateway, allowed: 0 } }]) {
    checkIncomplete({ ...input, ...diff });
  }
});

test("TC-RN-14 Runner báo lỗi Newman toàn cục dù mọi response đều có HTTP 200", () => {
  const f = fixture(200);
  f.report.failures = 1;
  const normalized = normalizeNewmanResult(result(f));
  assert.equal(normalized.status, "FAILED");
  assert.deepEqual(normalized.errors, [{ requestIndex: null, code: "NEWMAN_EXECUTION_FAILED" }]);
});

test("TC-RN-15 trạng thái, mã lỗi tổng và từng request không khớp", () => {
  const input = ok();
  checkIncomplete({ ...input, status: "FAILED" });
  checkIncomplete({ ...input, failureCode: "ISOLATION_FAILED" });
  input.executions[0].status = "FAILED";
  checkIncomplete(input);
  input.executions[0].failureCode = "GATEWAY_BLOCKED";
  checkIncomplete(input);
});

test("TC-RN-16 không chấp nhận quyết định BLOCKED hoặc redirect giả", () => {
  for (const decision of ["BLOCKED", "REDIRECT_BLOCKED"] as const) {
    const f = fixture(200);
    f.events[0].decision = decision;
    checkIncomplete(result(f));
  }
});

test("TC-RN-17 không đủ số liệu thời gian hoặc thời gian mâu thuẫn", () => {
  const input = ok();
  for (const diff of [{ duration: -1 }, { duration: 1 }, { duration: Infinity },
    { averageResponseTime: null }, { averageResponseTime: 20 }]) checkIncomplete({ ...input, ...diff });
  input.executions[0].responseTime = null;
  checkIncomplete(input);
  checkIncomplete({ ...result(fixture(200, 201)), duration: 15 });
  checkIncomplete({ ...ok(), averageResponseTime: 13 });
});

test("TC-RN-18 từ chối sai kiểu, thiếu trường, mã HTTP và số đếm ngoài miền", () => {
  const input = ok();
  for (const bad of [null, undefined, {}, [], "PASSED", { ...input, status: "UNKNOWN" },
    { ...input, requests: { total: 1.5, failed: 0 } }, { ...input, executions: [] },
    { ...input, gateway: null }, { ...input, gateway: { ...input.gateway, events: [{}] } }]) {
    assert.equal(checkIncomplete(bad).summary.requests, null);
  }
  for (const invalid of [99, 600, NaN, "200", 101]) {
    const value = ok();
    Object.assign(value.executions[0], { statusCode: invalid });
    checkIncomplete(value);
  }
});

test("TC-RN-19 giới hạn lô, JSON vòng và getter không được đọc", () => {
  const input = ok();
  checkIncomplete({ ...input, executions: Array(maxRequests + 1).fill(input.executions[0]) });
  const cycle = { ...input, parent: {} };
  cycle.parent = cycle;
  checkIncomplete(cycle);
  let accessed = false;
  checkIncomplete({ ...input, get extra() { accessed = true; return "unused"; } });
  assert(!accessed);
});

test("TC-RN-20 không sao chép chuỗi ngoài danh sách cho phép, URL hoặc tên request", () => {
  const marker = "private-marker";
  for (const value of [
    { ...ok(), token: marker }, { ...ok(), failureCode: marker },
    ...["name", "url", "header", "body", "method", "failureCode"].map(field => {
      const input = ok();
      Object.assign(input.executions[0], { [field]: marker });
      return input;
    }),
  ]) {
    const normalized = checkIncomplete(value);
    assert(!JSON.stringify(normalized).includes(marker));
  }
});

test("TC-RN-21 lô tĩnh không chấp nhận số đếm hoặc assertion tự thêm", () => {
  const input = ok();
  input.assertions = { total: 1, passed: 1, failed: 0, skipped: 0 };
  assert.equal(checkIncomplete(input).summary.assertions, null);
  Object.assign(input.executions[0], { assertions: [{ status: "PASSED" }] });
  checkIncomplete(input);
});

test("TC-RN-22 assertion đạt có đủ bằng chứng", () => {
  const a = normalizeNewmanAssertions({ total: 1, passed: 1, failed: 0, skipped: 0 }, ["PASSED"]);
  assert.equal(a?.summary.status, "PASSED");
  assert.deepEqual(a.items, [{ index: 0, status: "PASSED" }]);
});

test("TC-RN-23 assertion thất bại, không kết luận mức độ hoặc lỗ hổng", () => {
  const counts = { total: 3, passed: 1, failed: 1, skipped: 1 };
  const a = normalizeNewmanAssertions(counts, ["PASSED", "FAILED", "SKIPPED"]);
  assert.deepEqual(a?.summary, { ...counts, status: "FAILED" });
  assert.deepEqual(a?.items[1], { index: 1, status: "FAILED" });
});

test("TC-RN-24 bỏ qua toàn bộ hoặc một phần không được báo PASSED", () => {
  assert.equal(normalizeNewmanAssertions({ total: 1, passed: 0, failed: 0, skipped: 1 },
    ["SKIPPED"])?.summary.status, "SKIPPED");
  assert.equal(normalizeNewmanAssertions({ total: 2, passed: 1, failed: 0, skipped: 1 },
    ["PASSED", "SKIPPED"])?.summary.status, "PARTIAL");
});

test("TC-RN-25 thiếu bằng chứng assertion, sai số đếm và trạng thái lạ", () => {
  const counts = { total: 1, passed: 1, failed: 0, skipped: 0 };
  for (const statuses of [[], ["FAILED"], ["SKIPPED"], ["UNKNOWN"], [{}], null]) {
    assert.equal(normalizeNewmanAssertions(counts, statuses), null);
  }
  assert.equal(normalizeNewmanAssertions({ ...counts, total: 0 }, ["PASSED"]), null);
});

test("TC-RN-26 bảo toàn mã RunnerError, không bịa thống kê hoặc thời gian", () => {
  for (const code of failureCodes) {
    const normalized = normalizeNewmanResult(new RunnerError(code));
    assert.notEqual(normalized.status, "COMPLETED");
    assert.equal(normalized.errors[0].code, code);
    assert.equal(normalized.timing.durationMs, null);
    assert.deepEqual(normalized.summary, { requests: null, assertions: null, scope: null });
  }
});

test("TC-RN-27 lỗi preflight, script và lỗi không xác định chỉ trả mã cố định", () => {
  for (const [message, code] of [["PREFLIGHT_BLOCKED", "PREFLIGHT_BLOCKED"],
    ["POSTMAN_SCRIPTS_DISABLED", "INPUT_REJECTED"], ["private-marker", "UNKNOWN_RUNNER_ERROR"]]) {
    const normalized = normalizeNewmanResult(new Error(message));
    assert.equal(normalized.status, "FAILED");
    assert.equal(normalized.errors[0].code, code);
    assert(!JSON.stringify(normalized).includes("private-marker"));
  }
});

test("TC-RN-28 không sửa nguồn hoặc giữ tham chiếu khi nhận bản sao JSON", () => {
  const input: NewmanResult = JSON.parse(JSON.stringify(ok()));
  const before = JSON.stringify(input);
  const normalized = normalizeNewmanResult(input);
  assert.equal(normalized.status, "COMPLETED");
  normalized.requests[0].scope!.backendStatusCode = 204;
  assert(JSON.stringify(input) === before);
});

test("TC-RN-29 trạng thái HTTP khớp nhưng quan sát runtime không khớp kế hoạch", () => {
  const f = fixture(200);
  f.report.observations[0].matched = false;
  assert.equal(checkIncomplete(result(f)).errors[0].code, "EVIDENCE_MISMATCH");
});

test("TC-RN-30 thiếu observation trong lô, không làm mất lỗi của Runner", () => {
  const f = fixture(200, 201);
  f.report.observations.pop();
  const normalized = checkIncomplete(result(f));
  assert.equal(normalized.requests[1].response, null);
  assert(normalized.errors.some(e => e.code === "EVIDENCE_MISMATCH"));
});

if (process.argv.includes("--docker")) {
  async function run(...paths: string[]) {
    const input = {
      info: { name: "Mock" },
      item: paths.map(path => ({ name: "Fixture", request: { method: "GET", url: "{{url}}/api/" + path } })),
    };
    const output = await runNewman(input, { values: [{ key: "url", value: origin }] }, scope);
    return normalizeNewmanResult(output);
  }

  test("TC-RN-31 Docker, lô hợp lệ gồm HTTP 200 và 403 Backend", async () => {
    const normalized = await run("main", "forbidden");
    assert.equal(normalized.status, "COMPLETED");
    assert.equal(normalized.summary.assertions?.status, "NO_TESTS");
    assert.equal(normalized.summary.scope?.allowed, 2);
    assert.deepEqual(normalized.requests.map(r => r.response?.statusCode), [200, 403]);
  });

  test("TC-RN-32 Docker, redirect, mất kết nối, timeout và phục hồi", async () => {
    const normalized = await run("redirect", "drop", "slow", "main");
    assert.equal(normalized.status, "FAILED");
    assert.deepEqual(normalized.errors.map(e => e.code), ["REDIRECT_BLOCKED", "UPSTREAM_ERROR", "REQUEST_TIMEOUT"]);
    assert.deepEqual(normalized.requests.map(r => r.response?.statusCode), [403, 502, 504, 200]);
    assert.equal(normalized.summary.scope?.redirectBlocked, 1);
    assert.equal(normalized.summary.requests?.completed, 1);
  });
}
