import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { ZapError, passivePlan, readReport } from "./passive.js";

export const stable = "ghcr.io/zaproxy/zaproxy:stable";
const pinned = "ghcr.io/zaproxy/zaproxy@sha256:d0fa70b1d435b883ed66ab97f8b50a5406dc75e9fbaeef80a8884293c8f9437c";
const idPattern = /^[a-f0-9]{64}$/;
const limits = [
  "--pull=never", "--user", "zap", "--cap-drop", "ALL", "--security-opt", "no-new-privileges",
  "--cpus=2", "--memory=1536m", "--pids-limit=256", "--read-only", "--log-driver=none",
  "--tmpfs", "/tmp:rw,nosuid,nodev,size=128m",
  "--tmpfs", "/home/zap:rw,nosuid,nodev,size=192m,uid=1000,gid=1000",
];

// Only emit the report after verifying AF processed traffic in this fresh container.
// No request fields are interpolated into this script.
const runPlan = String.raw`set -eu
[ "$(ls /sys/class/net)" = lo ] || exit 40
cat > /tmp/plan.yaml
rc=0
timeout -k 5 120 zap.sh -silent -cmd -port 8091 -autorun /tmp/plan.yaml > /tmp/jobs.log 2>&1 || rc=$?
if [ "$rc" -ne 0 ]; then
  if [ "$rc" -eq 124 ] || [ "$rc" -eq 137 ]; then exit 41; fi
  if grep -q 'Error sending message .*in job requestor' /tmp/jobs.log; then exit 42; fi
  if grep -q '^Job requestor started' /tmp/jobs.log && ! grep -q '^Job passiveScan-wait started' /tmp/jobs.log; then exit 43; fi
  if grep -q '^Job report started' /tmp/jobs.log; then exit 44; fi
  exit 45
fi
grep -q '^Job requestor finished' /tmp/jobs.log &&
grep -q '^Job passiveScan-wait test of type stats passed: one-response ' /tmp/jobs.log &&
grep -q '^Job passiveScan-wait test of type stats passed: queued ' /tmp/jobs.log &&
grep -q '^Job passiveScan-wait finished' /tmp/jobs.log &&
grep -q '^Job report finished' /tmp/jobs.log &&
grep -q '^Automation plan succeeded!' /tmp/jobs.log || exit 45
test -s /tmp/result.json && test "$(wc -c < /tmp/result.json)" -le 2097152 || exit 44
cat /tmp/result.json`;

type Options = { input?: string; signal?: AbortSignal; timeout?: number };
export type Docker = (args: string[], options?: Options) => Promise<string>;

export const docker: Docker = (args, { input, signal, timeout = 10_000 } = {}) =>
  new Promise((resolve, reject) => {
    const child = execFile("docker", args, {
      timeout, signal, killSignal: "SIGKILL", windowsHide: true, maxBuffer: 2 * 1024 * 1024,
    }, (err, stdout) => {
      if (!err) return resolve(stdout.trim());
      // Never propagate CLI diagnostics, request content or raw logs.
      if (err.killed || signal?.aborted) return reject(new ZapError("SCAN_TIMEOUT"));
      const failures = {
        40: "TARGET_NOT_ALLOWED", 41: "SCAN_TIMEOUT", 42: "TARGET_UNREACHABLE",
        43: "TARGET_RESPONSE_INVALID", 44: "REPORT_INVALID", 45: "SCAN_FAILED",
      } as const;
      const code = args[0] === "start" ? failures[err.code as keyof typeof failures] : undefined;
      reject(new ZapError(code ?? "CONTAINER_FAILED"));
    });
    child.stdin?.on("error", () => child.kill());
    child.stdin?.end(input);
  });

function failAs(error: unknown, code: ZapError["code"]): never {
  if (error instanceof ZapError && error.code === "SCAN_TIMEOUT") throw error;
  throw new ZapError(code);
}

export async function checkLocal(cli: Docker, signal?: AbortSignal) {
  try {
    const local = /^(unix|npipe):\/\//;
    const endpoint = await cli(["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], { signal });
    if (!local.test(endpoint) || (process.env.DOCKER_HOST && !local.test(process.env.DOCKER_HOST)) ||
        await cli(["version", "--format", "{{.Server.Os}}"], { signal }) !== "linux") throw new Error();
  } catch (error) { failAs(error, "DOCKER_UNAVAILABLE"); }
}

async function checkImage(cli: Docker, signal: AbortSignal) {
  const result = await cli(["image", "inspect", stable, "--format", "{{json .RepoDigests}}"], { signal })
    .catch(error => failAs(error, "IMAGE_NOT_FOUND"));
  const digests: unknown = JSON.parse(result);
  if (!Array.isArray(digests) || !digests.includes(pinned)) throw new ZapError("IMAGE_MISMATCH");
}

export type Lab = { containerId: string; url: string };

async function checkLab(cli: Docker, id: string, url: URL, signal: AbortSignal) {
  if (!idPattern.test(id)) throw new ZapError("LAB_NOT_CONFIGURED");
  const format = "{{.State.Running}} {{.HostConfig.NetworkMode}} {{len .NetworkSettings.Networks}} {{json .HostConfig.ExtraHosts}}";
  const state = await cli(["container", "inspect", id, "--format", format], { signal })
    .catch(error => failAs(error, "TARGET_UNREACHABLE"));
  if (state.startsWith("false ")) throw new ZapError("TARGET_UNREACHABLE");
  if (state !== "true none 1 " + JSON.stringify([url.hostname + ":127.0.0.1"])) {
    throw new ZapError("TARGET_NOT_ALLOWED");
  }
}

async function temporaryContainer(cli: Docker, args: string[], signal: AbortSignal, input?: string) {
  const label = "n52.zap.job=" + randomUUID();
  const list = ["ps", "-aq", "--no-trunc", "--filter", "label=" + label];
  let id = "";
  try {
    const created = await cli(["create", "-i", "--label", label, ...limits, ...args], { signal });
    if (!idPattern.test(created)) throw new ZapError("CONTAINER_FAILED");
    id = created;
    return await cli(["start", "-ai", id], { input, signal, timeout: 135_000 });
  } finally {
    // Docker may have created the container before the CLI was interrupted.
    // Cleanup has a separate budget even after the client disconnects.
    try {
      const owned = id || await cli(list);
      if (owned) {
        if (!idPattern.test(owned)) throw new Error();
        await cli(["rm", "-f", "-v", owned]);
      }
      if (await cli(list)) throw new Error();
    } catch { throw new ZapError("CLEANUP_FAILED"); }
  }
}

export async function version(cli: Docker, signal: AbortSignal) {
  await checkLocal(cli, signal);
  await checkImage(cli, signal);
  const output = await temporaryContainer(cli, [
    "--network", "none", "--hostname", "localhost", pinned, "zap.sh", "-version",
  ], signal);
  const value = output.match(/^\d+\.\d+\.\d+$/m)?.[0];
  if (!value) throw new ZapError("CONTAINER_FAILED");
  return value;
}

export async function scan(cli: Docker, id: string, targetUrl: string, url: URL, signal: AbortSignal) {
  await checkLocal(cli, signal);
  await checkImage(cli, signal);
  await checkLab(cli, id, url, signal);
  const raw = await temporaryContainer(cli, [
    "--network", "container:" + id, pinned, "sh", "-c", runPlan,
  ], signal, passivePlan(url));
  return readReport(raw, targetUrl);
}
