import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { DockerProject } from "../../src/isolation/docker-project.js";
import { backendSocket } from "../../src/isolation/contract.js";
import { evidenceFile } from "../../src/isolation/runtime-evidence.js";
import { createExecutionPlan } from "../../src/services/execution-plan.js";
import { runControlledMockV2, runNewmanMockV2 } from "../../src/services/runtime-session.js";
import type { ApprovedScope } from "../../src/types/target.types.js";
import { integratedExample, postmanItem } from "./integrated-input.js";
import { windowUtc } from "./runtime-gateway.js";

export type Change = "scope" | "grant" | "late" | "evidence" | "unavailable"
  | "targetRevision" | "scopeRevision" | "content" | "scopeExpiry" | "grantExpiry"
  | "substituteId" | "stopGateway" | "missingSocket" | "linkedSocket";
export async function execute(tools: DockerProject, paths: string[], change?: Change, client: "fixture" | "newman" = "fixture") {
  const f = integratedExample();
  const [first, ...rest] = [...new Set(paths)].map(path => ({ method: "GET" as const, path }));
  const scope: ApprovedScope = { ...f.scope, ...windowUtc(), routes: [first, ...rest] };
  f.replaceSnapshot({ targets: [f.target], scopes: [scope] });
  f.input.collection.item = paths.map(path => postmanItem("{{url}}" + path));
  const grant = { ...f.grant, validFrom: scope.validFrom, expiresAt: scope.expiresAt };
  // Ngân sách riêng của fixture Newman bao gồm cả Docker Exec, SDK và assertion.
  // Chốt trước khi lập plan. Không đổi hạn của client tổng hợp hay gia hạn khi chạy.
  const limits = client === "newman"
    ? { maxRequests: paths.length, requestTimeoutMs: 10_000, executionTimeoutMs: 25_000 }
    : { ...f.policy.limits, maxRequests: paths.length, requestTimeoutMs: first.path === "/api/slow" ? 1500 : 5000 };
  const policy = { ...f.policy, scope, executionId: randomUUID(), limits };
  let shift = 0;
  const context = {
    ...f.context, policy, readSubjectGrant: () => grant,
    now: () => Date.now(), monotonic: () => performance.now() + shift,
  };
  const data = await createExecutionPlan(f.input, context);
  assert(data.valid);
  let reads = 0;
  let grants = 0;
  // Tiến sát hạn Scope sau khi lập plan, không phải chờ hết thời gian thật.
  const expires = Date.parse(scope.expiresAt);
  let utc = expires - 4000;
  let injected = false;
  const run = client === "newman" ? runNewmanMockV2 : runControlledMockV2;
  const result = await run(tools, data.plan, {
    ...context,
    now: change === "scopeExpiry" ? () => utc : context.now,
    readSubjectGrant() {
      grants++;
      if (change === "grantExpiry" && grants === 3) return {
        ...grant, expiresAt: new Date(Date.now() - 1).toISOString(),
      };
      return change === "grant" && grants === 2 ? null : grant;
    },
    source: { async readCurrent(ref) {
      reads++;
      if (reads === 3 && change === "scope") {
        f.replaceSnapshot({ targets: [f.target], scopes: [{
          ...ref, status: "REVOKED", revokedAt: new Date().toISOString(),
        }] });
      }
      if (reads === 3) {
        if (change === "scopeExpiry") utc = expires;
        if (change === "targetRevision") {
          const target = { ...f.target, targetRevision: "3" };
          f.replaceSnapshot({ targets: [target], scopes: [{ ...scope, ...target }] });
        }
        if (change === "scopeRevision" || change === "content") {
          // Vẫn giữ cả hai route hợp lệ. Mọi thay đổi của bản duyệt đều phải bị phát hiện.
          const changed: ApprovedScope = change === "scopeRevision" ? { ...scope, scopeRevision: "8" }
            : { ...scope, routes: [...scope.routes, { method: "GET", path: "/api/extra" }] };
          f.replaceSnapshot({ targets: [f.target], scopes: [changed] });
        }
      }
      if (reads === 2 && change === "late") shift = limits.requestTimeoutMs + 1;
      if (reads === 2 && change === "unavailable") return { status: "UNAVAILABLE" as const };
      if (reads === 2 && (change === "missingSocket" || change === "linkedSocket")) {
        // Chỉ đổi tên socket thuộc volume tạm của Backend trong project thử.
        await tools.compose("exec", "-T", "backend", "node", "-e", `
          const fs = require("node:fs");
          const [file, kind] = process.argv.slice(1);
          if (!fs.lstatSync(file).isSocket()) process.exit(1);
          fs.renameSync(file, file + ".old");
          if (kind === "linkedSocket") fs.symlinkSync(file + ".old", file);
        `, backendSocket, change);
        injected = true;
      }
      if (reads === 3 && change === "substituteId") {
        await tools.compose("exec", "-T", "backend", "node", "-e", `
          const fs = require("node:fs");
          const p = process.argv[1];
          const data = JSON.parse(fs.readFileSync(p, "utf8"));
          if (data.entries.length !== 1 || !data.entries[0]) process.exit(1);
          const entry = data.entries[0];
          entry.evidenceId = (entry.evidenceId[0] === "0" ? "1" : "0") + entry.evidenceId.slice(1);
          fs.writeFileSync(p, JSON.stringify(data));
        `, evidenceFile);
        injected = true;
        return { status: "UNAVAILABLE" as const };
      }
      if (reads === 3 && change === "stopGateway") {
        await tools.compose("stop", "-t", "3", "gateway");
        injected = true;
      }
      if (reads === 3 && change === "evidence") {
        // Chỉ làm sai bản chụp trong tmpfs riêng của Backend thử nghiệm.
        await tools.compose("exec", "-T", "backend", "node", "-e",
          'require("node:fs").writeFileSync(process.argv[1], "{}")', evidenceFile);
        return { status: "UNAVAILABLE" as const };
      }
      return context.source.readCurrent(ref);
    } },
  });
  if (change && ["substituteId", "stopGateway", "missingSocket", "linkedSocket"].includes(change)) assert(injected);
  assert.equal(await runControlledMockV2(tools, data.plan, context), null);
  return { result, reads, grants };
}
