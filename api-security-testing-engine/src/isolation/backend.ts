import http from "node:http";
import { writeFileSync } from "node:fs";
import { once } from "node:events";
import { backendSocket, checkSandbox, deadline, paths } from "./contract.js";

checkSandbox();
deadline();
process.umask(0o077);
const counts = { approved: paths.map(() => 0), unexpected: 0 };
function respond(req: http.IncomingMessage, res: http.ServerResponse) {
  const index = paths.indexOf(req.url ?? "");
  if (index < 0 || req.method !== "GET" || req.headers["x-engine-request-id"]) {
    counts.unexpected++;
  } else {
    counts.approved[index]++;
  }
  writeFileSync("/tmp/counts.json", JSON.stringify(counts));
  if (req.url === "/api/redirect") {
    res.writeHead(302, { Location: "/api/landing" });
  }
  res.end("mock");
}

// Điểm kiểm chứng trực tiếp chỉ lắng nghe trong namespace mạng của mock.
const local = http.createServer(respond).listen(30080, "127.0.0.1");
await once(local, "listening");
const server = http.createServer(respond).listen(backendSocket);
await once(server, "listening");
