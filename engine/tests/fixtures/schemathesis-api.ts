import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import type { TestContext } from "node:test";
import { createSchemathesisApp } from "../../schemathesis/app.js";
import type { Docker } from "../../schemathesis/docker.js";

export const lab = JSON.parse(readFileSync(new URL("./schemathesis-lab.json", import.meta.url), "utf8"));
export const valid = { targetId: "fixture-valid", openapiId: "status-v1" };
export const invalid = { ...valid, targetId: "fixture-invalid" };

export async function openApi(t: TestContext, cli: Docker, approval: unknown = lab) {
  const token = randomBytes(32).toString("hex");
  const server = createSchemathesisApp(token, approval, cli).listen(0, "127.0.0.1");
  t.after(() => { server.close(); });
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test listener");
  const base = "http://127.0.0.1:" + address.port + "/api/schemathesis/";
  return async (body?: unknown, auth = true, query = "") => {
    const headers = new Headers({ "content-type": "application/json" });
    if (auth) headers.set("Authorization", "Bearer " + token);
    const response = body === undefined ? await fetch(base + "health", { headers }) :
      await fetch(base + "run" + query, { method: "POST", headers,
        body: typeof body === "string" ? body : JSON.stringify(body) });
    return { status: response.status, data: await response.json() };
  };
}
