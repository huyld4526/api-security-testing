import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import newman, { type NewmanRunOptions } from "newman";
import { withScopeGateways } from "../../src/security/gateway-session.js";

import { origin, scope } from "../../src/isolation/contract.js";
import { dockerProject } from "../../src/isolation/docker-project.js";
import { executePrepared, installPlan, withProject } from "../../src/isolation/execution.js";
import { batch, limits, maxRequests, registration, type Batch } from "../../src/isolation/plan.js";
import { runStaticCollection } from "../../src/engines/newman/newman-runtime.js";
import { runNewman, summarize } from "../../src/engines/newman/newman.runner.js";
import type { PostmanCollection, PostmanItem } from "../../src/engines/newman/collection.types.js";
import type { GatewayEvent } from "../../src/shared/gateway.types.js";
import type { StaticReport } from "../../src/engines/newman/newman.types.js";

const env = { values: [
  { key: "url", value: origin },
  { key: "url_mail", value: origin + "/mailhog" },
] };
function item(url: string, method = "GET"): PostmanItem {
  return { name: "Mock", request: { url, method } };
}
function collection(...items: PostmanItem[]): PostmanCollection {
  return { info: { name: "Offline" }, item: items };
}
function request(path = "/api/main"): Batch[number] {
  return { method: "GET", headers: [], key: randomUUID(), path };
}
function example() {
  const plan = [request(), request("/api/probe")];
  const events: GatewayEvent[] = plan.map((_, requestIndex) => ({
    requestIndex, decision: "ALLOWED", backendStatusCode: 200,
  }));
  const report: StaticReport = {
    duration: 15, averageResponseTime: 5, failures: 0, failed: 0,
    observations: plan.map(({ method }, requestIndex) => ({
      requestIndex, matched: true, timedOut: false, method, responseTime: 5, statusCode: 200,
    })),
  };
  return { plan, events, report };
}

test("TC-RE-01 từ chối dữ liệu sai và biến thiếu trước Docker", async () => {
  await assert.rejects(runNewman(collection({ name: "invalid" }), env), /INPUT_VALIDATION_FAILED/);
  await assert.rejects(runNewman(collection(item("{{missing}}/api")), env), /PREFLIGHT_BLOCKED/);
});

test("TC-RE-02 không mở rộng đích dựa vào scope truyền vào", async () => {
  const other = "http://127.0.0.1:1";
  await assert.rejects(runNewman(collection(item(other + "/api")), env, {
    ...scope, allowedOrigins: [other],
  }), /ISOLATED_SCOPE_REQUIRED/);
});

test("TC-RE-03 từ chối script, tùy chọn proxy và tiêu đề nội bộ", async () => {
  const leaf = item("{{url}}/api");
  const event = [{ listen: "test", script: { exec: ["// inert"] } }];
  await assert.rejects(runNewman({ ...collection(leaf), event }, env, scope), /POSTMAN_SCRIPTS_DISABLED/);
  for (const option of [{ proxy: {} }, { header: [{ key: "X-Engine-Request-Id", value: "mock" }] }]) {
    const entry = item("{{url}}/api");
    Object.assign(entry.request!, option);
    await assert.rejects(runNewman(collection(entry), env, scope), /UNSUPPORTED_/);
  }
});

test("TC-RE-04 giới hạn kích thước lô và chỉ nhận dữ liệu tĩnh", async () => {
  const entries = Array.from({ length: maxRequests + 1 }, () => item("{{url}}/api"));
  await assert.rejects(runNewman(collection(...entries), env, scope), /INVALID_EXECUTION_PLAN/);
  for (const option of [{ event: [] }, { headers: [{ key: "Host", value: "mock" }] },
    { body: { mode: "file" } }, { path: "//invalid" }, { path: "/api/{{dynamic}}" }]) {
    assert(!batch.safeParse([{ ...request(), ...option }]).success);
  }
});

test("TC-RE-05 Gateway kiểm tra riêng profile, phương thức, đường dẫn và mã trùng", () => {
  const { key, method, path } = request();
  const route = { key, method, path };
  assert(registration.safeParse({ profile: "mock", routes: [route] }).success);
  for (const routes of [[route, route], [{ ...route, method: "POST" }],
    [{ ...route, path: "/outside" }], [{ ...route, path: "/api/../api" }]]) {
    assert(!registration.safeParse({ profile: "mock", routes }).success);
  }
  assert(!registration.safeParse({ profile: "engine", routes: [route] }).success);
});

test("TC-RE-06 thiếu quyết định không thể PASS dù có HTTP 200", () => {
  const { report, events, plan } = example();
  events.pop();
  assert.equal(summarize(report, events, plan).failureCode, "GATEWAY_UNAVAILABLE");
});

test("TC-RE-07 từ chối trùng, đảo thứ tự, thiếu hoặc thừa bản ghi", () => {
  const { report, events, plan } = example();
  for (const log of [[...events, events[0]], events.slice().reverse(), [events[0], events[0]],
    [...events, { ...events[0], requestIndex: null }]]) {
    assert.equal(summarize(report, log, plan).status, "FAILED");
  }
  report.observations.pop();
  assert.equal(summarize(report, events, plan).failureCode, "EVIDENCE_MISMATCH");
});

test("TC-RE-08 đối chiếu mã HTTP, method, vị trí và đường dẫn quan sát", () => {
  for (const diff of [{ statusCode: 403 }, { method: "POST" }, { requestIndex: 1 }, { matched: false }]) {
    const { report, events, plan } = example();
    Object.assign(report.observations[0], diff);
    assert.equal(summarize(report, events, plan).failureCode, "EVIDENCE_MISMATCH");
  }
});

test("TC-RE-09 ưu tiên lỗi timeout và không bỏ qua lỗi Newman", () => {
  const { report, events, plan } = example();
  report.failures = 1;
  assert.equal(summarize(report, events, plan).failureCode, "NEWMAN_EXECUTION_FAILED");
  report.observations[0].timedOut = true;
  assert.equal(summarize(report, events, plan).failureCode, "REQUEST_TIMEOUT");
});

test("TC-RE-10 cấu hình timeout, không theo redirect, phân loại callback và ẩn lỗi gốc", async t => {
  for (const [message, code] of [["script timeout", "SCRIPT_TIMEOUT"],
    ["run timeout", "EXECUTION_TIMEOUT"], ["private-marker", "NEWMAN_EXECUTION_FAILED"]]) {
    const stub = t.mock.method(newman, "run", (options: NewmanRunOptions, done: (e: Error) => void) => {
      assert.equal(options.timeout, limits.execution);
      assert.equal(options.timeoutRequest, limits.request);
      assert.equal(options.timeoutScript, limits.script);
      assert.equal(options.ignoreRedirects, true);
      assert.equal(options.insecureFileRead, false);
      done(new Error(message));
    });
    await withScopeGateways([{ method: "GET", target: new URL(origin + "/api/main") }], scope,
      async routes => {
        await assert.rejects(runStaticCollection([request()], routes), { code, message: code });
      });
    stub.mock.restore();
  }
});

test("TC-RE-11 hạ phiên cả khi khởi tạo lỗi, báo lỗi riêng nếu cleanup hỏng", async () => {
  for (const broken of [false, true]) {
    const tools = dockerProject("mock");
    const actions: string[] = [];
    tools.verifyLocal = async () => {};
    tools.compose = async action => {
      actions.push(action);
      if (action === "up" || broken) throw new Error("private-marker");
      return "";
    };
    await assert.rejects(withProject(tools, async () => assert.fail()), {
      message: broken ? "CLEANUP_FAILED" : "ISOLATION_FAILED",
    });
    assert.deepEqual(actions, ["up", "down"]);
  }
});

test("TC-RE-12 dừng nếu bằng chứng Backend mâu thuẫn với Gateway", async () => {
  const { report, events, plan } = example();
  const tools = dockerProject("mock");
  tools.exec = async () => JSON.stringify({ report });
  tools.compose = async (...args) => JSON.stringify(args.includes("gateway") ? events : []);
  await assert.rejects(executePrepared(tools, plan), { code: "EVIDENCE_MISMATCH" });
});

test("TC-RE-13 không nhận route loopback giả hoặc route từ phiên đã đóng", async () => {
  const fake = { url: origin, header: { key: "unused", value: "unused" } };
  const closed = await withScopeGateways([{ method: "GET", target: new URL(origin + "/api") }],
    scope, async routes => routes[0]);
  for (const route of [fake, closed]) {
    await assert.rejects(runStaticCollection([request()], [route]), { code: "ISOLATION_FAILED" });
  }
});

test("TC-RE-14 không trộn hai profile hoặc mở rộng method", async () => {
  const mixed = { ...scope, allowedMethods: ["GET", "POST"], allowedPaths: ["/api", "/identity/api"] };
  for (const c of [collection(item("{{url}}/api"), item("{{url}}/identity/api")),
    collection(item("{{url}}/api", "POST"))]) {
    await assert.rejects(runNewman(c, env, mixed), /ISOLATED_SCOPE_REQUIRED/);
  }
});

test("TC-RE-15 thiếu thống kê Newman không thể coi là thành công", async t => {
  t.mock.method(newman, "run", (_options: NewmanRunOptions, done: (e: null, result: unknown) => void) =>
    done(null, { run: { timings: {} } }));
  await withScopeGateways([{ method: "GET", target: new URL(origin + "/api") }], scope,
    async routes => {
      await assert.rejects(runStaticCollection([request()], routes), { code: "INCOMPLETE_NEWMAN_RESULTS" });
    });
});

// Chỉ bật khi có Docker Linux cục bộ và image đã build.
if (process.argv.includes("--docker")) {
  test("TC-RE-16 runNewman qua hai socket, folder, url_mail, query, raw và 5 method", async () => {
    const post = item("{{url_mail}}/api/messages", "POST");
    post.request!.body = { mode: "raw", raw: '{"value":"private-marker"}' };
    post.request!.header = [{ key: "Content-Type", value: "application/json" }];
    const c = collection({ name: "Folder", item: [
      item("{{url}}/identity/api/users?q=private-marker&q=2"), post,
      ...["PUT", "PATCH", "DELETE"].map(method => item("{{url}}/community/api/posts", method)),
    ] });
    const snapshot = JSON.stringify(c);
    const result = await runNewman(c, env);
    assert.equal(result.status, "PASSED");
    assert.equal(result.gateway.allowed, 5);
    assert.equal(result.assertions.total, 0);
    assert.equal(result.requests.total, 5);
    assert(result.executions.every(e => e.status === "NO_TESTS" && e.statusCode === 200));
    assert(!JSON.stringify(result).includes("private-marker"));
    assert(JSON.stringify(c) === snapshot);
  });

  test("TC-RE-17 403 Backend, 302, lỗi kết nối, timeout và request kế tiếp", async () => {
    const c = collection(...["forbidden", "redirect", "drop", "slow", "main"]
      .map(path => item("{{url}}/api/" + path)));
    const result = await runNewman(c, env, scope);
    assert.equal(result.status, "FAILED");
    assert.equal(result.gateway.allowed, 4);
    assert.equal(result.gateway.redirectBlocked, 1);
    assert.deepEqual(result.executions.map(e => e.statusCode), [403, 403, 502, 504, 200]);
    assert.deepEqual(result.executions.map(e => e.failureCode),
      [null, "REDIRECT_BLOCKED", "UPSTREAM_ERROR", "REQUEST_TIMEOUT", null]);
  });

  test("TC-RE-18 đảo thứ tự, đổi path sau preflight và dùng lại mã đều bị chặn trước mock", async () => {
    const tools = dockerProject("mock");
    const plan = [request(), request("/api/probe")];
    const denied = await withProject(tools, async () => {
      await installPlan(tools, "mock", plan);
      const result = await executePrepared(tools, [plan[1], { ...plan[0], path: "/api/other" }, plan[0]]);
      return {
        decisions: result.events.map(e => e.decision),
        status: result.report.observations.map(o => o.statusCode),
        count: JSON.parse(await tools.compose("exec", "-T", "backend", "cat", "/tmp/counts.json")).length,
      };
    });
    assert.deepEqual(denied, { decisions: ["BLOCKED", "BLOCKED", "BLOCKED"], status: [403, 403, 403], count: 0 });
  });

  test("TC-RE-19 Gateway dừng sau đăng ký, không chuyển sang Backend trực tiếp", async () => {
    const tools = dockerProject("mock");
    const plan = [request()];
    const outcome = await withProject(tools, async () => {
      await installPlan(tools, "mock", plan);
      await tools.compose("stop", "gateway");
      let failure;
      try {
        await executePrepared(tools, plan);
      } catch (error) {
        failure = error instanceof Error ? error.message : "unknown";
      }
      const received = JSON.parse(await tools.compose("exec", "-T", "backend", "cat", "/tmp/counts.json"));
      return { failure, hits: received.length };
    });
    assert.deepEqual(outcome, { failure: "GATEWAY_UNAVAILABLE", hits: 0 });
  });

  test("TC-RE-20 thiếu đăng ký Gateway và payload chứa event không tới Backend", async () => {
    const tools = dockerProject("mock");
    const outcome = await withProject(tools, async () => {
      const malformed = JSON.stringify([{ ...request(), event: [{ listen: "test" }] }]);
      const invalid = JSON.parse(await tools.exec("runner", "worker.js", malformed));
      const result = await executePrepared(tools, [request()]);
      const received = JSON.parse(await tools.compose("exec", "-T", "backend", "cat", "/tmp/counts.json"));
      return {
        invalid: invalid.code, decisions: result.events.map(e => e.decision),
        http: result.report.observations[0]?.statusCode, hits: received.length,
      };
    });
    assert.deepEqual(outcome, { invalid: "ISOLATION_FAILED", decisions: ["BLOCKED"], http: 403, hits: 0 });
  });
}
