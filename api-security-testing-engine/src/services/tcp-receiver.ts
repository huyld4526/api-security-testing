import assert from "node:assert/strict";
import { isDeepStrictEqual } from "node:util";
import { snapshot } from "./backend-evidence.js";
import { tcpReceiver, type DockerProject } from "../isolation/docker-project.js";
import type { BackendRecord } from "../isolation/runtime-evidence.js";
import type { TcpTarget } from "../isolation/tcp-policy.js";

export type EvidenceStatus = "MATCH" | "NO_REQUESTS" | "MISMATCH" | "UNAVAILABLE";

// Inspect only fixed Docker metadata. Never transfer Docker credentials or
// share the receiver filesystem with the Connector, Gateway or Runner.
export async function inspectTcpTarget(tools: DockerProject, target: TcpTarget) {
  const id = tcpReceiver(tools);
  assert(id && id === target.containerId);
  await tools.verifyLocal();
  const fields = ["Id", "HostConfig.NetworkMode", "State.Running", "State.StartedAt", "RestartCount",
    "HostConfig.Privileged", "HostConfig.PortBindings", "HostConfig.CapAdd", "HostConfig.ExtraHosts"];
  const data = await tools.docker("inspect", "--type", "container", "--format",
    fields.map(k => "{{json ." + k + "}}").join("\n"), id);
  const [actual, network, running, started, restarts, privileged, ports, caps, hosts] =
    data.split(/\r?\n/).map(s => JSON.parse(s));
  assert(actual === id && network === "none" && running && typeof started === "string" &&
    restarts === 0 && !privileged && !Object.keys(ports ?? {}).length && !caps?.length);
  const host = new URL(target.pin.baseUrl).hostname;
  assert(Array.isArray(hosts) && hosts.some((s: string) =>
    s === host + ":" + target.pin.address || s === host + "=" + target.pin.address));
  return started;
}

export async function provisionTcp(tools: DockerProject, target: TcpTarget, started: string) {
  assert(await inspectTcpTarget(tools, target) === started);
  const input = JSON.stringify(target.pin);
  for (const service of ["runner", "gateway"]) {
    assert(await tools.exec(service, "tcp-provision.js", input, 5000) === "ISOLATED");
  }
  // Only the Connector has the writable backend socket mount.
  assert(await tools.exec("backend", "tcp-provision.js", input, 5000) === "BOUND");
  const id = target.containerId;
  const before = target.evidence === "DOCKER_V1" ? await snapshot(tools, id).catch(() => null) : null;
  const valid = (s: NonNullable<typeof before>) => !s.data.overflow && s.data.entries.every(e => e !== null) &&
    isDeepStrictEqual(s.counts, s.data.entries.map(e => e?.fingerprint)) &&
    new Set(s.data.entries.map(e => e?.evidenceId)).size === s.data.entries.length;
  if (before && !valid(before)) throw new Error("RECEIVER_INVALID");
  return async (expected: readonly BackendRecord[]): Promise<EvidenceStatus> => {
    if (!before) return "UNAVAILABLE";
    try {
      const after = await snapshot(tools, id);
      if (await inspectTcpTarget(tools, target) !== started ||
          after.data.instanceId !== before.data.instanceId) return "UNAVAILABLE";
      if (!valid(after) || !isDeepStrictEqual(after.data.entries, [...before.data.entries, ...expected])) {
        return "MISMATCH";
      }
      return expected.length ? "MATCH" : "NO_REQUESTS";
    } catch { return "UNAVAILABLE"; }
  };
}
