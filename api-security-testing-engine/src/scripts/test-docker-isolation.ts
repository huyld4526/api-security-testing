import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

// Mỗi lượt có project riêng để không dừng container hoặc xóa volume có sẵn.
const project = "vnpt-g4-" + randomUUID().slice(0, 12);
const options = ["compose", "-p", project, "-f", "compose.yaml"];

function docker(...args: string[]) {
  return execFileSync("docker", args, {
    env: { ...process.env, COMPOSE_DISABLE_ENV_FILE: "1" },
    timeout: 90000,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
}

function compose(...args: string[]) {
  return docker(...options, ...args);
}

function verifyContainer(service: string, volumes: string[]) {
  const id = compose("ps", "-q", service);
  assert(id);
  // Không in Env hoặc toàn bộ kết quả inspect.
  const config = JSON.parse(docker("inspect", "--format", "{{json .HostConfig}}", id));
  assert.equal(config.NetworkMode, "none");
  assert.equal(config.ReadonlyRootfs, true);
  assert.equal(config.Privileged, false);
  assert.equal(config.NanoCpus, 500000000);
  assert.equal(config.Memory, 256 * 1024 * 1024);
  assert.equal(config.PidsLimit, 64);
  assert(config.CapDrop.includes("ALL"));
  assert(config.SecurityOpt.some((entry: string) => entry.startsWith("no-new-privileges")));
  assert(config.Tmpfs["/tmp"].includes("noexec"));
  const mounts: { Type: string; Destination: string; RW: boolean }[] =
    JSON.parse(docker("inspect", "--format", "{{json .Mounts}}", id));
  assert(mounts.every(m => m.Type === "volume" || (m.Type === "tmpfs" && m.Destination === "/tmp")));
  assert.deepEqual(mounts.filter(m => m.Type === "volume")
    .map(m => m.Destination + (m.RW ? ":rw" : ":ro")).sort(), volumes);
  console.log("PASS Docker isolation and limits:", service);
}

function runner(mode: string) {
  console.log(compose("exec", "-T", "runner", "node", "dist/isolation/runner.js", mode));
}

function counts(approved: number[]) {
  const state = JSON.parse(compose("exec", "-T", "backend", "cat", "/tmp/counts.json"));
  assert.deepEqual(state, { approved, unexpected: 0 });
  console.log("PASS backend counts", state);
}

function events(expected: string[]) {
  const data: { decision: string }[] =
    JSON.parse(compose("exec", "-T", "gateway", "cat", "/tmp/events.json"));
  assert.deepEqual(data.map(e => e.decision), expected);
  console.log("PASS Gateway decisions", expected);
}

const probeEvents = ["ALLOWED", "BLOCKED", "BLOCKED", "REDIRECT_BLOCKED"];

function main() {
  // Chỉ thao tác Docker Engine cục bộ.
  const endpoint = process.env.DOCKER_HOST || docker("context", "inspect", "--format",
    "{{.Endpoints.docker.Host}}");
  assert(/^(npipe|unix):\/\//.test(endpoint));
  compose("config", "--quiet");
  try {
    compose("up", "-d", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "50");
    verifyContainer("backend", ["/ipc/backend:rw"]);
    verifyContainer("gateway", ["/ipc/backend:ro", "/ipc/edge:rw"]);
    verifyContainer("runner", ["/ipc/edge:ro"]);
    runner("probe");
    counts([1, 1, 0, 0]);
    events(probeEvents);
    compose("stop", "gateway");
    runner("offline");
    counts([1, 1, 0, 0]);
    console.log("PASS network checks before scripts");
    if (process.argv.includes("--network-only")) return;
    compose("up", "-d", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "35", "gateway");
    verifyContainer("gateway", ["/ipc/backend:ro", "/ipc/edge:rw"]);
    runner("scripts");
    counts([2, 2, 1, 1]);
    events([...probeEvents, "ALLOWED", "ALLOWED", "BLOCKED"]);
    console.log("PASS trusted Postman fixture and backend verification");
  } finally {
    compose("down", "--volumes", "--timeout", "3");
  }
}

main();
