import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { pack, textFrame } from "../../src/isolation/control-channel.js";
import { dockerProject, type DockerProject } from "../../src/isolation/docker-project.js";
import { withProject } from "../../src/isolation/execution.js";
import { routeFingerprint } from "../../src/isolation/plan.js";
import { createRuntimeCodecV2, type RuntimeResultV2 } from "../../src/isolation/runtime-contract.js";
import { evidenceFile } from "../../src/isolation/runtime-evidence.js";
import { canonicalJson } from "../../src/isolation/runtime-policy.js";
import { openBackendEvidence } from "../../src/services/backend-evidence.js";
import { createExecutionPlan } from "../../src/services/execution-plan.js";
import { runControlledMockV2 } from "../../src/services/runtime-session.js";
import type { ApprovedScope } from "../../src/types/target.types.js";
import { withRuntimeGateway } from "../fixtures/docker-channel.js";
import { checkCleanup } from "../fixtures/docker-state.js";
import { integratedExample, postmanItem } from "../fixtures/integrated-input.js";
import { bootstrap, checkOwner, scenario, windowUtc } from "../fixtures/runtime-gateway.js";

type Change = "scope" | "grant" | "late" | "evidence" | "unavailable";
async function execute(tools: DockerProject, paths: string[], change?: Change) {
  const f = integratedExample();
  const [first, ...rest] = [...new Set(paths)].map(path => ({ method: "GET" as const, path }));
  const scope: ApprovedScope = { ...f.scope, ...windowUtc(), routes: [first, ...rest] };
  f.replaceSnapshot({ targets: [f.target], scopes: [scope] });
  f.input.collection.item = paths.map(path => postmanItem("{{url}}" + path));
  const grant = { ...f.grant, validFrom: scope.validFrom, expiresAt: scope.expiresAt };
  const limits = { ...f.policy.limits, maxRequests: paths.length,
    requestTimeoutMs: first.path === "/api/slow" ? 1500 : 5000 };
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
  const result = await runControlledMockV2(tools, data.plan, {
    ...context,
    readSubjectGrant() {
      grants++;
      return change === "grant" && grants === 2 ? null : grant;
    },
    source: { async readCurrent(ref) {
      reads++;
      if (reads === 3 && change === "scope") {
        f.replaceSnapshot({ targets: [f.target], scopes: [{
          ...ref, status: "REVOKED", revokedAt: new Date().toISOString(),
        }] });
      }
      if (reads === 2 && change === "late") shift = limits.requestTimeoutMs + 1;
      if (reads === 2 && change === "unavailable") return { status: "UNAVAILABLE" as const };
      if (reads === 3 && change === "evidence") {
        // Chỉ làm sai bản chụp trong tmpfs riêng của Backend thử nghiệm.
        await tools.compose("exec", "-T", "backend", "node", "-e",
          'require("node:fs").writeFileSync(process.argv[1], "{}")', evidenceFile);
        return { status: "UNAVAILABLE" as const };
      }
      return context.source.readCurrent(ref);
    } },
  });
  assert.equal(await runControlledMockV2(tools, data.plan, context), null);
  return { result, reads, grants };
}

function controlled(name: string, paths: string[], expected: RuntimeResultV2[] | null,
  received: number, reads: number, grants: number, change?: Change) {
  test(name, async () => checkCleanup(async () => {
    const tools = dockerProject("runtime-mock");
    const actual = await withProject(tools, async () => {
      const data = await execute(tools, paths, change);
      await checkOwner(tools);
      const counts = await tools.compose("exec", "-T", "backend", "cat", "/tmp/counts.json");
      assert(counts === JSON.stringify(paths.slice(0, received).map(p => routeFingerprint("GET", p))));
      return data;
    });
    assert.deepEqual(actual, { result: expected, reads, grants });
  }));
}

const ok = { outcome: "RESPONSE", backendStatusCode: 200 } as const;
const denied = { outcome: "DENIED", backendStatusCode: null } as const;
const pair = ["/api/demo", "/api/other"];
controlled("RF-01 · FIN, hai GET trùng path, 403 Backend và COMPLETE", [
  "/api/demo", "/api/demo", "/api/forbidden",
], [ok, ok, { outcome: "RESPONSE", backendStatusCode: 403 }], 3, 4, 4);
controlled("RF-02 · thu hồi Scope giữa phiên, chỉ một bằng chứng", pair, [ok, denied], 1, 3, 2, "scope");
controlled("RF-03 · thu hồi Subject Grant sau READY", pair, [denied], 0, 2, 2, "grant");
controlled("RF-04 · redirect không đi tới landing hoặc tuyến sau", ["/api/redirect", "/api/landing"],
  [{ outcome: "REDIRECT_BLOCKED", backendStatusCode: 302 }], 1, 2, 2);
controlled("RF-05 · mất phản hồi upstream, không retry", ["/api/drop", "/api/demo"],
  [{ outcome: "UPSTREAM_ERROR", backendStatusCode: null }], 1, 2, 2);
controlled("RF-06 · hủy upstream chậm, TIMEOUT và ABORT", ["/api/slow", "/api/demo"],
  [{ outcome: "TIMEOUT", backendStatusCode: null }], 1, 2, 2);
controlled("RF-07 · quyền đến sau deadline", pair, null, 0, 2, 1, "late");
controlled("RF-08 · mất nguồn phê duyệt", pair, [denied], 0, 2, 1, "unavailable");
controlled("RF-09 · bằng chứng bị hỏng sau lần chuyển đầu tiên", pair, null, 1, 3, 2, "evidence");

// Host tổng hợp chỉ dùng để gây lỗi trên kênh đã xác minh. Không đưa
// hook thay frame hoặc quyền giả vào runControlledMockV2.
function fault(name: string, mode: "duplicate" | "tag" | "concurrent" | "disconnect" | "deadline") {
  scenario(name, async tools => {
    const observe = await openBackendEvidence(tools);
    assert(observe);
    const code = await withRuntimeGateway(tools, async peer => {
      const { init, registration } = bootstrap(peer);
      const seed = randomBytes(32);
      const material = pack(seed);
      const host = createRuntimeCodecV2("HOST", peer.hello, init, seed);
      seed.fill(0);
      assert(host);
      const call = () => tools.exec("runner", "runtime-client.js", JSON.stringify(registration.routes[0]), 6000)
        .catch(() => null);
      try {
        await peer.send(pack(canonicalJson(init)));
        await peer.send(material);
        const register = host.encode(registration);
        assert(register);
        await peer.send(pack(register));
        assert(host.decode(textFrame(await peer.read()))?.kind === "REGISTERED");
        const activate = host.encode({ kind: "ACTIVATE", mode: "CONTROLLED_MOCK", remainingExecutionMs: 12000 });
        assert(activate);
        await peer.send(pack(activate));
        assert(host.decode(textFrame(await peer.read()))?.kind === "READY");
        const first = call();
        const verify = host.decode(textFrame(await peer.read()));
        assert(verify?.kind === "VERIFY");
        if (mode === "concurrent") {
          assert(await call() === null);
        } else if (mode === "disconnect") {
          peer.end();
        } else {
          const frame = host.encode({
            kind: "DECISION", decision: "ALLOW", nonce: verify.nonce, index: 0,
            requestKey: verify.route.requestKey, remainingExecutionMs: 9000,
            remainingRequestMs: mode === "deadline" ? 1 : 3000,
          });
          assert(frame);
          const bytes = pack(frame);
          if (mode === "tag") {
            const pos = bytes.indexOf('"integrityTag":"') + '"integrityTag":"'.length;
            bytes[pos] = bytes[pos] === 48 ? 49 : 48;
          }
          await peer.send(mode === "duplicate" ? Buffer.concat([bytes, bytes]) : bytes);
        }
        assert(await first === null);
      } finally {
        material.fill(0);
        host.close();
      }
    });
    assert(code === 42);
    assert.equal(await observe([]), "NO_REQUESTS");
    await checkOwner(tools);
  });
}

fault("RF-10 · DECISION lặp lại trong cùng lượt đọc", "duplicate");
fault("RF-11 · HMAC sai", "tag");
fault("RF-12 · kết nối thứ hai khi chờ DECISION", "concurrent");
fault("RF-13 · mất kênh sau VERIFY", "disconnect");
fault("RF-14 · ngân sách quyết định không đủ", "deadline");
