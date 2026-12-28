import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { checkLocal, docker, type Docker } from "../../src/zap/docker.js";
import { call, target } from "../fixtures/zap-http.js";

let containerId = "";
const lab = (url = target) => ({ url, containerId });
const jobs = () => docker(["ps", "-aq", "--filter", "label=n52.zap.job"]);
const received = () => docker(["logs", containerId]);

before(async () => {
  await checkLocal(docker);
  assert.equal(await jobs(), "");
  const fixture = readFileSync(new URL("../fixtures/zap-lab.cjs", import.meta.url), "utf8");
  const id = await docker(["run", "--rm", "-d", "--pull=never", "--network", "none", "--hostname", "localhost",
    "--add-host", "target-api:127.0.0.1", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
    "--user", "node", "node:24.17.0-bookworm-slim", "node", "-e", fixture]);
  assert.match(id, /^[a-f0-9]{64}$/);
  containerId = id;
});

after(async () => {
  if (containerId) await docker(["rm", "-f", "-v", containerId]);
  assert.equal(await jobs(), "");
});

test("TC-ZD-01 health reads actual version, no HTTP from health", async () => {
  const { status, data } = await call(lab(), docker);
  assert.equal(status, 200, data.error);
  assert.ok(data.api && data.docker && data.image);
  assert.equal(data.version, "2.17.1");
  assert.equal(await received(), "");
  assert.equal(await jobs(), "");
});

test("TC-ZD-02 compare AF report, receiver and REST result", async () => {
  let raw = "";
  const observe: Docker = async (args, options) => {
    const result = await docker(args, options);
    if (args[0] === "start") raw = result;
    return result;
  };
  const { data, status } = await call(lab(), observe, { targetUrl: target });
  assert.equal(status, 200, data.error);
  assert.equal(data.status, "completed");
  assert.equal(data.targetUrl, target);
  assert.equal(data.engine, "zap");
  assert.equal(data.success, true);
  const report = JSON.parse(raw);
  assert.equal(report["@version"], data.version);
  assert.equal(report.site.length, 1);
  const alerts = report.site[0].alerts;
  assert.ok(alerts.length > 0);
  assert.equal(data.alerts.length, alerts.length);
  assert.ok(data.alerts.some((a: { pluginId: string }) => a.pluginId === "10021"));
  for (const [i, risk] of ["informational", "low", "medium", "high"].entries()) {
    assert.equal(data.summary[risk], alerts.filter((a: { riskcode: string }) => a.riskcode === String(i)).length);
  }
  for (const [i, alert] of alerts.entries()) {
    assert.equal(alert.pluginid, data.alerts[i].pluginId);
    assert.equal(alert.instances.length, data.alerts[i].instances);
    for (const instance of alert.instances) {
      assert.equal(instance.method, "GET");
      assert.equal(instance.uri, target + "/");
    }
  }
  assert.doesNotMatch(JSON.stringify(data), /"evidence"|"attack"|"uri"|"param"/);
  assert.equal(await received(), "GET /");
  assert.equal(await jobs(), "");
  console.log("Verified ZAP", data.version, "alert counts", data.summary, "rule IDs",
    data.alerts.map((a: { pluginId: string }) => a.pluginId));
});

test("TC-ZD-03 do not follow a lab redirect", async () => {
  const url = target + "/redirect";
  const { data, status } = await call(lab(url), docker, { targetUrl: url });
  assert.equal(status, 502);
  assert.equal(data.error, "TARGET_RESPONSE_INVALID");
  assert.equal(data.alerts, undefined);
  assert.equal((await received()).split(/\r?\n/).at(-1), "GET /redirect");
  assert.equal(await jobs(), "");
});

test("TC-ZD-04 no listener in the isolated lab", async () => {
  const url = "http://target-api:8088";
  const { data, status } = await call(lab(url), docker, { targetUrl: url });
  assert.equal(status, 502);
  assert.equal(data.error, "TARGET_UNREACHABLE");
  assert.equal(data.summary, undefined);
  assert.equal(await jobs(), "");
});

test("TC-ZD-05 shorten CLI deadline on real container, verify cleanup", async () => {
  const timed: Docker = (args, opts) => docker(args, args[0] === "start" ? { ...opts, timeout: 1500 } : opts);
  const { data, status } = await call(lab(), timed, { targetUrl: target });
  assert.equal(status, 504);
  assert.equal(data.error, "SCAN_TIMEOUT");
  assert.equal(await jobs(), "");
});

test("TC-ZD-06 passive queue processed even with no alerts", async () => {
  const url = target + "/clean";
  const { data, status } = await call(lab(url), docker, { targetUrl: url });
  assert.equal(status, 200, data.error);
  assert.deepEqual(data.alerts, []);
  assert.deepEqual(data.summary, { high: 0, medium: 0, low: 0, informational: 0 });
  assert.deepEqual((await received()).split(/\r?\n/), ["GET /", "GET /redirect", "GET /clean"]);
  assert.equal(await jobs(), "");
});
