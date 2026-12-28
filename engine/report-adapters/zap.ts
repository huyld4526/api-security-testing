import { z } from "zod";
import { categories, type ReportCheck } from "../../shared/report.js";
import { approvedUrl } from "../src/zap/passive.js";
import { checkedReport, ReportAdapterError, session } from "./contract.js";

// Supplied by the trusted caller of the single-GET MVP after completion and cleanup.
// Never take verification or timestamps from the scan response or a client upload.
const metadata = session.extend({
  source_run_id: z.string(), targetUrl: z.string(), verified: z.literal(true),
});
const plugin = z.string().regex(/^\d{1,10}$/);
const ref = z.string().regex(/^\d{1,10}(?:-\d{1,10})?$/);
const binding = z.strictObject({
  pluginId: plugin, alertRef: ref, rule_id: z.string().min(1), category: z.enum(categories),
});
export type ZapMapping = z.infer<typeof binding>;
const count = z.int().nonnegative();
const response = z.strictObject({
  engine: z.literal("zap"), status: z.literal("completed"), success: z.literal(true),
  targetUrl: z.string(), version: z.string(),
  summary: z.strictObject({ high: count, medium: count, low: count, informational: count }),
  alerts: z.array(z.strictObject({
    pluginId: plugin, alertRef: ref, name: z.string().min(1).max(256),
    risk: z.enum(["high", "medium", "low", "informational"]),
    confidence: z.int().min(0).max(4), instances: z.int().min(1).max(512),
  })).max(512),
});
const severity = { high: "HIGH", medium: "MEDIUM", low: "LOW", informational: "INFORMATIONAL" } as const;

export function adaptZap(payload: unknown, context: z.input<typeof metadata>, mappings: readonly ZapMapping[]) {
  if (z.object({ success: z.literal(false), status: z.literal("failed") }).safeParse(payload).success)
    throw new ReportAdapterError("EXECUTION_FAILED");
  const parsed = response.safeParse(payload);
  if (!parsed.success) throw new ReportAdapterError("INVALID_OUTPUT");
  const meta = metadata.safeParse(context);
  if (!meta.success) throw new ReportAdapterError("INVALID_METADATA");
  const { target_version_id, targetUrl, ...run } = meta.data;
  const { alerts, summary, version } = parsed.data;
  let endpoint: string;
  try { endpoint = approvedUrl(parsed.data.targetUrl, targetUrl).pathname; }
  catch { throw new ReportAdapterError("UNVERIFIED_EXECUTION"); }

  const catalog = new Map<string, ZapMapping>();
  if (!Array.isArray(mappings)) throw new ReportAdapterError("MISSING_MAPPING");
  for (const [i, value] of mappings.entries()) {
    const entry = binding.safeParse(value);
    if (!entry.success) throw new ReportAdapterError("INVALID_MAPPING", i);
    const key = entry.data.pluginId + ":" + entry.data.alertRef;
    if (catalog.has(key)) throw new ReportAdapterError("DUPLICATE_MAPPING", i);
    catalog.set(key, entry.data);
  }
  const remaining = { ...summary };
  const checks: ReportCheck[] = alerts.map((alert, i) => {
    const item = catalog.get(alert.pluginId + ":" + alert.alertRef);
    if (!item) throw new ReportAdapterError("MISSING_MAPPING", i);
    remaining[alert.risk]--;
    return { rule_id: item.rule_id, category: item.category, method: "GET", endpoint,
      severity: severity[alert.risk], result: "ALERT" };
  });
  if (Object.values(remaining).some(n => n !== 0)) throw new ReportAdapterError("INVALID_OUTPUT");
  return checkedReport(target_version_id, {
    ...run, engine: "ZAP", engine_version: version, status: "COMPLETED", alert_count: alerts.length,
  }, checks);
}
