import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { localLab } from "../../src/isolation/lab-profile.js";
import { createRuntimeCodecV2, planDigestV2, takeDispatch, takeMockDispatch } from "../../src/isolation/runtime-contract.js";
import { matchesRuntimeRequest } from "../../src/isolation/runtime-request.js";
import { labDiagnostic, LabError, parseLocalApproval, receiverImage } from "../../src/services/local-approval.js";
import { matchesLabReceipt } from "../../src/services/lab-receiver.js";
import { normalizeVerifiedProbe } from "../../src/normalizers/newman.normalizer.js";
import { sanitizeResult } from "../../src/sanitizers/result.sanitizer.js";

// Chỉ dùng dữ liệu tổng hợp trong bộ nhớ. Không đọc quyền Windows hoặc kết nối Target.
const time = Date.UTC(2026, 0, 1);
const utc = (minutes: number) => new Date(time + minutes * 60000).toISOString();
const actor = "win-" + "a".repeat(64);
const approval = {
  ticket: randomUUID(), subjectId: actor, projectId: "vnpt-n52-crapi-lab", targetId: "crapi-web-lab",
  targetRevision: "1", scopeId: "crapi-web-health", scopeRevision: "3", origin: "http://crapi-web",
  method: "GET", path: "/health", transport: "unix", image: receiverImage, expectedStatus: 200,
  ...localLab.limits, status: "APPROVED", validFrom: utc(0), expiresAt: utc(30),
  grantFrom: utc(2), grantUntil: utc(27),
};

test("TC-LL-01 · UTC, chủ thể, thu hồi và bản duyệt bất biến", () => {
  const now = time + 120000;
  assert(parseLocalApproval(approval, actor, now));
  assert(!parseLocalApproval(approval, "other", now));
  assert(parseLocalApproval({ ...approval, scopeRevision: "4" }, actor, time + 1_619_999));
  assert.equal(labDiagnostic(new Error("fixture-secret")), "LAB_INCOMPLETE");
  assert.equal(labDiagnostic(new LabError("LAB_BUDGET")), "LAB_BUDGET");
  for (const bad of [now - 1, time + 1_620_000, NaN]) assert(!parseLocalApproval(approval, actor, bad));
  for (const diff of [{ status: "REVOKED" }, { grantUntil: utc(13) }, { expiresAt: utc(16) },
    { targetRevision: "2" }, { scopeRevision: "1" }, { scopeRevision: "2" }, { scopeRevision: 3 },
    { scopeRevision: "03" }, { scopeRevision: "10000" }, { expiresAt: utc(15), grantUntil: utc(12) },
    { subjectId: "other" }, { extra: true },
    { ticket: "" }, { image: "latest" }, { transport: "tcp" }, { origin: "http://other" },
    { method: "POST" }, { path: "/health?" }, { maxRequests: 2 }, { requestTimeoutMs: 10001 },
    { executionTimeoutMs: 25001 }, { expectedStatus: 403 }]) {
    assert(!parseLocalApproval({ ...approval, ...diff }, actor, now));
  }
});

const hex = () => randomBytes(32).toString("hex");
const route = { origin: localLab.origin, index: 0, requestKey: randomUUID(), path: "/health", method: "GET", query: "" };
function channel(profile: "lab" | "mock" = "lab", item = route) {
  const hello = { version: 2, kind: "HELLO", pid: 12, started: "33", challenge: hex() };
  const policyBinding = hex();
  const routes = [item];
  const metadata = { version: 2, kind: "BOOTSTRAP", sessionId: randomUUID(), executionId: randomUUID(),
    challenge: hello.challenge, planDigest: planDigestV2(policyBinding, routes) };
  const seed = randomBytes(32);
  const host = createRuntimeCodecV2("HOST", hello, metadata, seed, profile);
  const peer = createRuntimeCodecV2("GATEWAY", hello, metadata, seed, profile);
  seed.fill(0);
  assert(host && peer);
  const body = { kind: "REGISTER", policyBinding, routes, limits: localLab.limits,
    origin: localLab.origin, validFrom: utc(0), expiresAt: utc(30) };
  return { host, peer, body };
}
function register() {
  const { host, peer, body } = channel();
  const plan = peer.decode(host.encode(body));
  assert(plan?.kind === "REGISTER");
  assert.equal(host.decode(peer.encode({ kind: "REGISTERED" }))?.kind, "REGISTERED");
  return { host, peer, plan };
}

test("TC-LL-02 · profile mock, mode sai, query, path, index và hạn mức bị chặn", () => {
  const legacy = channel();
  assert.equal(legacy.host.encode({ ...legacy.body, expiresAt: utc(15) }), null);
  const mock = channel("mock");
  assert.equal(mock.host.encode(mock.body), null);
  for (const diff of [{ query: "?" }, { path: "/health/" }, { index: 1 }, { method: "POST" }]) {
    const { host, body } = channel("lab", { ...route, ...diff });
    assert.equal(host.encode(body), null);
  }
  for (const diff of [{ requestTimeoutMs: 9999 }, { maxRequests: 2 }, { executionTimeoutMs: 26000 }]) {
    const { host, body } = channel();
    assert.equal(host.encode({ ...body, limits: { ...body.limits, ...diff } }), null);
  }
  for (const mode of ["CONTROLLED_MOCK", undefined]) {
    assert.equal(register().host.encode({ kind: "ACTIVATE", remainingExecutionMs: 24000, mode }), null);
  }
});

test("TC-LL-03 · chỉ nhận đúng khung GET không payload, không query và đúng Host", () => {
  const { plan } = register();
  const raw = "GET /health HTTP/1.1\r\nHost: crapi-web\r\nx-engine-request-id: " + route.requestKey +
    "\r\nConnection: close\r\n\r\n";
  assert(matchesRuntimeRequest(plan, 0, Buffer.from(raw)));
  assert(!matchesRuntimeRequest(plan, 1, Buffer.from(raw)));
  for (const invalid of [raw + "x", raw + raw, raw.replace("health", "health?"), raw.replace("GET", "HEAD"),
    raw.replace("crapi-web", "127.0.0.1"), raw.replace(route.requestKey, randomUUID()),
    raw.replace("Connection:", "X-Extra: test\r\nConnection:")]) {
    assert(!matchesRuntimeRequest(plan, 0, Buffer.from(invalid)));
  }
});

test("TC-LL-04 · DECISION ký đúng profile, chỉ một lượt, không hạ sang mock", () => {
  for (const mode of ["DENY", "ALLOW", "wrong-profile"]) {
    const { host, peer } = register();
    assert(peer.decode(host.encode({ kind: "ACTIVATE", remainingExecutionMs: 24000, mode: "CONTROLLED_LAB" })));
    assert(host.decode(peer.encode({ kind: "READY" })));
    const nonce = hex();
    assert(host.decode(peer.encode({ kind: "VERIFY", route, nonce })));
    const ms = mode === "DENY" ? 0 : 5000;
    const decision = peer.decode(host.encode({ kind: "DECISION", nonce, index: 0, requestKey: route.requestKey,
      decision: ms ? "ALLOW" : "DENY", remainingRequestMs: ms, remainingExecutionMs: ms }));
    assert(decision?.kind === "DECISION");
    if (mode === "wrong-profile") assert(!takeMockDispatch(peer, decision));
    assert.equal(Boolean(takeDispatch(peer, decision, localLab.origin)), mode === "ALLOW");
    assert.equal(takeDispatch(peer, decision, localLab.origin), null);
  }
});

const before = { id: "synthetic", started: utc(1), socket: "1:2:3", log: "1:3", size: 0, line: "" };
const line = String((time + 180000) / 1000) + ".100 1 1 200 1";
const after = { ...before, line, size: line.length + 1 };
test("TC-LL-05 · đúng một dòng, cùng instance, cùng inode và cửa sổ", () => {
  assert(matchesLabReceipt(before, after, time, time + 200000));
  for (const diff of [{ id: "other" }, { socket: "other" }, { started: utc(2) }, { log: "other" }, { size: 0 }]) {
    assert(!matchesLabReceipt(before, { ...after, ...diff }, time, time + 200000));
  }
  assert(!matchesLabReceipt(before, after, time, time + 180099));
  assert(!matchesLabReceipt(before, after, time + 180101, time + 200000));
});
test("TC-LL-06 · từ chối log trống, có sẵn, bị cắt, request lặp, sai status hoặc sai tuyến", () => {
  assert(!matchesLabReceipt(after, after, time, time + 200000));
  for (const bad of ["", line + "\n", line + "\n" + line, line.replace("200", "403"),
    line.replace(" 1 1 ", " 1 2 "), line.slice(0, -1) + "0"]) {
    assert(!matchesLabReceipt(before, { ...after, line: bad, size: bad.length + 1 }, time, time + 200000));
  }
});

test("TC-LL-07 · chỉ chuẩn hóa và lọc probe nhất quán có thời gian đo thật", () => {
  const executionId = randomUUID();
  const result = { index: 0, outcome: "RESPONSE", statusCode: 200, backendStatusCode: 200,
    assertion: "PASSED", responseTime: 12 };
  const safe = sanitizeResult(normalizeVerifiedProbe(executionId, 15, result));
  assert(safe && safe.executionId === executionId && safe.timing.averageResponseTimeMs === 12);
  assert.equal(safe.summary.assertions?.passed, 1);
  for (const bad of [{ responseTime: null }, { responseTime: 16 }, { outcome: "DENIED" },
    { statusCode: 403 }, { backendStatusCode: null }, { assertion: "FAILED" }, { extra: "fixture" }]) {
    assert.equal(sanitizeResult(normalizeVerifiedProbe(executionId, 15, { ...result, ...bad })), null);
  }
});
