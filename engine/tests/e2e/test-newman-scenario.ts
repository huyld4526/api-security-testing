import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { dockerProject, type DockerProject } from "../../src/isolation/docker-project.js";
import { withProject } from "../../src/isolation/execution.js";
import { openBackendEvidence } from "../../src/services/backend-evidence.js";
import { evidenceFile } from "../../src/isolation/runtime-evidence.js";
import { routeFingerprint } from "../../src/isolation/plan.js";
import { contentProof } from "../../src/isolation/scenario-wire.js";
import { createRuntimeCodecV2, planDigestV2 } from "../../src/isolation/runtime-contract.js";
import { canonicalJson } from "../../src/isolation/runtime-policy.js";
import { pack, textFrame } from "../../src/isolation/control-channel.js";
import { withRuntimeGateway } from "../fixtures/docker-channel.js";
import { bootstrap } from "../fixtures/runtime-gateway.js";
import { runNewmanScenarioMockV2 } from "../../src/services/runtime-session.js";
import { scenarioDigest } from "../../src/services/postman-scenario.js";
import { sanitizeResult } from "../../src/sanitizers/result.sanitizer.js";
import { scenarioFixture } from "../fixtures/postman-scenario.js";
import { checkCleanup } from "../fixtures/docker-state.js";

type Fixture = ReturnType<typeof scenarioFixture>;
function scenario(name: string, exercise: (tools: DockerProject, f: Fixture) => Promise<void>) {
  test(name, async () => checkCleanup(async () => {
    const tools = dockerProject("runtime-mock");
    // Surface only safe assertion diagnostics after withProject finishes cleanup.
    let failure: unknown;
    await withProject(tools, async () => {
      try { await exercise(tools, scenarioFixture()); }
      catch (e) { failure = e; }
    });
    if (failure) throw failure;
  }));
}

async function counts(tools: DockerProject) {
  const raw = await tools.compose("exec", "-T", "backend", "cat", "/tmp/counts.json");
  return JSON.parse(raw).length;
}

scenario("TC-ND-01 real Newman, five methods, capture + query, Bearer, UTF-8, PASS and FAIL", async (tools, f) => {
  const report = await runNewmanScenarioMockV2(tools, f.input, f.context);
  assert.equal(await counts(tools), 5);
  assert(report);
  assert.equal(report.status, "COMPLETED");
  assert.equal(report.executionId, f.context.policy.executionId);
  assert.deepEqual(report.requests.map(r => r.method), ["GET", "POST", "PUT", "PATCH", "DELETE"]);
  assert.equal(report.summary.scope?.allowed, 5);
  assert.deepEqual(report.summary.assertions, { status: "FAILED", total: 5, passed: 4, failed: 1, skipped: 0 });
  assert.equal(report.requests[3].assertions[0].status, "FAILED");
  assert.equal(report.requests[4].response?.statusCode, 403);
  assert.equal(report.requests[4].scope?.decision, "ALLOWED");
  assert.equal(report.requests[4].assertions[0].status, "PASSED");
  assert.deepEqual(sanitizeResult(report), report);
  const clean = JSON.stringify(report);
  assert(![f.access.token, "labBearer", "trace", "/api/", "page=", "mock"].some(v => clean.includes(v)));
});

scenario("TC-ND-02 revoked Subject Grant blocks before receiver", async (tools, f) => {
  const observe = await openBackendEvidence(tools);
  let reads = 0;
  const report = await runNewmanScenarioMockV2(tools, f.input, {
    ...f.context, readSubjectGrant: () => ++reads >= 3 ? null : f.grant,
  });
  assert.equal(reads, 3);
  assert.equal(report?.status, "FAILED");
  assert.equal(report?.requests[0].scope?.decision, "BLOCKED");
  assert.equal(report?.requests[0].response?.statusCode, 403);
  assert.equal(report?.summary.assertions?.total, 0);
  assert(observe && await observe([]) === "NO_REQUESTS");
});

scenario("TC-ND-03 unapproved query after response prevents second request", async (tools, f) => {
  f.input.environment.values[0].value = "2";
  f.access.inputDigest = scenarioDigest(f.input);
  const report = await runNewmanScenarioMockV2(tools, f.input, f.context);
  assert.equal(report?.status, "INCOMPLETE");
  assert.equal(await counts(tools), 1);
});

scenario("TC-ND-04 arbitrary code rejected before opening execution", async (tools, f) => {
  const observe = await openBackendEvidence(tools);
  f.items[4].event = [{ listen: "test", script: { exec: "pm.sendRequest('not-allowed')" } }];
  f.access.inputDigest = scenarioDigest(f.input);
  const report = await runNewmanScenarioMockV2(tools, f.input, f.context);
  assert.equal(report?.errors[0].code, "UNSUPPORTED_FEATURE");
  assert(observe && await observe([]) === "NO_REQUESTS");
});

scenario("TC-ND-05 grant changed during VERIFY cannot authorize a pending request", async (tools, f) => {
  const observe = await openBackendEvidence(tools);
  let reads = 0;
  const report = await runNewmanScenarioMockV2(tools, f.input, {
    ...f.context, readSubjectGrant() {
      if (++reads === 3) f.access.token = "changed-fixture";
      return f.grant;
    },
  });
  assert.equal(reads, 3);
  assert.equal(report?.requests[0].scope?.decision, "BLOCKED");
  assert(observe && await observe([]) === "NO_REQUESTS");
});

scenario("TC-ND-06 altered receiver content invalidates an otherwise recorded request", async (tools, f) => {
  let reads = 0;
  let altered = false;
  const report = await runNewmanScenarioMockV2(tools, f.input, {
    ...f.context, source: { async readCurrent(reference) {
      if (++reads !== 4) return f.context.source.readCurrent(reference);
      // Tamper only with this ephemeral test backend, then deny the next step.
      await tools.compose("exec", "-T", "backend", "node", "-e", `
        const fs = require("node:fs");
        const file = process.argv[1];
        const data = JSON.parse(fs.readFileSync(file, "utf8"));
        if (data.entries.length !== 1 || !data.entries[0]?.content) process.exit(1);
        const proof = data.entries[0].content;
        data.entries[0].content = (proof[0] === "0" ? "1" : "0") + proof.slice(1);
        fs.writeFileSync(file, JSON.stringify(data));
      `, evidenceFile);
      altered = true;
      return { status: "UNAVAILABLE" };
    } },
  });
  assert(altered);
  assert.equal(await counts(tools), 1);
  assert.equal(report?.status, "INCOMPLETE");
  assert.equal(report?.errors[0].code, "EVIDENCE_MISMATCH");
});

scenario("TC-ND-07 redirect is terminal and no assertion is inferred from the gateway response", async tools => {
  const f = scenarioFixture("/api/redirect");
  const report = await runNewmanScenarioMockV2(tools, f.input, f.context);
  assert.equal(await counts(tools), 1);
  assert.equal(report?.status, "FAILED");
  assert.equal(report?.requests[0].scope?.decision, "REDIRECT_BLOCKED");
  assert.equal(report?.requests[0].scope?.backendStatusCode, 302);
  assert.equal(report?.summary.assertions?.total, 0);
});

scenario("TC-ND-08 dynamic path outside the exact route never reaches the receiver", async (tools, f) => {
  f.items[1].event!.unshift({
    listen: "prerequest", script: { exec: 'pm.variables.set("item", "43");' },
  });
  f.access.inputDigest = scenarioDigest(f.input);
  const report = await runNewmanScenarioMockV2(tools, f.input, f.context);
  assert.equal(report?.status, "INCOMPLETE");
  const raw = await tools.compose("exec", "-T", "backend", "cat", "/tmp/counts.json");
  assert(raw === JSON.stringify([routeFingerprint("GET", "/api/first")]));
});

scenario("TC-ND-09 changed body of equal length produces a different VERIFY and no receipt", async tools => {
  const observe = await openBackendEvidence(tools);
  assert(observe);
  const code = await withRuntimeGateway(tools, async peer => {
    const { init, registration } = bootstrap(peer);
    const route = { ...registration.routes[0], method: "POST", scenario: true };
    init.planDigest = planDigestV2(registration.policyBinding, [route]);
    const seed = randomBytes(32);
    const host = createRuntimeCodecV2("HOST", peer.hello, init, seed);
    const material = pack(seed);
    seed.fill(0);
    assert(host);
    const read = async () => host.decode(textFrame(await peer.read(8000)));
    async function send(body: unknown) {
      const frame = host!.encode(body);
      assert(frame);
      await peer.send(pack(frame));
    }
    try {
      await peer.send(pack(canonicalJson(init)));
      await peer.send(material);
      await send({ ...registration, routes: [route], limits: { ...registration.limits, requestTimeoutMs: 10000 } });
      assert((await read())?.kind === "REGISTERED");
      await send({ kind: "ACTIVATE", mode: "CONTROLLED_SCENARIO", remainingExecutionMs: 12000 });
      assert((await read())?.kind === "READY");
      const record = host.evidence(0);
      assert(record);
      const approved = { headers: { "content-type": "text/plain" }, body: "A" };
      const changed = { ...approved, body: "B" };
      const client = tools.exec("runner", "newman-v2.js", JSON.stringify({
        route, timeoutMs: 9000, scenario: { payload: changed, assertions: [] },
      }), 10000).catch(() => null);
      const verify = await read();
      assert(verify?.kind === "VERIFY");
      assert(verify.content === contentProof(record.evidenceId, route.method, route.path, changed));
      assert(verify.content !== contentProof(record.evidenceId, route.method, route.path, approved));
      await send({ kind: "DECISION", nonce: verify.nonce, index: 0, requestKey: route.requestKey,
        decision: "DENY", remainingRequestMs: 0, remainingExecutionMs: 0 });
      const result = await read();
      assert(result?.kind === "REQUEST_RESULT" && result.outcome === "DENIED");
      assert((await read())?.kind === "ABORT");
      const output = await client;
      assert(output && JSON.parse(output).statusCode === 403);
    } finally {
      material.fill(0);
      host.close();
    }
  });
  assert.equal(code, 0);
  assert.equal(await observe([]), "NO_REQUESTS");
});
