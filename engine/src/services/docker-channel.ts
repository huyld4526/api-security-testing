import assert from "node:assert/strict";
import {
  bootstrapMs, bounded, exchangeMs, frames, helloSchema, metadata, receive, writeBytes,
} from "../isolation/control-channel.js";
import { spawnGatewayPeer, verifyContainer, type DockerProject } from "../isolation/docker-project.js";
import { edgeSocket } from "../isolation/contract.js";
import { runtimeHelloV2 } from "../isolation/runtime-contract.js";

const image = "vnpt-engine-stage5:local";
type Mode = "mock" | "runtime-mock" | "runtime-lab" | "runtime-tcp";

// Chỉ chạy với project Docker riêng đã kiểm tra.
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
  assert(JSON.stringify(cmd) === JSON.stringify(["node", "dist/isolation/gateway.js", mode]));
  assert(typeof started === "string" && Number.isFinite(Date.parse(started)) && Number.isInteger(restarts));
  return { id, imageId, started, restarts };
}

// Chỉ chấp nhận HELLO của đúng tiến trình trong namespace của Gateway.
// Ở v2, kiểm tra thêm descriptor của socket đang listen trước khi gửi seed.
const inspectProcess = `
const fs = require("node:fs");
const [pid, start, file, edge] = process.argv.slice(1);
const base = "/proc/" + pid;
const cmd = fs.readFileSync(base + "/cmdline", "utf8").split(String.fromCharCode(0));
const stat = fs.readFileSync(base + "/stat", "utf8");
if (cmd.length !== 3 || cmd[0] !== "node" || cmd[1] !== file ||
    stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19] !== start) process.exit(1);
if (edge) {
  const listeners = fs.readFileSync("/proc/net/unix", "utf8").trim().split("\\n")
    .map(row => row.trim().split(/\\s+/)).filter(row => row[7] === edge && row[3] === "00010000");
  const fd = base + "/fd/";
  if (listeners.length !== 1 ||
      !fs.readdirSync(fd).some(n => fs.readlinkSync(fd + n) === "socket:[" + listeners[0][6] + "]")) process.exit(1);
}
`;

export interface VerifiedPeer {
  readonly hello: Readonly<{ version: 1 | 2; kind: "HELLO"; pid: number; started: string; challenge: string }>;
  readonly deadline: number;
  readonly id: string;
  send(bytes: Buffer, timeout?: number): Promise<void>;
  read(timeout?: number): Promise<Buffer>;
  end(): void;
}

export async function withVerifiedProcess(
  tools: DockerProject, mode: Mode, exercise: (peer: VerifiedPeer) => Promise<void>,
) {
  await tools.verifyLocal();
  await verifyContainer(tools, "gateway", ["/ipc/backend:ro", "/ipc/edge:rw"]);
  const gateway = await identifyGateway(tools, mode);
  const peerFile = mode === "mock" ? "dist/isolation/control-peer.js" : "dist/isolation/runtime-gateway.js";
  const deadline = performance.now() + bootstrapMs;
  const child = spawnGatewayPeer(tools, gateway.id, mode);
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
    if (!active || busy || failed || diagnostics || !Number.isSafeInteger(ms) || ms <= 0 || ms > bootstrapMs + 3000) {
      end();
      throw new Error("CONTROL_CLOSED");
    }
    busy = true;
    try {
      const result = await bounded(ms, operation());
      if (!active || failed || diagnostics) throw new Error("CONTROL_CLOSED");
      return result;
    } catch (error) {
      end();
      throw error;
    } finally {
      busy = false;
    }
  }

  try {
    const frame = await bounded(deadline - performance.now(), receive(reader));
    const hello = mode === "mock" ? metadata(helloSchema, frame) : metadata(runtimeHelloV2, frame);
    await bounded(deadline - performance.now(), (async () => {
      await tools.docker("exec", gateway.id, "node", "-e", inspectProcess,
        String(hello.pid), hello.started, peerFile, mode !== "mock" ? edgeSocket : "");
      assert.deepEqual(await identifyGateway(tools, mode), gateway);
    })());
    assert(active && !failed && !diagnostics && performance.now() < deadline);
    await exercise({
      id: gateway.id, hello: Object.freeze(hello), deadline,
      read: (ms = exchangeMs) => step(ms, () => receive(reader)),
      send: (bytes, ms = exchangeMs) => step(ms, () => writeBytes(stdin, bytes)),
      end,
    });
    end();
    assert((await bounded(exchangeMs, reader.next())).done, "CONTROL_TRAILING");
    const code = await bounded(exchangeMs, closed);
    if (code === 0 || (mode !== "mock" && (code === 41 || code === 42))) {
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
