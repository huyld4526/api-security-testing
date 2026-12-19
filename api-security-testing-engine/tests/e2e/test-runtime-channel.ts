import assert from "node:assert/strict";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { origin } from "../../src/isolation/contract.js";
import { pack, textFrame } from "../../src/isolation/control-channel.js";
import { createRuntimeCodecV2, planDigestV2 } from "../../src/isolation/runtime-contract.js";
import { canonicalJson } from "../../src/isolation/runtime-policy.js";
import { createExecutionPlan } from "../../src/services/execution-plan.js";
import { checkRuntimeChannelV2 } from "../../src/services/runtime-session.js";
import { checkSurfaces, withRuntimeGateway, type ControlPeer } from "../fixtures/docker-channel.js";
import { integratedExample, postmanItem } from "../fixtures/integrated-input.js";
import { checkOwner, refused, runnerProbe, scenario } from "../fixtures/runtime-gateway.js";

function windowUtc() {
  const now = Date.now();
  return {
    validFrom: new Date(now - 60_000).toISOString(),
    expiresAt: new Date(now + 300_000).toISOString(),
  };
}

async function example() {
  const f = integratedExample();
  const scope = { ...f.scope, ...windowUtc() };
  f.replaceSnapshot({ targets: [f.target], scopes: [scope] });
  f.input.collection.item = [postmanItem("{{url}}" + scope.routes[0].path)];
  const grant = { ...f.grant, validFrom: scope.validFrom, expiresAt: scope.expiresAt };
  const policy = { ...f.policy, scope, executionId: randomUUID() };
  const context = {
    ...f.context, policy, readSubjectGrant: () => grant,
    now: () => Date.now(), monotonic: () => performance.now(),
  };
  const data = await createExecutionPlan(f.input, context);
  assert(data.valid);
  return { plan: data.plan, context, grant };
}

scenario("HC-01 · Host thật xác minh REGISTERED và READY, chỉ một phiên", async (tools, id) => {
  const { plan, context, grant } = await example();
  let grants = 0;
  const current = { ...context, readSubjectGrant: () => { grants++; return grant; } };
  assert.equal(await checkRuntimeChannelV2(tools, structuredClone(plan), current), null);
  assert.equal(await checkRuntimeChannelV2(tools, plan, {
    ...current, policy: { ...context.policy, runId: "different" },
  }), null);
  const first = checkRuntimeChannelV2(tools, plan, current);
  assert.equal(await checkRuntimeChannelV2(tools, plan, current), null);
  assert.equal(await first, "READY");
  assert.equal(grants, 1);
  assert.equal(await checkRuntimeChannelV2(tools, plan, current), null);
  await checkOwner(tools);
  await refused(id);
});

scenario("HC-02 · thu hồi quyền chủ thể sau khi lập plan, dừng trước ACTIVATE", async (tools, id) => {
  const { plan, context } = await example();
  let grants = 0;
  const result = await checkRuntimeChannelV2(tools, plan, {
    ...context, readSubjectGrant: () => { grants++; return null; },
  });
  assert.equal(grants, 1);
  assert.equal(result, null);
  await checkOwner(tools);
  await refused(id);
});

scenario("HC-03 · hết deadline khi chờ nguồn, không sử dụng kết quả muộn", async (tools, id) => {
  const { plan, context } = await example();
  let elapsed = 0;
  const result = await checkRuntimeChannelV2(tools, plan, {
    ...context, monotonic: () => elapsed,
    source: { async readCurrent(ref) {
      const data = await context.source.readCurrent(ref);
      elapsed = plan.policy.limits.executionTimeoutMs;
      return data;
    } },
  });
  assert(elapsed > 0 && result === null);
  await checkOwner(tools);
  await refused(id);
});

// Host tổng hợp chỉ dùng để gửi frame lỗi tới tiến trình Gateway thật.
// Không thay thế nguồn phê duyệt hoặc truyền transport giả vào Host của Engine.
function bootstrap(peer: ControlPeer) {
  const routes = [{ index: 0, requestKey: randomUUID(), method: "GET", origin, path: "/api", query: "" }];
  const policyBinding = randomBytes(32).toString("hex");
  const init = {
    kind: "BOOTSTRAP", version: 2, sessionId: randomUUID(), executionId: randomUUID(),
    challenge: peer.challenge, planDigest: planDigestV2(policyBinding, routes),
  };
  const registration = {
    kind: "REGISTER", routes, policyBinding, origin, ...windowUtc(),
    limits: { maxRequests: 1, requestTimeoutMs: 3000, executionTimeoutMs: 15_000 },
  };
  return { init, registration };
}

async function rejects(peer: ControlPeer) {
  await assert.rejects(peer.read(), /CONTROL_(EOF|CLOSED)/);
  await assert.rejects(peer.send(pack("{}")), /CONTROL_CLOSED/);
}

scenario("HC-04 · BOOTSTRAP sai challenge, đóng trước khi nhận seed", async tools => {
  const code = await withRuntimeGateway(tools, async peer => {
    const { init } = bootstrap(peer);
    await peer.send(pack(canonicalJson({ ...init, challenge: randomBytes(32).toString("hex") })));
    await rejects(peer);
  });
  assert.equal(code, 42);
});

scenario("HC-05 · từ chối seed không đủ 32 byte", async tools => {
  const code = await withRuntimeGateway(tools, async peer => {
    const { init } = bootstrap(peer);
    await peer.send(pack(canonicalJson(init)));
    await peer.send(pack(Buffer.alloc(31)));
    await rejects(peer);
  });
  assert.equal(code, 42);
});

function fault(name: string, mode: "tag" | "binding" | "replay" | "timeout") {
  scenario(name, async (tools, id) => {
    const code = await withRuntimeGateway(tools, async peer => {
      const { init, registration } = bootstrap(peer);
      const seed = randomBytes(32);
      const material = pack(seed);
      const host = createRuntimeCodecV2("HOST", peer.hello, init, seed);
      try {
        assert(host);
        await peer.send(pack(canonicalJson(init)));
        await peer.send(material);
        const register = host.encode(registration);
        assert(register);
        if (mode === "tag" || mode === "binding") {
          const frame = JSON.parse(register);
          if (mode === "tag") {
            frame.integrityTag = randomBytes(32).toString("hex");
          } else {
            // Ký đúng bằng khóa kênh hiện tại nhưng cố tình dùng sessionId khác.
            frame.message.sessionId = randomUUID();
            const key = channelKey();
            try {
              frame.integrityTag = createHmac("sha256", key).update("vnpt/runtime/v2/HOST/REGISTER\n")
                .update(canonicalJson(frame.message)).digest("hex");
            } finally { key.fill(0); }
          }
          await peer.send(pack(canonicalJson(frame)));
          return rejects(peer);
        }

        await peer.send(pack(register));
        assert(host.decode(textFrame(await peer.read()))?.kind === "REGISTERED");
        const activate = host.encode({ kind: "ACTIVATE", remainingExecutionMs: mode === "timeout" ? 1000 : 12_000 });
        assert(activate);
        await peer.send(pack(activate));
        assert(host.decode(textFrame(await peer.read()))?.kind === "READY");
        if (mode === "replay") {
          await runnerProbe(tools, true);
          const key = channelKey();
          try { await checkSurfaces(tools, peer, seed, key); } finally { key.fill(0); }
          await peer.send(pack(activate));
        }
        await rejects(peer);
      } finally {
        host?.close();
        seed.fill(0);
        material.fill(0);
      }
      function channelKey() {
        return createHmac("sha256", seed).update("vnpt/runtime/v2/CHANNEL\n")
          .update(canonicalJson(init)).digest();
      }
    });
    assert.equal(code, mode === "timeout" ? 41 : 42);
    await checkOwner(tools);
    await refused(id);
  });
}

fault("HC-06 · HMAC sai, không có REGISTERED", "tag");
fault("HC-07 · HMAC đúng nhưng sai sessionId", "binding");
fault("HC-08 · sau READY vẫn chặn HTTP, kiểm tra bí mật và từ chối phát lại ACTIVATE", "replay");
fault("HC-09 · hết hạn phiên sau READY dù còn thời gian bootstrap", "timeout");
