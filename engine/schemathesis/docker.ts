import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { toolVersion } from "../report-adapters/schemathesis.js";
import { probe } from "./probe.js";

export const stable = "ghcr.io/schemathesis/schemathesis:stable";
export const pinned = "ghcr.io/schemathesis/schemathesis@sha256:99257264f68626e01d55a07478fc8a58f4f6a4a09d1899c1ddc5a98fb3239ba4";
export const errors = {
  DOCKER_UNAVAILABLE: 503, IMAGE_NOT_FOUND: 503, IMAGE_MISMATCH: 503,
  TOOL_ERROR: 502, INVALID_EVIDENCE: 502, TIMEOUT: 504, CLEANUP_FAILED: 503,
} as const;
export class RunError extends Error {
  constructor(readonly code: keyof typeof errors) { super(code); }
}

type Options = { signal?: AbortSignal; input?: string; timeout?: number };
export type Docker = (args: string[], options?: Options) => Promise<string>;

export const docker: Docker = (args, { input, signal, timeout = 10_000 } = {}) =>
  new Promise((resolve, reject) => {
    const child = execFile("docker", args, {
      timeout, signal, windowsHide: true, killSignal: "SIGKILL", maxBuffer: 16_384,
    }, (error, stdout) => {
      if (!error) return resolve(stdout.trim());
      // Do not expose process diagnostics or treat arbitrary non-zero exits as test failures.
      if (signal?.aborted || error.killed || (args[0] === "start" && error.code === 142)) {
        return reject(new RunError("TIMEOUT"));
      }
      reject(new RunError("TOOL_ERROR"));
    });
    child.stdin?.on("error", () => child.kill());
    child.stdin?.end(input);
  });

async function checkImage(cli: Docker, signal: AbortSignal) {
  const local = /^(unix|npipe):\/\//;
  try {
    const endpoint = await cli(["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], { signal });
    if (!local.test(endpoint) || (process.env.DOCKER_HOST && !local.test(process.env.DOCKER_HOST)) ||
        await cli(["version", "--format", "{{.Server.Os}}"], { signal }) !== "linux") {
      throw new RunError("DOCKER_UNAVAILABLE");
    }
  } catch (err) {
    if (err instanceof RunError && err.code === "TIMEOUT") throw err;
    throw new RunError("DOCKER_UNAVAILABLE");
  }
  const refs = await cli(["image", "ls", "--filter", "reference=" + stable, "--digests",
    "--format", "{{.Repository}}@{{.Digest}}"], { signal });
  if (!refs) throw new RunError("IMAGE_NOT_FOUND");
  if (!refs.split(/\r?\n/).includes(pinned)) throw new RunError("IMAGE_MISMATCH");
}

const idPattern = /^[0-9a-f]{64}$/;
const limits = [
  "--pull=never", "--network", "none", "--read-only", "--user", "schemathesis",
  "--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--log-driver", "none",
  "--tmpfs", "/tmp:rw,nosuid,nodev,size=32m", "--env", "HOME=/tmp",
  "--pids-limit", "64", "--cpus", "1", "--memory", "512m",
];

export async function runContainer(cli: Docker, signal: AbortSignal, target?: "fixture-valid" | "fixture-invalid") {
  await checkImage(cli, signal);
  const runId = randomUUID();
  const label = "n52.schemathesis.job=" + runId;
  const list = ["ps", "-aq", "--no-trunc", "--filter", "label=" + label];
  const command = target
    ? ["--entrypoint", "python", pinned, "-I", "-B", "-", target, runId]
    : [pinned, "--version"];
  let id = "";
  const started_at = new Date().toISOString();
  let output: string;
  try {
    // Finish creation before start so cancellation cannot lose the container ID.
    if (signal.aborted) throw new RunError("TIMEOUT");
    const created = await cli(["create", "-i", "--label", label, ...limits, ...command]);
    if (!idPattern.test(created)) throw new RunError("TOOL_ERROR");
    id = created;
    if (signal.aborted) throw new RunError("TIMEOUT");
    output = await cli(["start", "-ai", id], { signal, input: target ? probe : undefined, timeout: 35_000 });
  } finally {
    // Cleanup has its own deadline. Never select resources belonging to another job.
    try {
      const owned = id || await cli(list);
      if (owned) {
        if (!idPattern.test(owned)) throw new Error();
        await cli(["rm", "-fv", owned]);
      }
      if (await cli(list)) throw new Error();
    } catch { throw new RunError("CLEANUP_FAILED"); }
  }

  if (signal.aborted) throw new RunError("TIMEOUT");
  if (!target) {
    if (output !== "schemathesis, version " + toolVersion) throw new RunError("IMAGE_MISMATCH");
    return { kind: "health" as const, version: toolVersion };
  }
  let receipt: unknown;
  try { receipt = JSON.parse(output); }
  catch { throw new RunError("INVALID_EVIDENCE"); }
  return { kind: "run" as const, receipt, runId, started_at, finished_at: new Date().toISOString() };
}
