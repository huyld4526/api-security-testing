// Controlled acceptance service. Separate PID, filesystem and network
// namespace from the Runner and Gateway. No access to the approved plan.
import { readFileSync, writeFileSync, existsSync, renameSync, unlinkSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { setTimeout as pause } from "node:timers/promises";
import { z } from "zod";
import { checkSandbox } from "./contract.js";
import { readMessage, routeFingerprint } from "./plan.js";
import { createEvidenceRecorder } from "./runtime-evidence.js";

const setup = z.strictObject({
  tls: z.strictObject({ cert: z.string(), key: z.string() }).optional(),
  token: z.string().min(10),
});
const file = "/tmp/start.json";
async function start() {
  checkSandbox();
  process.umask(0o077);
  if (process.argv[2] === "init") {
    const config = setup.parse(await readMessage());
    writeFileSync(file + ".tmp", JSON.stringify(config), { flag: "wx", mode: 0o600 });
    renameSync(file + ".tmp", file);
    return;
  }
  for (let i = 0; i < 200 && !existsSync(file); i++) await pause(100);
  const { tls, token } = setup.parse(JSON.parse(readFileSync(file, "utf8")));
  unlinkSync(file);
  const port = tls ? 18443 : 18080;
  const base = (tls ? "https" : "http") + "://backend.test:" + port;
  const record = createEvidenceRecorder(base);
  const socketMode = process.argv[2] === "socket";
  // A small, disposable resource backed by this process alone. The ingress
  // cannot see its state, TLS key or evidence files.
  let label = "";
  const counts: string[] = [];
  const save = () => {
    writeFileSync("/tmp/counts.tmp", JSON.stringify(counts));
    renameSync("/tmp/counts.tmp", "/tmp/counts.json");
  };
  save();
  async function api(req: http.IncomingMessage, res: http.ServerResponse) {
    const method = req.method!;
    const parts: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      if ((size += chunk.length) > 8192) throw new Error();
      parts.push(chunk);
    }
    const body = Buffer.concat(parts);
    record(req, body);
    counts.push(routeFingerprint(method, req.url!));
    save();
    const key = method + " " + req.url;
    let status = 404;
    if (socketMode) {
      const authenticated = req.headers.authorization === "Bearer " + token;
      const agent = req.headers["user-agent"] === "CatalogClient/1.0";
      if (key === "GET /catalog/first" && agent) status = 200;
      if (key === "PUT /catalog/42?version=1" && agent && authenticated &&
          req.headers["content-type"] === "application/json") {
        const data = JSON.parse(body.toString());
        if (data.id === "42" && data.label === "sample") {
          label = data.label;
          status = 200;
        }
      }
      if (key === "GET /notifications/status/42" && authenticated && label === "sample") status = 200;
      if (key === "DELETE /catalog/42" && authenticated && label === "sample") {
        label = "";
        status = 200;
      }
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify({ id: 42, ok: status === 200, method }));
      return;
    }
    if (key === "GET /api/first") status = 200;
    if (key === "GET /api/hold") {
      // TC-TC-03 releases the reply only after revoking the live grant.
      // The receipt has already been published by this handler.
      const until = performance.now() + 5000;
      while (!existsSync("/tmp/release-first")) {
        if (res.destroyed || performance.now() >= until) throw new Error("RELEASE_TIMEOUT");
        await pause(20);
      }
      status = 200;
    }
    if (key === "POST /api/items/42?page=1") {
      const json = JSON.parse(body.toString());
      status = req.headers.authorization !== "Bearer " + token ? 401 :
        req.headers["content-type"] === "application/json" && json.id === "42" &&
        json.trace && json.trace === req.headers["x-trace-id"] && json.text === 'thử "mock"' ? 200 : 400;
    }
    if (key === "PUT /api/update" && body.toString() === "item=42") status = 200;
    if (key === "PATCH /api/edit") status = 200;
    if (key === "DELETE /api/forbidden") status = 403;
    if (key === "GET /api/redirect") { status = 302; res.setHeader("location", "/api/first"); }
    if (key === "GET /api/large") { res.end("x".repeat(65537)); return; }
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify({ id: 42, ok: status < 400, method, privateField: "never-return-this" }));
  }
  const serve = (req: http.IncomingMessage, res: http.ServerResponse) =>
    void api(req, res).catch(() => res.destroy());
  const server = tls ? https.createServer(tls, serve) : http.createServer(serve);
  server.on("error", () => process.exit(1));
  const ready = () => writeFileSync("/tmp/ready", "READY");
  if (socketMode) server.listen("/ipc/target/backend.sock", ready);
  else server.listen(port, "127.0.0.1", ready);
}
void start().catch(() => { process.exitCode = 1; });
