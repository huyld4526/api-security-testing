import { isDeepStrictEqual } from "node:util";
import { verifyContainer, type DockerProject } from "../isolation/docker-project.js";
import { backendSnapshot, evidenceFile, type BackendRecord } from "../isolation/runtime-evidence.js";

type Observation = "NO_REQUESTS" | "MATCH" | "MISMATCH" | "UNAVAILABLE";

// Đọc từ chính Backend của project. Không suy ra số lần gọi từ HTTP,
// quyết định Gateway, trạng thái kênh hoặc giá trị mặc định khi đọc lỗi.
async function identity(tools: DockerProject) {
  const id = await tools.compose("ps", "-q", "backend");
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error("BACKEND_ID");
  const fields = ["State.StartedAt", "RestartCount", "State.Running", "Config.Cmd", "Config.Labels"];
  const row = await tools.docker("inspect", "--format", fields.map(f => "{{json ." + f + "}}").join("\n"), id);
  const [started, restarts, running, cmd, labels] = row.split(/\r?\n/).map(s => JSON.parse(s));
  if (running !== true || !Number.isFinite(Date.parse(started)) || restarts !== 0 ||
      !isDeepStrictEqual(cmd, ["node", "dist/isolation/backend.js", "runtime-mock"]) ||
      labels["com.docker.compose.project"] !== tools.project ||
      labels["com.docker.compose.service"] !== "backend") throw new Error("BACKEND_ID");
  return { id, started };
}

async function snapshot(tools: DockerProject, id: string) {
  const raw = await tools.docker("exec", id, "cat", evidenceFile);
  const data = backendSnapshot.parse(JSON.parse(raw));
  if (JSON.stringify(data) !== raw) throw new Error("BACKEND_DATA");
  const counts = await tools.docker("exec", id, "cat", "/tmp/counts.json");
  return { data, counts: JSON.parse(counts) as unknown };
}

// Cố định danh tính và kiểm tra bản ghi rỗng trước khi mở Runtime.
export async function openBackendEvidence(tools: DockerProject) {
  try {
    await tools.verifyLocal();
    await verifyContainer(tools, "backend", ["/ipc/backend:rw"]);
    const before = await identity(tools);
    const initial = await snapshot(tools, before.id);
    const { instanceId, entries, overflow } = initial.data;
    if (overflow || entries.length || !isDeepStrictEqual(initial.counts, [])) return null;

    return async (expected: readonly BackendRecord[]): Promise<Observation> => {
      try {
        const { data, counts } = await snapshot(tools, before.id);
        if (data.instanceId !== instanceId || !isDeepStrictEqual(before, await identity(tools))) {
          return "UNAVAILABLE";
        }
        if (data.overflow || data.entries.some(entry => !entry)) return "MISMATCH";
        if (!isDeepStrictEqual(counts, data.entries.map(entry => entry?.fingerprint))) return "UNAVAILABLE";
        if (new Set(data.entries.map(entry => entry?.evidenceId)).size !== data.entries.length ||
            !isDeepStrictEqual(data.entries, expected)) return "MISMATCH";
        return data.entries.length ? "MATCH" : "NO_REQUESTS";
      } catch {
        return "UNAVAILABLE";
      }
    };
  } catch {
    return null;
  }
}
