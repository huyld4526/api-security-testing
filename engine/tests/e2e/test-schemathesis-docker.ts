import assert from "node:assert/strict";
import { test } from "node:test";
import { importSchema } from "../../../shared/report.js";
import { docker, pinned, type Docker } from "../../schemathesis/docker.js";
import { invalid, lab, openApi, valid } from "../fixtures/schemathesis-api.js";

async function clean() {
  const ids = await docker(["ps", "-aq", "--filter", "label=n52.schemathesis.job"]);
  assert.equal(ids, "");
}

test("TC-SD-01 actual CLI version in isolated image", async t => {
  await clean();
  const call = await openApi(t, docker);
  const { status, data } = await call();
  assert.equal(status, 200, data.error);
  assert.equal(data.digest, pinned);
  assert.equal(data.version, "4.36.5");
  assert.equal(data.labConfigured, true);
  await clean();
});

for (const [id, body, expected, outcome] of [
  ["TC-SD-02", valid, "PASS", "validated"],
  ["TC-SD-03", invalid, "FAIL", "JsonSchemaError"],
] as const) {
  test(id + " one real GET, schema " + expected + " and shared report", async t => {
    let output = "";
    let job = "";
    const observe: Docker = async (args, options) => {
      if (args[0] === "create") {
        assert.equal(args[args.indexOf("--network") + 1], "none");
        assert.ok(args.includes(pinned) && args.includes("--read-only"));
        assert.ok(!args.includes("-v") && !args.includes("-p"));
        job = args.at(-1)!;
      }
      const result = await docker(args, options);
      if (args[0] === "start") output = result;
      return result;
    };
    const call = await openApi(t, observe);
    const { data, status } = await call(body);
    assert.equal(status, 200, data.error);
    const proof = JSON.parse(output);
    assert.deepEqual(proof.received, [["GET", "/status"]]);
    assert.equal(proof.check, "response_schema_conformance");
    assert.equal(proof.outcome, outcome);
    assert.equal(proof.runId, job);
    assert.equal(proof.targetId, body.targetId);
    assert.equal(data.success, true);
    assert.equal(data.status, "completed");
    const report = importSchema.required({ target_version_id: true }).parse(data.report);
    assert.equal(report.target_version_id, lab.targets[body.targetId]);
    assert.equal(report.run?.engine, "SCHEMATHESIS");
    assert.equal(report.run?.source_run_id, "schemathesis:" + job);
    assert.deepEqual(report.checks, [{ method: "GET", endpoint: "/status", status_code: 200,
      rule_id: proof.check, category: lab.category, severity: lab.severity, result: expected }]);
    await clean();
  });
}

test("TC-SD-04 interrupt a running container, cleanup before returning 504", async t => {
  let started = false;
  const interrupt: Docker = async (args, options) => {
    if (args[0] !== "start") return docker(args, options);
    const running = docker(args, { ...options, timeout: 1500 });
    const observe = async () => {
      for (let i = 0; i < 10; i++) {
        const state = await docker(["inspect", "--format", "{{.State.Running}}", args[2]]);
        if (state === "true") {
          started = true;
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    };
    const [output] = await Promise.all([running, observe()]);
    return output;
  };
  const call = await openApi(t, interrupt);
  const { status, data } = await call(valid);
  assert.equal(started, true);
  assert.equal(status, 504);
  assert.equal(data.error, "TIMEOUT");
  assert.equal(data.report, undefined);
  await clean();
});
