import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { SESSION_HEADER } from "../../src/gateways/scope.gateway.js";
import { backendSocket, edgeSocket, origin } from "../../src/isolation/contract.js";
import { pack, textFrame } from "../../src/isolation/control-channel.js";
import { dockerProject } from "../../src/isolation/docker-project.js";
import { withProject } from "../../src/isolation/execution.js";
import { createRuntimeCodecV2, type RuntimeRegistrationV2 } from "../../src/isolation/runtime-contract.js";
import { evidenceFile, evidenceHeader } from "../../src/isolation/runtime-evidence.js";
import { canonicalJson } from "../../src/isolation/runtime-policy.js";
import { matchesRuntimeRequest } from "../../src/isolation/runtime-request.js";
import { openBackendEvidence } from "../../src/services/backend-evidence.js";
import { withRuntimeGateway } from "../fixtures/docker-channel.js";
import { checkCleanup } from "../fixtures/docker-state.js";
import { bootstrap, checkOwner, scenario } from "../fixtures/runtime-gateway.js";

const authority = new URL(origin).host;
function request(key: string) {
  return "GET /api HTTP/1.1\r\nHost: " + authority + "\r\n" + SESSION_HEADER + ": " + key +
    "\r\nConnection: close\r\n\r\n";
}

// Hai lần gọi cùng tuyến phải có dấu đối chiếu riêng theo vị trí.
function pair() {
  const hello = { version: 2, kind: "HELLO", pid: 23, started: "37", challenge: randomBytes(32).toString("hex") };
  const { init, registration } = bootstrap(hello, true);
  const seed = randomBytes(32);
  const host = createRuntimeCodecV2("HOST", hello, init, seed);
  const gateway = createRuntimeCodecV2("GATEWAY", hello, init, seed);
  seed.fill(0);
  assert(host && gateway && !host.evidence(0) && !gateway.evidence(0));
  const plan = gateway.decode(host.encode(registration));
  assert(plan?.kind === "REGISTER");
  const records = plan.routes.map(({ index }) => {
    const expected = host.evidence(index);
    assert(expected && isDeepStrictEqual(expected, gateway.evidence(index)));
    return expected;
  });
  host.close();
  gateway.close();
  assert(!host.evidence(0) && !gateway.evidence(0));
  return { plan, records };
}

function matches(plan: RuntimeRegistrationV2, raw: string, index = 0) {
  return matchesRuntimeRequest(plan, index, Buffer.from(raw));
}

test("RQ-01 · GET, origin, path và query chính xác, không chuẩn hóa lại", () => {
  const { plan } = pair();
  const raw = request(plan.routes[0].requestKey);
  assert(matches(plan, raw));
  for (const target of ["/api?", "/api?a=1", "/api/", "/api/../api", "/api#x", "/%61pi",
    "//api", "/API", "/api/other", origin + "/api"]) {
    assert(!matches(plan, raw.replace("/api", target)));
  }
  for (const host of ["localhost:30080", "127.0.0.1", "127.0.0.1:30081"]) {
    assert(!matches(plan, raw.replace(authority, host)));
  }
  assert(!matches(plan, raw.replace("GET", "POST")));
  assert(!matches(plan, raw.replace("HTTP/1.1", "HTTP/1.0")));
});

test("RQ-02 · requestKey, thứ tự, header, body, kích thước và hạn mức", () => {
  const { plan } = pair();
  const [first, second] = plan.routes.map(r => request(r.requestKey));
  assert(matches(plan, second, 1));
  assert(!matches(plan, first, 1) && !matches(plan, second, 0));
  assert(!matches(plan, request(randomUUID())) && !matches(plan, second, 2));
  assert(!matches({ ...plan, limits: { ...plan.limits, maxRequests: 1 } }, second, 1));
  for (const extra of ["HOST: " + authority, SESSION_HEADER.toUpperCase() + ": " + plan.routes[0].requestKey,
    evidenceHeader + ": invalid", "Origin: mock", "X-Forwarded-Host: mock", "Authorization: mock",
    "Cookie: mock", "Content-Length: 0", "Content-Length: 1", "Transfer-Encoding: chunked",
    "Expect: 100-continue", "Upgrade: mock", "X: " + "a".repeat(9000)]) {
    assert(!matches(plan, first.replace("Connection:", extra + "\r\nConnection:")));
  }
  assert(!matches(plan, first.replace(SESSION_HEADER, "x-other")));
  assert(!matches(plan, first.replace("close", "keep-alive")));
  assert(!matches(plan, first + "x") && !matches(plan, first + second));
});

test("RQ-03 · evidenceId riêng theo phiên và vị trí, không dùng requestKey", () => {
  const { plan, records } = pair();
  const [a, b] = records;
  assert(a.fingerprint === b.fingerprint && a.evidenceId !== b.evidenceId);
  assert(a.evidenceId !== pair().records[0].evidenceId);
  assert(!plan.routes.some(r => JSON.stringify(records).includes(r.requestKey)));
});

// Chỉ dữ liệu tổng hợp, qua stdin riêng. Không đưa mã request hoặc dấu
// đối chiếu vào argv, môi trường, log hay volume dùng chung.
async function probe(id: string, code: string, data: unknown) {
  assert(/^[0-9a-f]{64}$/.test(id));
  const ok = await new Promise<boolean>(resolve => {
    const child = execFile("docker", ["exec", "-i", id, "node", "-e", code],
      { windowsHide: true, timeout: 5500, maxBuffer: 2048 },
      (error, stdout, stderr) => resolve(!error && !stdout && !stderr));
    child.stdin?.on("error", () => child.kill());
    child.stdin?.end(JSON.stringify(data));
  });
  assert(ok, "Lỗi kiểm tra nội bộ Docker");
}

const runner = `
const { path, mode, raw } = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
const net = require("node:net");
const timeout = setTimeout(() => process.exit(1), 4000);
function connect(action) {
  return new Promise(resolve => {
    const s = net.createConnection(path);
    let connected = false;
    s.once("connect", () => { connected = true; action(s); });
    s.on("data", () => process.exit(1));
    s.on("error", e => { if (!["EPIPE", "ECONNRESET"].includes(e.code)) process.exit(1); });
    s.once("close", () => { if (!connected) process.exit(1); resolve(); });
  });
}
(async () => {
  if (mode === "busy") {
    let other;
    await connect(s => {
      s.write(raw.slice(0, 2));
      other = connect(second => second.end(raw));
    });
    await other;
  } else if (mode === "slow") {
    await connect(s => s.write(raw.slice(0, 2)));
  } else {
    await connect(s => s.end(raw));
  }
  clearTimeout(timeout);
})();
`;

function exercise(name: string, mode: "valid" | "order" | "body" | "busy" | "slow", expected: string,
  mutate?: (raw: string) => string) {
  scenario(name, async (tools, id) => {
    const observe = await openBackendEvidence(tools);
    assert(observe);
    const runnerId = await tools.compose("ps", "-q", "runner");
    const code = await withRuntimeGateway(tools, async peer => {
      const { init, registration } = bootstrap(peer, true);
      if (mode === "slow") registration.limits.requestTimeoutMs = 250;
      const seed = randomBytes(32);
      const material = pack(seed);
      const host = createRuntimeCodecV2("HOST", peer.hello, init, seed);
      try {
        assert(host);
        await peer.send(pack(canonicalJson(init)));
        await peer.send(material);
        const register = host.encode(registration);
        assert(register);
        await peer.send(pack(register));
        assert(host.decode(textFrame(await peer.read()))?.kind === "REGISTERED");
        const activate = host.encode({
          kind: "ACTIVATE", remainingExecutionMs: 12_000, ...(mutate ? { mode: "CONTROLLED_MOCK" } : {}),
        });
        assert(activate);
        await peer.send(pack(activate));
        assert(host.decode(textFrame(await peer.read()))?.kind === "READY");

        const raw = request(registration.routes[mode === "order" ? 1 : 0].requestKey);
        if (mutate) {
          const altered = mutate(raw);
          assert(altered !== raw);
          await probe(runnerId, runner, { path: edgeSocket, mode, raw: altered });
          // Không được phát VERIFY kể cả khi client không nhận byte HTTP nào.
          await assert.rejects(peer.read(), /CONTROL_(EOF|CLOSED)/);
          return;
        }
        const status = () => tools.docker("exec", id, "cat", "/tmp/runtime-check");
        await probe(runnerId, runner, { path: edgeSocket, mode, raw: mode === "body" ? raw + "x" : raw });
        assert(await status() === expected);
        if (mode === "valid") {
          await probe(runnerId, runner, { path: edgeSocket, mode, raw });
          assert(await status() === "EXHAUSTED");
        }
        const abort = host.encode({ kind: "ABORT" });
        assert(abort);
        await peer.send(pack(abort));
      } finally {
        host?.close();
        seed.fill(0);
        material.fill(0);
      }
    });
    assert.equal(code, 42);
    await checkOwner(tools);
    assert.equal(await observe([]), "NO_REQUESTS");
  });
}

exercise("RQ-04 · khớp nhưng vẫn chặn, không dùng lại vị trí", "valid", "MATCHED");
exercise("RQ-05 · đúng path, requestKey của vị trí tiếp theo", "order", "REJECTED");
exercise("RQ-06 · có byte thừa sau header", "body", "REJECTED");
exercise("RQ-07 · giữ chỗ trước khi đọc, từ chối hai kết nối đồng thời", "busy", "CONCURRENT");
exercise("RQ-08 · hết thời gian khi chưa gửi đủ header", "slow", "TIMEOUT");
exercise("RQ-11 · từ chối method khác trước VERIFY", "valid", "REJECTED", raw => raw.replace("GET ", "POST "));
exercise("RQ-12 · từ chối origin khác trước VERIFY", "valid", "REJECTED",
  raw => raw.replace(authority, "127.0.0.1:30081"));
exercise("RQ-13 · từ chối path chưa duyệt trước VERIFY", "valid", "REJECTED",
  raw => raw.replace("/api ", "/api/other "));
exercise("RQ-14 · từ chối query trước VERIFY", "valid", "REJECTED", raw => raw.replace("/api ", "/api?x=1 "));

// Đối chứng dương chỉ bên trong container Backend riêng. Không có
// tiến trình Runtime, đường từ Runner hoặc thay đổi kết nối Docker.
test("RQ-09 · Backend phân biệt hai lần gọi cùng tuyến và phát hiện sai thứ tự", async () =>
  checkCleanup(async () => {
    const tools = dockerProject("runtime-mock");
    await withProject(tools, async () => {
      const observe = await openBackendEvidence(tools);
      assert(observe && await observe([]) === "NO_REQUESTS");
      const { records } = pair();
      assert.equal(await observe(records), "MISMATCH");
      const backend = await tools.compose("ps", "-q", "backend");
      await probe(backend, `
        const { path, header, ids } = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
        (async () => {
          for (const id of ids) {
            await new Promise(resolve => {
              require("node:http").get({
                socketPath: path, path: "/api", agent: false, headers: { [header]: id },
              }, res => {
                if (res.statusCode !== 200) process.exit(1);
                res.once("end", resolve);
                res.resume();
              }).once("error", () => process.exit(1));
            });
          }
        })();
      `, { path: backendSocket, header: evidenceHeader, ids: records.map(r => r.evidenceId) });
      assert.equal(await observe(records), "MATCH");
      assert.equal(await observe([records[1], records[0]]), "MISMATCH");
      assert.equal(await observe([]), "MISMATCH");
      assert.equal(await observe(pair().records), "MISMATCH");
      assert(!await openBackendEvidence(tools));
    });
  }));

test("RQ-10 · phân biệt rỗng với mất file, sai dữ liệu, sai phiên hoặc lệch bộ đếm", async () =>
  checkCleanup(async () => {
    const tools = dockerProject("runtime-mock");
    await withProject(tools, async () => {
      const observe = await openBackendEvidence(tools);
      assert(observe && await observe([]) === "NO_REQUESTS");
      const id = await tools.compose("ps", "-q", "backend");
      const original = await tools.docker("exec", id, "cat", evidenceFile);
      const replace = async (path: string, value: string) => probe(id, `
        const fs = require("node:fs");
        const { path, value } = JSON.parse(fs.readFileSync(0, "utf8"));
        fs.writeFileSync(path, value);
      `, { path, value });
      await tools.docker("exec", id, "node", "-e",
        "const p = process.argv[1]; require('node:fs').renameSync(p, p + '.old')", evidenceFile);
      assert.equal(await observe([]), "UNAVAILABLE");
      assert(!await openBackendEvidence(tools));
      await replace(evidenceFile, "{");
      assert.equal(await observe([]), "UNAVAILABLE");
      await replace(evidenceFile, JSON.stringify({ ...JSON.parse(original), instanceId: randomUUID() }));
      assert.equal(await observe([]), "UNAVAILABLE");
      await replace(evidenceFile, original);
      await replace("/tmp/counts.json", '["unexpected"]');
      assert.equal(await observe([]), "UNAVAILABLE");
    });
  }));
