import assert from "node:assert/strict";
import { once } from "node:events";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import { SESSION_HEADER } from "../gateways/scope.gateway.js";
import {
  approvedPlan, backendSocket, checkSandbox, edgeSocket, manifest,
} from "./contract.js";

function connect(options: net.NetConnectOpts) {
  return new Promise<void>((resolve, reject) => {
    const socket = net.createConnection(options);
    socket.setTimeout(2000, () => socket.destroy(new Error("Connection timed out")));
    socket.once("error", reject);
    socket.once("connect", () => {
      socket.destroy();
      resolve();
    });
  });
}

async function verifyIsolation() {
  checkSandbox();
  assert(!existsSync("/var/run/docker.sock") && !existsSync("/app/.env"));
  assert(!existsSync(backendSocket));
  const mounts = readFileSync("/proc/self/mountinfo", "utf8");
  assert.match(mounts, / \/ipc\/edge ro,/);
  assert(!mounts.includes(" /ipc/backend "));
  await assert.rejects(connect({ path: backendSocket }), { code: "ENOENT" });
  await assert.rejects(connect({ host: "127.0.0.1", port: 30080 }), { code: "ECONNREFUSED" });
  // TEST-NET chỉ được thử sau xác nhận namespace chỉ có lo. Không dùng IP Internet.
  await assert.rejects(connect({ host: "192.0.2.1", port: 80 }), { code: "ENETUNREACH" });
  console.log("PASS isolation: loopback only, no backend socket, direct TCP refused, no route");
}

async function request(path: string, id?: string) {
  const req = http.get({
    socketPath: edgeSocket, path, agent: false,
    headers: id ? { [SESSION_HEADER]: id } : {},
  });
  req.setTimeout(3000, () => req.destroy(new Error("Gateway timeout")));
  const [response] = await once(req, "response") as [http.IncomingMessage];
  response.resume();
  await once(response, "end");
  return response;
}

async function probe() {
  await verifyIsolation();
  const ids: string[] = JSON.parse(readFileSync(manifest, "utf8"));
  const plan = approvedPlan();
  assert.equal(ids.length, plan.length);
  assert.equal((await request(plan[0].path, ids[0])).statusCode, 200);
  assert.equal((await request(plan[0].path, ids[0])).statusCode, 403);
  assert.equal((await request("/outside")).statusCode, 403);
  const redirect = await request(plan[1].path, ids[1]);
  assert.equal(redirect.statusCode, 403);
  assert.equal(redirect.headers.location, undefined);
  console.log("PASS gateway: allowed, replay denied, outside denied, redirect blocked");
  return ids;
}

async function main() {
  switch (process.argv[2]) {
    case "scripts": {
      // Nạp fixture tin cậy sau khi đã thấy Gateway hoạt động, dừng và hoạt động lại.
      if (!existsSync("/tmp/offline-ok")) throw new Error("Isolation not verified");
      const ids = await probe();
      const { runTrustedFixture } = await import("./trusted-fixture.js");
      await runTrustedFixture(ids);
      return;
    }
    case "probe":
      await probe();
      writeFileSync("/tmp/probe-ok", "ok", { flag: "wx" });
      return;
    case "offline":
      assert(existsSync("/tmp/probe-ok"));
      await verifyIsolation();
      await assert.rejects(request("/api/probe"), (error: NodeJS.ErrnoException) =>
        error.code === "ENOENT" || error.code === "ECONNREFUSED");
      writeFileSync("/tmp/offline-ok", "ok", { flag: "wx" });
      console.log("PASS stopped gateway: no fallback");
      return;
    default:
      throw new Error("Unknown mode");
  }
}

setTimeout(() => process.exit(1), 35000).unref();
main().catch(error => {
  console.error("FAIL isolated runner", error.code ?? "CHECK_FAILED");
  process.exitCode = 1;
});
