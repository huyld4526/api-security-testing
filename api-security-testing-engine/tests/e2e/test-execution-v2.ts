import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { test } from "node:test";
import { createApp } from "../../src/api/app.js";
import { scenarioDigest } from "../../src/engines/newman/postman-scenario.js";
import { checkCleanup } from "../fixtures/docker-state.js";
import { withTcpReceiver, type TcpFixture } from "../fixtures/tcp-target.js";

type Call = (body?: unknown) => Promise<{ status: number; data: any }>;
function e2e(name: string, tls: boolean, verify: (f: TcpFixture, call: Call, revoke: () => void) => Promise<void>,
  options?: Parameters<typeof withTcpReceiver>[2]) {
  test(name, () => checkCleanup(() => withTcpReceiver(tls, async f => {
    const token = randomBytes(32).toString("hex");
    let revoked = false;
    let readsAfterRevocation = 0;
    const app = createApp(undefined, undefined, { token, directory: {
      subjectId: f.approval.grant.subjectId, read: () => {
        if (!revoked) return [f.approval];
        readsAfterRevocation++;
        return [];
      },
    } });
    const listener = app.listen(0, "127.0.0.1");
    try {
      await once(listener, "listening");
      const addr = listener.address();
      assert(addr && typeof addr === "object");
      const call: Call = async (input = f.body) => {
        const response = await fetch("http://127.0.0.1:" + addr.port + "/api/v2/executions", {
          method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" },
          body: typeof input === "string" ? input : JSON.stringify(input), signal: AbortSignal.timeout(155000),
        });
        const text = await response.text();
        assert(![token, f.approval.token!, "never-return-this", "/api/items", "Bearer ", "labBearer",
          "evidenceId", "contentProof", "stack", "backend.test", "PRIVATE KEY"].some(v => text.includes(v)));
        return { status: response.status, data: JSON.parse(text) };
      };
      await verify(f, call, () => { revoked = true; });
      if (revoked) assert(readsAfterRevocation > 0, "Expected a fresh review of the revoked grant");
    } finally {
      listener.closeAllConnections();
      await new Promise<void>(done => listener.close(() => done()));
    }
  }, options)));
}

async function success(f: TcpFixture, call: Call) {
  // Replay the exact imported raw Postman request for HTTP and the
  // equivalent Portal JSON object for HTTPS. No Postman script is evaluated.
  const sample = JSON.parse(readFileSync("docs/Newman-Engine-v2.postman_collection.json", "utf8"));
  const { status, data } = await call(f.body.baseUrl.startsWith("http:") ? sample.item[0].request.body.raw : f.body);
  assert.equal(status, 200, data.error?.code);
  assert.equal(await f.counts(), 5);
  assert.equal(data.evidenceStatus, "MATCH");
  assert.equal(data.result.status, "COMPLETED");
  assert.deepEqual(data.result.requests.map((r: any) => r.method), ["GET", "POST", "PUT", "PATCH", "DELETE"]);
  assert.deepEqual(data.result.requests.map((r: any) => r.response.statusCode), [200, 200, 200, 200, 403]);
  assert.equal(data.result.summary.scope.allowed, 5);
  assert.deepEqual(data.result.summary.assertions, { status: "FAILED", passed: 4, failed: 1, skipped: 0, total: 5 });
  assert.equal(data.result.requests[3].assertions[0].status, "FAILED");
  assert.equal(data.result.requests[4].assertions[0].status, "PASSED");
  assert.equal(data.result.requests[4].scope.decision, "ALLOWED");
}

e2e("TC-TC-01 HTTP via REST and isolated Newman", false, success);
e2e("TC-TC-02 HTTPS via REST with verified CA and name", true, success);

e2e("TC-TC-03 revocation during the first step blocks subsequent sends and keeps a single slot", false,
  async (f, call, revoke) => {
    const started = Date.now();
    const pending = call();
    let response;
    try {
      let count = await f.counts();
      while (!count && Date.now() - started < 60000) {
        await pause(200);
        count = await f.counts();
      }
      assert.equal(count, 1);
      revoke();
      assert.equal((await call()).status, 429);
    } finally {
      await f.releaseFirst();
      response = await pending;
    }
    assert.equal(response.status, 200);
    assert.equal(response.data.result.status, "INCOMPLETE");
    assert.equal(response.data.evidenceStatus, "MATCH");
    assert.equal(await f.counts(), 1);
  }, { firstPath: "/api/hold" });

async function tlsDenied(f: TcpFixture, call: Call) {
  const { status, data } = await call();
  assert.equal(status, 200);
  assert.equal(await f.counts(), 0);
  assert.equal(data.evidenceStatus, "MISMATCH");
  assert.equal(data.result.status, "INCOMPLETE");
}
e2e("TC-TC-04 trusted certificate for a different hostname is rejected", true,
  tlsDenied, { certificateName: "another.test" });
e2e("TC-TC-05 unknown CA does not result in an HTTP request", true, async (f, call) => {
  delete f.approval.network.pin.ca;
  await tlsDenied(f, call);
});

e2e("TC-TC-06 address differs from approved DNS pin", false, async (f, call) => {
  assert.equal((await call()).status, 503);
  assert.equal(await f.counts(), 0);
}, { address: "127.0.0.2" });

e2e("TC-TC-07 successful transport without independent receiver cannot pass", false, async (f, call) => {
  f.approval.network.evidence = "UNAVAILABLE";
  const { data } = await call();
  assert.equal(await f.counts(), 5);
  assert.equal(data.evidenceStatus, "UNAVAILABLE");
  assert.equal(data.result.status, "INCOMPLETE");
});

e2e("TC-TC-08 HTTP redirect blocked with one verified receipt", false, async (f, call) => {
  const { data } = await call();
  assert.equal(await f.counts(), 1);
  assert.equal(data.evidenceStatus, "MATCH");
  assert.equal(data.result.status, "FAILED");
  assert.equal(data.result.requests[0].scope.decision, "REDIRECT_BLOCKED");
}, { firstPath: "/api/redirect" });

e2e("TC-TC-09 oversize response is terminal, no retry", false, async (f, call) => {
  const { data } = await call();
  assert.equal(await f.counts(), 1);
  assert.equal(data.evidenceStatus, "MATCH");
  assert.equal(data.result.status, "FAILED");
  assert.equal(data.result.errors[0].code, "UPSTREAM_ERROR");
}, { firstPath: "/api/large" });

e2e("TC-TC-10 additional DNS answer in isolated target namespace blocks provisioning", false,
  async (f, call) => {
    assert.equal((await call()).status, 503);
    assert.equal(await f.counts(), 0);
  }, { mixedDns: true });

async function ingressSuccess(f: TcpFixture, call: Call) {
  const wrapper = JSON.parse(readFileSync("docs/Newman-Ingress.postman_collection.json", "utf8"));
  const raw = wrapper.item[f.body.baseUrl.startsWith("https:") ? 1 : 0].request.body.raw;
  assert.deepEqual(JSON.parse(raw), f.body);
  const { status, data } = await call(raw);
  assert.equal(status, 200, data.error?.code);
  // Distinguish a missing transmission from a proof mismatch at equal counts.
  assert.equal(await f.counts(), 4, "RECEIVER_COUNT");
  assert.equal(data.evidenceStatus, "MATCH");
  assert.equal(data.result.status, "COMPLETED");
  assert.deepEqual(data.result.requests.map((r: {method: string}) => r.method), ["GET", "PUT", "GET", "DELETE"]);
  assert.equal(data.result.summary.scope.allowed, 4);
  assert.deepEqual(data.result.summary.assertions, { status: "PASSED", total: 5, passed: 5, failed: 0, skipped: 0 });
  assert(!JSON.stringify(data).includes("catalogCredential"));
}

e2e("TC-IN-01 REST HTTP through isolated ingress, receiver checks real state", false, ingressSuccess, { ingress: true });
e2e("TC-IN-02 REST HTTPS end to end through isolated ingress", true, ingressSuccess, { ingress: true });
e2e("TC-IN-03 unapproved volume or substitute receiver cannot be used", false, async (f, call) => {
  const binding = f.approval.network.ingress!;
  const original = binding.volume;
  binding.volume += "-wrong";
  assert.equal((await call()).status, 503);
  binding.volume = original;
  binding.receiverId = "a".repeat(64);
  assert.equal((await call()).status, 503);
  assert.equal(await f.counts(), 0);
}, { ingress: true });
e2e("TC-IN-04 ingress does not turn an invalid TLS name into a valid peer", true, tlsDenied,
  { ingress: true, certificateName: "other.test" });

e2e("TC-IN-05 inadmissible last step prevents the entire submission reaching the receiver", false,
  async (f, call) => {
    for (const kind of ["script", "identity", "body", "secret", "alias"]) {
      const body = structuredClone(f.body);
      const { projectId, targetId, targetRevision, scopeReference, collection, environment } = body;
      const last = collection.item[3];
      if (kind === "identity") last.request!.header = [{ key: "X-Forwarded-For", value: "fixture" }];
      if (kind === "script") last.event = [{ listen: "prerequest", script: { exec: "require('postman-collection')" } }];
      if (kind === "body") collection.item[2].request!.body = { mode: "raw", raw: "invalid" };
      if (kind === "secret") last.event = [{ listen: "test", script: { exec: "pm.environment.unset('catalogCredential')" } }];
      if (kind === "alias") delete f.approval.bindings!.mailPath;
      // The synthetic operator pins this variant, so rejection must occur beyond the digest guard.
      f.approval.inputDigest = scenarioDigest({ collection, environment,
        scopeReference: { projectId, targetId, targetRevision, ...scopeReference } });
      const { status, data } = await call(body);
      assert.equal(status, 422);
      assert.equal(data.error.code, "INPUT_REJECTED");
      assert.equal(await f.counts(), 0);
    }
  }, { ingress: true });
