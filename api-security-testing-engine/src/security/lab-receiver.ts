import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { isLabProject, verifyContainer, type DockerProject } from "../isolation/docker-project.js";
import { localLab } from "../isolation/lab-profile.js";
import { receiverImage } from "./local-approval.js";

// Ghim cả override khởi động và healthcheck, tránh chấp nhận một listener
// khác dùng cùng image, tự tạo status hoặc tạo lưu lượng kiểm tra nền.
function verifyWeb(entry: unknown, health: unknown) {
  assert.equal(createHash("sha256").update(JSON.stringify(entry)).digest("hex"),
    "7af6fdca2825a540b578bbaafaf532712131e4af536b53d0a8b540ec81254913");
  assert.deepEqual(health, ["CMD-SHELL", "test -S /ipc/backend/lab.sock && test -f /tmp/receiver.log"]);
}

export async function verifyLabConfig(tools: DockerProject) {
  assert(isLabProject(tools));
  await tools.verifyLocal();
  const { services, volumes } = JSON.parse(await tools.compose("config", "--format", "json"));
  assert.deepEqual(Object.keys(services).sort(), ["backend", "gateway", "runner"]);
  assert.deepEqual(volumes, {
    "backend-ipc": { name: tools.project + "_backend-ipc" },
    "edge-ipc": { name: tools.project + "_edge-ipc" },
  });
  const mounts = {
    backend: ["backend-ipc:/ipc/backend:rw"],
    gateway: ["backend-ipc:/ipc/backend:ro", "edge-ipc:/ipc/edge:rw"],
    runner: ["edge-ipc:/ipc/edge:ro"],
  };
  for (const [name, expected] of Object.entries(mounts)) {
    const s = services[name];
    assert(s.image === (name === "backend" ? receiverImage : "vnpt-engine-stage5:local") &&
      s.network_mode === "none" && s.user === "1000:1000" && s.read_only === true &&
      !s.privileged && !s.ports && !s.devices && !s.cap_add && !s.volumes_from &&
      s.security_opt.includes("no-new-privileges:true") && s.cap_drop.includes("ALL"));
    const actual = s.volumes.map((m: Record<string, unknown>) => {
      assert.equal(m.type, "volume");
      return String(m.source) + ":" + m.target + (m.read_only ? ":ro" : ":rw");
    });
    assert.deepEqual(actual.sort(), expected);
  }
  assert.deepEqual(services.gateway.command, ["node", "dist/isolation/gateway.js", "runtime-lab"]);
  assert.deepEqual(services.backend.command, []);
  verifyWeb(services.backend.entrypoint.map((s: string) => s.replaceAll("$$", "$")), services.backend.healthcheck.test);
  for (const image of [receiverImage, services.gateway.image]) {
    assert(/^sha256:[a-f0-9]{64}$/.test(await tools.docker("image", "inspect", "--format", "{{.Id}}", image)));
  }
}

// Chỉ docker exec theo ID, không đọc debug log hoặc ghi log vào volume IPC.
const snapshot = String.raw`
set -eu
test -S /ipc/backend/lab.sock
test -f /tmp/receiver.log && test ! -L /tmp/receiver.log
test "$(cat /tmp/web.pid)" -gt 0
kill -0 "$(cat /tmp/web.pid)"
stat -c '%d:%i:%Z' /ipc/backend/lab.sock
stat -c '%d:%i' /tmp/receiver.log
stat -c %s /tmp/receiver.log
test "$(stat -c %s /tmp/receiver.log)" -le 128
cat /tmp/receiver.log
`;

export type LabReading = {
  id: string; started: string; socket: string; log: string; size: number; line: string;
};

// Không suy ra NO_REQUESTS từ log trống, lỗi, bị thay thế hoặc việc thiếu status.
export function matchesLabReceipt(before: LabReading, after: LabReading, from: number, until: number) {
  const { size, line, ...identity } = after;
  const entry = /^([0-9]{10}\.[0-9]{3}) [1-9][0-9]* 1 200 1$/.exec(line);
  if (!entry || entry[0] !== line || size !== Buffer.byteLength(line) + 1 || size > 128 ||
      !Number.isSafeInteger(from) || !Number.isSafeInteger(until) || from > until ||
      !isDeepStrictEqual(before, { ...identity, size: 0, line: "" })) return false;
  const at = Number(entry[1].replace(".", ""));
  return at >= from && at <= until;
}

async function read(tools: DockerProject, image: string): Promise<LabReading> {
  await verifyContainer(tools, "backend", ["/ipc/backend:rw"]);
  const id = await tools.compose("ps", "-q", "backend");
  assert(/^[a-f0-9]{64}$/.test(id));
  const fields = ["Image", "Config.Image", "Config.User", "Config.Labels", "State.StartedAt",
    "State.Health.Status", "RestartCount", "State.Running", "HostConfig.RestartPolicy.Name",
    "Config.Entrypoint", "Config.Healthcheck.Test"];
  const row = await tools.docker("inspect", "--format", fields.map(f => "{{json ." + f + "}}").join("\n"), id);
  const [built, tag, user, labels, started, health, count, running, restart, entrypoint, test] =
    row.split(/\r?\n/).map(field => JSON.parse(field));
  verifyWeb(entrypoint, test);
  assert(built === image && tag === receiverImage && user === "1000:1000" &&
    health === "healthy" && running === true && count === 0 && restart === "no" &&
    Number.isFinite(Date.parse(started)) && labels["com.docker.compose.project"] === tools.project &&
    labels["com.docker.compose.service"] === "backend");
  const lines = (await tools.docker("exec", id, "/bin/sh", "-ec", snapshot)).split(/\r?\n/);
  const [socket, log, bytes, line = ""] = lines;
  assert((lines.length === 3 || lines.length === 4) && /^\d+:\d+:\d+$/.test(socket) &&
    /^\d+:\d+$/.test(log) && /^\d+$/.test(bytes));
  return { id, started, socket, log, size: Number(bytes), line };
}

export async function openLabReceiver(tools: DockerProject) {
  const image = await tools.docker("image", "inspect", "--format", "{{.Id}}", receiverImage);
  assert(/^sha256:[a-f0-9]{64}$/.test(image));
  const before = await read(tools, image);
  const gateway = await tools.compose("ps", "-q", "gateway");
  const runner = await tools.compose("ps", "-q", "runner");
  assert(/^[0-9a-f]{64}$/.test(gateway) && /^[0-9a-f]{64}$/.test(runner));
  const ids = async (volume: string) => (await tools.docker("ps", "-aq", "--no-trunc",
    "--filter", "volume=" + tools.project + "_" + volume)).split(/\r?\n/).sort();
  assert.deepEqual(await ids("backend-ipc"), [gateway, before.id].sort());
  assert.deepEqual(await ids("edge-ipc"), [gateway, runner].sort());
  assert(before.size === 0 && before.line === "");
  assert.equal(await tools.docker("exec", gateway, "stat", "-c", "%d:%i:%Z",
    localLab.transport.socketPath), before.socket);
  const from = Date.now();
  return async () => {
    // Đóng bên gửi duy nhất trước khi chốt cửa sổ quan sát tại web.
    await tools.compose("stop", "-t", "3", "gateway");
    assert.equal(await tools.docker("inspect", "--format", "{{.State.Running}}", gateway), "false");
    assert.deepEqual(await ids("backend-ipc"), [gateway, before.id].sort());
    const after = await read(tools, image);
    return matchesLabReceipt(before, after, from, Date.now());
  };
}
