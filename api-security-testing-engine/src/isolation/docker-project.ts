import assert from "node:assert/strict";
import { execFile, spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { RunnerError } from "../engines/newman/newman.types.js";

type ChannelMode = "mock" | "runtime-mock" | "runtime-lab" | "runtime-tcp";
const receivers = new WeakMap<object, string>();
export function tcpReceiver(tools: DockerProject) { return receivers.get(tools); }
const labs = new WeakSet<object>();
export function isLabProject(tools: DockerProject) { return labs.has(tools); }
const channels = new WeakMap<object, (id: string, mode: ChannelMode) => ChildProcessWithoutNullStreams>();

export function spawnGatewayPeer(tools: DockerProject, id: string, mode: ChannelMode) {
  const open = channels.get(tools);
  assert(open && /^[0-9a-f]{64}$/.test(id));
  return open(id, mode);
}

export function dockerProject(mode: "fixture" | "engine" | ChannelMode, receiverId?: string) {
  assert(mode === "runtime-tcp" ? receiverId && /^[a-f0-9]{64}$/.test(receiverId) : !receiverId);
  const project = (mode === "fixture" ? "vnpt-g4-" : "vnpt-g5-") + randomUUID();
  const env = {
    ...process.env,
    COMPOSE_DISABLE_ENV_FILE: "1",
    ENGINE_GATEWAY_MODE: mode,
    ENGINE_TCP_RECEIVER: receiverId ?? "",
    ENGINE_V2_EXECUTION_TOKEN: "", ENGINE_APPROVAL_FILE: "", ENGINE_LOCAL_EXECUTION_TOKEN: "",
  };

  function docker(args: string[], input?: string, timeout = 60000): Promise<string> {
    return new Promise((resolve, reject) => {
      const child = execFile("docker", args, {
        env, timeout, windowsHide: true, maxBuffer: 2 * 1024 * 1024,
      }, (error, stdout) => {
        if (error) {
          reject(new RunnerError(error.killed ? "EXECUTION_TIMEOUT" : "ISOLATION_FAILED"));
        } else resolve(stdout.trim());
      });
      // Không đưa stdout/stderr hoặc payload vào exception khi exec bị ngắt.
      child.stdin?.on("error", () => child.kill());
      child.stdin?.end(input);
    });
  }

  const base = ["compose", "-p", project, "-f", "compose.yaml"];
  if (mode === "runtime-tcp") base.push("-f", "compose.tcp.yaml");
  if (mode === "runtime-lab") base.push("-f", "compose.lab.yaml");
  const compose = (...args: string[]) => docker([...base, ...args]);
  const exec = (service: string, file: string, input: string, timeout?: number) =>
    docker([...base, "exec", "-T", service, "node", "dist/isolation/" + file], input, timeout);

  async function verifyLocal() {
    const endpoint = process.env.DOCKER_HOST || await docker([
      "context", "inspect", "--format", "{{.Endpoints.docker.Host}}",
    ]);
    assert(/^(npipe|unix):\/\//.test(endpoint));
    if (process.env.DOCKER_CONTEXT) {
      const selected = await docker(["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"]);
      assert(/^(npipe|unix):\/\//.test(selected));
    }
    await compose("config", "--quiet");
  }

  const tools = { project, compose, exec, verifyLocal, docker: (...args: string[]) => docker(args) };
  if (mode === "mock" || mode === "runtime-mock" || mode === "runtime-lab" || mode === "runtime-tcp") {
    if (mode === "runtime-tcp" && receiverId) receivers.set(tools, receiverId);
    // Dùng cùng môi trường Docker đã kiểm tra, không nhận lệnh từ bên gọi.
    channels.set(tools, (id, expected) => {
      assert(mode === expected);
      const file = mode === "mock" ? "dist/isolation/control-peer.js" : "dist/isolation/runtime-gateway.js";
      return spawn("docker", ["exec", "-i", id, "node", file], {
        env, shell: false, windowsHide: true, stdio: ["pipe", "pipe", "pipe"],
      });
    });
    if (mode !== "mock") Object.freeze(tools);
    if (mode === "runtime-lab") labs.add(tools);
  }
  return tools;
}

export type DockerProject = ReturnType<typeof dockerProject>;

export async function verifyContainer(tools: DockerProject, service: string, volumes: string[]) {
  const id = await tools.compose("ps", "-q", service);
  assert(id);
  // Không in Env hoặc toàn bộ kết quả inspect.
  const config = JSON.parse(await tools.docker("inspect", "--format", "{{json .HostConfig}}", id));
  const receiver = service === "backend" ? tcpReceiver(tools) : undefined;
  assert.equal(config.NetworkMode, receiver ? "container:" + receiver : "none");
  assert.equal(config.ReadonlyRootfs, true);
  assert.equal(config.Privileged, false);
  assert.equal(config.CapAdd?.length ?? 0, 0);
  assert(!config.PidMode && !config.UTSMode);
  assert.equal(config.Devices?.length ?? 0, 0);
  assert.equal(Object.keys(config.PortBindings ?? {}).length, 0);
  assert.equal(config.NanoCpus, 500000000);
  assert.equal(config.Memory, 256 * 1024 * 1024);
  assert.equal(config.PidsLimit, 64);
  assert(config.CapDrop.includes("ALL"));
  assert(config.SecurityOpt.some((entry: string) => entry.startsWith("no-new-privileges")));
  assert(config.Tmpfs["/tmp"].includes("noexec"));
  assert.deepEqual(Object.keys(config.Tmpfs), ["/tmp"]);
  const mounts: { Type: string; Destination: string; RW: boolean }[] =
    JSON.parse(await tools.docker("inspect", "--format", "{{json .Mounts}}", id));
  assert(mounts.every(m => m.Type === "volume" || (m.Type === "tmpfs" && m.Destination === "/tmp")));
  assert.deepEqual(mounts.filter(m => m.Type === "volume")
    .map(m => m.Destination + (m.RW ? ":rw" : ":ro")).sort(), volumes);
  assert(mounts.filter(m => m.Type === "volume").every(m => "Name" in m &&
    m.Name === tools.project + "_" + (m.Destination === "/ipc/edge" ? "edge-ipc" : "backend-ipc")));
}

export async function verifyProject(tools: DockerProject) {
  await verifyContainer(tools, "backend", ["/ipc/backend:rw"]);
  await verifyContainer(tools, "gateway", ["/ipc/backend:ro", "/ipc/edge:rw"]);
  await verifyContainer(tools, "runner", ["/ipc/edge:ro"]);
}
