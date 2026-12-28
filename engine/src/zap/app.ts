import express, { type ErrorRequestHandler, type Response } from "express";
import { docker, scan, stable, version, type Docker, type Lab } from "./docker.js";
import { approvedUrl, statusCodes, ZapError } from "./passive.js";

function failure(res: Response, code: ZapError["code"], health = false) {
  const details = health ? {
    api: true,
    docker: code === "DOCKER_UNAVAILABLE" ? false : code === "SCAN_TIMEOUT" ? null : true,
    image: code === "IMAGE_NOT_FOUND" ? false : ["DOCKER_UNAVAILABLE", "SCAN_TIMEOUT"].includes(code) ? null : true,
    version: null,
  } : {};
  res.status(statusCodes[code]).json({ success: false, engine: "zap", status: "failed", error: code, ...details });
}

export function createZapApp(lab: Lab, cli: Docker = docker) {
  const app = express();
  app.disable("x-powered-by");
  let busy = false;
  let blocked = false;

  app.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  async function execute(res: Response, health: boolean, run: (signal: AbortSignal) => Promise<unknown>) {
    if (blocked) return failure(res, "CLEANUP_FAILED");
    if (busy) return failure(res, "BUSY");
    busy = true;
    const stop = new AbortController();
    const cancel = () => stop.abort();
    const timer = setTimeout(cancel, health ? 45_000 : 150_000);
    res.once("close", cancel);
    try {
      const result = await run(stop.signal);
      if (stop.signal.aborted) throw new ZapError("SCAN_TIMEOUT");
      res.json(result);
    } catch (err) {
      const code = err instanceof ZapError ? err.code : "SCAN_FAILED";
      if (code === "CLEANUP_FAILED") blocked = true;
      if (!res.destroyed) failure(res, code, health);
    } finally {
      clearTimeout(timer);
      res.off("close", cancel);
      busy = false;
    }
  }

  app.get("/api/zap/health", (_req, res) => execute(res, true, async signal => ({
    success: true, engine: "zap", api: true, docker: true, image: true, reference: stable,
    version: await version(cli, signal),
  })));

  app.post("/api/zap/scan", express.json({ limit: "2kb", inflate: false }), (req, res) => {
    const body = req.body;
    if (Object.keys(req.query).length || !body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).length !== 1 || !Object.hasOwn(body, "targetUrl")) {
      return failure(res, "INVALID_REQUEST");
    }
    return execute(res, false, signal => {
      const url = approvedUrl(body.targetUrl, lab.url);
      return scan(cli, lab.containerId, body.targetUrl, url, signal);
    });
  });
  app.use((_req, res) => { res.status(404).json({ success: false, error: "NOT_FOUND" }); });
  const rejectBody: ErrorRequestHandler = (_err, _req, res, _next) => failure(res, "INVALID_REQUEST");
  app.use(rejectBody);
  return app;
}
