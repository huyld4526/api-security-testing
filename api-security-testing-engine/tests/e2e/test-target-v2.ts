import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { createApp } from "../../src/api/app.js";
import { tcpOrigin, tcpPin, verifyAnswers } from "../../src/isolation/tcp-policy.js";
import { authorizeTcp, fileDirectory, v2Input, type ApprovalDirectory } from "../../src/security/tcp-approval.js";
import { prepareScenario, scenarioDigest } from "../../src/engines/newman/postman-scenario.js";
import { catalogExample, tcpExample } from "../fixtures/tcp-target.js";
import { compileRules } from "../../src/engines/newman/scenario-rules.js";
import { scenarioVariables } from "../../src/engines/newman/scenario-variables.js";

function example() {
  const f = tcpExample(true);
  const directory = { subjectId: "portal-demo", read: () => [f.approval] };
  return { ...f, directory, authorize: (source: ApprovalDirectory = directory) =>
    authorizeTcp(v2Input.parse(f.body), source, randomUUID()) };
}

test("TC-VA-01 bind project, revisions, origin, subject and digest", async () => {
  const f = example();
  const allowed = f.authorize();
  assert(allowed);
  const session = await prepareScenario(allowed.input, allowed.context, allowed.network);
  assert.equal(session.plan.requests.length, 5);
  assert(session.plan.requests.every(r => r.origin === f.body.baseUrl));
  session.close();
  assert(!f.authorize({ ...f.directory, subjectId: "other" }));
});

test("TC-VA-02 SSRF, ambiguous origins and literal addresses rejected", () => {
  for (const value of ["http://127.0.0.1", "http://[::1]", "http://169.254.169.254", "http://0x7f000001",
    "http://localhost", "http://host.docker.internal", "http://user@backend.test", "file:///tmp/test",
    "https://backend.test/?x", "https://backend.test#", "https://backend.test:0", "http://backend.test."]) {
    assert(!tcpOrigin.safeParse(value).success);
  }
});

test("TC-VA-03 reject DNS drift, mixed answers, wrong IP, port and protocol", () => {
  const { pin } = example().approval.network;
  const good = { address: pin.address, family: 4 };
  assert(verifyAnswers(pin, [good]));
  assert(!verifyAnswers(pin, []));
  for (const address of ["127.0.0.2", "169.254.169.254", "::1", "192.0.2.1"]) {
    assert(!verifyAnswers(pin, [{ address, family: 4 }]));
    assert(!verifyAnswers(pin, [good, { address, family: 4 }]));
    assert(!tcpPin.safeParse({ ...pin, address }).success);
  }
  assert(!tcpPin.safeParse({ ...pin, port: 443 }).success);
  assert(!tcpPin.safeParse({ ...pin, rejectUnauthorized: false }).success);
});

test("TC-VA-04 self-declared authority never enters the API", () => {
  const { body } = example();
  for (const key of ["executionId", "policy", "grant", "network", "token", "ca", "steps", "subjectId", "scope"]) {
    assert(!v2Input.safeParse({ ...body, [key]: "fixture" }).success);
  }
});

test("TC-VA-05 wrong revision, project, origin, conflicting or missing record", () => {
  for (const key of ["projectId", "targetId", "targetRevision"] as const) {
    const f = example();
    f.body[key] += "-changed";
    assert(!f.authorize());
  }
  const f = example();
  assert(!f.authorize({ ...f.directory, read: () => [] }));
  assert(!f.authorize({ ...f.directory, read: () => [f.approval, f.approval] }));
  f.body.scopeReference = { ...f.body.scopeReference, scopeRevision: "2" };
  assert(!f.authorize());
  const other = example();
  other.body.baseUrl = "https://other.test:18443";
  assert(!other.authorize());
});

test("TC-VA-06 changing the input or the active pin invalidates approval", async () => {
  const f = example();
  const a = f.authorize()!;
  f.body.environment.values[0].value = 99;
  assert(!f.authorize());
  f.approval.network.containerId = "b".repeat(64);
  assert.equal(a.context.readSubjectGrant(), null);
  assert.equal(a.context.readScenarioGrant(), null);
  assert.equal((await a.context.source.readCurrent(a.input.scopeReference)).status, "UNAVAILABLE");
});

test("TC-VA-07 revoked, expired, insufficient and out-of-scope grants", async () => {
  for (const kind of ["scope", "grant", "limit", "route"]) {
    const f = example();
    if (kind === "scope" || kind === "grant") f.approval[kind].expiresAt = new Date(0).toISOString();
    if (kind === "limit") f.approval.grant.limits.maxRequests = 1;
    if (kind === "route") f.approval.scope.routes[0].method = "DELETE";
    const a = f.authorize()!;
    await assert.rejects(prepareScenario(a.input, a.context, a.network));
  }
});

test("TC-VA-08 a pinned template still cannot execute arbitrary code", async () => {
  const f = example();
  f.body.collection.event = [{ listen: "test", script: { exec: "pm.sendRequest('x')" } }];
  const { collection, environment, scopeReference, projectId, targetId, targetRevision } = f.body;
  f.approval.inputDigest = scenarioDigest({ collection, environment,
    scopeReference: { ...scopeReference, projectId, targetId, targetRevision } });
  const a = f.authorize()!;
  await assert.rejects(prepareScenario(a.input, a.context, a.network));
});

test("TC-VA-09 directory re-read on every review, fail closed on removal", () => {
  const f = example();
  const dir = mkdtempSync(join(tmpdir(), "engine-v2-"));
  const file = join(dir, "fixture.json");
  try {
    writeFileSync(file, JSON.stringify([f.approval]), { mode: 0o600 });
    const a = f.authorize(fileDirectory("portal-demo", file))!;
    assert(a.context.readSubjectGrant());
    writeFileSync(file, "[]");
    assert(!a.context.readSubjectGrant());
    writeFileSync(file, "{");
    assert(!a.context.readScenarioGrant());
  } finally { unlinkSync(file); rmdirSync(dir); }
});

test("TC-VA-10 Postman export preserves templates without expanding them on the client", () => {
  const collection = JSON.parse(readFileSync("docs/Newman-Engine-v2.postman_collection.json", "utf8"));
  assert.equal(collection.item.length, 2);
  for (const [index, item] of collection.item.entries()) {
    assert.equal(item.request.url, "http://127.0.0.1:3001/api/v2/executions");
    assert.equal(item.request.method, "POST");
    assert(!item.request.body.raw.includes("{{"));
    assert.deepEqual(JSON.parse(item.request.body.raw), tcpExample(index === 1).body);
  }
});

test("TC-VA-11 v1 and v2 secrets independent, auth before parsing, bounded HTTP input", async () => {
  const f = example();
  const token = randomBytes(32).toString("hex");
  const v1 = randomBytes(32).toString("hex");
  const server = createApp(v1, undefined, { token, directory: f.directory }).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const addr = server.address();
    assert(addr && typeof addr === "object");
    const call = async (key: string, data: string, endpoint = "/api/v2/executions") => {
      const r = await fetch("http://127.0.0.1:" + addr.port + endpoint, { method: "POST", body: data,
        headers: { "content-type": "application/json", authorization: "Bearer " + key } });
      const text = await r.text();
      assert(!text.includes(token) && !text.includes(v1) && !text.includes("sensitive-fixture"));
      return r.status;
    };
    assert.equal(await call(v1, "{"), 401);
    assert.equal(await call(token, "{", "/api/executions"), 401);
    assert.equal(await call(token, "{"), 400);
    assert.equal(await call(token, JSON.stringify({ data: "sensitive-fixture".repeat(150000) })), 413);
    assert.equal(await call(token, JSON.stringify({ ...f.body, targetRevision: "999" })), 403);
    assert.equal(await call(token, JSON.stringify({ ...f.body, subjectId: "portal-demo" })), 400);
  } finally { server.closeAllConnections(); server.close(); }
});

type Catalog = ReturnType<typeof catalogExample>;

// Re-pin only synthetic variants to exercise validation behind the independent digest check.
async function variant(change: (fixture: Catalog) => void) {
  const f = catalogExample(true);
  change(f);
  const { projectId, targetId, targetRevision, scopeReference, collection, environment } = f.body;
  f.approval.inputDigest = scenarioDigest({ collection, environment,
    scopeReference: { projectId, targetId, targetRevision, ...scopeReference } });
  const a = authorizeTcp(v2Input.parse(f.body), {
    subjectId: f.approval.grant.subjectId, read: () => [f.approval],
  }, randomUUID());
  assert(a);
  return prepareScenario(a.input, a.context, a.network);
}

test("TC-CP-01 two Postman exports and independent fixed scenario digests", async () => {
  const wrapper = JSON.parse(readFileSync("docs/Newman-Ingress.postman_collection.json", "utf8"));
  for (const [i, tls] of [false, true].entries()) {
    const f = catalogExample(tls);
    const raw = wrapper.item[i].request.body.raw;
    assert(!raw.includes("{{"));
    assert.deepEqual(JSON.parse(raw), f.body);
    const a = authorizeTcp(v2Input.parse(f.body), { subjectId: f.approval.grant.subjectId,
      read: () => [f.approval] }, randomUUID());
    assert(a);
    const session = await prepareScenario(a.input, a.context, a.network);
    try {
      assert.equal(session.render(0).payload.headers["user-agent"], "CatalogClient/1.0");
      session.accept(0, { id: 42, ok: true, method: "GET" }, 200);
      const payload = session.render(1).payload;
      assert.equal(payload.headers["content-type"], "application/json");
      assert.equal(payload.body, '{"id":"42","label":"sample"}');
      assert(payload.headers.authorization === "Bearer " + f.approval.token);
      f.approval.bindings!.mailPath = "/other";
      assert(!session.current());
      assert.throws(() => session.accept(1, { ok: true }, 200));
    } finally { session.close(); }
  }
});

test("TC-CP-02 scopes retain independent values, no persistence or shadowing credentials", () => {
  const local = scenarioVariables([{ key: "x", value: 1 }], [{ key: "x", value: 2 }], "https://backend.test", "privateKey");
  local.set("x", "3", "collectionVariables");
  assert.equal(local.get("x", "collectionVariables"), "3");
  assert.equal(local.step()("{{x}}"), "2");
  local.set("x", "4");
  local.set("x", "5", "environment");
  assert.equal(local.get("x"), "4");
  local.set("x");
  assert.equal(local.get("x"), "5");
  local.set("x", undefined, "environment");
  assert.equal(local.get("x"), "3");
  for (const scope of ["variables", "collectionVariables", "environment"] as const) {
    for (const key of ["url", "URL_MAIL", "labBearer", "PRIVATEkey"]) {
      assert.throws(() => local.set(key, "z", scope));
      assert.throws(() => local.get(key, scope));
    }
  }
  local.close();
  assert.throws(() => local.get("x"));
  assert.throws(() => scenarioVariables([], [{ key: "a", value: "test", type: "secret" }]));
});

test("TC-CP-03 AST permits bounded assertions and rejects all extra operations", () => {
  const compile = (exec: string) => compileRules([{ listen: "test", script: { exec } }]);
  assert.equal(compile("pm.test('ok', () => { pm.expect(pm.response.code).to.equal(200); });").assertions.length, 1);
  assert.equal(compile("pm.test('ok', function(){pm.expect(pm.response.json().id).to.eql(42);});").assertions.length, 1);
  for (const exec of ["require('postman-collection')", "pm.sendRequest('x')", "pm.request.headers.remove('X-Forwarded-For')",
    "pm['test']('a',function(){})", "pm.environment.set('url', 'x')", "while (true) {}", "pm.globals.get('id')",
    "pm.test('x', function(){pm.response.to.have.status(200); extra();})",
    "pm.test('x', function(){pm.expect(pm.response.json().token).to.eql('X');})",
    "pm.test('x', async () => { pm.response.to.have.status(200); })"]) assert.throws(() => compile(exec));
});

test("TC-CP-04 unsupported metadata and header controls reject the complete batch", async () => {
  for (const profile of [{ followRedirects: true }, { disableBodyPruning: 1 },
    { disabledSystemHeaders: { host: true } }]) {
    await assert.rejects(variant(f => { f.body.collection.item[3].protocolProfileBehavior = profile; }));
  }
  await assert.rejects(variant(f => { f.body.collection.item[0].event![0].script.packages = ["pkg"]; }));
  for (const key of ["X-Forwarded-For", "Forwarded", "Host"]) {
    await assert.rejects(variant(f => { f.body.collection.item[3].request!.header = [{ key, value: "x" }]; }));
  }
});

test("TC-CP-05 GET bodies, implicit media types and incompatible content are never pruned", async () => {
  for (const raw of ["data", ""]) {
    await assert.rejects(variant(f => { f.body.collection.item[2].request!.body = { mode: "raw", raw }; }));
  }
  await assert.rejects(variant(f => { f.body.collection.item[1].request!.header = []; }));
  await assert.rejects(variant(f => { f.body.collection.item[1].request!.header = [{ key: "Content-Type", value: "text/xml" }]; }));
});

test("TC-CP-06 secrets cannot be supplied, captured, substituted or rebound", async () => {
  for (const code of ["pm.environment.set('CatalogCredential','x')", "pm.collectionVariables.unset('url_mail')",
    "pm.variables.set('x', pm.collectionVariables.get('catalogCredential'))"]) {
    await assert.rejects(variant(f => { f.body.collection.item[3].event = [{ listen: "prerequest", script: { exec: code } }]; }));
  }
  await assert.rejects(variant(f => { f.body.collection.variable = [{ key: "catalogCredential", value: "x" }]; }));
  await assert.rejects(variant(f => { f.body.environment.values[0].key = "CATALOGCREDENTIAL"; }));
  const s = await variant(f => { f.body.collection.item[0].request!.header = [{ key: "User-Agent", value: "{{catalogCredential}}" }]; });
  try { assert.throws(() => s.render(0)); } finally { s.close(); }
});

test("TC-CP-07 manual Authorization must be a single approved reference", async () => {
  for (const value of ["Bearer literal", "Bearer {{other}}", "Basic {{catalogCredential}}"]) {
    await assert.rejects(variant(f => { f.body.collection.item[2].request!.header = [{ key: "Authorization", value }]; }));
  }
  await assert.rejects(variant(f => {
    f.body.collection.item[1].request!.header = [{ key: "Authorization", value: "Bearer {{catalogCredential}}" }];
  }));
});

test("TC-CP-08 mail alias cannot select a second origin or bypass the final path", async () => {
  for (const value of ["https://other.test", "//other", "/a/../b", "/a?x=1"]) {
    await assert.rejects(variant(f => { f.approval.bindings!.mailPath = value; }));
  }
  await assert.rejects(variant(f => { f.approval.bindings!.mailPath = "/wrong"; }));
  await assert.rejects(variant(f => { delete f.approval.bindings!.mailPath; }));
  const session = await variant(f => { f.body.collection.item[2].request!.url = "{{url_mail}}/status/43"; });
  try {
    session.render(0);
    session.accept(0, { id: 42 }, 200);
    session.render(1);
    session.accept(1, { ok: true }, 200);
    assert.throws(() => session.render(2));
  } finally { session.close(); }
});
