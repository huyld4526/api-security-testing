import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { normalizeNewmanScenario } from "../../src/results/newman.normalizer.js";
import { sanitizeResult, sanitizeScenarioResult } from "../../src/results/result.sanitizer.js";
import { reserveRuntimeSessionV2 } from "../../src/core/runtime-session.js";
import { origin } from "../../src/isolation/contract.js";
import { scenarioRoute, contentProof, scenarioBytes, readScenarioBytes, payloadSchema } from "../../src/isolation/scenario-wire.js";
import { test } from "node:test";
import { scenarioFixture } from "../fixtures/postman-scenario.js";
import { prepareScenario, scenarioDigest } from "../../src/engines/newman/postman-scenario.js";
import { scenarioVariables } from "../../src/engines/newman/scenario-variables.js";
import { compileRules } from "../../src/engines/newman/scenario-rules.js";

test("TC-NS-01 variable precedence, session separation and destruction", () => {
  const a = scenarioVariables([{ key: "x", value: 1 }], [{ key: "x", value: 2 }]);
  const b = scenarioVariables([], []);
  const read = a.step();
  assert.equal(read("{{x}}"), "2");
  a.set("x", "3");
  assert.equal(read("{{x}}"), "3");
  assert.throws(() => b.step()("{{x}}"));
  a.set("x");
  assert.equal(read("{{x}}"), "2");
  for (const key of ["url", "URL_MAIL", "labBearer", "__proto__"]) assert.throws(() => a.set(key, "x"));
  a.close();
  assert.throws(() => read("{{x}}"));
});

test("TC-NS-02 dynamic values pinned for one step and bounded", () => {
  const vars = scenarioVariables([], []);
  const read = vars.step();
  for (const key of ["{{$guid}}", "{{$timestamp}}", "{{$randomInt}}", "{{$randomUUID}}"]) {
    assert.equal(read(key), read(key));
  }
  assert.notEqual(read("{{$guid}}"), vars.step()("{{$guid}}"));
  assert.throws(() => read("{{$unknown}}"));
  assert.throws(() => vars.set("x", "ế".repeat(3000)));
  for (const value of ["..", "a/b", "x&y", "%2f", "a?b", "#x"]) {
    vars.set("x", value);
    assert.throws(() => read("{{x}}", true));
  }
});

test("TC-NS-03 compiled collection, capture, auth, dynamic path, query and JSON", async () => {
  const { input, context, access } = scenarioFixture();
  const original = structuredClone(input);
  const session = await prepareScenario(input, context);
  assert.deepEqual(input, original);
  input.environment.values[0].value = 9;
  assert.equal(session.render(0).assertions.length, 1);
  session.accept(0, { id: 42, method: "GET", ok: true }, 200);
  const { payload } = session.render(1);
  assert(payload.headers.authorization === "Bearer " + access.token);
  const data = JSON.parse(payload.body!);
  assert(data.id === "42" && data.trace === payload.headers["x-trace-id"] && data.text === 'thử "mock"');
  assert.throws(() => session.render(1));
  session.close();
});

test("TC-NS-04 rejects altered input, stale approvals and undeclared authority", async () => {
  for (const mutate of [
    (f: ReturnType<typeof scenarioFixture>) => { f.access.subjectId = "another"; },
    (f: ReturnType<typeof scenarioFixture>) => { f.items[0].request!.method = "POST"; },
    (f: ReturnType<typeof scenarioFixture>) => { f.access.scopeReference.scopeRevision = "999"; },
  ]) {
    const f = scenarioFixture();
    mutate(f);
    await assert.rejects(prepareScenario(f.input, f.context));
  }
  const f = scenarioFixture();
  const session = await prepareScenario(f.input, f.context);
  f.access.token = "another-credential";
  assert.throws(() => session.render(0));
});

test("TC-NS-05 wrong captured ID, wrong query and duplicate keys fail closed", async () => {
  for (const [id, page] of [[43, "1"], [42, "2"], [42, "1&page=2"]] as const) {
    const f = scenarioFixture();
    f.input.environment.values[0].value = page;
    f.access.inputDigest = scenarioDigest(f.input);
    const s = await prepareScenario(f.input, f.context);
    s.render(0);
    s.accept(0, { id, method: "GET", ok: true }, 200);
    assert.throws(() => s.render(1));
  }
});

test("TC-NS-06 reject unsafe header, body, auth and method", async () => {
  for (const change of [
    { header: [{ key: "Authorization", value: "dummy" }] },
    { header: [{ key: "Host", value: "mock" }] },
    { header: [{ key: "Accept", value: "a\r\nOther: x" }] },
    { header: [{ key: "Accept", value: "a" }, { key: "accept", value: "b" }] },
    { body: { mode: "file", file: {} } }, { body: { mode: "raw", raw: "x" } },
    { auth: { type: "basic" } }, { method: "PUT" }, { proxy: {} },
  ]) {
    const f = scenarioFixture();
    Object.assign(f.items[0].request!, change);
    f.access.inputDigest = scenarioDigest(f.input);
    await assert.rejects(async () => (await prepareScenario(f.input, f.context)).render(0));
  }
});

test("TC-NS-08 raw bytes, extra header, stale content and invalid framing", () => {
  const route = scenarioRoute.parse({ index: 0, requestKey: randomUUID(), origin, method: "POST",
    path: "/api/items/42", query: "?page=1", scenario: true });
  const payload = payloadSchema.parse({ headers: { "content-type": "text/plain" }, body: "123" });
  const bytes = scenarioBytes(route, payload);
  assert.deepEqual(readScenarioBytes(route, bytes), payload);
  for (const [a, b] of [["POST", "PUT"], ["42", "43"], ["page=1", "page=2"],
    ["Length: 3", "Length: 2"], ["123", "1234"], ["close", "close\r\nProxy: test"]]) {
    assert.equal(readScenarioBytes(route, Buffer.from(bytes.toString().replace(a, b))), null);
  }
  const proof = (data: typeof payload) => contentProof("a".repeat(64), route.method, route.path + route.query, data);
  assert.notEqual(proof(payload), proof({ ...payload, body: "124" }));
  assert.notEqual(proof(payload), proof({ ...payload, headers: { ...payload.headers, accept: "text/plain" } }));
});

test("TC-NS-09 incomplete results, inconsistent evidence, poisoned metadata", () => {
  const id = randomUUID();
  const row = { index: 0, method: "GET", outcome: "RESPONSE", backendStatusCode: 403,
    responseTime: 2, statusCode: 403, expectedAssertions: 1, assertions: ["FAILED"] } as const;
  const report = { planned: 1, duration: 12, executions: [{ ...row, assertions: ["FAILED" as const] }] };
  const result = normalizeNewmanScenario(report, id);
  assert.equal(result.status, "COMPLETED");
  assert.equal(result.summary.assertions?.status, "FAILED");
  assert.deepEqual(sanitizeResult({ ...result, secret: "fixture", requests: result.requests.map(r =>
    ({ ...r, body: "dummy", assertions: [{ ...r.assertions[0], token: "dummy" }] })) }), result);
  assert.equal(normalizeNewmanScenario({ ...report, planned: 2 }, id).status, "INCOMPLETE");
  for (const change of [{ expectedAssertions: 2 }, { statusCode: 400 }, { index: 1 }, { responseTime: 13 }]) {
    const altered = { ...report, executions: [{ ...report.executions[0], ...change }] };
    assert.equal(normalizeNewmanScenario(altered, id).status, "INCOMPLETE");
  }
  assert.equal(sanitizeResult({ ...result, summary: { ...result.summary, assertions: null } }), null);
});

test("TC-NS-10 bounded inputs and no inherited arbitrary execution", async () => {
  for (const change of ["getter", "cycle", "limit", "nested", "proxy"]) {
    const f = scenarioFixture();
    let touched = false;
    if (change === "getter") Object.defineProperty(f.input.collection, "event", { get() { touched = true; } });
    if (change === "cycle") f.input.collection.self = f.input;
    if (change === "limit") f.input.environment.values[0].value = "x".repeat(8193);
    if (change === "nested") f.input.collection.item[0].event = [{ listen: "test", script: { exec: "eval(0)" } }];
    if (change === "proxy") f.items[0].request!.proxy = {};
    if (change !== "getter" && change !== "cycle") f.access.inputDigest = scenarioDigest(f.input);
    await assert.rejects(prepareScenario(f.input, f.context));
    assert(!touched);
  }
});

test("TC-NS-07 reject unsupported scripts before any request", async () => {
  for (const code of ["pm.sendRequest('x')", "console.log(1)", "eval(1)", "pm.variables.set(\"url\", \"a\");",
    'pm.test("x", function () { pm.response.to.have.status(200); }); extra()']) {
    const f = scenarioFixture();
    f.items[4].event = [{ listen: "test", script: { exec: code } }];
    f.access.inputDigest = scenarioDigest(f.input);
    await assert.rejects(prepareScenario(f.input, f.context));
  }
  assert.equal(compileRules([{ listen: "test", script: { exec: [
    'pm.test("ok", function () {', 'pm.expect(pm.response.json().ok).to.eql(true);', '});',
  ] } }]).assertions.length, 1);
});

test("TC-NS-11 sanitizer checks the approved sequence even when totals match", () => {
  const normalized = normalizeNewmanScenario({ planned: 1, duration: 50, executions: [{
    index: 0, method: "POST", outcome: "RESPONSE", backendStatusCode: 200, statusCode: 200,
    responseTime: 10, expectedAssertions: 0, assertions: [],
  }] }, randomUUID());
  assert.equal(normalized.summary.assertions?.status, "NO_TESTS");
  assert.equal(sanitizeScenarioResult(normalized, ["GET"]), null);
  assert.equal(sanitizeScenarioResult(normalized, ["POST", "POST"]), null);
  const clean = sanitizeScenarioResult({ ...normalized, headers: { authorization: "fixture" } }, ["POST"]);
  assert.deepEqual(clean, normalized);
  assert.deepEqual(sanitizeScenarioResult(clean, ["POST"]), normalized);
});

test("TC-NS-12 route projection cannot be reused without the pinned scenario", async () => {
  const f = scenarioFixture();
  const session = await prepareScenario(f.input, f.context);
  assert.equal(reserveRuntimeSessionV2(session.plan, f.context.policy), null);
  session.close();
  assert.throws(() => session.render(0));
});

test("TC-NS-13 bounded ordered query, media types, resource limits and typed captures", async () => {
  const q = scenarioRoute.shape.query;
  assert(q.safeParse("?a=1&b=2").success);
  for (const query of ["?", "?page=", "?a=1&a=2", "?a=%2f", "?a=1#x",
    "?" + Array.from({ length: 17 }, (_, i) => "a" + i + "=1").join("&")]) {
    assert(!q.safeParse(query).success);
  }
  for (const body of ["{}", "[]"]) assert(payloadSchema.safeParse({
    body, headers: { "content-type": "application/json" },
  }).success);
  for (const body of ['{"a":1,"a":2}', "{", "false", "null"]) assert(!payloadSchema.safeParse({
    body, headers: { "content-type": "application/json" },
  }).success);
  const vars = scenarioVariables([], []);
  for (let i = 0; i < 128; i++) vars.set("x" + i, String(i));
  assert.throws(() => vars.set("overflow", "value"));
  assert.throws(() => compileRules([{ listen: "test", script: {
    exec: Array(17).fill('pm.test("ok", function () { pm.response.to.have.status(200); });'),
  } }]));
  const f = scenarioFixture();
  const prepared = await prepareScenario(f.input, f.context);
  prepared.render(0);
  assert.throws(() => prepared.accept(0, { id: 42, method: "GET", ok: false }, 403));
  prepared.close();
});

test("TC-NS-14 inherited pre-request and auth, explicit noauth and disabled fields", async () => {
  const f = scenarioFixture();
  const folder = f.input.collection.item[0];
  folder.event = [{ listen: "prerequest", script: { exec: 'pm.variables.set("segment", "first");' } }];
  folder.auth = f.items[1].request!.auth;
  delete f.items[1].request!.auth;
  for (const i of [0, 2, 3, 4]) f.items[i].auth = { type: "noauth" };
  f.items[0].request!.url = "{{url}}/api/{{segment}}";
  f.items[0].request!.header = [{ key: "Accept", value: "text/plain", disabled: true }];
  f.access.inputDigest = scenarioDigest(f.input);
  const session = await prepareScenario(f.input, f.context);
  assert.equal(Object.keys(session.render(0).payload.headers).length, 0);
  session.accept(0, { id: 42, method: "GET", ok: true }, 200);
  assert(session.render(1).payload.headers.authorization === "Bearer " + f.access.token);
  session.close();
});

test("TC-NS-15 missing or mistyped response data cannot populate the next step", async () => {
  for (const change of [{ id: "42" }, { id: undefined }, { method: "POST" }, { extra: "fixture" }]) {
    const f = scenarioFixture();
    const session = await prepareScenario(f.input, f.context);
    session.render(0);
    const fields = Object.assign({ id: 42, method: "GET" as const, ok: true }, change);
    assert.throws(() => session.accept(0, fields, 200));
    assert.throws(() => session.render(1));
    session.close();
  }
});
