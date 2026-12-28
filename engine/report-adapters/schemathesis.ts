import { z } from "zod";
import { categories, severities } from "../../shared/report.js";
import { checkedReport, ReportAdapterError, session } from "./contract.js";

export const toolVersion = "4.36.5";
export const targetId = z.enum(["fixture-valid", "fixture-invalid"]);
export const requestSchema = z.strictObject({ targetId, openapiId: z.literal("status-v1") });
const check = z.literal("response_schema_conformance");

// The operator binds the two synthetic target versions and the check to the
// local catalogue. There is no implicit severity, category or target version.
export const approvalSchema = z.strictObject({
  openapiId: requestSchema.shape.openapiId,
  targets: z.strictObject({ "fixture-valid": z.uuidv4(), "fixture-invalid": z.uuidv4() }),
  rule_id: check, category: z.enum(categories), severity: z.enum(severities),
}).refine(a => a.targets["fixture-valid"] !== a.targets["fixture-invalid"]);

const contextSchema = session.omit({ target_version_id: true }).extend({
  runId: z.uuidv4(), targetId, approval: approvalSchema,
});
const receiptSchema = requestSchema.extend({
  runId: z.uuidv4(), version: z.literal(toolVersion), operationId: z.literal("fixtureStatus"),
  received: z.tuple([z.tuple([z.literal("GET"), z.literal("/status")])]),
  statusCode: z.literal(200), check, outcome: z.enum(["validated", "JsonSchemaError"]),
});

export function adaptSchemathesis(input: unknown, context: z.input<typeof contextSchema>) {
  const meta = contextSchema.safeParse(context);
  if (!meta.success) throw new ReportAdapterError("INVALID_METADATA");
  const receipt = receiptSchema.safeParse(input);
  if (!receipt.success) throw new ReportAdapterError("INVALID_OUTPUT");
  const { approval, runId, targetId, started_at, finished_at } = meta.data;
  const data = receipt.data;
  if (data.runId !== runId || data.targetId !== targetId || data.openapiId !== approval.openapiId ||
      data.check !== approval.rule_id) throw new ReportAdapterError("UNVERIFIED_EXECUTION");

  const [[method, endpoint]] = data.received;
  return checkedReport(approval.targets[targetId], {
    engine: "SCHEMATHESIS", engine_version: data.version, status: "COMPLETED",
    source_run_id: "schemathesis:" + runId, started_at, finished_at,
  }, [{
    method, endpoint, status_code: data.statusCode, rule_id: approval.rule_id,
    category: approval.category, severity: approval.severity,
    result: data.outcome === "validated" ? "PASS" : "FAIL",
  }]);
}
