import { z } from "zod";
import { reportSchema, RunnerError } from "../engines/newman/newman.types.js";
import { dockerProject, isLabProject, tcpReceiver, verifyProject, type DockerProject } from "./docker-project.js";
import { limits, registration, routeFingerprint, type Batch, type Profile } from "./plan.js";

const workerResult = z.union([
  z.strictObject({ report: reportSchema }),
  z.strictObject({ code: z.enum([
    "ISOLATION_FAILED", "NEWMAN_EXECUTION_FAILED", "INCOMPLETE_NEWMAN_RESULTS",
    "EXECUTION_TIMEOUT", "SCRIPT_TIMEOUT",
  ]) }),
]);
const gatewayEvents = z.array(z.strictObject({
  requestIndex: z.number().int().nonnegative().nullable(),
  decision: z.enum(["ALLOWED", "BLOCKED", "REDIRECT_BLOCKED"]),
  backendStatusCode: z.number().int().min(100).max(599).nullable(),
}));

// Tách vòng đời để kiểm thử sự cố trong chính phiên Docker đang chạy.
export async function withProject<T>(
  tools: DockerProject,
  execute: () => Promise<T>,
): Promise<T> {
  try {
    await tools.verifyLocal();
    try {
      if (isLabProject(tools)) {
        // Khởi tạo volume theo chủ sở hữu UID 1000 trong image Engine trước khi gắn vào web.
        await tools.compose("up", "--no-start", "--no-deps", "--no-build", "--pull", "never", "gateway");
      }
      await tools.compose("up", "-d", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "45");
      await verifyProject(tools);
      return await execute();
    } finally {
      try {
        await tools.compose("down", "--volumes", "--timeout", "3");
        if (isLabProject(tools) || tcpReceiver(tools)) {
          const label = "label=com.docker.compose.project=" + tools.project;
          if (await tools.docker("ps", "-aq", "--filter", label) ||
              await tools.docker("volume", "ls", "-q", "--filter", label) ||
              await tools.docker("network", "ls", "-q", "--filter", label)) throw new Error();
        }
      } catch {
        throw new RunnerError("CLEANUP_FAILED");
      }
    }
  } catch (error) {
    if (error instanceof RunnerError) throw error;
    throw new RunnerError("ISOLATION_FAILED");
  }
}

export async function installPlan(tools: DockerProject, profile: Profile, requests: Batch) {
  const plan = registration.parse({
    profile,
    routes: requests.map(({ key, method, path }) => ({ key, method, path })),
  });
  try {
    if (await tools.exec("gateway", "install.js", JSON.stringify(plan)) !== "READY") {
      throw new RunnerError("GATEWAY_UNAVAILABLE");
    }
  } catch {
    throw new RunnerError("GATEWAY_UNAVAILABLE");
  }
}

export async function executePrepared(tools: DockerProject, requests: Batch) {
  const output = await tools.exec("runner", "worker.js", JSON.stringify(requests), limits.execution + 8000);
  const result = workerResult.parse(JSON.parse(output));
  if ("code" in result) throw new RunnerError(result.code);

  // Lấy quyết định từ chính Gateway. HTTP 403 cũng có thể do Backend trả về.
  let log: string;
  try {
    log = await tools.compose("exec", "-T", "gateway", "cat", "/tmp/events.json");
  } catch {
    throw new RunnerError("GATEWAY_UNAVAILABLE");
  }
  try {
    const events = gatewayEvents.parse(JSON.parse(log));
    const received = JSON.parse(await tools.compose("exec", "-T", "backend", "cat", "/tmp/counts.json"));
    const forwarded = events.filter(e => e.decision !== "BLOCKED").map(event => {
      const request = event.requestIndex === null ? undefined : requests[event.requestIndex];
      if (!request) throw new RunnerError("EVIDENCE_MISMATCH");
      return routeFingerprint(request.method, request.path);
    });
    if (JSON.stringify(received) !== JSON.stringify(forwarded)) throw new RunnerError("EVIDENCE_MISMATCH");
    return { report: result.report, events };
  } catch {
    throw new RunnerError("EVIDENCE_MISMATCH");
  }
}

export async function runInDocker(profile: Profile, requests: Batch) {
  const tools = dockerProject(profile);
  return withProject(tools, async () => {
    await installPlan(tools, profile, requests);
    return executePrepared(tools, requests);
  });
}
