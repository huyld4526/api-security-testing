import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import {
  bootstrapMs, bounded, exchangeMs, frames, helloSchema, metadata, receive, writeBytes,
} from "../../src/isolation/control-channel.js";
import { verifyContainer, type DockerProject } from "../../src/isolation/docker-project.js";
import { runtimeHelloV2 } from "../../src/isolation/runtime-contract.js";

const image = "vnpt-engine-stage5:local";
type Mode = "mock" | "runtime-mock";

// Chỉ chạy với project mock do withProject vừa tạo và kiểm tra.
// So sánh ID image cục bộ, không chỉ tên tag do container khai báo.
export async function identifyGateway(tools: DockerProject, mode: Mode = "mock") {
  const id = await tools.compose("ps", "-q", "gateway");
  assert(/^[a-f0-9]{64}$/.test(id));
  const imageId = await tools.docker("image", "inspect", "--format", "{{.Id}}", image);
  assert(/^sha256:[a-f0-9]{64}$/.test(imageId));
  const fields = ["Id", "Image", "Config.Image", "Config.Cmd", "Config.Labels",
    "State.Running", "State.StartedAt", "RestartCount", "State.Health.Status"];
  const row = await tools.docker("inspect", "--format", fields.map(f => "{{json ." + f + "}}").join("\n"), id);
  const [actual, built, tag, cmd, labels, running, started, restarts, health] =
    row.split(/\r?\n/).map(field => JSON.parse(field));
  assert(actual === id && built === imageId && tag === image && running === true && health === "healthy");
  assert(labels["com.docker.compose.project"] === tools.project &&
    labels["com.docker.compose.service"] === "gateway");
  assert.deepEqual(cmd, ["node", "dist/isolation/gateway.js", mode]);
  assert(typeof started === "string" && Number.isFinite(Date.parse(started)) && Number.isInteger(restarts));
  return { id, imageId, started, restarts };
}

// PID thuộc namespace Linux của container. Chỉ gửi tín hiệu cho đúng
// tiến trình thử nghiệm có lệnh và thời điểm khởi động đã đối chiếu.
const inspectProcess = `
const fs = require("node:fs");
const [pid, start, action, file] = process.argv.slice(1);
const base = "/proc/" + pid;
const cmd = fs.readFileSync(base + "/cmdline", "utf8").split(String.fromCharCode(0));
const stat = fs.readFileSync(base + "/stat", "utf8");
if (cmd.length !== 3 || cmd[0] !== "node" || cmd[1] !== file ||
    stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19] !== start) process.exit(1);
if (action === "stop") process.kill(Number(pid), "SIGKILL");
`;

export interface ControlPeer {
  readonly id: string;
  readonly pid: number;
  readonly challenge: string;
  send(bytes: Buffer): Promise<void>;
  read(timeout?: number): Promise<Buffer>;
  end(): void;
  stopPeer(): Promise<void>;
}

export async function withPeer(tools: DockerProject, exercise: (peer: ControlPeer) => Promise<void>) {
  return withVerifiedProcess(tools, "mock", exercise);
}

export async function withRuntimeGateway(tools: DockerProject, exercise: (peer: ControlPeer) => Promise<void>) {
  return withVerifiedProcess(tools, "runtime-mock", exercise);
}

async function withVerifiedProcess(tools: DockerProject, mode: Mode, exercise: (peer: ControlPeer) => Promise<void>) {
  await tools.verifyLocal();
  await verifyContainer(tools, "gateway", ["/ipc/backend:ro", "/ipc/edge:rw"]);
  const gateway = await identifyGateway(tools, mode);
  const peerFile = mode === "mock" ? "dist/isolation/control-peer.js" : "dist/isolation/runtime-gateway.js";
  const child = spawn("docker", ["exec", "-i", gateway.id, "node", peerFile], {
    shell: false, windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
  });
  const { stdin, stdout, stderr } = child;
  const reader = frames(stdout);
  let active = true;
  let busy = false;
  let failed = false;
  let diagnostics = 0;
  const onDiagnostic = (bytes: Buffer) => { diagnostics += bytes.length; };
  const onError = () => { failed = true; active = false; };
  stderr.on("data", onDiagnostic);
  const streams = [stdin, stdout, stderr, child] as const;
  for (const stream of streams) stream.on("error", onError);
  const closed = new Promise<number | null>(resolve => child.once("close", code => {
    active = false;
    resolve(code);
  }));

  function end() {
    active = false;
    if (!stdin.destroyed && !stdin.writableEnded) stdin.end();
  }

  async function step<T>(ms: number, operation: () => Promise<T>): Promise<T> {
    if (!active || busy || failed || !Number.isSafeInteger(ms) || ms <= 0 || ms > bootstrapMs + 3000) {
      end();
      throw new Error("CONTROL_CLOSED");
    }
    busy = true;
    try {
      const result = await bounded(ms, operation());
      if (!active || failed) throw new Error("CONTROL_CLOSED");
      return result;
    } catch (error) {
      end();
      throw error;
    } finally {
      busy = false;
    }
  }

  try {
    const deadline = performance.now() + bootstrapMs;
    const frame = await bounded(bootstrapMs, receive(reader));
    const hello = mode === "mock" ? metadata(helloSchema, frame) : metadata(runtimeHelloV2, frame);
    const checkPeer = (action: "check" | "stop") => tools.docker("exec", gateway.id, "node", "-e",
      inspectProcess, String(hello.pid), hello.started, action, peerFile);
    await bounded(deadline - performance.now(), (async () => {
      await checkPeer("check");
      assert.deepEqual(await identifyGateway(tools, mode), gateway);
    })());
    assert(active && !failed && performance.now() < deadline);
    await exercise({
      id: gateway.id, pid: hello.pid, challenge: hello.challenge,
      read: (ms = exchangeMs) => step(ms, () => receive(reader)),
      send: bytes => step(exchangeMs, () => writeBytes(stdin, bytes)),
      end,
      stopPeer: async () => { await checkPeer("stop"); },
    });
    end();
    assert((await bounded(exchangeMs, reader.next())).done, "CONTROL_TRAILING");
    const code = await bounded(exchangeMs, closed);
    if (code === 0 || (mode === "runtime-mock" && (code === 41 || code === 42))) {
      assert(!failed && diagnostics === 0);
      assert.deepEqual(await identifyGateway(tools, mode), gateway);
    }
    return code;
  } finally {
    end();
    try {
      await bounded(3000, closed);
    } catch {
      child.kill();
      await bounded(3000, closed);
    } finally {
      stdin.destroy();
      stdout.destroy();
      stderr.destroy();
      await reader.return(undefined);
      stderr.off("data", onDiagnostic);
      for (const stream of streams) {
        stream.off("error", onError);
        assert(!stream.listeners("error").includes(onError));
      }
      assert(!stderr.listeners("data").includes(onDiagnostic) && child.listenerCount("close") === 0);
    }
  }
}
