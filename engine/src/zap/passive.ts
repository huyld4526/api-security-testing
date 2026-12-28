import { z } from "zod";

export const statusCodes = {
  INVALID_REQUEST: 400, INVALID_URL: 400, TARGET_NOT_ALLOWED: 403, BUSY: 409,
  DOCKER_UNAVAILABLE: 503, IMAGE_NOT_FOUND: 503, IMAGE_MISMATCH: 503,
  LAB_NOT_CONFIGURED: 503, TARGET_UNREACHABLE: 502, TARGET_RESPONSE_INVALID: 502,
  CONTAINER_FAILED: 502, SCAN_FAILED: 502, SCAN_TIMEOUT: 504,
  REPORT_INVALID: 502, CLEANUP_FAILED: 503,
} as const;

export class ZapError extends Error {
  constructor(readonly code: keyof typeof statusCodes) { super(code); }
}

export function approvedUrl(input: unknown, approved: string): URL {
  if (typeof input !== "string" || input.length > 512 || !URL.canParse(input)) {
    throw new ZapError("INVALID_URL");
  }
  const url = new URL(input);
  if (url.protocol !== "http:" || url.username || url.password || url.search || url.hash ||
      (input !== url.href && input !== url.origin) || !/^[a-z][a-z0-9-]{0,62}$/.test(url.hostname) ||
      url.hostname === "localhost" || !/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]*$/.test(url.pathname)) {
    throw new ZapError("INVALID_URL");
  }
  // Only the operator selects the exact lab endpoint. Allow an optional slash at the root.
  if (approved !== url.href && !(url.pathname === "/" && approved === url.origin)) {
    throw new ZapError("TARGET_NOT_ALLOWED");
  }
  return url;
}

// JSON is a YAML subset accepted by the pinned Automation Framework.
export function passivePlan(url: URL): string {
  return JSON.stringify({
    env: {
      contexts: [{ name: "Lab", urls: [url.origin] }],
      parameters: { failOnError: true, failOnWarning: true, maxDuration: 90, progressToStdout: true },
    },
    jobs: [
      { type: "requestor", requests: [{ url: url.href, method: "GET", responseCode: 200 }] },
      {
        type: "passiveScan-wait", parameters: { maxDuration: 1 },
        tests: [
          { type: "stats", name: "one-response", statistic: "stats.network.send.success",
            operator: "==", value: 1, onFail: "error" },
          { type: "stats", name: "queued", statistic: "stats.pscan.recordsToScan",
            operator: ">=", value: 1, onFail: "error" },
        ],
      },
      { type: "report", parameters: {
        template: "traditional-json", reportDir: "/tmp", reportFile: "result.json", displayReport: false,
      } },
    ],
  });
}

const riskLevels = ["informational", "low", "medium", "high"] as const;
const reportSchema = z.object({
  "@version": z.literal("2.17.1"),
  site: z.array(z.object({
    "@name": z.string(),
    alerts: z.array(z.object({
      pluginid: z.string().regex(/^\d{1,10}$/),
      alertRef: z.string().regex(/^\d{1,10}(?:-\d{1,10})?$/),
      name: z.string().min(1).max(256).regex(/^[^\p{Cc}<>]+$/u),
      riskcode: z.enum(["0", "1", "2", "3"]),
      confidence: z.string().regex(/^[0-4]$/),
      instances: z.array(z.object({ method: z.literal("GET"), uri: z.string() })).min(1).max(512),
    })).max(512),
  })).max(1),
});

export function readReport(raw: string, targetUrl: string) {
  try {
    if (Buffer.byteLength(raw) > 2 * 1024 * 1024) throw new Error();
    const report = reportSchema.parse(JSON.parse(raw));
    const expected = new URL(targetUrl);
    const summary = { high: 0, medium: 0, low: 0, informational: 0 };
    // A report without alerts is valid only after the AF traffic and queue checks passed.
    const alerts = report.site.flatMap(site => {
      if (site["@name"] !== expected.origin) throw new Error();
      return site.alerts.map(alert => {
        if (alert.instances.some(i => i.uri !== expected.href)) throw new Error();
        const risk = riskLevels[Number(alert.riskcode)];
        summary[risk]++;
        return {
          pluginId: alert.pluginid, alertRef: alert.alertRef, name: alert.name,
          risk, confidence: Number(alert.confidence), instances: alert.instances.length,
        };
      });
    });
    return {
      success: true, engine: "zap", version: report["@version"], targetUrl,
      status: "completed", summary, alerts,
    };
  } catch {
    throw new ZapError("REPORT_INVALID");
  }
}
