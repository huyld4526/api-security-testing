import { z } from "zod";
import { importSchema, type ReportCheck } from "../../shared/report.js";

export class ReportAdapterError extends Error {
  constructor(readonly code:
    | "EXECUTION_FAILED" | "EXECUTION_INCOMPLETE" | "UNVERIFIED_EXECUTION" | "INVALID_OUTPUT"
    | "INVALID_METADATA" | "NO_ASSERTIONS" | "MISSING_MAPPING" | "INVALID_MAPPING"
    | "DUPLICATE_MAPPING" | "DUPLICATE_CHECK" | "CHECK_LIMIT",
    readonly index?: number, readonly assertionIndex?: number) {
    super(code);
  }
}

export const session = z.strictObject({
  target_version_id: z.guid(),
  started_at: z.string(),
  finished_at: z.string(),
});

export function checkedReport(target_version_id: string, run: unknown, checks: ReportCheck[]) {
  if (checks.length > 1000) throw new ReportAdapterError("CHECK_LIMIT");
  const parsed = importSchema.safeParse({ target_version_id, run, checks });
  if (!parsed.success) {
    const issue = parsed.error.issues.find(i => i.path[0] === "checks" && typeof i.path[1] === "number");
    if (issue) throw new ReportAdapterError("INVALID_MAPPING", Number(issue.path[1]));
    throw new ReportAdapterError("INVALID_METADATA");
  }

  // Same identity as backend/src/reports/schema.ts. Never merge distinct outcomes.
  const seen = new Set<string>();
  for (const [index, c] of parsed.data.checks.entries()) {
    const key = JSON.stringify([c.method, c.endpoint.replace(/\{[^}]+\}/g, "{}"), c.category, c.rule_id]);
    if (seen.has(key)) throw new ReportAdapterError("DUPLICATE_CHECK", index);
    seen.add(key);
  }
  return parsed.data;
}
