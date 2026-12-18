import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import {
  canonicalJson, decodeRuntimeFrame, encodeRuntimeFrame, planDigest, type GatewayPlanRegistration,
} from "../../src/isolation/runtime-policy.js";
import { createExecutionPlan, isExecutionPlan } from "../../src/services/execution-plan.js";
import { bindRuntimeSession } from "../../src/services/runtime-session.js";
import type { ExecutionPolicy } from "../../src/types/execution-policy.types.js";
import { MAX_INPUT_BYTES } from "../../src/validators/input-limits.js";
import { integratedExample, postmanItem } from "../fixtures/integrated-input.js";

const marker = "SYNTHETIC_GR_MARKER";

// Policy dự kiến được giữ riêng trước khi Engine tạo plan. Thứ tự lô
// khác danh mục phê duyệt, có cả tuyến lặp và tuyến gốc của mock.
function example(path = "/api/demo", origin?: string) {
  const fixture = integratedExample(0, origin);
  const scope = { ...fixture.scope, routes: [
    { method: "GET", path }, { method: "GET", path: "/api" },
  ] as const };
  fixture.replaceSnapshot({ targets: [fixture.target], scopes: [scope] });
  const policy: ExecutionPolicy = {
    ...fixture.policy, executionId: randomUUID(), scope,
    limits: { ...fixture.policy.limits, maxRequests: 3 },
  };
  fixture.input.collection.item = ["/api", path, path].map(p => postmanItem("{{url}}" + p));
  return { input: fixture.input, context: { ...fixture.context, policy }, expected: structuredClone(policy) };
}

async function prepare(data = example()) {
  const result = await createExecutionPlan(data.input, data.context);
  assert(result.valid && isExecutionPlan(result.plan));
  return { plan: result.plan, expected: data.expected };
}

async function pending(data = example()) {
  const { plan, expected } = await prepare(data);
  const before = structuredClone(plan);
  const session = bindRuntimeSession(plan, expected);
  assert(session);
  try {
    assert(Object.isFrozen(session));
    assert.equal(session.state, "VERIFIED");
    const frame = session.issue();
    assert(frame);
    assert.equal(session.state, "PENDING");
    const envelope: { message: GatewayPlanRegistration; integrityTag: string } = JSON.parse(frame);
    return { plan, before, expected, session, frame, envelope };
  } catch (error) {
    session.close();
    throw error;
  }
}

test("TC-GR-01 Đăng ký đúng plan một lần, giữ thứ tự, tuyến lặp và giới hạn", async () => {
  const { plan, before, expected, session, frame, envelope } = await pending();
  try {
    const { message, integrityTag } = envelope;
    assert(message.kind === "REGISTER" && message.version === 1);
    assert(message.executionId === expected.executionId && message.origin === expected.scope.baseUrl);
    assert(message.validFrom === expected.scope.validFrom && message.expiresAt === expected.scope.expiresAt);
    assert(isDeepStrictEqual(message.limits, expected.limits));
    assert(isDeepStrictEqual(message.routes.map(({ requestKey, ...route }) => route), before.requests));
    assert.equal(new Set(message.routes.map(r => r.requestKey)).size, 3);
    assert.equal(message.planDigest, planDigest(message.policyBinding, message.routes));
    assert(/^[a-f0-9]{64}$/.test(integrityTag));
    Object.assign(expected.limits, { maxRequests: 1 });
    Object.assign(expected.scope.routes[0], { path: "/changed" });
    assert(canonicalJson(JSON.parse(frame)) === frame);
    assert(session.register(frame));
    assert.equal(session.state, "REGISTERED");
    assert(isDeepStrictEqual(plan, before) && isExecutionPlan(plan));
  } finally {
    session.close();
  }
  assert.equal(session.state, "CLOSED");
});

test("TC-GR-02 Không nhận plan tự dựng, quyết định, proxy hoặc bản sao bất biến", async () => {
  const { plan, expected } = await prepare();
  for (const candidate of [
    null, {}, { valid: true }, Object.create(plan), new Proxy(plan, {}),
    JSON.parse(JSON.stringify(plan)), Object.freeze(structuredClone(plan)),
    { ...plan, requests: [...plan.requests].reverse() }, { ...plan, policy: expected },
  ]) assert(!bindRuntimeSession(candidate, expected));
  assert(!bindRuntimeSession(plan, plan.policy));
  const session = bindRuntimeSession(plan, expected);
  try {
    assert(session && session.state === "VERIFIED");
  } finally {
    session?.close();
  }
});

test("TC-GR-03 HMAC sai, sửa đăng ký, đổi khóa, nhầm loại và biểu diễn JSON mơ hồ", async () => {
  for (const change of [
    (m: GatewayPlanRegistration) => { m.executionId = randomUUID(); },
    (m: GatewayPlanRegistration) => { m.limits.requestTimeoutMs--; },
    (m: GatewayPlanRegistration) => { m.routes[1].path = "/api/another"; },
    (m: GatewayPlanRegistration) => { m.routes.reverse().forEach((r, i) => { r.index = i; }); },
    (m: GatewayPlanRegistration) => { m.policyBinding = "0".repeat(64); },
    (m: GatewayPlanRegistration) => { m.challenge = "1".repeat(64); },
    (m: GatewayPlanRegistration) => { m.expiresAt = "2026-12-18T10:00:00.000Z"; },
  ]) {
    const { envelope, session, frame } = await pending();
    try {
      change(envelope.message);
      envelope.message.planDigest = planDigest(envelope.message.policyBinding, envelope.message.routes);
      assert(!session.register(canonicalJson(envelope)));
      assert.equal(session.state, "ABORTED");
      assert(!session.register(frame));
    } finally {
      session.close();
    }
  }

  const { session, envelope, frame } = await pending();
  const key = randomBytes(32);
  try {
    const { message } = envelope;
    const { version, sessionId, executionId, planDigest, challenge } = message;
    const binding = { version, sessionId, executionId, planDigest, challenge };
    const signed = encodeRuntimeFrame(key, message);
    assert(signed && signed !== frame && !session.register(signed));
    assert(!decodeRuntimeFrame(key, message, frame));
    assert(decodeRuntimeFrame(key, message, signed));
    const forged = { message, integrityTag: "0".repeat(64) };
    for (const invalid of [
      canonicalJson(forged), canonicalJson({ ...forged, key: marker }), signed + " ",
      signed.replace('"version":1', '"version":1,"version":1'),
      signed.replace('"version":1', '"version":1.0'), signed.slice(1), null, message,
    ]) assert(!decodeRuntimeFrame(key, message, invalid));

    // Kiểm tra codec riêng bằng khóa tổng hợp. Không tạo quyền hoặc xét deadline.
    const nonce = randomBytes(32).toString("hex");
    const route = message.routes[0];
    const verify = { ...binding, kind: "VERIFY", nonce, route } as const;
    const decision = { ...binding, kind: "DECISION", nonce,
      index: 0, requestKey: route.requestKey, decision: "DENY" } as const;
    for (const value of [message, verify, decision]) {
      const encoded = encodeRuntimeFrame(key, value);
      assert(encoded && isDeepStrictEqual(decodeRuntimeFrame(key, value, encoded), value));
      const mac = createHmac("sha256", key).update("vnpt/runtime/v1/" + value.kind + "\n")
        .update(canonicalJson(value)).digest("hex");
      assert(JSON.parse(encoded).integrityTag === mac);
      assert(!decodeRuntimeFrame(randomBytes(32), value, encoded));
      assert(!decodeRuntimeFrame(key, { ...value, sessionId: randomUUID() }, encoded));
      for (const other of [message, verify, decision]) {
        if (other.kind !== value.kind) assert(!decodeRuntimeFrame(key, other, encoded));
      }
    }
    assert.equal(canonicalJson({ z: [{ b: 1, a: 2 }, 0], a: "x" }), '{"a":"x","z":[{"a":2,"b":1},0]}');
  } finally {
    session.close();
    key.fill(0);
  }
});

test("TC-GR-04 Đối chiếu executionId, runId và subjectId với Policy riêng của host", async () => {
  const { plan, expected } = await prepare();
  for (const change of [
    { executionId: randomUUID() }, { runId: "another" }, { subjectId: "other" }, { runId: "" },
    { executionId: "invalid" }, { executionId: expected.executionId.toUpperCase() },
  ]) assert(!bindRuntimeSession(plan, { ...expected, ...change }));
  const wrong = { ...expected, profile: "mock" };
  assert(!bindRuntimeSession(plan, wrong));
  let accesses = 0;
  assert(!bindRuntimeSession(plan, Object.defineProperty({ ...expected }, "runId", {
    get() { accesses++; return expected.runId; },
  })));
  assert.equal(accesses, 0);
});

test("TC-GR-05 Ràng buộc Project, Target, Scope, hai revision và toàn bộ bản duyệt", async () => {
  const { plan, expected } = await prepare();
  for (const name of ["projectId", "targetId", "scopeId", "targetRevision", "scopeRevision"]) {
    const scope = { ...expected.scope, [name]: "changed" };
    assert(!bindRuntimeSession(plan, { ...expected, scope }));
  }
  for (const change of [
    { baseUrl: "http://127.0.0.1:30081" }, { expiresAt: "2026-12-18T08:50:00.000Z" },
    { routes: [expected.scope.routes[0]] as const },
  ]) assert(!bindRuntimeSession(plan, { ...expected, scope: { ...expected.scope, ...change } }));
  assert(!bindRuntimeSession(plan, { ...expected, limits: { ...expected.limits, maxRequests: 4 } }));
});

test("TC-GR-06 Không cấp lại ID, đăng ký trùng, phát lại chéo phiên hoặc dùng sau đóng", async () => {
  const data = example();
  const a = await pending(data);
  let b: typeof a | undefined;
  try {
    b = await pending();
    const reissued = await prepare(data);
    assert(!bindRuntimeSession(a.plan, a.expected));
    assert(!bindRuntimeSession(reissued.plan, reissued.expected));
    assert(a.envelope.message.sessionId !== b.envelope.message.sessionId);
    assert(a.envelope.message.challenge !== b.envelope.message.challenge);
    assert(!b.session.register(a.frame));
    assert.equal(b.session.state, "ABORTED");
    assert(!b.session.register(b.frame));
    assert(a.session.register(a.frame));
    assert(!a.session.register(a.frame));
    assert.equal(a.session.state, "ABORTED");
  } finally {
    a.session.close();
    b?.session.close();
  }
  for (const { session, plan, expected, frame } of [a, b]) {
    session.close();
    assert(!session.register(frame) && !session.issue());
    assert.equal(session.state, "CLOSED");
    assert(!bindRuntimeSession(plan, expected));
  }
  const duplicate = await pending();
  try {
    assert(!duplicate.session.issue() && !duplicate.session.register(duplicate.frame));
  } finally {
    duplicate.session.close();
  }
  const initial = await prepare();
  const early = bindRuntimeSession(initial.plan, initial.expected);
  try {
    assert(early && !early.register(a.frame) && !early.issue());
  } finally {
    early?.close();
  }
  assert(!bindRuntimeSession(initial.plan, initial.expected));
  const complete = await pending();
  try {
    assert(complete.session.register(complete.frame));
  } finally {
    complete.session.close();
  }
  assert(!bindRuntimeSession(complete.plan, complete.expected));
});

test("TC-GR-07 Schema chặt, giới hạn JSON, số request, đường dẫn và giá trị timeout", async () => {
  const data = example();
  const limits = { maxRequests: 256, requestTimeoutMs: 10_000, executionTimeoutMs: 90_000 };
  Object.assign(data.context.policy, { limits });
  Object.assign(data.expected, { limits: { ...limits } });
  data.input.collection.item = Array(256).fill(data.input.collection.item[0]);
  const { session, frame, envelope: { message } } = await pending(data);
  const key = randomBytes(32);
  try {
    assert(session.register(frame) && message.routes.length === 256);
    const large = "a".repeat(MAX_INPUT_BYTES);
    const cycle: Record<string, unknown> = {};
    cycle.self = cycle;
    for (const change of [
      { version: 2 }, { executionId: undefined }, { kind: "OTHER" }, { profile: "engine" },
      { secret: marker }, { key: marker }, { limits: { ...limits, extra: true } },
      { validFrom: message.expiresAt }, { expiresAt: "2027-02-29T00:00:00.000Z" },
      { origin: "http://127.0.0.1:30081" }, { routes: [] }, { routes: cycle }, { challenge: large },
    ]) assert(!encodeRuntimeFrame(key, { ...message, ...change }));
    for (const limit of [
      { maxRequests: 255 }, { maxRequests: 257 }, { requestTimeoutMs: 10_001 },
      { executionTimeoutMs: 90_001 }, { executionTimeoutMs: 9_999 }, { requestTimeoutMs: 0 },
      { requestTimeoutMs: 1.5 },
    ]) assert(!encodeRuntimeFrame(key, { ...message, limits: { ...limits, ...limit } }));

    // Tính lại digest để các ca sai tuyến kiểm tra trực tiếp schema.
    const tooMany = [...message.routes, { ...message.routes[0], index: 256, requestKey: randomUUID() }];
    assert(!encodeRuntimeFrame(key, {
      ...message, routes: tooMany, planDigest: planDigest(message.policyBinding, tooMany),
    }));
    for (const change of [
      { index: 1 }, { requestKey: message.routes[1].requestKey }, { method: "POST" },
      { origin: "http://127.0.0.1:30081" }, { path: "/apiX" }, { path: "/api/.." },
      { path: "/api//x" }, { path: "/api/%61" }, { path: "/api/?" }, { query: "?" },
      { query: "token=" + marker }, { path: "/api/" + "a".repeat(8192) }, { headers: [] },
    ]) {
      const routes = [{ ...message.routes[0], ...change }, ...message.routes.slice(1)];
      assert(!encodeRuntimeFrame(key, { ...message, routes, planDigest: planDigest(message.policyBinding, routes) }));
    }
    assert(!encodeRuntimeFrame(key, new Proxy(message, {})));
    assert(!encodeRuntimeFrame(Buffer.alloc(31), message));
    assert(!decodeRuntimeFrame(key, message, large + frame));
  } finally {
    key.fill(0);
    session.close();
  }
});

test("TC-GR-10 Không ghép profile, đăng ký payload hoặc phản chiếu dấu thử giả", async () => {
  const mixed = integratedExample();
  const mixedPlan = await createExecutionPlan(mixed.input, mixed.context);
  assert(mixedPlan.valid && !bindRuntimeSession(mixedPlan.plan, mixed.policy));
  for (const data of [example("/identity/api/demo"), example("/api/demo", "http://127.0.0.1:30081")]) {
    const { plan, expected } = await prepare(data);
    assert(!bindRuntimeSession(plan, expected));
  }

  for (const change of [
    { header: [{ key: "Accept", value: marker }] },
    { body: { mode: "raw", raw: marker } },
    { body: { mode: "raw", raw: marker, disabled: true } },
  ]) {
    const data = example();
    const request = data.input.collection.item[2].request!;
    Object.assign(request, change);
    const preparing = prepare(data);
    delete request.body;
    delete request.header;
    const { plan, expected } = await preparing;
    assert(!JSON.stringify(plan).includes(marker));
    assert(!bindRuntimeSession(plan, expected));
  }

  const data = example();
  data.input.collection.info.name = marker;
  data.input.environment.values.push({ key: "private", value: marker });
  Object.assign(data.context.policy, { runId: marker });
  Object.assign(data.expected, { runId: marker });
  const { session, frame, expected } = await pending(data);
  try {
    for (const value of [marker, expected.subjectId, expected.scope.projectId, expected.scope.targetId,
      expected.scope.scopeId]) assert(!frame.includes(value));
    assert.deepEqual(Object.keys(JSON.parse(frame).message).sort(), [
      "challenge", "executionId", "expiresAt", "kind", "limits", "origin", "planDigest",
      "policyBinding", "routes", "sessionId", "validFrom", "version",
    ]);
    assert.equal(JSON.stringify(session), '{"state":"PENDING"}');
    assert(!session.register(marker));
    assert.equal(JSON.stringify(session), '{"state":"ABORTED"}');
  } finally {
    session.close();
  }
});
