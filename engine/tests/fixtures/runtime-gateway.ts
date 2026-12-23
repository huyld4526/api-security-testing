import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { edgeSocket, manifest, origin } from "../../src/isolation/contract.js";
import { dockerProject, type DockerProject } from "../../src/isolation/docker-project.js";
import { withProject } from "../../src/isolation/execution.js";
import { planDigestV2 } from "../../src/isolation/runtime-contract.js";
import { identifyGateway, type ControlPeer } from "./docker-channel.js";
import { checkCleanup } from "./docker-state.js";

const runtimeFile = "dist/isolation/runtime-gateway.js";

// Không coi lỗi khởi động Docker hoặc lỗi đọc HELLO bất kỳ là bằng chứng
// từ chối. Tiến trình phải thoát đúng mã trước khi phát frame đầu tiên.
export async function refused(id: string) {
  assert(/^[0-9a-f]{64}$/.test(id));
  const result = await new Promise<boolean>(resolve => {
    execFile("docker", ["exec", id, "node", runtimeFile],
      { windowsHide: true, timeout: 5000, maxBuffer: 2048 },
      (error, stdout, stderr) => resolve(error?.code === 43 && !stdout && !stderr));
  });
  assert(result, "Runtime phải từ chối trước HELLO");
}

// Đối chiếu inode socket đang listen với descriptor của PID đã xác minh.
// SIGKILL có thể để lại pathname nhưng không được để lại listener.
export async function checkOwner(tools: DockerProject, pid?: number) {
  await tools.compose("exec", "-T", "gateway", "node", "-e", `
    const fs = require("node:fs");
    const [path, pid, file] = process.argv.slice(1);
    const sockets = fs.readFileSync("/proc/net/unix", "utf8").trim().split("\\n")
      .map(row => row.trim().split(/\\s+/)).filter(row => row[7] === path && row[3] === "00010000");
    const runtimes = fs.readdirSync("/proc").filter(p => /^[0-9]+$/.test(p)).filter(p => {
      try {
        return fs.readFileSync("/proc/" + p + "/cmdline", "utf8").split(String.fromCharCode(0))[1] === file;
      } catch (error) { if (error.code !== "ENOENT") throw error; return false; }
    });
    if (pid === "none") {
      if (sockets.length || runtimes.length) process.exit(1);
    } else {
      if (runtimes.length !== 1 || runtimes[0] !== pid || sockets.length !== 1) process.exit(1);
      const fd = "/proc/" + pid + "/fd/";
      const inode = "socket:[" + sockets[0][6] + "]";
      if (!fs.readdirSync(fd).some(n => fs.readlinkSync(fd + n) === inode)) process.exit(1);
    }
  `, edgeSocket, pid === undefined ? "none" : String(pid), runtimeFile);
}

// Chỉ gửi yêu cầu cố định tới socket Unix trong project mock.
export async function runnerProbe(tools: DockerProject, listening: boolean) {
  await tools.compose("exec", "-T", "runner", "node", "-e", `
    const net = require("node:net");
    const [path, state] = process.argv.slice(1);
    const socket = net.createConnection(path);
    const timer = setTimeout(() => process.exit(1), 2000);
    let connected = false;
    let errorCode;
    socket.on("connect", () => {
      connected = true;
      socket.write("GET /api/probe HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: close\\r\\n\\r\\n");
    });
    socket.on("data", () => process.exit(1));
    socket.on("error", error => { errorCode = error.code; });
    socket.on("close", () => {
      clearTimeout(timer);
      const ok = state === "listening"
        ? connected && (!errorCode || ["ECONNRESET", "EPIPE"].includes(errorCode))
        : !connected && ["ENOENT", "ECONNREFUSED"].includes(errorCode);
      if (!ok) process.exit(1);
    });
  `, edgeSocket, listening ? "listening" : "offline");
}

export function scenario(name: string, run: (tools: DockerProject, id: string) => Promise<void>) {
  test(name, async () => checkCleanup(async () => {
    const tools = dockerProject("runtime-mock");
    await withProject(tools, async () => {
      const { id } = await identifyGateway(tools, "runtime-mock");
      assert(await tools.compose("exec", "-T", "runner", "cat", manifest) === "[]");
      const backend = await tools.compose("ps", "-q", "backend");
      const started = () => tools.docker("inspect", "--format", "{{.State.StartedAt}}", backend);
      const before = await started();
      await checkOwner(tools);
      await run(tools, id);
      assert(before && await started() === before);
      assert(await tools.docker("exec", backend, "cat", "/tmp/counts.json") === "[]");
    });
  }));
}

export function windowUtc() {
  const now = Date.now();
  return {
    validFrom: new Date(now - 60_000).toISOString(),
    expiresAt: new Date(now + 300_000).toISOString(),
  };
}

export function bootstrap(peer: Pick<ControlPeer, "challenge">, repeat = false) {
  const routes = [{ index: 0, requestKey: randomUUID(), method: "GET", origin, path: "/api", query: "" }];
  if (repeat) routes.push({ ...routes[0], index: 1, requestKey: randomUUID() });
  const policyBinding = randomBytes(32).toString("hex");
  const init = {
    kind: "BOOTSTRAP", version: 2, sessionId: randomUUID(), executionId: randomUUID(),
    challenge: peer.challenge, planDigest: planDigestV2(policyBinding, routes),
  };
  const registration = {
    kind: "REGISTER", routes, policyBinding, origin, ...windowUtc(),
    limits: { maxRequests: routes.length, requestTimeoutMs: 3000, executionTimeoutMs: 15_000 },
  };
  return { init, registration };
}
