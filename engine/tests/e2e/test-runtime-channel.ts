import assert from "node:assert/strict";
import { test } from "node:test";
import { dockerProject } from "../../src/isolation/docker-project.js";
import { withProject } from "../../src/isolation/execution.js";
import { openBackendEvidence } from "../../src/services/backend-evidence.js";
import { checkCleanup } from "../fixtures/docker-state.js";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { pack, textFrame } from "../../src/isolation/control-channel.js";
import { createRuntimeCodecV2 } from "../../src/isolation/runtime-contract.js";
import { canonicalJson } from "../../src/isolation/runtime-policy.js";
import { createExecutionPlan } from "../../src/services/execution-plan.js";
import { checkRuntimeChannelV2 } from "../../src/services/runtime-session.js";
import { checkSurfaces, withRuntimeGateway, type ControlPeer } from "../fixtures/docker-channel.js";
import { integratedExample, postmanItem } from "../fixtures/integrated-input.js";
import { bootstrap, checkOwner, refused, runnerProbe, scenario, windowUtc } from "../fixtures/runtime-gateway.js";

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

function fault(name: string, mode: "tag" | "binding" | "replay" | "timeout" | "limit") {
  scenario(name, async (tools, id) => {
    const code = await withRuntimeGateway(tools, async peer => {
      const { init, registration } = bootstrap(peer, mode === "limit");
      const seed = randomBytes(32);
      const material = pack(seed);
      const host = createRuntimeCodecV2("HOST", peer.hello, init, seed);
      try {
        assert(host);
        await peer.send(pack(canonicalJson(init)));
        await peer.send(material);
        const register = host.encode(registration);
        assert(register);
        if (mode === "tag" || mode === "binding" || mode === "limit") {
          const frame = JSON.parse(register);
          if (mode === "tag") {
            frame.integrityTag = randomBytes(32).toString("hex");
          } else {
            // Ký bằng đúng khóa để kiểm tra sessionId hoặc hạn mức sau xác thực.
            if (mode === "binding") frame.message.sessionId = randomUUID();
            else frame.message.limits.maxRequests = 1;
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
fault("HC-10 · REGISTER có hai tuyến vượt hạn mức một lượt", "limit");

test("HC-11 · phát lại REGISTER đã được chấp nhận sang một project mới", async () => {
  let previous: Buffer | undefined;
  try {
    for (const replay of [false, true]) {
      await checkCleanup(async () => {
        const tools = dockerProject("runtime-mock");
        await withProject(tools, async () => {
          const observe = await openBackendEvidence(tools);
          assert(observe);
          const code = await withRuntimeGateway(tools, async peer => {
            const { init, registration } = bootstrap(peer);
            const seed = randomBytes(32);
            const material = pack(seed);
            const host = createRuntimeCodecV2("HOST", peer.hello, init, seed);
            seed.fill(0);
            try {
              assert(host);
              await peer.send(pack(canonicalJson(init)));
              await peer.send(material);
              if (replay) {
                assert(previous);
                await peer.send(previous);
                await rejects(peer);
              } else {
                const frame = host.encode(registration);
                assert(frame);
                previous = pack(frame);
                await peer.send(previous);
                assert(host.decode(textFrame(await peer.read()))?.kind === "REGISTERED");
                peer.end();
              }
            } finally {
              material.fill(0);
              host?.close();
            }
          });
          assert.equal(code, 42);
          assert.equal(await observe([]), "NO_REQUESTS");
          await checkOwner(tools);
        });
      });
    }
  } finally { previous?.fill(0); }
});
