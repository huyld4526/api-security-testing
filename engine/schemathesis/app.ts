import { timingSafeEqual } from "node:crypto";
import express, { type ErrorRequestHandler, type Response } from "express";
import { adaptSchemathesis, approvalSchema, requestSchema } from "../report-adapters/schemathesis.js";
import { ReportAdapterError } from "../report-adapters/contract.js";
import { docker, errors, pinned, runContainer, RunError, stable, type Docker } from "./docker.js";

function fail(res: Response, status: number, code: string) {
  res.status(status).json({ success: false, engine: "schemathesis", status: "failed", error: code });
}

export function createSchemathesisApp(token: string | undefined, config: unknown, cli: Docker = docker) {
  const app = express();
  const expected = token && /^[a-f0-9]{64}$/.test(token) ? Buffer.from("Bearer " + token) : null;
  const approval = approvalSchema.safeParse(config);
  let busy = false;
  let blocked = false;
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.socket.remoteAddress !== "127.0.0.1" || req.headers.forwarded !== undefined ||
        req.headers["x-forwarded-for"] !== undefined) return fail(res, 403, "LOCAL_ONLY");
    if (!expected) return fail(res, 503, "API_DISABLED");
    const values = req.headersDistinct.authorization;
    const actual = Buffer.from(values?.length === 1 ? values[0] : "");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      return fail(res, 401, "UNAUTHORIZED");
    }
    if (req.originalUrl.includes("?")) return fail(res, 400, "INVALID_REQUEST");
    next();
  });

  async function execute(res: Response, target?: "fixture-valid" | "fixture-invalid") {
    if (blocked) return fail(res, 503, "CLEANUP_FAILED");
    if (busy) return fail(res, 409, "BUSY");
    if (target && !approval.success) return fail(res, 503, "LAB_NOT_CONFIGURED");
    busy = true;
    const controller = new AbortController();
    const cancel = () => controller.abort();
    const timer = setTimeout(cancel, 45_000);
    res.once("close", cancel);
    try {
      const result = await runContainer(cli, controller.signal, target);
      if (result.kind === "health") {
        res.json({ success: true, engine: "schemathesis", api: true, docker: true, image: stable,
          digest: pinned, version: result.version, labConfigured: approval.success });
        return;
      }
      if (!target || !approval.success) throw new RunError("INVALID_EVIDENCE");
      const { receipt, runId, started_at, finished_at } = result;
      const report = adaptSchemathesis(receipt, {
        runId, targetId: target, approval: approval.data, started_at, finished_at,
      });
      res.json({ success: true, engine: "schemathesis", status: "completed",
        targetId: target, openapiId: approval.data.openapiId, report });
    } catch (err) {
      const code = err instanceof RunError ? err.code :
        err instanceof ReportAdapterError ? "INVALID_EVIDENCE" : "TOOL_ERROR";
      if (code === "CLEANUP_FAILED") blocked = true;
      if (!res.destroyed) fail(res, errors[code], code);
    } finally {
      clearTimeout(timer);
      res.off("close", cancel);
      busy = false;
    }
  }

  app.get("/api/schemathesis/health", (_req, res) => execute(res));
  app.post("/api/schemathesis/run", express.json({ limit: "1kb", inflate: false }), (req, res) => {
    const input = requestSchema.safeParse(req.body);
    if (!input.success) return fail(res, 400, "INVALID_REQUEST");
    return execute(res, input.data.targetId);
  });
  app.use((_req, res) => fail(res, 404, "NOT_FOUND"));
  const malformed: ErrorRequestHandler = (_err, _req, res, _next) => fail(res, 400, "INVALID_REQUEST");
  app.use(malformed);
  return app;
}
