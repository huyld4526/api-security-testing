import assert from "node:assert/strict";
import { test } from "node:test";
import { adaptSchemathesis } from "../../report-adapters/schemathesis.js";
import { pinned, RunError, type Docker } from "../../schemathesis/docker.js";
import { lab, openApi, valid } from "../fixtures/schemathesis-api.js";

function simulate(overrides: Record<string, Error | string> = {}) {
  const calls: string[][] = [];
  const responses: Record<string, Error | string> = {
    context: "unix:///var/run/docker.sock", version: "linux", image: pinned,
    create: "c".repeat(64), start: new RunError("TOOL_ERROR"), rm: "", ps: "", ...overrides,
  };
  const cli: Docker = async args => {
    calls.push(args);
    const value = responses[args[0]];
    if (typeof value !== "string") throw value;
    return value;
  };
  return { calls, cli };
}

test("TC-SM-01 require local authorization, block malformed and oversized input before Docker", async t => {
  const { cli, calls } = simulate();
  const call = await openApi(t, cli);
  assert.equal((await call(valid, false)).status, 401);
  assert.equal((await call(undefined, false)).status, 401);
  for (const body of ["{", "x".repeat(1500), {}, [], { targetId: "fixture-valid" }]) {
    assert.equal((await call(body)).status, 400);
  }
  assert.equal(calls.length, 0);
});

test("TC-SM-02 reject unknown IDs, URL, inline spec, method, CLI and resource overrides", async t => {
  const { cli, calls } = simulate();
  const call = await openApi(t, cli);
  for (const patch of [{ targetId: "other" }, { openapiId: "other" }, { targetUrl: "http://unit.invalid" },
    { spec: { paths: {} } }, { method: "POST" }, { path: "/other" }, { command: "other" },
    { cases: 10 }, { timeout: 0 }, { rule_id: "other" }, { target_version_id: lab.targets["fixture-valid"] }]) {
    assert.equal((await call({ ...valid, ...patch })).status, 400);
  }
  assert.equal((await call(valid, true, "?test=1")).status, 400);
  assert.equal(calls.length, 0);
});

test("TC-SM-03 no default mapping or target identity", async t => {
  const { cli, calls } = simulate();
  for (const config of [null, { ...lab, severity: undefined }, { ...lab, category: "OTHER" },
    { ...lab, openapiId: "other" }, { ...lab, rule_id: "other" },
    { ...lab, targets: { ...lab.targets, "fixture-valid": lab.targets["fixture-invalid"] } }]) {
    const call = await openApi(t, cli, config);
    assert.equal((await call(valid)).data.error, "LAB_NOT_CONFIGURED");
  }
  assert.equal(calls.length, 0);
});

test("TC-SM-04 reject unavailable/remote Docker or missing/changed image", async t => {
  for (const [field, value, code] of [
    ["context", "tcp://unit.invalid", "DOCKER_UNAVAILABLE"],
    ["version", new Error("private"), "DOCKER_UNAVAILABLE"],
    ["image", "", "IMAGE_NOT_FOUND"], ["image", "other", "IMAGE_MISMATCH"],
  ] as const) {
    const { cli, calls } = simulate({ [field]: value });
    const call = await openApi(t, cli);
    const { data, status } = await call(valid);
    assert.equal(status, 503);
    assert.equal(data.error, code);
    assert.equal(data.report, undefined);
    assert.ok(!calls.some(args => args[0] === "create"));
  }
});

test("TC-SM-05 tool errors, missing output and bad JSON are not a failed check", async t => {
  for (const start of [new Error("private"), "", "{}", "not-json"]) {
    const { cli, calls } = simulate({ start });
    const call = await openApi(t, cli);
    const { data, status } = await call(valid);
    assert.equal(status, 502);
    assert.equal(data.error, typeof start === "string" ? "INVALID_EVIDENCE" : "TOOL_ERROR");
    assert.equal(data.report, undefined);
    assert.doesNotMatch(JSON.stringify(data), /private/);
    assert.deepEqual(calls.at(-2), ["rm", "-fv", "c".repeat(64)]);
    assert.equal(calls.at(-1)?.[0], "ps");
  }
});

test("TC-SM-06 reject unrelated session, skipped check, missing or duplicate GET", () => {
  const meta = { approval: lab, targetId: "fixture-valid" as const, runId: "9262850f-9c2d-4bea-a320-91821f45d0bd",
    started_at: "2026-01-01T00:00:00Z", finished_at: "2026-01-01T00:00:01Z" };
  const proof = { ...valid, version: "4.36.5", operationId: "fixtureStatus", runId: meta.runId,
    received: [["GET", "/status"]], statusCode: 200, check: lab.rule_id, outcome: "validated" };
  for (const patch of [{ runId: lab.targets["fixture-valid"] }, { targetId: "fixture-invalid" },
    { openapiId: "unknown" }, { operationId: "other" }, { check: "other" }, { version: "1.0" },
    { statusCode: 302 }, { outcome: "skipped" }, { received: [] }, { received: [["GET", "/other"]] },
    { received: [...proof.received, ...proof.received] }, { raw: "private" }]) {
    assert.throws(() => adaptSchemathesis({ ...proof, ...patch }, meta));
  }
  assert.throws(() => adaptSchemathesis(proof, { ...meta, finished_at: "2025-12-31T00:00:01Z" }));
});

test("TC-SM-07 cleanup failure overrides result and blocks reuse", async t => {
  const failures: Record<string, string | Error>[] = [{ rm: new Error() }, { ps: "leftover" }];
  for (const failure of failures) {
    const { cli, calls } = simulate(failure);
    const call = await openApi(t, cli);
    for (let i = 0; i < 2; i++) {
      const { data, status } = await call(valid);
      assert.equal(status, 503);
      assert.equal(data.error, "CLEANUP_FAILED");
      assert.equal(data.report, undefined);
    }
    assert.equal(calls.filter(a => a[0] === "create").length, 1);
  }
});

test("TC-SM-08 keep slot through cleanup even after tool timeout", async t => {
  const { cli } = simulate({ start: new RunError("TIMEOUT") });
  let entered!: () => void;
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { entered = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const call = await openApi(t, async (args, opts) => {
    if (args[0] === "rm") {
      entered();
      await gate;
    }
    return cli(args, opts);
  });
  const first = call(valid);
  try {
    await Promise.race([waiting, first.then(() => { throw new Error("Cleanup not reached"); })]);
    assert.equal((await call(valid)).status, 409);
  } finally { release(); }
  assert.equal((await first).status, 504);
});
