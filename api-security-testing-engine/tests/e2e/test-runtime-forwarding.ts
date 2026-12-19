import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { pack, textFrame } from "../../src/isolation/control-channel.js";
import { dockerProject } from "../../src/isolation/docker-project.js";
import { withProject } from "../../src/isolation/execution.js";
import { routeFingerprint } from "../../src/isolation/plan.js";
import { createRuntimeCodecV2, type RuntimeResultV2 } from "../../src/isolation/runtime-contract.js";
import { canonicalJson } from "../../src/isolation/runtime-policy.js";
import { openBackendEvidence } from "../../src/services/backend-evidence.js";
import { withRuntimeGateway } from "../fixtures/docker-channel.js";
import { checkCleanup } from "../fixtures/docker-state.js";
import { execute, type Change } from "../fixtures/runtime-forwarding.js";
import { bootstrap, checkOwner, scenario } from "../fixtures/runtime-gateway.js";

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
function fault(name: string, mode: "duplicate" | "tag" | "concurrent" | "disconnect" | "deadline"
  | "nonce" | "seq" | "executionId" | "stop") {
  scenario(name, async tools => {
    const observe = await openBackendEvidence(tools);
    assert(observe);
    const code = await withRuntimeGateway(tools, async peer => {
      const { init, registration } = bootstrap(peer);
      const seed = randomBytes(32);
      const material = pack(seed);
      const host = createRuntimeCodecV2("HOST", peer.hello, init, seed);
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
        } else if (mode === "stop") {
          await peer.stopPeer();
        } else if (mode === "disconnect") {
          peer.end();
        } else {
          const frame = host.encode({
            kind: "DECISION", decision: "ALLOW", nonce: verify.nonce, index: 0,
            requestKey: verify.route.requestKey, remainingExecutionMs: 9000,
            remainingRequestMs: mode === "deadline" ? 1 : 3000,
          });
          assert(frame);
          let bytes = pack(frame);
          if (mode === "nonce" || mode === "seq" || mode === "executionId") {
            // HMAC đúng để kiểm chứng ràng buộc bên trong thông điệp.
            const { message } = JSON.parse(frame);
            message[mode] = mode === "seq" ? message.seq + 1 :
              mode === "executionId" ? randomUUID() : randomBytes(32).toString("hex");
            const key = createHmac("sha256", seed).update("vnpt/runtime/v2/CHANNEL\n")
              .update(canonicalJson(init)).digest();
            try {
              const integrityTag = createHmac("sha256", key).update("vnpt/runtime/v2/HOST/DECISION\n")
                .update(canonicalJson(message)).digest("hex");
              bytes = pack(canonicalJson({ message, integrityTag }));
            } finally { key.fill(0); }
          }
          if (mode === "tag") {
            const pos = bytes.indexOf('"integrityTag":"') + '"integrityTag":"'.length;
            bytes[pos] = bytes[pos] === 48 ? 49 : 48;
          }
          await peer.send(mode === "duplicate" ? Buffer.concat([bytes, bytes]) : bytes);
        }
        assert(await first === null);
      } finally {
        seed.fill(0);
        material.fill(0);
        host.close();
      }
    });
    assert.equal(code, mode === "stop" ? 137 : 42);
    assert.equal(await observe([]), "NO_REQUESTS");
    await checkOwner(tools);
  });
}

fault("RF-10 · DECISION lặp lại trong cùng lượt đọc", "duplicate");
fault("RF-11 · HMAC sai", "tag");
fault("RF-12 · kết nối thứ hai khi chờ DECISION", "concurrent");
fault("RF-13 · mất kênh sau VERIFY", "disconnect");
fault("RF-14 · ngân sách quyết định không đủ", "deadline");

controlled("RF-15 · đổi Target Revision sau GET đầu", pair, [ok, denied], 1, 3, 2, "targetRevision");
controlled("RF-16 · đổi Scope Revision sau GET đầu", pair, [ok, denied], 1, 3, 2, "scopeRevision");
controlled("RF-17 · sửa Scope giữ nguyên revision và hai route", pair, [ok, denied], 1, 3, 2, "content");
controlled("RF-18 · Scope hết hạn khi đọc nguồn lần kế", pair, null, 1, 3, 2, "scopeExpiry");
controlled("RF-19 · quyền chủ thể hết hạn giữa phiên", pair, [ok, denied], 1, 3, 3, "grantExpiry");
fault("RF-20 · nonce sai dù HMAC đúng", "nonce");
fault("RF-21 · thứ tự frame sai dù HMAC đúng", "seq");
fault("RF-22 · executionId sai dù HMAC đúng", "executionId");
fault("RF-23 · dừng Gateway sau VERIFY trước khi quyết định", "stop");
