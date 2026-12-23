import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { DockerProject } from "../../src/isolation/docker-project.js";
import { withVerifiedProcess, type VerifiedPeer } from "../../src/services/docker-channel.js";
export { identifyGateway } from "../../src/services/docker-channel.js";

// Chỉ fixture kiểm thử sự cố được gửi tín hiệu. Kiểm tra lại đúng PID,
// lệnh và thời điểm khởi động trong cùng container trước khi dừng.
const stop = `
const fs = require("node:fs");
const [pid, start, file] = process.argv.slice(1);
const base = "/proc/" + pid;
const cmd = fs.readFileSync(base + "/cmdline", "utf8").split(String.fromCharCode(0));
const stat = fs.readFileSync(base + "/stat", "utf8");
if (cmd.length !== 3 || cmd[0] !== "node" || cmd[1] !== file ||
    stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19] !== start) process.exit(1);
process.kill(Number(pid), "SIGKILL");
`;

export interface ControlPeer extends VerifiedPeer {
  readonly pid: number;
  readonly challenge: string;
  stopPeer(): Promise<void>;
}

function exercisePeer(tools: DockerProject, exercise: (peer: ControlPeer) => Promise<void>) {
  return (peer: VerifiedPeer) => {
    const { pid, challenge, started, version } = peer.hello;
    const file = version === 1 ? "dist/isolation/control-peer.js" : "dist/isolation/runtime-gateway.js";
    return exercise({
      ...peer, pid, challenge,
      stopPeer: async () => { await tools.docker("exec", peer.id, "node", "-e", stop, String(pid), started, file); },
    });
  };
}

export async function withPeer(tools: DockerProject, exercise: (peer: ControlPeer) => Promise<void>) {
  return withVerifiedProcess(tools, "mock", exercisePeer(tools, exercise));
}

export async function withRuntimeGateway(tools: DockerProject, exercise: (peer: ControlPeer) => Promise<void>) {
  return withVerifiedProcess(tools, "runtime-mock", exercisePeer(tools, exercise));
}

// Không truyền bí mật vào câu lệnh kiểm tra. So sánh ở host, chỉ báo đạt/trượt.
export async function checkSurfaces(tools: DockerProject, peer: ControlPeer, seed: Buffer, key: Buffer) {
  const ids = await tools.compose("ps", "-q");
  const containers = ids.split(/\r?\n/);
  assert(containers.length === 3 && containers.every(id => /^[0-9a-f]{64}$/.test(id)));
  for (const args of [
    ["inspect", "--format", "{{json .Config}}", ...containers],
    ["image", "inspect", "--format", "{{json .Config}}", "vnpt-engine-stage5:local"],
    ["exec", peer.id, "cat", "/proc/" + peer.pid + "/cmdline", "/proc/" + peer.pid + "/environ"],
    ["logs", peer.id],
  ]) {
    // Giữ dạng nhị phân để phát hiện cả byte thô trên stdout và stderr.
    const { stdout, stderr } = await promisify(execFile)("docker", args, {
      encoding: "buffer", timeout: 4000, windowsHide: true,
    });
    try {
      for (const secret of [seed, key]) {
        for (const value of [stdout, stderr]) {
          assert(!value.includes(secret) && !value.includes(secret.toString("hex")) &&
            !value.includes(secret.toString("base64")));
        }
      }
    } finally {
      stdout.fill(0);
      stderr.fill(0);
    }
  }
  // Hai volume chỉ có socket và manifest rỗng. Kiểm tra từ cả phía Runner.
  await tools.docker("exec", peer.id, "node", "-e", `
    const fs = require("node:fs");
    for (const [dir, socket, count] of [["edge","gateway.sock",2], ["backend","mock.sock",1]]) {
      const base = "/ipc/" + dir;
      if (fs.readdirSync(base).length !== count || !fs.lstatSync(base + "/" + socket).isSocket()) process.exit(1);
    }
  `);
  assert(await tools.compose("exec", "-T", "runner", "cat", "/ipc/edge/plan.json") === "[]");
}
