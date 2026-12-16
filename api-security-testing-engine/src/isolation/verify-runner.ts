import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import net from "node:net";
import {
  backendSocket, checkSandbox,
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

export async function verifyIsolation() {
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
}
