import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { limits, profiles, registration } from "./plan.js";
import { createScopeGateway } from "../security/scope.gateway.js";
import type { GatewaySession } from "../shared/gateway.types.js";
import {
  approvedPlan, backendSocket, checkSandbox, deadline, edgeSocket, manifest, origin, runtimeTicket, scope,
} from "./contract.js";

checkSandbox();
const watchdog = deadline();
process.umask(0o077);
const mode = process.argv[2];
if (mode === "runtime-mock" || mode === "runtime-lab" || mode === "runtime-tcp") {
  // Chỉ giữ container sống. Manifest rỗng phục vụ healthcheck cũ, không
  // chứng minh READY. Từ chối volume đã dùng kể cả sau container restart.
  try {
    if (process.ppid !== 1 || readdirSync("/ipc/edge").length !== 0) process.exit(1);
    writeFileSync(runtimeTicket, String(process.pid), { flag: "wx", mode: 0o600 });
    writeFileSync(manifest, "[]", { flag: "wx", mode: 0o600 });
    watchdog.ref();
    await once(process, "SIGTERM");
    process.exit(0);
  } catch {
    process.exit(1);
  }
}

const session: GatewaySession = { pending: new Map(), events: [] };
if (mode !== "fixture" && mode !== "engine" && mode !== "mock") process.exit(1);
const ids = mode !== "fixture" ? [] : approvedPlan().map((request, requestIndex) => {
  const id = randomUUID();
  session.pending.set(id, { requestIndex, ...request });
  return id;
});
const policy = mode === "fixture" ? scope : profiles[mode];
const server = createScopeGateway(origin, policy, session, backendSocket);
if (mode !== "fixture") {
  session.nextIndex = 0;
  session.upstreamTimeout = limits.request - 2000;
  writeFileSync("/tmp/events.json", "[]");
  // Nạp đúng một lần, trước khi Gateway xử lý request đầu tiên.
  // Nếu thiếu hoặc sai kế hoạch, bảng mã rỗng suốt phiên.
  server.prependOnceListener("request", () => {
    try {
      const data = JSON.parse(readFileSync("/tmp/registration.json", "utf8"));
      const plan = registration.parse(data);
      if (plan.profile !== mode) return;
      plan.routes.forEach(({ key, method, path }, requestIndex) => {
        session.pending.set(key, { requestIndex, method, path });
      });
    } catch {
      session.pending.clear();
    }
  });
}
server.on("request", (_req, res) => {
  res.once("finish", () => {
    writeFileSync("/tmp/events.tmp", JSON.stringify(session.events));
    renameSync("/tmp/events.tmp", "/tmp/events.json");
  });
});
server.listen(edgeSocket);
await once(server, "listening");
writeFileSync(manifest + ".tmp", JSON.stringify(ids));
renameSync(manifest + ".tmp", manifest);
process.on("SIGTERM", () => {
  server.close();
  server.closeAllConnections();
});
