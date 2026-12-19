import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { origin } from "../../src/isolation/contract.js";
import { createRuntimeCodecV2, takeMockDispatch } from "../../src/isolation/runtime-contract.js";
import { openBackendEvidence } from "../../src/services/backend-evidence.js";
import { createExecutionPlan } from "../../src/services/execution-plan.js";
import { runControlledMockV2 } from "../../src/services/runtime-session.js";
import { integratedExample, postmanItem } from "../fixtures/integrated-input.js";
import { execute } from "../fixtures/runtime-forwarding.js";
import { bootstrap, checkOwner, scenario, windowUtc } from "../fixtures/runtime-gateway.js";

test("TC-CT-01 · ràng buộc codec, đúng quyết định, một lần, còn mở", () => {
  for (const mode of ["allow", "deny", "passive", "copy", "closed"]) {
    const challenge = randomBytes(32).toString("hex");
    const hello = { version: 2, kind: "HELLO", pid: 22, started: "99", challenge };
    const { init, registration } = bootstrap({ challenge });
    const seed = randomBytes(32);
    const host = createRuntimeCodecV2("HOST", hello, init, seed);
    const gateway = createRuntimeCodecV2("GATEWAY", hello, init, seed);
    seed.fill(0);
    assert(host && gateway);
    try {
      assert(gateway.decode(host.encode(registration))?.kind === "REGISTER");
      assert(host.decode(gateway.encode({ kind: "REGISTERED" }))?.kind === "REGISTERED");
      assert(gateway.decode(host.encode({ kind: "ACTIVATE", remainingExecutionMs: 5000,
        ...(mode === "passive" ? {} : { mode: "CONTROLLED_MOCK" }) }))?.kind === "ACTIVATE");
      assert(host.decode(gateway.encode({ kind: "READY" }))?.kind === "READY");
      const route = registration.routes[0];
      const nonce = randomBytes(32).toString("hex");
      assert(host.decode(gateway.encode({ kind: "VERIFY", route, nonce }))?.kind === "VERIFY");
      const deny = mode === "deny";
      const decision = gateway.decode(host.encode({
        kind: "DECISION", index: 0, nonce, requestKey: route.requestKey, decision: deny ? "DENY" : "ALLOW",
        remainingExecutionMs: deny ? 0 : 3000, remainingRequestMs: deny ? 0 : 2000,
      }));
      assert(decision?.kind === "DECISION");
      assert(!takeMockDispatch(host, decision));
      if (mode === "closed") gateway.close();
      const ticket = takeMockDispatch(gateway, mode === "copy" ? { ...decision } : decision);
      if (mode === "allow") {
        assert(ticket && Object.isFrozen(ticket.route) && ticket.route.path === route.path &&
          ticket.route.origin === origin && ticket.record === gateway.evidence(0));
      } else assert(!ticket);
      assert(!takeMockDispatch(gateway, decision));
    } finally {
      host.close();
      gateway.close();
    }
  }
});

scenario("TC-CT-02 · cấm đổi giao thức, host, port hoặc Policy", async tools => {
  const observe = await openBackendEvidence(tools);
  assert(observe);
  for (const url of ["https://127.0.0.1:30080", "http://localhost:30080", "http://127.0.0.1:30081", origin]) {
    const f = integratedExample(0, url);
    const scope = { ...f.scope, ...windowUtc() };
    f.replaceSnapshot({ targets: [f.target], scopes: [scope] });
    f.input.collection.item = [postmanItem("{{url}}" + scope.routes[0].path)];
    const policy = { ...f.policy, scope, executionId: randomUUID() };
    const grant = { ...f.grant, validFrom: scope.validFrom, expiresAt: scope.expiresAt };
    const context = { ...f.context, policy, readSubjectGrant: () => grant, now: Date.now,
      monotonic: () => performance.now() };
    const data = await createExecutionPlan(f.input, context);
    assert(data.valid);
    const expected = url === origin ? { ...policy, subjectId: "other" } : policy;
    assert(await runControlledMockV2(tools, data.plan, { ...context, policy: expected }) === null);
  }
  await checkOwner(tools);
  assert.equal(await observe([]), "NO_REQUESTS");
});

for (const change of ["missingSocket", "linkedSocket"] as const) {
  const label = change === "missingSocket" ? "TC-CT-03 · mất socket" : "TC-CT-04 · socket bị thay bằng liên kết";
  scenario(label + " sau READY, không fallback", async tools => {
    const observe = await openBackendEvidence(tools);
    assert(observe);
    const data = await execute(tools, ["/api/demo"], change);
    assert(data.result === null && data.reads === 2 && data.grants === 2);
    await checkOwner(tools);
    assert.equal(await observe([]), "NO_REQUESTS");
  });
}
