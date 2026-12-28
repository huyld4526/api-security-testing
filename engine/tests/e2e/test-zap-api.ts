import assert from "node:assert/strict";
import { once } from "node:events";
import { test } from "node:test";
import { createZapApp } from "../../src/zap/app.js";
import { type Docker } from "../../src/zap/docker.js";
import { ZapError, passivePlan, readReport } from "../../src/zap/passive.js";
import { call, target } from "../fixtures/zap-http.js";

const lab = { url: target, containerId: "a".repeat(64) };
const body = { targetUrl: target };
const isolated = 'true none 1 ["target-api:127.0.0.1"]';
const digest = "ghcr.io/zaproxy/zaproxy@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c";
const container = "c".repeat(64);

// Failure injection only. A successful scan is verified separately with the real image.
function simulate(overrides: Record<string, string | Error> = {}) {
  const commands: string[][] = [];
  const responses: Record<string, string | Error> = {
    context: "unix:///var/run/docker.sock", version: "linux", image: JSON.stringify([digest]),
    container: isolated, create: container, start: "invalid", rm: container, ps: "", ...overrides,
  };
  const cli: Docker = async args => {
    commands.push(args);
    const result = responses[args[0]];
    if (typeof result !== "string") throw result;
    return result;
  };
  return { cli, commands };
}

test("TC-ZA-01 reject malformed JSON, invalid URLs and overrides before Docker", async () => {
  const { cli, commands } = simulate();
  for (const data of ["{", {}, [], { ...body, timeout: 1 }, { ...body, active: true },
    ...[null, "ftp://abc", "http://user:pass@target-api:8080", target + "/../", target + "?a=b",
      target + "#a", target + "/%2e", "http://127.0.0.1", target + "\n", target + "x".repeat(3000)]
      .map(targetUrl => ({ targetUrl }))]) {
    assert.equal((await call(lab, cli, data)).status, 400);
  }
  assert.equal(commands.length, 0);
});

test("TC-ZA-02 exact host, port and path approval", async () => {
  const { cli, commands } = simulate();
  for (const url of [target + "/other", "http://unapproved:8080", "http://target-api:8081"]) {
    assert.equal((await call(lab, cli, { targetUrl: url })).status, 403);
  }
  assert.equal(commands.length, 0);
});

test("TC-ZA-03 no Docker or remote context", async () => {
  for (const context of [new Error("private detail"), "tcp://internal"]) {
    const { cli } = simulate({ context });
    for (const input of [undefined, body]) {
      const { status, data } = await call(lab, cli, input);
      assert.equal(status, 503);
      assert.equal(data.error, "DOCKER_UNAVAILABLE");
      assert.doesNotMatch(JSON.stringify(data), /private detail|internal/);
      if (!input) assert.equal(data.docker, false);
    }
  }
});

test("TC-ZA-04 image absent or digest changed", async () => {
  for (const image of [new Error(), "[]"]) {
    const { cli, commands } = simulate({ image });
    for (const input of [undefined, body]) {
      const { data, status } = await call(lab, cli, input);
      assert.equal(status, 503);
      assert.equal(data.error, typeof image === "string" ? "IMAGE_MISMATCH" : "IMAGE_NOT_FOUND");
    }
    assert.ok(!commands.some(c => c[0] === "create"));
  }
});

test("TC-ZA-05 reject unpinned, stopped and connected targets", async () => {
  for (const state of ["false none 1 []", "true bridge 1 []", "true host 1 []",
    'true none 1 ["target-api:10.0.0.1"]', 'true none 2 ["target-api:127.0.0.1"]']) {
    const { cli, commands } = simulate({ container: state });
    assert.equal((await call(lab, cli, body)).status, state.startsWith("false") ? 502 : 403);
    assert.equal((await call({ ...lab, containerId: "" }, cli, body)).data.error, "LAB_NOT_CONFIGURED");
    assert.ok(!commands.some(c => c[0] === "create"));
  }
});

test("TC-ZA-06 creation failure and start failure", async () => {
  for (const failure of ["create", "start"]) {
    const { cli, commands } = simulate({ [failure]: new ZapError("CONTAINER_FAILED") });
    const { status, data } = await call(lab, cli, body);
    assert.equal(status, 502);
    assert.equal(data.error, "CONTAINER_FAILED");
    if (failure === "start") assert.deepEqual(commands.at(-2), ["rm", "-f", "-v", container]);
    assert.equal(commands.at(-1)?.[0], "ps");
  }
});

test("TC-ZA-07 reject missing, malformed, oversized or inconsistent report", async () => {
  for (const start of ["", "bad JSON", "{}", '{"@version":"2.17.1","site":[{"@name":"wrong","alerts":[]}]}',
    "x".repeat(2 * 1024 * 1024 + 1)]) {
    const { cli, commands } = simulate({ start });
    const { data, status } = await call(lab, cli, body);
    assert.equal(status, 502);
    assert.equal(data.error, "REPORT_INVALID");
    assert.equal(data.alerts, undefined);
    assert.equal(commands.at(-1)?.[0], "ps");
  }
});

test("TC-ZA-08 failed cleanup takes precedence and locks new scans", async () => {
  const { cli, commands } = simulate({ rm: new Error("private detail") });
  const server = createZapApp(lab, cli).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address === "object");
    for (let i = 0; i < 2; i++) {
      const res: Response = await fetch("http://127.0.0.1:" + address.port + "/api/zap/scan", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      assert.equal(res.status, 503);
      assert.equal((await res.json()).error, "CLEANUP_FAILED");
    }
    assert.equal(commands.filter(c => c[0] === "create").length, 1);
  } finally { server.close(); }
});

test("TC-ZA-09 allow only GET, passive wait with mandatory evidence and JSON", () => {
  const { jobs } = JSON.parse(passivePlan(new URL(target)));
  assert.deepEqual(jobs.map((j: { type: string }) => j.type), ["requestor", "passiveScan-wait", "report"]);
  assert.deepEqual(jobs[0].requests, [{ url: target + "/", method: "GET", responseCode: 200 }]);
  assert.equal(jobs[1].tests.length, 2);
  assert.ok(jobs[1].tests.every((t: { onFail: string }) => t.onFail === "error"));
  assert.equal(jobs[2].parameters.template, "traditional-json");
});

test("TC-ZA-10 reject alert with unrelated URI or unknown risk", () => {
  for (const [riskcode, uri] of [["1", target + "/other"], ["5", target + "/"]]) {
    const alert = { pluginid: "1", alertRef: "1", name: "Example", riskcode, confidence: "2",
      instances: [{ method: "GET", uri }] };
    const raw = JSON.stringify({ "@version": "2.17.1", site: [{ "@name": target, alerts: [alert] }] });
    assert.throws(() => readReport(raw, target), { code: "REPORT_INVALID" });
  }
});
