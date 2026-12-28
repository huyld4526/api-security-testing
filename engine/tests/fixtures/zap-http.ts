import { once } from "node:events";
import { createZapApp } from "../../src/zap/app.js";
import type { Docker, Lab } from "../../src/zap/docker.js";

export const target = "http://target-api:8080";

export async function call(lab: Lab, cli: Docker, body?: unknown) {
  const server = createZapApp(lab, cli).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No listener");
    const root = "http://127.0.0.1:" + address.port + "/api/zap/";
    const res = body === undefined ? await fetch(root + "health") : await fetch(root + "scan", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
    return { status: res.status, data: await res.json() };
  } finally {
    server.close();
  }
}
