import http from "node:http";
import { writeFileSync } from "node:fs";
import { once } from "node:events";
import { backendSocket, checkSandbox, deadline, paths } from "./contract.js";
import { maxRequests, routeFingerprint } from "./plan.js";
import { createEvidenceRecorder } from "./runtime-evidence.js";

checkSandbox();
deadline();
process.umask(0o077);
const counts = { approved: paths.map(() => 0), unexpected: 0 };
const fixture = process.argv[2] === "fixture";
const observe = process.argv[2] === "runtime-mock" ? createEvidenceRecorder() : undefined;
const received: string[] = [];
writeFileSync("/tmp/counts.json", JSON.stringify(fixture ? counts : received));
function respond(req: http.IncomingMessage, res: http.ServerResponse) {
  observe?.(req);
  if (observe && received.length >= maxRequests) return res.destroy();
  const index = paths.indexOf(req.url ?? "");
  if (!fixture) {
    received.push(req.headers["x-engine-request-id"] ? "unexpected" :
      routeFingerprint(req.method ?? "", req.url ?? ""));
  } else if (index < 0 || req.method !== "GET" || req.headers["x-engine-request-id"]) {
    counts.unexpected++;
  } else {
    counts.approved[index]++;
  }
  writeFileSync("/tmp/counts.json", JSON.stringify(fixture ? counts : received));
  if (req.url === "/api/redirect") {
    res.writeHead(302, { Location: "/api/landing" });
  }
  if (req.url === "/api/forbidden") res.writeHead(403);
  if (req.url === "/api/drop") return res.destroy();
  if (req.url === "/api/slow") return;
  res.end("mock");
}

// Điểm kiểm chứng trực tiếp chỉ lắng nghe trong namespace mạng của mock.
const local = http.createServer(respond).listen(30080, "127.0.0.1");
await once(local, "listening");
const server = http.createServer(respond).listen(backendSocket);
await once(server, "listening");
