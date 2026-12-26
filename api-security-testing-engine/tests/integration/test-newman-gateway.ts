import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdtemp, writeFile, unlink, rmdir } from "node:fs/promises";
import http from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test, type TestContext } from "node:test";
import newman, { type NewmanRunOptions, type NewmanRunSummary } from "newman";

import { withScopeGateways } from "../../src/security/gateway-session.js";
import { SESSION_HEADER } from "../../src/security/scope.gateway.js";
import { prepareNewman, summarize } from "../../src/engines/newman/newman.runner.js";
import { runStaticCollection } from "../../src/engines/newman/newman-runtime.js";
import type { PostmanCollection, PostmanItem, PostmanRequest } from "../../src/engines/newman/collection.types.js";
import type { TestingScope } from "../../src/shared/scope.types.js";

// Chỉ bộ test GĐ 3 mới dùng Backend TCP loopback với port động.
// API Engine runNewman được kiểm tra riêng trong test-runtime-enforcement.
async function runLoopbackFixture(...args: Parameters<typeof prepareNewman>) {
  const { plan, scope } = await prepareNewman(...args);
  return withScopeGateways(plan, scope, async (routes, events) => {
    const requests = plan.map(({ target, ...payload }, index) => ({
      ...payload, path: target.pathname + target.search, key: routes[index].header.value,
    }));
    const report = await runStaticCollection(requests, routes);
    return summarize(report, events, requests);
  });
}

const hits: { path: string; method: string; body: string; internal: boolean }[] = [];
const mailHits: string[] = [];
const loopback = "127.0.0.1";
let base: string;
let mail: string;
let scope: TestingScope;

async function listen(server: http.Server) {
  server.listen(0, loopback);
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  return `http://${loopback}:${address.port}`;
}

async function close(server: http.Server) {
  if (!server.listening) return;
  const closed = once(server, "close");
  server.close();
  server.closeAllConnections();
  await closed;
}

const backend = http.createServer(async (req, res) => {
  const hit = {
    path: req.url ?? "",
    method: req.method ?? "",
    body: "",
    internal: SESSION_HEADER in req.headers,
  };
  hits.push(hit);
  for await (const chunk of req) hit.body += chunk;
  switch (hit.path) {
    case "/api/forbidden":
      // Backend trả cùng status và nội dung như một quyết định chặn.
      res.writeHead(403, { "Content-Type": "application/json", "X-Gateway": "BLOCKED" });
      res.end(JSON.stringify({ status: "BLOCKED" }));
      return;
    case "/api/local-redirect":
      res.writeHead(302, { Location: "/api/landing" });
      break;
    case "/api/mail-redirect":
      res.writeHead(307, { Location: mail + "/mail/landing" });
      break;
    case "/api/drop":
      res.destroy();
      return;
  }
  res.end("mock");
});

const mailbox = http.createServer((req, res) => {
  mailHits.push(req.url ?? "");
  res.end("mail");
});

before(async () => {
  base = await listen(backend);
  mail = await listen(mailbox);
  scope = {
    allowedOrigins: [base, mail],
    allowedMethods: ["GET", "POST"],
    allowedPaths: ["/api", "/mail"],
  };
});
after(async () => {
  await Promise.all([close(backend), close(mailbox)]);
});

function environment() {
  return { values: [
    { key: "url", value: base },
    { key: "url_mail", value: mail + "/mail" },
  ] };
}

function item(url: PostmanRequest["url"], method = "GET"): PostmanItem {
  return { name: "Mock", request: { method, url } };
}

function collection(...items: PostmanItem[]): PostmanCollection {
  return { info: { name: "Offline only" }, item: items };
}

function run(...items: PostmanItem[]) {
  return runLoopbackFixture(collection(...items), environment(), scope);
}

function counts() {
  return [hits.length, mailHits.length];
}

// Chỉ can thiệp ở ranh giới Newman trong test để kiểm tra thay đổi sau preflight.
// Mọi URL vẫn trỏ tới cùng listener loopback, không thêm script vào execution.
function observeRun(t: TestContext, change?: (request: { url: string }) => void) {
  const original = newman.run;
  const origins: string[] = [];
  t.mock.method(newman, "run", (
    options: NewmanRunOptions,
    done: (error: Error | null, summary: NewmanRunSummary) => void,
  ) => {
    const data = options.collection as { item: { request: { url: string } }[] };
    for (const { request } of data.item) {
      const target = new URL(request.url);
      assert.equal(target.hostname, loopback);
      assert(!scope.allowedOrigins.includes(target.origin));
      origins.push(target.origin);
      change?.(request);
      assert.equal(new URL(request.url).origin, target.origin);
    }
    return original(options, done);
  });
  return origins;
}

async function assertClosed(origin: string) {
  assert.equal(new URL(origin).hostname, loopback);
  await assert.rejects(new Promise<void>((resolve, reject) => {
    const req = http.get(origin, { agent: false }, res => {
      res.resume();
      resolve();
    });
    req.on("error", reject);
  }), { code: "ECONNREFUSED" });
}

test("TC-NG-01 Newman đi qua Gateway, giữ query và đóng listener", async t => {
  const origins = observeRun(t);
  const before = hits.length;
  const result = await run(item("{{url}}/api/users?q=1&q=2"));
  assert.equal(result.status, "PASSED");
  assert.equal(result.requests.total, 1);
  assert.equal(result.gateway.allowed, 1);
  assert.equal(result.executions[0].gateway?.decision, "ALLOWED");
  assert.deepEqual(hits.slice(before), [{
    path: "/api/users?q=1&q=2", method: "GET", body: "", internal: false,
  }]);
  assert.equal(origins.length, 1);
  await assertClosed(origins[0]);
});

test("TC-NG-02 Folder, url và url_mail khác origin, không sửa input", async t => {
  const origins = observeRun(t);
  const c = collection({ name: "Folder", item: [
    item("{{url}}/api/first"),
    item({ raw: "{{url_mail}}/messages", host: ["{{url_mail}}"], path: ["messages"] }),
    item("{{url}}/api/last"),
  ] });
  c.variable = [{ key: "url", value: mail }];
  const env = environment();
  const snapshot = structuredClone({ c, env });
  const before = counts();
  const result = await runLoopbackFixture(c, env, scope);
  assert.equal(result.status, "PASSED");
  assert.equal(result.gateway.allowed, 3);
  assert.deepEqual({ c, env }, snapshot);
  assert.deepEqual(counts(), [before[0] + 2, before[1] + 1]);
  assert.equal(mailHits.at(-1), "/mail/messages");
  assert.equal(origins[0], origins[2]);
  assert.notEqual(origins[0], origins[1]);
  await Promise.all([...new Set(origins)].map(assertClosed));
});

test("TC-NG-03 POST giữ raw JSON, phân giải method, không lộ query", async () => {
  const req = item("{{url}}/api/items?demo=private-marker", "{{method}}");
  req.request!.body = { mode: "raw", raw: '{"demo":true}' };
  req.request!.header = [{ key: "Content-Type", value: "application/json" }];
  const c = collection(req);
  c.variable = [{ key: "method", value: "POST" }];
  const result = await runLoopbackFixture(c, environment(), scope);
  assert.equal(result.status, "PASSED");
  assert.equal(hits.at(-1)?.method, "POST");
  assert.equal(hits.at(-1)?.body, '{"demo":true}');
  assert(!JSON.stringify(result).includes("private-marker"));
});

test("TC-NG-04 Backend trả 403 và tự khai BLOCKED vẫn là ALLOWED", async () => {
  const result = await run(item("{{url}}/api/forbidden"));
  assert.equal(result.executions[0].statusCode, 403);
  assert.equal(result.executions[0].status, "NO_TESTS");
  assert.deepEqual(result.gateway.events, [
    { requestIndex: 0, decision: "ALLOWED", backendStatusCode: 403 },
  ]);
  assert.equal(result.gateway.blocked, 0);
});

test("TC-NG-05 Request bị đổi sau preflight, Gateway chặn trước Backend", async t => {
  const origins = observeRun(t, request => {
    request.url = new URL(request.url).origin + "/outside";
  });
  const before = counts();
  const result = await run(item("{{url}}/api/approved"));
  assert.equal(result.status, "FAILED");
  assert.equal(result.executions[0].statusCode, 403);
  assert.equal(result.gateway.blocked, 1);
  assert.deepEqual(result.gateway.events, [
    { requestIndex: 0, decision: "BLOCKED", backendStatusCode: null },
  ]);
  assert.deepEqual(counts(), before);
  await assertClosed(origins[0]);
});

test("TC-NG-06 Đổi sang path cùng scope nhưng khác kế hoạch vẫn bị chặn", async t => {
  observeRun(t, request => { request.url += "/other"; });
  const before = counts();
  const result = await run(item("{{url}}/api/approved"));
  assert.equal(result.gateway.blocked, 1);
  assert.deepEqual(counts(), before);
});

test("TC-NG-07 Redirect 302 và 307 không tới đích, giữ quyết định từng request", async () => {
  const before = counts();
  const result = await run(
    item("{{url}}/api/local-redirect"),
    item("{{url}}/api/mail-redirect"),
    item("{{url}}/api/ok"),
  );
  assert.equal(result.status, "FAILED");
  assert.equal(result.gateway.redirectBlocked, 2);
  assert.equal(result.gateway.allowed, 1);
  assert.equal(result.gateway.blocked, 0);
  assert.deepEqual(result.executions.map(e => e.statusCode), [403, 403, 200]);
  assert.deepEqual(result.executions.map(e => e.gateway?.backendStatusCode), [302, 307, 200]);
  assert.deepEqual(counts(), [before[0] + 3, before[1]]);
  assert(!hits.some(hit => hit.path === "/api/landing"));
});

test("TC-NG-08 Input sai cấu trúc không gọi Newman", async t => {
  const origins = observeRun(t);
  await assert.rejects(run({ name: "invalid" }), /INPUT_VALIDATION_FAILED/);
  assert.equal(origins.length, 0);
});

test("TC-NG-09 Chặn cả collection nếu có một request ngoài scope hoặc thiếu biến", async t => {
  const origins = observeRun(t);
  const before = counts();
  for (const bad of [
    item("{{url}}/outside"), item("{{url}}/api", "DELETE"),
    item("{{missing}}/api"), item("http://127.0.0.1:1/api"),
  ]) {
    await assert.rejects(run(item("{{url}}/api/ok"), bad), /PREFLIGHT_BLOCKED/);
  }
  assert.equal(origins.length, 0);
  assert.deepEqual(counts(), before);
});

test("TC-NG-10 Không thực thi event ở collection, folder, item", async t => {
  const origins = observeRun(t);
  const event = [{ listen: "test", script: { exec: ["// inert fixture"] } }];
  const leaf = item("{{url}}/api");
  for (const c of [
    { ...collection(leaf), event },
    collection({ name: "Folder", event, item: [leaf] }),
    collection({ ...leaf, event }),
  ]) {
    await assert.rejects(runLoopbackFixture(c, environment(), scope), /POSTMAN_SCRIPTS_DISABLED/);
  }
  assert.equal(origins.length, 0);
});

test("TC-NG-11 Từ chối tham chiếu file, proxy và auth chưa hỗ trợ", async t => {
  const origins = observeRun(t);
  for (const extra of [
    { body: { mode: "file", file: { src: "unused" } } },
    { proxy: {} }, { auth: { type: "bearer" } },
  ]) {
    const req = item("{{url}}/api");
    Object.assign(req.request!, extra);
    await assert.rejects(run(req), /UNSUPPORTED_/);
  }
  assert.equal(origins.length, 0);
});

test("TC-NG-12 Hai execution đồng thời dùng hai listener và hai bộ đếm", async t => {
  const origins = observeRun(t);
  const [ok, redirect] = await Promise.all([
    run(item("{{url}}/api/ok")), run(item("{{url}}/api/local-redirect")),
  ]);
  assert.equal(new Set(origins).size, 2);
  assert.equal(ok.gateway.allowed, 1);
  assert.equal(ok.gateway.redirectBlocked, 0);
  assert.equal(redirect.gateway.allowed, 0);
  assert.equal(redirect.gateway.redirectBlocked, 1);
  await Promise.all(origins.map(assertClosed));
});

test("TC-NG-13 Backend ngắt kết nối trả 502, execution lỗi và đóng listener", async t => {
  const origins = observeRun(t);
  const result = await run(item("{{url}}/api/drop"));
  assert.equal(result.executions[0].statusCode, 502);
  assert.equal(result.executions[0].gateway?.backendStatusCode, null);
  assert.equal(result.status, "FAILED");
  await assertClosed(origins[0]);
});

test("TC-NG-14 Lỗi khi chạy Newman vẫn đóng mọi Gateway", async t => {
  const origins = observeRun(t, () => { throw new Error("MOCK_FAILURE"); });
  await assert.rejects(run(item("{{url}}/api")), /NEWMAN_EXECUTION_FAILED/);
  assert.equal(origins.length, 1);
  await assertClosed(origins[0]);
});

test("TC-NG-15 Mã đã dùng không thể gửi lại, không chuyển tiếp khi thiếu mã", async () => {
  const before = hits.length;
  await withScopeGateways([{ target: new URL(base + "/api"), method: "GET" }], scope,
    async ([route], events) => {
      for (const useKey of [true, true, false]) {
        const headers = useKey ? { [route.header.key]: route.header.value } : {};
        await new Promise<void>((resolve, reject) => {
          http.get(route.url, { headers, agent: false }, res => {
            res.resume();
            res.on("end", resolve);
          }).on("error", reject);
        });
      }
      assert.deepEqual(events.map(e => e.decision), ["ALLOWED", "BLOCKED", "BLOCKED"]);
    });
  assert.equal(hits.length - before, 1);
});

test("TC-NG-16 API đường dẫn cũ đọc file mock cục bộ, giữ prefix url_mail", async () => {
  const dir = await mkdtemp(join(tmpdir(), "engine-local-"));
  const c = join(dir, "collection.json");
  const e = join(dir, "env.json");
  try {
    await writeFile(c, JSON.stringify(collection(item("{{url_mail}}/messages"))));
    await writeFile(e, JSON.stringify(environment()));
    const result = await runLoopbackFixture(c, e, scope);
    assert.equal(result.gateway.allowed, 1);
    assert.equal(mailHits.at(-1), "/mail/messages");
  } finally {
    await Promise.all([unlink(c), unlink(e)]);
    await rmdir(dir);
  }
});

test("TC-NG-17 Collection không thể tự phê duyệt origin", async t => {
  const origins = observeRun(t);
  const before = counts();
  const c = collection(item("{{url_mail}}/messages"));
  c.scope = scope;
  await assert.rejects(runLoopbackFixture(c, environment(), {
    ...scope, allowedOrigins: [base],
  }), /PREFLIGHT_BLOCKED/);
  assert.equal(origins.length, 0);
  assert.deepEqual(counts(), before);
});

test("TC-NG-18 Callback lỗi đóng cả hai listener và không lộ thông báo gốc", async t => {
  const origins: string[] = [];
  t.mock.method(newman, "run", (
    options: NewmanRunOptions,
    done: (error: Error) => void,
  ) => {
    const data = options.collection as { item: { request: { url: string } }[] };
    for (const { request } of data.item) origins.push(new URL(request.url).origin);
    setImmediate(() => done(new Error("private-marker")));
  });
  await assert.rejects(run(item("{{url}}/api"), item("{{url_mail}}/messages")), {
    message: "NEWMAN_EXECUTION_FAILED",
  });
  assert.equal(new Set(origins).size, 2);
  await Promise.all(origins.map(assertClosed));
});

test("TC-NG-19 Dừng trước Newman nếu đích thứ hai dùng HTTPS chưa hỗ trợ", async t => {
  const origins = observeRun(t);
  const before = counts();
  const https = mail.replace("http:", "https:");
  await assert.rejects(runLoopbackFixture(
    collection(item("{{url}}/api"), item(https + "/mail")),
    environment(),
    { ...scope, allowedOrigins: [base, https] },
  ), /LOCAL_HTTP_TARGET_REQUIRED/);
  assert.equal(origins.length, 0);
  assert.deepEqual(counts(), before);
});

test("TC-NG-20 Hai biến cùng origin, 403 Backend và 403 redirect trong một phiên", async t => {
  const origins = observeRun(t);
  const env = environment();
  env.values[1].value = base + "/api";
  const result = await runLoopbackFixture(collection(
    item("{{url}}/api/forbidden"), item("{{url_mail}}/local-redirect"),
  ), env, scope);
  assert.equal(new Set(origins).size, 1);
  assert.deepEqual(result.executions.map(e => e.statusCode), [403, 403]);
  assert.deepEqual(result.executions.map(e => e.gateway?.decision), [
    "ALLOWED", "REDIRECT_BLOCKED",
  ]);
  assert.equal(result.status, "FAILED");
  await assertClosed(origins[0]);
});
