import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { origin } from "../../src/isolation/contract.js";
import { createRuntimeCodecV2, planDigestV2, type RuntimeCodecV2 } from "../../src/isolation/runtime-contract.js";
import { canonicalJson, decodeRuntimeFrame, encodeRuntimeFrame, planDigest } from "../../src/isolation/runtime-policy.js";
import { createExecutionPlan } from "../../src/services/execution-plan.js";
import { bindRuntimeSession, reserveRuntimeSessionV2 } from "../../src/services/runtime-session.js";
import { MAX_INPUT_BYTES } from "../../src/validators/input-limits.js";
import { integratedExample, postmanItem } from "../fixtures/integrated-input.js";

const hex = () => randomBytes(32).toString("hex");
const hello = () => ({ version: 2, kind: "HELLO", challenge: hex(), pid: 45, started: "123" } as const);

async function example(mode: "mock" | "origin" | "post" | "payload" = "mock") {
  const f = integratedExample(mode === "origin" ? 1 : 0);
  const expected = { ...structuredClone(f.policy), executionId: randomUUID() };
  if (mode !== "post") {
    const path = "{{url}}" + f.scope.routes[0].path;
    f.input.collection.item = [postmanItem(path), postmanItem(path)];
    if (mode === "payload") f.input.collection.item[0].request!.header = [{ key: "Accept", value: "*/*" }];
  }
  const data = await createExecutionPlan(f.input, { ...f.context, policy: expected });
  assert(data.valid);
  return { plan: data.plan, expected };
}
async function reserve() {
  const { plan, expected } = await example();
  const session = reserveRuntimeSessionV2(plan, expected);
  assert(session);
  return session;
}

test("RC-01 · plan gốc, HELLO duy nhất, giữ tuyến lặp, không xuất Policy hoặc khóa", async () => {
  const { plan, expected } = await example();
  const before = structuredClone(plan);
  const session = reserveRuntimeSessionV2(plan, expected);
  assert(session && Object.isFrozen(session) && session.state === "RESERVED");
  try {
    const peer = hello();
    const bound = session.bind(peer);
    assert(bound && Object.isFrozen(bound.bootstrap));
    const { message } = JSON.parse(bound.registration);
    assert(message.executionId === expected.executionId && message.challenge === peer.challenge);
    assert(message.sessionId === bound.bootstrap.sessionId && message.planDigest === bound.bootstrap.planDigest);
    assert(message.planDigest === planDigestV2(message.policyBinding, message.routes));
    assert(message.routes[0].requestKey !== message.routes[1].requestKey);
    assert(isDeepStrictEqual(message.routes.map(({ requestKey, ...r }: Record<string, unknown>) => r), plan.requests));
    const serialized = JSON.stringify({ session, bound });
    for (const value of ["policyKey", "channelKey", "seed", expected.subjectId, expected.runId, expected.scope.projectId]) {
      assert(!serialized.includes(value));
    }
    assert(session.confirm(bound.registration));
    assert.equal(session.state, "REGISTERED");
    assert(!session.confirm(bound.registration));
    assert.equal(session.state, "ABORTED");
    assert(isDeepStrictEqual(before, plan));
  } finally { session.close(); }
});

test("RC-02 · nguồn plan, profile và giữ chỗ executionId giữa v1 và v2", async () => {
  for (const mode of ["origin", "post", "payload"] as const) {
    const { plan, expected } = await example(mode);
    assert(!reserveRuntimeSessionV2(plan, expected));
  }
  const { plan, expected } = await example();
  assert(!reserveRuntimeSessionV2(structuredClone(plan), expected));
  assert(!reserveRuntimeSessionV2(plan, plan.policy));
  assert(!reserveRuntimeSessionV2(plan, { ...expected, runId: "wrong-run" }));
  const session = reserveRuntimeSessionV2(plan, expected);
  assert(session && !bindRuntimeSession(plan, expected));
  session.abort();
  assert(!session.bind(hello()));
  session.close();
  assert(!reserveRuntimeSessionV2(plan, expected));
  const other = await example();
  const legacy = bindRuntimeSession(other.plan, other.expected);
  assert(legacy);
  legacy.close();
  assert(!reserveRuntimeSessionV2(other.plan, other.expected));
});

test("RC-03 · challenge trùng, metadata hỏng, đăng ký chéo phiên, đóng hoặc hủy", async () => {
  const peer = hello();
  const first = await reserve();
  const second = await reserve();
  const a = first.bind(peer);
  const b = second.bind(hello());
  assert(a && b && a.bootstrap.sessionId !== b.bootstrap.sessionId);
  assert(!first.confirm(b.registration));
  assert(!first.confirm(a.registration));
  assert(!second.bind(hello()));
  first.close();
  second.close();
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  let touched = false;
  for (const bad of [peer, { ...hello(), version: 1 }, { ...hello(), challenge: "0" },
    { ...hello(), seed: hex() }, { ...hello(), pid: 1 }, circular,
    { ...hello(), get challenge() { touched = true; return hex(); } }]) {
    const session = await reserve();
    assert(!session.bind(bad) && !session.bind(hello()));
    session.close();
  }
  assert(!touched);
  const closed = await reserve();
  const pending = closed.bind(hello());
  assert(pending);
  closed.close();
  assert(!closed.confirm(pending.registration));
  assert.equal(closed.state, "CLOSED");
});

// Fixture thuần codec. Khóa giả chỉ nằm trong bộ nhớ của bài kiểm tra.
function pair() {
  const peer = hello();
  const route = { index: 0, requestKey: randomUUID(), origin, path: "/api", method: "GET", query: "" };
  const routes = [route, { ...route, index: 1, requestKey: randomUUID() }];
  const policyBinding = hex();
  const init = { version: 2, kind: "BOOTSTRAP", sessionId: randomUUID(), executionId: randomUUID(),
    challenge: peer.challenge, planDigest: planDigestV2(policyBinding, routes) } as const;
  const registration = { kind: "REGISTER", policyBinding, routes, origin,
    validFrom: "2026-01-01T00:00:00.000Z", expiresAt: "2027-01-01T00:00:00.000Z",
    limits: { maxRequests: 2, requestTimeoutMs: 1500, executionTimeoutMs: 3000 } };
  const seed = randomBytes(32);
  const host = createRuntimeCodecV2("HOST", peer, init, seed);
  const gateway = createRuntimeCodecV2("GATEWAY", peer, init, seed);
  assert(host && gateway);
  return { host, gateway, peer, init, registration, routes, seed,
    close() { host.close(); gateway.close(); seed.fill(0); } };
}
type Pair = ReturnType<typeof pair>;

function exchange(from: RuntimeCodecV2, to: RuntimeCodecV2, body: { kind: string; [key: string]: unknown }) {
  const frame = from.encode(body);
  assert(frame);
  const data = to.decode(frame);
  assert(data && data.kind === body.kind);
  return frame;
}

function ready(p: Pair) {
  exchange(p.host, p.gateway, p.registration);
  exchange(p.gateway, p.host, { kind: "REGISTERED" });
  exchange(p.host, p.gateway, { kind: "ACTIVATE", remainingExecutionMs: 2500 });
  exchange(p.gateway, p.host, { kind: "READY" });
}

function request(p: Pair, index: number) {
  const route = p.routes[index];
  const nonce = hex();
  exchange(p.gateway, p.host, { kind: "VERIFY", route, nonce });
  const ref = { index, requestKey: route.requestKey, nonce };
  return {
    allow: { ...ref, kind: "DECISION", decision: "ALLOW", remainingRequestMs: 500, remainingExecutionMs: 1000 },
    report: { ...ref, kind: "REQUEST_RESULT", outcome: "RESPONSE", backendStatusCode: 403 },
  };
}

test("RC-04 · hai chiều, thứ tự, nonce, ngân sách và thông điệp kết thúc", () => {
  const p = pair();
  try {
    ready(p);
    for (const index of [0, 1]) {
      const { allow, report } = request(p, index);
      exchange(p.host, p.gateway, allow);
      exchange(p.gateway, p.host, report);
    }
    exchange(p.gateway, p.host, { kind: "COMPLETE", requestCount: 2 });
    assert(!p.host.encode({ kind: "ABORT" }));
  } finally { p.close(); }
  const denied = pair();
  try {
    ready(denied);
    const { allow, report } = request(denied, 0);
    exchange(denied.host, denied.gateway, { ...allow, decision: "DENY", remainingRequestMs: 0, remainingExecutionMs: 0 });
    exchange(denied.gateway, denied.host, { ...report, outcome: "DENIED", backendStatusCode: null });
    exchange(denied.host, denied.gateway, { kind: "ABORT" });
    assert(!denied.gateway.encode({ kind: "READY" }));
  } finally { denied.close(); }
});

test("RC-05 · kiểm tra HMAC v2 độc lập, không trộn v1, không nhận khóa từ frame", () => {
  const p = pair();
  const key = createHmac("sha256", p.seed).update("vnpt/runtime/v2/CHANNEL\n")
    .update(canonicalJson(p.init)).digest();
  try {
    const wire = p.host.encode(p.registration);
    assert(wire);
    const { message, integrityTag } = JSON.parse(wire);
    const sign = (value: typeof message) => createHmac("sha256", key)
      .update("vnpt/runtime/v2/" + value.from + "/" + value.kind + "\n")
      .update(canonicalJson(value)).digest("hex");
    assert(sign(message) === integrityTag && message.seq === 1 && message.from === "HOST");
    // Chữ ký đúng không thay thế việc đối chiếu binding và số thứ tự.
    for (const patch of [{ executionId: randomUUID() }, { sessionId: randomUUID() },
      { challenge: hex() }, { seq: 2 }, { version: 1 }, { seed: hex() },
      { policyBinding: hex() }, { routes: [...message.routes].reverse() }]) {
      const other = { ...message, ...patch };
      const signed = canonicalJson({ message: other, integrityTag: sign(other) });
      const receiver = createRuntimeCodecV2("GATEWAY", p.peer, p.init, p.seed);
      assert(receiver && !receiver.decode(signed) && !receiver.decode(wire));
    }
    const v1 = { version: 1, kind: "REGISTER", executionId: p.init.executionId, challenge: p.peer.challenge,
      sessionId: p.init.sessionId, planDigest: planDigest(p.registration.policyBinding, p.routes) } as const;
    const legacy = encodeRuntimeFrame(key, { ...p.registration, ...v1 });
    assert(legacy && decodeRuntimeFrame(key, v1, legacy));
    assert(!decodeRuntimeFrame(key, v1, wire) && !p.gateway.decode(legacy));
    for (const init of [{ ...p.init, version: 1 }, { ...p.init, challenge: hex() }, { ...p.init, key: hex() }]) {
      assert(!createRuntimeCodecV2("HOST", p.peer, init, p.seed));
    }
    assert(!createRuntimeCodecV2("GATEWAY", p.peer, p.init, Buffer.alloc(31)));
    const wrong = createRuntimeCodecV2("GATEWAY", p.peer, p.init, randomBytes(32));
    assert(wrong && !wrong.decode(wire));
  } finally { key.fill(0); p.close(); }
});

test("RC-06 · sửa frame, phát lại, sai chiều, sai thứ tự và giới hạn JSON", () => {
  const p = pair();
  try {
    const wire = p.host.encode(p.registration);
    assert(wire);
    const changed = JSON.parse(wire);
    changed.message.limits.requestTimeoutMs--;
    for (const invalid of [canonicalJson(changed), " " + wire, "{", "x".repeat(MAX_INPUT_BYTES + 1),
      wire.replace('{"integrityTag"', '{"extra":0,"integrityTag"')]) {
      const receiver = createRuntimeCodecV2("GATEWAY", p.peer, p.init, p.seed);
      assert(receiver && !receiver.decode(invalid) && !receiver.decode(wire));
    }
    assert(!p.host.decode(wire));
    assert(p.gateway.decode(wire) && !p.gateway.decode(wire));
    assert(!p.gateway.encode({ kind: "REGISTERED" }));
  } finally { p.close(); }
  for (const field of [{ seq: 3 }, { from: "HOST" }, { version: 1 }, { policyKey: hex() }, { kind: "ACTIVATE" }]) {
    const x = pair();
    try { assert(!x.host.encode({ ...x.registration, ...field })); } finally { x.close(); }
  }
});

test("RC-07 · liên kết route, quyết định, kết quả và ngân sách không tăng", () => {
  for (const change of [{ nonce: hex() }, { index: 1 }, { requestKey: randomUUID() },
    { remainingRequestMs: 0 }, { remainingRequestMs: 1600, remainingExecutionMs: 2000 },
    { remainingExecutionMs: 2600 }, { remainingExecutionMs: 100 }, { decision: "DENY" }]) {
    const p = pair();
    try {
      ready(p);
      assert(!p.host.encode({ ...request(p, 0).allow, ...change }));
    } finally { p.close(); }
  }
  const p = pair();
  try {
    ready(p);
    const { allow, report } = request(p, 0);
    exchange(p.host, p.gateway, allow);
    exchange(p.gateway, p.host, report);
    assert(!p.gateway.encode({ kind: "VERIFY", nonce: allow.nonce, route: p.routes[1] }));
  } finally { p.close(); }
  const x = pair();
  try {
    ready(x);
    assert(!x.gateway.encode({ kind: "VERIFY", nonce: hex(), route: x.routes[1] }));
  } finally { x.close(); }
  for (const change of [{ index: 1 }, { nonce: hex() }, { requestKey: randomUUID() },
    { outcome: "REDIRECT_BLOCKED" }, { outcome: "DENIED", backendStatusCode: null }]) {
    const invalid = pair();
    try {
      ready(invalid);
      const { allow, report } = request(invalid, 0);
      exchange(invalid.host, invalid.gateway, allow);
      assert(!invalid.gateway.encode({ ...report, ...change }));
    } finally { invalid.close(); }
  }
});
