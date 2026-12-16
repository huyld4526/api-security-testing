import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { renameSync, writeFileSync } from "node:fs";
import { createScopeGateway } from "../gateways/scope.gateway.js";
import type { GatewaySession } from "../types/gateway.types.js";
import {
  approvedPlan, backendSocket, checkSandbox, deadline, edgeSocket, manifest, origin, scope,
} from "./contract.js";

checkSandbox();
deadline();
process.umask(0o077);
const session: GatewaySession = { pending: new Map(), events: [] };
const ids = approvedPlan().map((request, requestIndex) => {
  const id = randomUUID();
  session.pending.set(id, { requestIndex, ...request });
  return id;
});
const server = createScopeGateway(origin, scope, session, backendSocket);
server.on("request", (_req, res) => {
  res.once("finish", () => {
    writeFileSync("/tmp/events.json", JSON.stringify(session.events));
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
