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

export async function snapshot(tools: DockerProject, id: string) {
  const raw = await tools.docker("exec", id, "cat", evidenceFile);
  const data = backendSnapshot.parse(JSON.parse(raw));
  if (JSON.stringify(data) !== raw) throw new Error("BACKEND_DATA");
  const counts = await tools.docker("exec", id, "cat", "/tmp/counts.json");
  const fingerprints: unknown = JSON.parse(counts);
  if (JSON.stringify(fingerprints) !== counts) throw new Error("BACKEND_COUNTS");
  return { data, counts: fingerprints };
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

    // Một observer chỉ thuộc một lần khởi động. Sau khi đã thấy biên nhận,
    // cả dấu vết lẫn ID ở các vị trí cũ phải còn nguyên trong lần đọc sau.
    let seen: readonly BackendRecord[] = [];
    return async (expected: readonly BackendRecord[]): Promise<Observation> => {
      try {
        const { data, counts } = await snapshot(tools, before.id);
        if (data.instanceId !== instanceId || !isDeepStrictEqual(before, await identity(tools))) {
          return "UNAVAILABLE";
        }
        const entries = data.entries;
        if (data.overflow || !entries.every(entry => entry !== null)) return "MISMATCH";
        if (!isDeepStrictEqual(counts, entries.map(entry => entry.fingerprint))) return "UNAVAILABLE";
        if (new Set(entries.map(entry => entry.evidenceId)).size !== entries.length ||
            entries.length < seen.length || !isDeepStrictEqual(entries.slice(0, seen.length), seen)) {
          return "MISMATCH";
        }
        seen = entries;
        if (!isDeepStrictEqual(entries, expected)) return "MISMATCH";
        return entries.length ? "MATCH" : "NO_REQUESTS";
      } catch {
        return "UNAVAILABLE";
      }
    };
  } catch {
    return null;
  }
}
