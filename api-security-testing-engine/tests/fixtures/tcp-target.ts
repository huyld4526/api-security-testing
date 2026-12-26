import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { setTimeout as pause } from "node:timers/promises";
import { dockerProject } from "../../src/isolation/docker-project.js";
import { scenarioDigest } from "../../src/engines/newman/postman-scenario.js";
import type { TcpApproval } from "../../src/security/tcp-approval.js";
import type { PostmanCollection } from "../../src/engines/newman/collection.types.js";
import { scenarioFixture } from "./postman-scenario.js";

export function certificate(host = "backend.test") {
  const git = "C:\\Program Files\\Git\\usr\\bin\\openssl.exe";
  const cli = process.platform === "win32" && existsSync(git) ? git : "openssl";
  const child = spawnSync(cli, ["req", "-x509", "-nodes", "-newkey", "rsa:2048", "-days", "1",
    "-subj", "/CN=" + host, "-addext", "subjectAltName=DNS:" + host, "-keyout", "-", "-out", "-"],
    { encoding: "utf8", windowsHide: true, timeout: 12000 });
  if (child.status !== 0) throw new Error("OPENSSL_REQUIRED");
  const key = child.stdout.match(/-----BEGIN PRIVATE KEY-----[\s\S]+?-----END PRIVATE KEY-----/)?.[0];
  const cert = child.stdout.match(/-----BEGIN CERTIFICATE-----[\s\S]+?-----END CERTIFICATE-----/)?.[0];
  if (!key || !cert) throw new Error("CERTIFICATE_FAILED");
  return { key, cert };
}

// A fixed operator-owned collection and authority. Nothing from an HTTP
// caller is used to build this fixture or choose the Docker instance.
export function tcpExample(tls: boolean, firstPath = "/api/first") {
  const f = scenarioFixture(firstPath);
  const port = tls ? 18443 : 18080;
  const target = { projectId: "demo-project", targetId: tls ? "demo-https" : "demo-http",
    targetRevision: "1", baseUrl: (tls ? "https" : "http") + "://backend.test:" + port };
  const ref = { scopeId: "demo-scope", scopeRevision: "1" };
  const full = { ...ref, projectId: target.projectId, targetId: target.targetId, targetRevision: "1" };
  const { collection, environment } = f.input;
  const body = { ...target, scopeReference: ref, collection, environment };
  const validFrom = new Date(Date.now() - 60000).toISOString();
  const expiresAt = new Date(Date.now() + 3600000).toISOString();
  const approval: TcpApproval = {
    target, scope: { ...target, ...ref, validFrom, expiresAt, status: "APPROVED",
      routes: structuredClone(f.scope.routes) as TcpApproval["scope"]["routes"] },
    grant: { ...full, subjectId: "portal-demo", validFrom, expiresAt,
      limits: { maxRequests: 5, requestTimeoutMs: 10000, executionTimeoutMs: 90000 } },
    inputDigest: scenarioDigest({ collection, environment, scopeReference: full }),
    steps: f.access.routes.map(r => ({ ...r })), token: f.access.token,
    network: { containerId: "0".repeat(64), evidence: "DOCKER_V1",
      pin: { baseUrl: target.baseUrl, address: "127.0.0.1", port } },
  };
  return { approval, body };
}

export type TcpFixture = ReturnType<typeof tcpExample> & {
  counts(): Promise<number>;
  releaseFirst(): Promise<void>;
};

export function catalogExample(tls: boolean) {
  const f = tcpExample(tls);
  f.body.collection = JSON.parse(readFileSync("tests/collections/catalog.postman_collection.json", "utf8")) as PostmanCollection;
  f.body.environment = { name: "Catalog fixture", values: [{ key: "version", value: 1, enabled: true }] };
  const a = f.approval;
  a.bindings = { bearerVariable: "catalogCredential", mailPath: "/notifications" };
  a.grant.limits.maxRequests = 4;
  a.steps = [
    { method: "GET", path: "/catalog/first", query: "", bearer: false },
    { method: "PUT", path: "/catalog/42", query: "?version=1", bearer: true },
    { method: "GET", path: "/notifications/status/42", query: "", bearer: true },
    { method: "DELETE", path: "/catalog/42", query: "", bearer: true },
  ];
  // Fixed fixture approval, independent of both the file and the REST caller.
  a.scope = { ...a.scope, routes: a.steps.map(({ method, path }) => ({ method, path })) as TcpApproval["scope"]["routes"] };
  a.inputDigest = tls ? "6d5b67f28ca602e478031e553e5d22dc3c0165f3be31dbcefa92c8b7b72fb012"
    : "dec9e273484ae098f735af1394d0a1dac062ac192f467719b1d8ac6927f31987";
  return f;
}

export async function withTcpReceiver<T>(tls: boolean, run: (fixture: TcpFixture) => Promise<T>,
  options: { firstPath?: string; certificateName?: string; address?: string; mixedDns?: boolean; ingress?: boolean } = {}): Promise<T> {
  const tools = dockerProject("mock");
  await tools.verifyLocal();
  const { approval, body } = options.ingress ? catalogExample(tls) : tcpExample(tls, options.firstPath);
  const credentials = tls ? certificate(options.certificateName) : undefined;
  if (credentials) approval.network.pin.ca = credentials.cert;
  const name = "vnpt-g12-" + randomUUID();
  const common = ["run", "--pull", "never", "-d",
    "--network", "none", "--add-host", "backend.test:" + (options.address ?? "127.0.0.1"),
    ...(options.mixedDns ? ["--add-host", "backend.test:127.0.0.2"] : []),
    "--read-only", "--init", "--cap-drop", "ALL", "--security-opt", "no-new-privileges:true",
    "--user", "1000:1000", "--memory", "256m", "--cpus", "0.5", "--pids-limit", "64",
    "--tmpfs", "/tmp:rw,noexec,nosuid,nodev,size=16m,mode=1777"];
  const volume = name + "-socket";
  const mount = "type=volume,source=" + volume + ",destination=/ipc/target";
  const image = "vnpt-engine-stage5:local";
  async function ready(container: string) {
    for (let i = 0; ; i++) {
      try { if (await tools.docker("exec", container, "cat", "/tmp/ready") === "READY") return; }
      catch { /* wait for the private listener, without an HTTP probe */ }
      if (i >= 15) throw new Error("RECEIVER_START");
      await pause(100);
    }
  }
  async function remove(containerName: string) {
    const id = await tools.docker("ps", "-aq", "--no-trunc", "--filter", "name=^/" + containerName + "$",
      "--filter", "label=vnpt.fixture=" + name);
    if (!id) return;
    assert(/^[a-f0-9]{64}$/.test(id) && await tools.docker("inspect", "--format", "{{.Name}}", id) === "/" + containerName);
    await tools.docker("rm", "-f", "-v", id);
    assert(!(await tools.docker("ps", "-aq", "--filter", "id=" + id)));
  }
  common.push("--label", "vnpt.fixture=" + name);
  if (options.ingress) {
    assert.equal(await tools.docker("volume", "create", "--label", "vnpt.fixture=" + name, volume), volume);
    assert.equal(await tools.docker("volume", "inspect", "--format", "{{json .Labels}}", volume),
      JSON.stringify({ "vnpt.fixture": name }));
  }
  try {
    const id = await tools.docker(...common, "--name", name, ...(options.ingress ? ["--mount", mount] : []),
      image, "node", "dist/isolation/demo-receiver.js", ...(options.ingress ? ["socket"] : []));
    assert(/^[a-f0-9]{64}$/.test(id));
    const child = spawnSync("docker", ["exec", "-i", id, "node", "dist/isolation/demo-receiver.js", "init"], {
      input: JSON.stringify({ tls: credentials, token: approval.token }),
      windowsHide: true, timeout: 12000, stdio: ["pipe", "ignore", "ignore"],
    });
    if (child.status !== 0) throw new Error("RECEIVER_CONFIG");
    await ready(id);
    approval.network.containerId = id;
    if (options.ingress) {
      const ingress = await tools.docker(...common, "--name", name + "-in", "--mount", mount + ",readonly",
        "--entrypoint", "node", image, "dist/isolation/target-ingress.js", String(approval.network.pin.port));
      assert(/^[a-f0-9]{64}$/.test(ingress));
      await ready(ingress);
      approval.network.containerId = ingress;
      approval.network.ingress = { receiverId: id, volume };
    }
    const counts = async () => JSON.parse(await tools.docker("exec", id, "cat", "/tmp/counts.json")).length;
    const releaseFirst = async () => {
      assert.equal(options.firstPath, "/api/hold");
      await tools.docker("exec", id, "touch", "/tmp/release-first");
    };
    return await run({ approval, body, counts, releaseFirst });
  } finally {
    try { if (options.ingress) await remove(name + "-in"); }
    finally {
      try { await remove(name); }
      finally { if (options.ingress) await tools.docker("volume", "rm", volume); }
    }
  }
}
