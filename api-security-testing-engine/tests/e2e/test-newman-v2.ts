import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { dockerProject, type DockerProject } from "../../src/isolation/docker-project.js";
import { withProject } from "../../src/isolation/execution.js";
import { routeFingerprint } from "../../src/isolation/plan.js";
import { pack, textFrame } from "../../src/isolation/control-channel.js";
import { createRuntimeCodecV2 } from "../../src/isolation/runtime-contract.js";
import { canonicalJson } from "../../src/isolation/runtime-policy.js";
import { openBackendEvidence } from "../../src/security/backend-evidence.js";
import { createExecutionPlan, isRouteOnlyPlan } from "../../src/core/execution-plan.js";
import { runNewmanMockV2 } from "../../src/core/runtime-session.js";
import { reportSchema } from "../../src/engines/newman/newman.types.js";
import { withRuntimeGateway } from "../fixtures/docker-channel.js";
import { checkCleanup } from "../fixtures/docker-state.js";
import { integratedExample, postmanItem } from "../fixtures/integrated-input.js";
import { execute, type Change } from "../fixtures/runtime-forwarding.js";
import { bootstrap, checkOwner, scenario } from "../fixtures/runtime-gateway.js";

// Đo độc lập trong namespace Runner. Không ghi dữ liệu HTTP hoặc khóa ra ngoài.
// Không dùng timer để quyết định cấp quyền. Đây chỉ là cửa sổ quan sát FIN.
const measure = String.raw`
import net from "node:net";
import { Agent } from "node:http";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import newman from "newman";
import { verifyIsolation } from "./dist/isolation/verify-runner.js";
import { SESSION_HEADER } from "./dist/security/scope.gateway.js";
await verifyIsolation();
const key = randomUUID();
const watchdog = setTimeout(() => process.exit(2), 9000);
let sent = false;
let count = 0;
const server = net.createServer({ allowHalfOpen: true }, socket => {
  if (++count !== 1) process.exit(3);
  let raw = "";
  socket.on("error", () => process.exit(4));
  socket.on("end", () => { if (!sent) process.exit(5); });
  socket.on("data", chunk => {
    if (raw.length + chunk.length > 8192 || raw.includes("\r\n\r\n")) process.exit(6);
    raw += chunk.toString("latin1");
    if (!raw.includes("\r\n\r\n")) return;
    const [line, ...headers] = raw.slice(0, -4).split("\r\n");
    if (!raw.endsWith("\r\n\r\n") || line !== "GET /api HTTP/1.1" || headers.length <= 3 ||
        !headers.some(h => h.toLowerCase() === "host: 127.0.0.1:" + port) ||
        !headers.some(h => h.toLowerCase() === SESSION_HEADER + ": " + key)) process.exit(7);
    setTimeout(() => {
      if (socket.readableEnded || socket.destroyed) process.exit(8);
      sent = true;
      socket.end("HTTP/1.1 200 Mock\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
    }, 300);
  });
});
server.listen(0, "127.0.0.1");
await once(server, "listening");
const { port } = server.address();
const agent = new Agent({ keepAlive: false });
const run = await new Promise((resolve, reject) => newman.run({
  collection: { info: { name: "Local measurement" }, item: [{
    id: key, name: "GET", request: { method: "GET", url: "http://127.0.0.1:" + port + "/api",
      header: [{ key: SESSION_HEADER, value: key }] },
  }] },
  reporters: [], timeout: 7000, timeoutRequest: 5000, ignoreRedirects: true,
  insecureFileRead: false, requestAgents: { http: agent },
}, (err, summary) => err ? reject(new Error("MEASUREMENT_FAILED")) : resolve(summary.run)));
if (!sent || count !== 1 || run.executions.length !== 1 || run.executions[0].response?.code !== 200 ||
    run.failures.length) process.exit(9);
agent.destroy();
server.close();
clearTimeout(watchdog);
process.stdout.write("DYNAMIC_HOST_EXTRA_HEADERS_NO_EARLY_FIN");
`;

scenario("TC-NV-01 · Newman nguyên bản dùng Host động, thêm header và chưa gửi FIN trước phản hồi", async tools => {
  const result = await tools.compose("exec", "-T", "runner", "node", "--input-type=module", "-e", measure);
  assert(result === "DYNAMIC_HOST_EXTRA_HEADERS_NO_EARLY_FIN");
});

async function rejectedBeforeVerify(
  tools: DockerProject,
  send: (route: { requestKey: string; method: string; path: string }, close: () => Promise<void>) => Promise<void>,
) {
  const observe = await openBackendEvidence(tools);
  assert(observe);
  const code = await withRuntimeGateway(tools, async peer => {
    const { init, registration } = bootstrap(peer);
    const seed = randomBytes(32);
    const host = createRuntimeCodecV2("HOST", peer.hello, init, seed);
    const material = pack(seed);
    seed.fill(0);
    assert(host);
    try {
      await peer.send(pack(canonicalJson(init)));
      await peer.send(material);
      const register = host.encode(registration);
      assert(register);
      await peer.send(pack(register));
      assert(host.decode(textFrame(await peer.read()))?.kind === "REGISTERED");
      const activate = host.encode({ kind: "ACTIVATE", mode: "CONTROLLED_MOCK", remainingExecutionMs: 12000 });
      assert(activate);
      await peer.send(pack(activate));
      assert(host.decode(textFrame(await peer.read()))?.kind === "READY");
      await send(registration.routes[0], async () => {
        await checkOwner(tools, peer.pid);
        peer.end();
      });
      await assert.rejects(peer.read(), /CONTROL_(EOF|CLOSED)/);
    } finally {
      material.fill(0);
      host.close();
    }
  });
  assert.equal(code, 42);
  assert.equal(await observe([]), "NO_REQUESTS");
  await checkOwner(tools);
}

scenario("TC-NV-02 · worker v1 qua relay thô bị Gateway v2 từ chối trước VERIFY", async tools => {
  await rejectedBeforeVerify(tools, async ({ requestKey: key, method, path }) => {
    const output = await tools.exec("runner", "worker.js", JSON.stringify([{ key, method, path, headers: [] }]), 11000);
    const report = reportSchema.parse(JSON.parse(output).report);
    const [request] = report.observations;
    assert(report.observations.length === 1 && request.matched && request.method === "GET");
    assert(request.statusCode === null && !request.timedOut && report.failures > 0);
  });
});

function controlled(name: string, paths: string[], received: number, change: Change | undefined, expected: unknown) {
  test(name, async () => checkCleanup(async () => {
    const tools = dockerProject("runtime-mock");
    const actual = await withProject(tools, async () => {
      const observe = received === 0 ? await openBackendEvidence(tools) : null;
      const data = await execute(tools, paths, change, "newman");
      await checkOwner(tools);
      const counts = await tools.compose("exec", "-T", "backend", "cat", "/tmp/counts.json");
      assert(counts === JSON.stringify(paths.slice(0, received).map(p => routeFingerprint("GET", p))));
      if (received === 0) assert(observe && await observe([]) === "NO_REQUESTS");
      return data;
    });
    assert.deepEqual(actual, expected);
  }));
}

const pair = ["/api/demo", "/api/forbidden"];
const ok = { index: 0, outcome: "RESPONSE", backendStatusCode: 200, statusCode: 200, assertion: "PASSED" };
const denied = { outcome: "DENIED", backendStatusCode: null, statusCode: 403, assertion: "FAILED" };
controlled("TC-NV-03 · hai GET đúng thứ tự, Backend 200 và 403, assertion đạt và trượt", pair, 2, undefined, {
  result: [ok, { index: 1, outcome: "RESPONSE", backendStatusCode: 403, statusCode: 403, assertion: "FAILED" }],
  reads: 3, grants: 3,
});
controlled("TC-NV-04 · mất Grant, 403 do Gateway, không có biên nhận", pair, 0, "grant", {
  result: [{ index: 0, ...denied }], reads: 2, grants: 2,
});
controlled("TC-NV-05 · thu hồi Scope giữa phiên, chỉ có biên nhận đầu tiên", pair, 1, "scope", {
  result: [ok, { index: 1, ...denied }], reads: 3, grants: 2,
});
controlled("TC-NV-06 · quyền đến sau deadline, không gửi lại hoặc trả kết quả một phần", pair, 0, "late", {
  result: null, reads: 2, grants: 1,
});

// Lỗi phải do kiểm tra byte của adapter. ENOENT, EOF hay lỗi SDK đều không đạt.
// Không chuyển quyền, ID thật của phiên hoặc mã fixture người dùng vào argv.
const invalid = String.raw`
import { request } from "node:http";
import { randomUUID } from "node:crypto";
import newman from "newman";
import { verifyIsolation } from "./dist/isolation/verify-runner.js";
import { SESSION_HEADER } from "./dist/security/scope.gateway.js";
import { origin } from "./dist/isolation/contract.js";
import { withNewmanAdapter } from "./dist/isolation/newman-v2-adapter.js";
await verifyIsolation();
const route = { index: 0, method: "GET", path: "/api", origin, query: "", requestKey: randomUUID() };
for (const variant of ["query", "header", "body", "tail", "duplicate"]) {
  const headers = { Connection: "close", [SESSION_HEADER]: route.requestKey };
  try {
    await withNewmanAdapter(route, 2500, (url, agent) => new Promise((resolve, reject) => {
      if (variant === "query" || variant === "header") {
        if (variant === "query") url += "?extra=1";
        else headers["Accept-Language"] = "vi";
        newman.run({
          collection: { info: { name: "Rejected" }, item: [{ name: "GET",
            request: { method: "GET", url, header: Object.entries(headers).map(([key, value]) => ({ key, value })) }
          }] }, reporters: [], ignoreRedirects: true, insecureFileRead: false,
          timeout: 2400, requestAgents: { http: agent },
        }, (error, result) => error ? reject(error) : resolve(result));
        return;
      }
      Object.assign(headers, {
        "User-Agent": "PostmanRuntime/1.0.0", Accept: "*/*", "Cache-Control": "no-cache",
        "Postman-Token": randomUUID(), "Accept-Encoding": "gzip, deflate, br",
      });
      if (variant === "duplicate") headers.Accept = ["*/*", "*/*"];
      if (variant === "body") headers["Content-Length"] = "1";
      const req = request(url, { headers, agent }, resolve);
      req.on("error", reject);
      if (variant === "tail") {
        req.flushHeaders();
        req.once("socket", socket => setImmediate(() => socket.write("x", () => req.end())));
      } else req.end(variant === "body" ? "x" : undefined);
    }));
    process.exit(2);
  } catch (error) {
    if (error.message !== "INVALID_NEWMAN_REQUEST") process.exit(3);
  }
}
process.stdout.write("REJECTED_BEFORE_EDGE");
`;

scenario("TC-NV-07 · query, header nghiệp vụ, body, byte muộn và header trùng bị chặn trước VERIFY", async tools => {
  await rejectedBeforeVerify(tools, async (_, close) => {
    const result = await tools.compose("exec", "-T", "runner", "node", "--input-type=module", "-e", invalid);
    assert(result === "REJECTED_BEFORE_EDGE");
    // Đóng chiều ghi của kênh sau khi xác nhận Gateway vẫn sống.
    // Nếu xuất hiện VERIFY, peer.read() sẽ trả frame và ca sẽ trượt.
    await close();
  });
});

scenario("TC-NV-08 · từ chối plan có payload kể cả khi header trùng giá trị SDK, không bỏ query", async tools => {
  const observe = await openBackendEvidence(tools);
  assert(observe);
  const { input, context } = integratedExample();
  const url = "{{url}}/api/demo";
  for (const extra of [{ header: [{ key: "Accept", value: "*/*" }] }, { body: { mode: "raw", raw: "x" } }]) {
    const item = postmanItem(url);
    Object.assign(item.request, extra);
    input.collection.item = [item];
    const issued = await createExecutionPlan(input, context);
    assert(issued.valid);
    assert(!isRouteOnlyPlan(issued.plan));
    assert.equal(await runNewmanMockV2(tools, issued.plan, { ...context, monotonic: () => performance.now() }), null);
  }
  for (const suffix of ["?", "?extra=1"]) {
    input.collection.item = [postmanItem(url + suffix)];
    assert(!(await createExecutionPlan(input, context)).valid);
  }
  assert.equal(await observe([]), "NO_REQUESTS");
  await checkOwner(tools);
});

controlled("TC-NV-09 · không theo redirect, không chạy tiếp request sau", ["/api/redirect", "/api/landing"], 1, undefined, {
  result: [{ index: 0, outcome: "REDIRECT_BLOCKED", backendStatusCode: 302, statusCode: 502, assertion: "FAILED" }],
  reads: 2, grants: 2,
});
controlled("TC-NV-10 · mất bằng chứng Backend, không công bố kết quả dù Newman đã nhận 200", pair, 1, "evidence", {
  result: null, reads: 3, grants: 2,
});
