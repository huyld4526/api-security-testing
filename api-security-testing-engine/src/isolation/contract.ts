import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { validateCollection } from "../engines/newman/collection.validator.js";

// Origin logic của mock. Dịch vụ thật chỉ hiện diện trong namespace của Backend.
export const origin = "http://127.0.0.1:30080";
export const edgeSocket = "/ipc/edge/gateway.sock";
export const backendSocket = "/ipc/backend/mock.sock";
export const manifest = "/ipc/edge/plan.json";
// Chỉ tồn tại trong tmpfs riêng của Gateway, không chứa khóa hay kế hoạch.
export const runtimeTicket = "/tmp/runtime-gateway.ticket";
export const scope = {
  allowedOrigins: [origin],
  allowedMethods: ["GET"],
  allowedPaths: ["/api"],
};

export const paths = ["/api/probe", "/api/redirect", "/api/main", "/api/script"];

export function approvedPlan() {
  const result = validateCollection({
    info: { name: "Docker mock" },
    item: paths.map(path => ({
      name: "Mock",
      request: { method: "GET", url: "{{url}}" + path },
    })),
  }, { values: [{ key: "url", value: origin }] }, scope);
  assert(result.allowed && result.totalRequests === paths.length);
  return result.results.map(({ method, url }) => ({ method, path: new URL(url).pathname }));
}

export function checkSandbox() {
  assert.equal(process.platform, "linux");
  assert.equal(process.getuid?.(), 1000);
  assert.deepEqual(Object.keys(networkInterfaces()), ["lo"]);
  const status = readFileSync("/proc/self/status", "utf8");
  assert.match(status, /^CapEff:\s+0+$/m);
  assert.match(status, /^NoNewPrivs:\s+1$/m);
  const mounts = readFileSync("/proc/self/mountinfo", "utf8").split("\n");
  assert(mounts.some(line => line.split(" ")[4] === "/" && line.split(" ")[5].startsWith("ro,")));
  assert(!Object.entries(process.env).some(([key, value]) =>
    /^(http|https|all)_proxy$/i.test(key) && value));
}

export function deadline() {
  // Giới hạn cả khi callback không bao giờ hoàn tất.
  return setTimeout(() => process.exit(1), 180_000).unref();
}
