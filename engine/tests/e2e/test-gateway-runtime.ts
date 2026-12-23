import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import {
  canonicalJson, decodeRuntimeDecision, decodeRuntimeFrame, encodeRuntimeFrame, planDigest,
  type GatewayPlanRegistration,
} from "../../src/isolation/runtime-policy.js";
import { createExecutionPlan, isExecutionPlan } from "../../src/services/execution-plan.js";
import { activateRuntimeSession, bindRuntimeSession } from "../../src/services/runtime-session.js";
import type { RuntimeContext } from "../../src/services/runtime-authorization.js";
import type { ApprovalLookup } from "../../src/types/approval-source.types.js";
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
  return { input: fixture.input, context: { ...fixture.context, policy }, expected: structuredClone(policy),
    grant: fixture.grant, replaceSnapshot: fixture.replaceSnapshot, target: fixture.target };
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

// Host giả và đồng hồ tách khỏi thời điểm lập plan. Chỉ đếm các lần
// đọc của GĐ 10.7.2, kể cả lần kích hoạt.
async function registeredFixture() {
  const data = example();
  const { session, frame, envelope, plan } = await pending(data);
  try {
    assert(session.register(frame));
    const clock = { utc: data.context.now(), mono: 100 };
    const reads = { scope: 0, grant: 0 };
    const context: RuntimeContext = {
      policy: data.expected,
      now: () => clock.utc,
      monotonic: () => clock.mono,
      source: {
        readCurrent(ref) {
          reads.scope++;
          return data.context.source.readCurrent(ref);
        },
      },
      readSubjectGrant() {
        reads.grant++;
        return data.grant;
      },
    };
    function advance(ms: number) {
      clock.utc += ms;
      clock.mono += ms;
    }
    return { session, context, clock, reads, advance, message: envelope.message, plan, data };
  } catch (error) {
    session.close();
    throw error;
  }
}

type Fixture = Awaited<ReturnType<typeof registeredFixture>>;

async function activate(f: Fixture) {
  const active = await activateRuntimeSession(f.session, f.context);
  assert(active && Object.isFrozen(active));
  const auth = active;
  function begin(index: number) {
    const verify = auth.begin(f.message.routes[index]);
    assert(verify);
    return verify;
  }
  async function decide(index: number) {
    const decision = await auth.verify(begin(index));
    assert(decision && !decision.includes(marker));
    return decision;
  }
  return { ...f, auth, begin, decide };
}

async function withActive(
  check: (active: Awaited<ReturnType<typeof activate>>) => Promise<void>,
  setup?: (fixture: Fixture) => void,
) {
  const f = await registeredFixture();
  try {
    setup?.(f);
    await check(await activate(f));
  } finally {
    f.session.close();
  }
}

// Giữ lời hứa ở nguồn để điều khiển chính xác thứ tự timeout, thu hồi,
// hủy và đóng phiên. Không sleep hoặc phụ thuộc tốc độ máy.
function hold(f: Fixture) {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const read = f.context.source.readCurrent;
  f.context.source.readCurrent = async ref => {
    const current = await read(ref);
    await gate;
    return current;
  };
  return release;
}

test("TC-GR-08 Quyền hiện hành, hạn mức và deadline cố định của phiên, request", async t => {
  await withActive(async ({ auth, decide, advance, reads, session, message }) => {
    assert.deepEqual(reads, { scope: 1, grant: 1 });
    assert.equal(auth.consume(await decide(0)), "ALLOW");
    advance(12_000);
    assert.equal(auth.consume(await decide(1)), "ALLOW");
    advance(2_999);
    assert.equal(auth.consume(await decide(2)), "ALLOW");
    assert.deepEqual(reads, { scope: 4, grant: 4 });
    assert.equal(session.state, "COMPLETED");
    assert(!auth.begin(message.routes[2]));
  }, f => { f.clock.utc = Date.parse(f.message.expiresAt) - 15_000; });

  // Chỉ thay đổi sau khi request đầu được phép. Không dùng lại ALLOW.
  const changes: ((f: Fixture) => void)[] = [
    f => f.data.replaceSnapshot({ targets: [f.data.target], scopes: [{
      ...f.data.input.scopeReference, status: "REVOKED", revokedAt: f.plan.policy.scope.validFrom,
    }] }),
    f => { f.context.readSubjectGrant = () => null; },
    f => { f.context.readSubjectGrant = () => { throw new Error(marker); }; },
    f => { f.data.grant.subjectId = "another"; },
    f => { f.data.grant.projectId = "another"; },
    f => { f.data.grant.limits.maxRequests = 2; },
    f => { f.data.grant.expiresAt = new Date(f.clock.utc).toISOString(); },
    f => { f.data.grant.validFrom = new Date(f.clock.utc + 1).toISOString(); },
    f => { Object.assign(f.context.policy, { runId: "other" }); },
    f => { Object.assign(f.context.policy, { executionId: randomUUID() }); },
    f => { Object.assign(f.context.policy, { subjectId: "other" }); },
    f => { Object.assign(f.context.policy.scope, { projectId: "other" }); },
    f => {
      const target = { ...f.data.target, targetRevision: "3" };
      f.data.replaceSnapshot({ targets: [target], scopes: [{ ...f.plan.policy.scope, ...target }] });
    },
    f => {
      const target = { ...f.data.target, baseUrl: "http://127.0.0.1:30081" };
      f.data.replaceSnapshot({ targets: [target], scopes: [{ ...f.plan.policy.scope, ...target }] });
    },
    f => f.data.replaceSnapshot({ targets: [f.data.target], scopes: [
      { ...f.plan.policy.scope, scopeRevision: "8" },
    ] }),
    f => f.data.replaceSnapshot({ targets: [f.data.target], scopes: [
      { ...f.plan.policy.scope, routes: [f.plan.policy.scope.routes[0]] },
    ] }),
    f => f.data.replaceSnapshot({ targets: [f.data.target], scopes: [
      { ...f.plan.policy.scope, expiresAt: "2026-12-18T08:59:59.000Z" },
    ] }),
    f => f.data.replaceSnapshot(null),
    f => f.data.replaceSnapshot({ targets: [], scopes: [] }),
    f => f.data.replaceSnapshot({ targets: [f.data.target], scopes: [f.plan.policy.scope, f.plan.policy.scope] }),
    f => { f.context.source.readCurrent = async () => ({ status: "FOUND" } as ApprovalLookup); },
    f => { f.context.source.readCurrent = async () => { throw new Error(marker); }; },
  ];
  for (const change of changes) {
    await withActive(async f => {
      assert.equal(f.auth.consume(await f.decide(0)), "ALLOW");
      change(f);
      assert.equal(f.auth.consume(await f.decide(1)), "DENY");
      assert.equal(f.session.state, "ABORTED");
    });
  }

  // Chủ thể mất quyền hoặc Policy bị đổi ngay trong lúc đang đọc Scope.
  for (const change of [
    (f: Fixture) => { f.context.readSubjectGrant = () => null; },
    (f: Fixture) => { Object.assign(f.context.policy, { runId: "replaced" }); },
  ]) {
    await withActive(async f => {
      const release = hold(f);
      const pending = f.auth.verify(f.begin(0));
      change(f);
      release();
      assert.equal(f.auth.consume(await pending), "DENY");
    });
  }

  // Dù quyền sau đó có hiệu lực lâu hơn, phiên không được gia hạn.
  for (const setup of [
    (f: Fixture) => { f.clock.utc = Date.parse(f.message.expiresAt) - 50; },
    (f: Fixture) => { f.data.grant.expiresAt = new Date(f.clock.utc + 50).toISOString(); },
  ]) {
    await withActive(async f => {
      f.data.grant.expiresAt = "2027-01-01T00:00:00.000Z";
      f.advance(49);
      assert.equal(f.auth.consume(await f.decide(0)), "ALLOW");
      f.advance(1);
      assert(!f.auth.begin(f.message.routes[1]));
      assert.equal(f.session.state, "ABORTED");
    }, setup);
  }

  for (const setup of [
    (f: Fixture) => { f.clock.utc = Date.parse(f.message.validFrom) - 1; },
    (f: Fixture) => { f.clock.utc = Date.parse(f.message.expiresAt); },
    (f: Fixture) => { f.data.grant.expiresAt = new Date(f.clock.utc).toISOString(); },
    (f: Fixture) => { f.clock.mono = NaN; },
    (f: Fixture) => { f.clock.utc = Infinity; },
  ]) {
    const f = await registeredFixture();
    try {
      setup(f);
      assert(!await activateRuntimeSession(f.session, f.context));
      assert.equal(f.session.state, "ABORTED");
    } finally {
      f.session.close();
    }
  }

  for (const change of [
    (f: Fixture) => { f.clock.utc--; }, (f: Fixture) => { f.clock.mono--; },
    (f: Fixture) => { f.clock.mono = Infinity; }, (f: Fixture) => { f.clock.utc = NaN; },
    (f: Fixture) => { f.context.now = () => { throw new Error(marker); }; },
    (f: Fixture) => { f.clock.mono += 15_000; }, (f: Fixture) => { f.clock.utc += 15_000; },
  ]) {
    await withActive(async f => {
      change(f);
      assert(!f.auth.begin(f.message.routes[0]));
      assert.equal(f.session.state, "ABORTED");
    });
  }

  await withActive(async f => {
    f.data.grant.expiresAt = new Date(f.clock.utc + 100).toISOString();
    assert.equal(f.auth.consume(await f.decide(0)), "ALLOW");
    f.data.grant.expiresAt = "2027-01-01T00:00:00.000Z";
    f.advance(100);
    assert(!f.auth.begin(f.message.routes[1]));
  });

  for (const elapsed of [0, 14_999]) {
    await withActive(async f => {
      f.advance(elapsed);
      const release = hold(f);
      const pending = f.auth.verify(f.begin(0));
      assert.equal(f.session.state, "VERIFYING");
      f.advance(elapsed ? 1 : 5_000);
      release();
      assert(!await pending);
      assert.equal(f.session.state, "ABORTED");
      assert.equal(f.reads.grant, 1);
    });
  }

  // Ngay cả khi hai đồng hồ giả đứng yên và nguồn không phản hồi,
  // bộ hẹn giờ thật của host (được test điều khiển) phải chấm dứt chờ.
  t.mock.timers.enable({ apis: ["setTimeout"] });
  await withActive(async f => {
    const release = hold(f);
    const frame = f.begin(0);
    f.advance(4_990);
    const pending = f.auth.verify(frame);
    t.mock.timers.tick(10);
    assert(!await pending);
    release();
    assert.equal(f.session.state, "ABORTED");
    assert.equal(f.reads.grant, 1);
  });
  const f = await registeredFixture();
  try {
    const release = hold(f);
    const pending = activateRuntimeSession(f.session, f.context);
    t.mock.timers.tick(5_000);
    assert(!await pending);
    release();
    assert.equal(f.session.state, "ABORTED");
  } finally {
    f.session.close();
  }
});

test("TC-GR-09 Xác thực quyết định một lần, chống phát lại và cạnh tranh", async () => {
  const fake = new Proxy({}, { get() { assert.fail("Không đọc session giả"); } });
  const original = await registeredFixture();
  try {
    for (const candidate of [null, fake, { ...original.session }, Object.create(original.session)]) {
      assert(!await activateRuntimeSession(candidate, original.context));
    }
    original.session.close();
    assert(!await activateRuntimeSession(original.session, original.context));
  } finally {
    original.session.close();
  }

  await withActive(async f => {
    const frame = await f.decide(0);
    assert.equal(f.auth.consume(frame), "ALLOW");
    assert(!f.auth.consume(frame));
    assert.equal(f.session.state, "ABORTED");
  });
  await withActive(async f => {
    f.data.replaceSnapshot(null);
    const frame = await f.decide(0);
    assert.equal(f.auth.consume(frame), "DENY");
    assert(!f.auth.consume(frame));
    assert.equal(f.session.state, "ABORTED");
  });

  // Khóa tổng hợp độc lập để tạo DECISION sai trường nhưng có HMAC đúng.
  // Không xuất khóa phiên và không cấp quyền ký tùy ý qua handle của host.
  await withActive(async f => {
    const verify = f.begin(0);
    const frame = await f.auth.verify(verify);
    assert(frame);
    const message = JSON.parse(frame).message;
    const { nonce } = JSON.parse(verify).message;
    const expected = { nonce, index: 0, requestKey: f.message.routes[0].requestKey };
    const key = randomBytes(32);
    try {
      const signed = encodeRuntimeFrame(key, message);
      assert.equal(decodeRuntimeDecision(key, f.message, signed, expected), "ALLOW");
      for (const change of [
        { nonce: randomBytes(32).toString("hex") }, { sessionId: randomUUID() },
        { executionId: randomUUID() }, { planDigest: "0".repeat(64) },
        { challenge: "1".repeat(64) }, { index: 1 }, { requestKey: randomUUID() },
      ]) {
        const wrong = encodeRuntimeFrame(key, { ...message, ...change });
        assert(wrong && !decodeRuntimeDecision(key, f.message, wrong, expected));
      }
      assert(!encodeRuntimeFrame(key, { ...message, nonce: "wrong" }));
      assert(!encodeRuntimeFrame(key, { ...message, extra: marker }));
      assert(!f.auth.consume(signed));
      assert(!f.auth.consume(frame));
    } finally {
      key.fill(0);
    }
  });

  for (const change of [
    (frame: string) => frame.replace('"ALLOW"', '"DENY"'),
    (frame: string) => frame.replace(/"integrityTag":"[a-f0-9]+"/, '"integrityTag":"' + "0".repeat(64) + '"'),
    (frame: string) => frame + " ",
  ]) {
    await withActive(async f => {
      const frame = await f.decide(0);
      assert(!f.auth.consume(change(frame)));
      assert(!f.auth.consume(frame));
      assert.equal(f.session.state, "ABORTED");
    });
  }

  await withActive(async f => {
    const first = f.begin(0);
    const decision = await f.auth.verify(first);
    assert.equal(f.auth.consume(decision), "ALLOW");
    const next = f.begin(1);
    assert(JSON.parse(first).message.nonce !== JSON.parse(next).message.nonce);
    assert(!await f.auth.verify(first));
    assert(!await f.auth.verify(next));
    assert.equal(f.reads.scope, 2);
  });
  await withActive(async f => {
    const old = await f.decide(0);
    assert.equal(f.auth.consume(old), "ALLOW");
    const current = await f.decide(1);
    assert(!f.auth.consume(old) && !f.auth.consume(current));
  });
  await withActive(async a => withActive(async b => {
    const decision = await a.decide(0);
    const other = await b.decide(0);
    assert(!a.auth.consume(other) && !b.auth.consume(decision));
  }));

  for (const change of [
    { method: "POST" }, { origin: "http://127.0.0.1:30081" }, { path: "/api/demo" },
    { query: "?" }, { index: 1 }, { requestKey: randomUUID() }, { extra: marker },
  ]) {
    await withActive(async f => {
      assert(!f.auth.begin({ ...f.message.routes[0], ...change }));
      assert.equal(f.reads.scope, 1);
    });
  }
  await withActive(async f => {
    assert(!f.auth.begin(f.message.routes[1]));
  });
  await withActive(async f => {
    const verify = f.begin(0);
    assert(!await f.auth.verify(verify.replace('"index":0', '"index":1')));
    assert.equal(f.reads.scope, 1);
  });
  await withActive(async f => {
    const release = hold(f);
    const pending = f.auth.verify(f.begin(0));
    f.advance(4_999);
    release();
    const frame = await pending;
    assert(frame);
    f.clock.mono++;
    assert(!f.auth.consume(frame));
    assert.equal(f.session.state, "ABORTED");
  });
  await withActive(async f => {
    f.advance(14_999);
    const frame = await f.decide(0);
    f.clock.utc++;
    assert(!f.auth.consume(frame));
  });

  for (const action of ["concurrent", "abort", "close"] as const) {
    await withActive(async f => {
      const release = hold(f);
      const verify = f.begin(0);
      const pending = f.auth.verify(verify);
      assert.equal(f.session.state, "VERIFYING");
      if (action === "concurrent") assert(!await f.auth.verify(verify));
      else f.session[action]();
      assert(!await pending);
      release();
      assert.equal(f.reads.scope, 2);
      assert.equal(f.reads.grant, 1);
      assert.equal(f.session.state, action === "close" ? "CLOSED" : "ABORTED");
    });
  }
  await withActive(async f => {
    const decision = await f.decide(0);
    f.session.close();
    assert(!f.auth.consume(decision));
    assert.equal(f.session.state, "CLOSED");
  });
  const race = await registeredFixture();
  try {
    const release = hold(race);
    const start = activateRuntimeSession(race.session, race.context);
    assert(!await activateRuntimeSession(race.session, race.context));
    assert(!await start);
    release();
    assert.equal(race.session.state, "ABORTED");
  } finally {
    race.session.close();
  }
  await withActive(async f => {
    assert(!await activateRuntimeSession(f.session, f.context));
    assert(!f.auth.begin(f.message.routes[0]));
  });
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
