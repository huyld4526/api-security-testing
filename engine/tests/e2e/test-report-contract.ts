import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { importSchema } from "../../../shared/report.js";
import { adaptNewman, type NewmanMapping } from "../../report-adapters/newman.js";
import { adaptZap, type ZapMapping } from "../../report-adapters/zap.js";
import { normalizeNewmanResult, unsupportedNewmanScenario } from "../../src/normalizers/newman.normalizer.js";
import { readReport } from "../../src/zap/passive.js";

function fixture(name: string) {
  return JSON.parse(readFileSync(new URL("../../docs/report-examples/" + name + ".json", import.meta.url), "utf8"));
}
const { newman, low, informational, zero } = fixture("adapter-inputs");
const errors = fixture("execution-errors");
const portal = importSchema.required({ target_version_id: true });
const nm = (mappings: NewmanMapping[] = newman.mappings) => adaptNewman(newman.response, newman.context, mappings);
const zap = (mappings: ZapMapping[] = low.mappings) => adaptZap(low.response, low.context, mappings);

test("TC-RC-01 legacy with or without run, preserve normalized field order for retries", () => {
  const original = JSON.parse(readFileSync(new URL("../../../backend/examples/report.json", import.meta.url), "utf8"));
  for (const item of [original, fixture("legacy")]) {
    assert.equal(JSON.stringify(portal.parse(item)), JSON.stringify(item));
    const { target_version_id: _, ...withoutTarget } = item;
    assert.ok(importSchema.safeParse(withoutTarget).success);
    assert.ok(!portal.safeParse(withoutTarget).success);
  }
});

test("TC-RC-02 Newman v2 maps PASS and FAIL for the same HTTP 200", () => {
  assert.deepEqual(nm(), fixture("newman-pass-fail"));
  assert.ok(portal.safeParse(nm()).success);
});

test("TC-RC-03 v1 NO_TESTS and SKIPPED never create a PASS", () => {
  const result = structuredClone(newman.response.result);
  const context = { ...newman.context, apiVersion: 1 as const };
  result.requests[0].assertions = [];
  result.summary.assertions = { status: "NO_TESTS", total: 0, passed: 0, failed: 0, skipped: 0 };
  assert.throws(() => adaptNewman({ result }, context, []), { code: "NO_ASSERTIONS" });
  result.requests[0].assertions = [{ index: 0, status: "SKIPPED" }];
  result.summary.assertions = { status: "SKIPPED", total: 1, passed: 0, failed: 0, skipped: 1 };
  const report = adaptNewman({ result }, context, [newman.mappings[0]]);
  assert.equal(report.checks[0].result, "SKIPPED");
});

test("TC-RC-04 require the matching execution and independent evidence in v2", () => {
  for (const evidenceStatus of ["NO_REQUESTS", "MISMATCH", "UNAVAILABLE", undefined]) {
    assert.throws(() => adaptNewman({ ...newman.response, evidenceStatus }, newman.context, newman.mappings),
      { code: "UNVERIFIED_EXECUTION" });
  }
  assert.throws(() => adaptNewman(newman.response, { ...newman.context, executionId: low.context.target_version_id },
    newman.mappings), { code: "UNVERIFIED_EXECUTION" });
});

test("TC-RC-05 fail closed on absent, partial, duplicate or mismatched Newman bindings", () => {
  const [a, b] = newman.mappings;
  assert.throws(() => nm([a]), { code: "MISSING_MAPPING", index: 0, assertionIndex: 1 });
  assert.throws(() => nm([a, a]), { code: "DUPLICATE_MAPPING" });
  for (const key of ["rule_id", "method", "category", "severity", "endpoint"]) {
    assert.throws(() => nm([a, { ...b, [key]: undefined }]), { code: "INVALID_MAPPING" });
  }
  assert.throws(() => nm([a, { ...b, method: "POST" }]), { code: "INVALID_MAPPING" });
  assert.throws(() => nm([a, { ...a, assertionIndex: 1, endpoint: "/fixtures/{other}" }]),
    { code: "DUPLICATE_CHECK" });
});

test("TC-RC-06 ZAP Low agrees with the existing ZAP report reader", () => {
  const response = readReport(JSON.stringify({
    "@version": low.response.version,
    site: [{ "@name": low.context.targetUrl, alerts: [{
      pluginid: "10021", alertRef: "10021", name: low.response.alerts[0].name, riskcode: "1", confidence: "2",
      instances: [{ method: "GET", uri: low.context.targetUrl + "/", evidence: "synthetic-private" }],
    }] }],
  }), low.context.targetUrl);
  assert.deepEqual(response, low.response);
  const output = adaptZap(response, low.context, low.mappings);
  assert.deepEqual(output, fixture("zap-low"));
  const { verified: _, ...run } = fixture("zap-low").run;
  assert.ok(portal.safeParse({ ...output, run }).success);
  assert.doesNotMatch(JSON.stringify(output), /synthetic-private|targetUrl|instances|confidence|alertRef/);
});

test("TC-RC-07 preserve informational alert, count groups rather than instances", () => {
  const output = adaptZap(informational.response, informational.context, informational.mappings);
  assert.deepEqual(output, fixture("zap-informational"));
  assert.equal(output.checks.length, 1);
  assert.equal(output.checks[0].result, "ALERT");
  assert.equal(output.checks[0].severity, "INFORMATIONAL");
});

test("TC-RC-08 verified zero-alert run passes both import schemas with zero checks", () => {
  const report = adaptZap(zero.response, zero.context, []);
  assert.deepEqual(report, fixture("zap-zero"));
  assert.deepEqual(portal.parse(report).checks, []);
  assert.equal(portal.safeParse({ checks: [] }).success, false);
  const old = fixture("legacy");
  assert.equal(importSchema.safeParse({ ...old, checks: [] }).success, false);
});

test("TC-RC-09 reject empty imports without complete, verified ZAP metadata", () => {
  const item = fixture("zap-zero");
  for (const patch of [
    { engine: "NEWMAN" }, { engine: "SCHEMATHESIS" }, { verified: false }, { status: "FAILED" },
    { alert_count: 1 }, { alert_count: -1 }, { source_run_id: "" }, { engine_version: "" },
    { finished_at: "2025-12-01T00:00:00Z" }, { started_at: "unknown" },
    ...Object.keys(item.run).map(k => ({ [k]: undefined })),
  ]) {
    const report = { ...item, run: { ...item.run, ...patch } };
    assert.equal(importSchema.safeParse(report).success, false);
    assert.equal(portal.safeParse(report).success, false);
  }
  assert.equal(importSchema.safeParse({ ...item, target_version_id: undefined }).success, false);
  assert.equal(importSchema.safeParse({ ...nm(), checks: [] }).success, false);
});

test("TC-RC-10 refuse invalid ZAP session, mismatched URL and summary", () => {
  for (const patch of [{ verified: false }, { finished_at: undefined }, { source_run_id: undefined }]) {
    assert.throws(() => adaptZap(zero.response, { ...zero.context, ...patch }, []), { code: "INVALID_METADATA" });
  }
  assert.throws(() => adaptZap(zero.response, low.context, []), { code: "UNVERIFIED_EXECUTION" });
  assert.throws(() => adaptZap({ ...zero.response, summary: low.response.summary }, zero.context, []),
    { code: "INVALID_OUTPUT" });
  assert.throws(() => adaptZap({ ...low.response, summary: informational.response.summary }, low.context, low.mappings),
    { code: "INVALID_OUTPUT" });
});

test("TC-RC-11 ZAP mapping uses plugin and exact alertRef without fallback", () => {
  const [a] = low.mappings;
  assert.throws(() => zap([]), { code: "MISSING_MAPPING", index: 0 });
  assert.throws(() => zap([{ ...a, alertRef: "10021-2" }]), { code: "MISSING_MAPPING" });
  assert.throws(() => zap([{ ...a, rule_id: undefined }]), { code: "INVALID_MAPPING" });
  assert.throws(() => zap([{ ...a, category: "OTHER" }]), { code: "INVALID_MAPPING" });
  assert.throws(() => zap([a, a]), { code: "DUPLICATE_MAPPING" });
  assert.throws(() => adaptZap({ ...low.response, alerts: [{ ...low.response.alerts[0], risk: "unknown" }] },
    low.context, low.mappings), { code: "INVALID_OUTPUT" });
});

test("TC-RC-12 execution errors and incomplete results cannot become security results", () => {
  assert.throws(() => adaptNewman(errors.newman, newman.context, []), { code: "EXECUTION_FAILED" });
  assert.throws(() => adaptZap(errors.zap, zero.context, []), { code: "EXECUTION_FAILED" });
  const failed = unsupportedNewmanScenario(newman.context.executionId);
  const partial = normalizeNewmanResult(null, newman.context.executionId);
  assert.throws(() => adaptNewman({ result: failed }, newman.context, []), { code: "EXECUTION_FAILED" });
  assert.throws(() => adaptNewman({ result: partial }, newman.context, []), { code: "EXECUTION_INCOMPLETE" });
  assert.equal(importSchema.safeParse(errors.zap).success, false);
  assert.equal(importSchema.safeParse(errors.newman).success, false);
});

test("TC-RC-13 no PASS or FAIL from alerts, no inconsistent alert_count or untrusted fields", () => {
  const item = fixture("zap-low");
  for (const result of ["PASS", "FAIL", "SKIPPED", "ERROR"]) {
    assert.equal(portal.safeParse({ ...item, checks: [{ ...item.checks[0], result }] }).success, false);
  }
  assert.equal(portal.safeParse({ ...item, run: { ...item.run, alert_count: 0 } }).success, false);
  assert.equal(portal.safeParse({ ...item, checks: [{ ...item.checks[0], raw: "synthetic-private" }] }).success, false);
  assert.equal(portal.safeParse({ ...item, run: nm().run }).success, false);
});

test("TC-RC-14 keep legacy paths, timestamps, limits and Newman's required evidence", () => {
  const legacy = fixture("legacy");
  for (const path of ["https://fixture.invalid", "//path", "/a/../b", "/a?b", "/a#b"]) {
    assert.equal(importSchema.safeParse({ ...legacy, checks: [{ ...legacy.checks[0], endpoint: path }] }).success, false);
  }
  assert.equal(importSchema.safeParse({ ...legacy, checks: Array(1001).fill(legacy.checks[0]) }).success, false);
  assert.throws(() => adaptNewman(newman.response, { ...newman.context, started_at: undefined }, newman.mappings),
    { code: "INVALID_METADATA" });
  const tampered = structuredClone(newman.response);
  tampered.result.summary.assertions.failed = 0;
  assert.throws(() => adaptNewman(tampered, newman.context, newman.mappings), { code: "INVALID_OUTPUT" });
});
