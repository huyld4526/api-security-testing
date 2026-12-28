import { z } from "zod";
import { categories, methods, severities, type ReportCheck } from "../../shared/report.js";
import { sanitizeResult } from "../src/sanitizers/result.sanitizer.js";
import { checkedReport, ReportAdapterError, session } from "./contract.js";

const metadata = session.extend({
  apiVersion: z.union([z.literal(1), z.literal(2)]),
  executionId: z.uuidv4(),
  engine_version: z.string(),
});
const binding = z.strictObject({
  requestIndex: z.int().nonnegative(), assertionIndex: z.int().nonnegative(),
  method: z.enum(methods), endpoint: z.string().min(1),
  rule_id: z.string().min(1), category: z.enum(categories), severity: z.enum(severities),
});
export type NewmanMapping = z.infer<typeof binding>;
const outcomes = { PASSED: "PASS", FAILED: "FAIL", SKIPPED: "SKIPPED" } as const;

// Bind the trusted case catalogue and the API response to the same execution.
export function adaptNewman(payload: unknown, context: z.input<typeof metadata>, mappings: readonly NewmanMapping[]) {
  const meta = metadata.safeParse(context);
  if (!meta.success) throw new ReportAdapterError("INVALID_METADATA");
  const { apiVersion, executionId, target_version_id, ...times } = meta.data;
  const envelope = z.strictObject({ result: z.unknown(), evidenceStatus: z.string().optional() }).safeParse(payload);
  if (!envelope.success) {
    if (z.object({ error: z.object({ code: z.string() }) }).safeParse(payload).success)
      throw new ReportAdapterError("EXECUTION_FAILED");
    throw new ReportAdapterError("INVALID_OUTPUT");
  }
  const result = sanitizeResult(envelope.data.result);
  if (!result) throw new ReportAdapterError("INVALID_OUTPUT");
  if (result.status === "FAILED") throw new ReportAdapterError("EXECUTION_FAILED");
  if (result.status === "INCOMPLETE") throw new ReportAdapterError("EXECUTION_INCOMPLETE");
  if (result.executionId !== executionId ||
      envelope.data.evidenceStatus !== (apiVersion === 2 ? "MATCH" : undefined)) {
    throw new ReportAdapterError("UNVERIFIED_EXECUTION");
  }
  if (!result.summary.assertions?.total) throw new ReportAdapterError("NO_ASSERTIONS");

  const catalog = new Map<string, NewmanMapping>();
  if (!Array.isArray(mappings)) throw new ReportAdapterError("MISSING_MAPPING");
  for (const [i, value] of mappings.entries()) {
    const entry = binding.safeParse(value);
    if (!entry.success) throw new ReportAdapterError("INVALID_MAPPING", i);
    const key = entry.data.requestIndex + ":" + entry.data.assertionIndex;
    if (catalog.has(key)) throw new ReportAdapterError("DUPLICATE_MAPPING", i);
    catalog.set(key, entry.data);
  }

  const checks: ReportCheck[] = [];
  for (const row of result.requests) {
    for (const assertion of row.assertions) {
      const key = row.index + ":" + assertion.index;
      const item = catalog.get(key);
      if (!item) throw new ReportAdapterError("MISSING_MAPPING", row.index, assertion.index);
      if (row.method !== item.method) throw new ReportAdapterError("INVALID_MAPPING", row.index, assertion.index);
      catalog.delete(key);
      const { rule_id, endpoint, category, severity, method } = item;
      const status = row.scope?.backendStatusCode;
      checks.push({ rule_id, endpoint, category, severity, method, result: outcomes[assertion.status],
        ...(status == null ? {} : { status_code: status }) });
    }
  }
  if (catalog.size) throw new ReportAdapterError("INVALID_MAPPING");
  return checkedReport(target_version_id, {
    ...times, source_run_id: "newman:" + executionId, engine: "NEWMAN", status: result.status,
  }, checks);
}
