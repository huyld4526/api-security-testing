import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { test } from "node:test";
import { isDeepStrictEqual, promisify } from "node:util";
import { origin } from "../../src/isolation/contract.js";
import {
  bootstrapMs, bootstrapSchema, frames, pack, receive, sessionKey, textFrame,
} from "../../src/isolation/control-channel.js";
import { dockerProject, verifyProject, type DockerProject } from "../../src/isolation/docker-project.js";
import { withProject } from "../../src/isolation/execution.js";
import {
  canonicalJson, decodeRuntimeFrame, encodeRuntimeFrame, planDigest,
} from "../../src/isolation/runtime-policy.js";
import { MAX_INPUT_BYTES } from "../../src/validators/input-limits.js";
import { identifyGateway, withPeer, type ControlPeer } from "../fixtures/docker-channel.js";
import { checkCleanup } from "../fixtures/docker-state.js";

function scenario(name: string, run: (tools: DockerProject) => Promise<void>) {
  test(name, async () => checkCleanup(async () => {
    const tools = dockerProject("mock");
    await withProject(tools, async () => {
      await run(tools);
      await verifyProject(tools);
      for (const [service, file] of [["backend", "counts"], ["gateway", "events"]]) {
        assert(await tools.compose("exec", "-T", service, "cat", "/tmp/" + file + ".json") === "[]");
      }
      // Kiểm tra trực tiếp tiến trình Linux sau khi Docker CLI thoát.
      await tools.compose("exec", "-T", "gateway", "node", "-e", `
        const fs = require("node:fs");
        for (const pid of fs.readdirSync("/proc").filter(p => /^[0-9]+$/.test(p))) {
          try {
            const args = fs.readFileSync("/proc/" + pid + "/cmdline", "utf8").split(String.fromCharCode(0));
            if (args[1] === "dist/isolation/control-peer.js") process.exit(1);
          } catch (e) { if (e.code !== "ENOENT") throw e; }
        }
      `);
    });
  }));
}

// Không truyền bí mật vào câu lệnh kiểm tra. So sánh ở host, chỉ báo đạt/trượt.
async function checkSurfaces(tools: DockerProject, peer: ControlPeer, seed: Buffer, key: Buffer) {
  const ids = await tools.compose("ps", "-q");
  const containers = ids.split(/\r?\n/);
  assert(containers.length === 3 && containers.every(id => /^[0-9a-f]{64}$/.test(id)));
  for (const args of [
    ["inspect", "--format", "{{json .Config}}", ...containers],
    ["image", "inspect", "--format", "{{json .Config}}", "vnpt-engine-stage5:local"],
    ["exec", peer.id, "cat", "/proc/" + peer.pid + "/cmdline", "/proc/" + peer.pid + "/environ"],
    ["logs", peer.id],
  ]) {
    // Giữ dạng nhị phân để phát hiện cả byte thô trên stdout và stderr.
    const { stdout, stderr } = await promisify(execFile)("docker", args, {
      encoding: "buffer", timeout: 4000, windowsHide: true,
    });
    try {
      for (const secret of [seed, key]) {
        for (const value of [stdout, stderr]) {
          assert(!value.includes(secret) && !value.includes(secret.toString("hex")) &&
            !value.includes(secret.toString("base64")));
        }
      }
    } finally {
      stdout.fill(0);
      stderr.fill(0);
    }
  }
  // Hai volume chỉ có socket và manifest rỗng. Kiểm tra từ cả phía Runner.
  await tools.docker("exec", peer.id, "node", "-e", `
    const fs = require("node:fs");
    for (const [dir, socket, count] of [["edge","gateway.sock",2], ["backend","mock.sock",1]]) {
      const base = "/ipc/" + dir;
      if (fs.readdirSync(base).length !== count || !fs.lstatSync(base + "/" + socket).isSocket()) process.exit(1);
    }
  `);
  assert(await tools.compose("exec", "-T", "runner", "cat", "/ipc/edge/plan.json") === "[]");
}

type Probe = "normal" | "split" | "bad-tag" | "wrong-session" | "late" | "eof" | "kill" | "stop";
async function probe(tools: DockerProject, mode: Probe, history?: Set<string>) {
  return withPeer(tools, async peer => {
    const routes = ["/api", "/api/probe", "/api"].map((path, index) => ({
      index, requestKey: randomUUID(), method: "GET", origin, path, query: "",
    }));
    // Dấu tổng hợp riêng cho PoC, không đại diện quyền của Engine.
    const policyBinding = randomBytes(32).toString("hex");
    const bootstrap = bootstrapSchema.parse({
      kind: "BOOTSTRAP", version: 1, sessionId: randomUUID(), executionId: randomUUID(),
      challenge: peer.challenge, planDigest: planDigest(policyBinding, routes),
    });
    const seed = randomBytes(32);
    const key = sessionKey(seed, bootstrap);
    const material = pack(seed);
    try {
      if (history) {
        for (const value of [seed, key, bootstrap.sessionId, bootstrap.challenge]) {
          const fingerprint = createHash("sha256").update(value).digest("hex");
          assert(!history.has(fingerprint));
          history.add(fingerprint);
        }
      }
      const registration = encodeRuntimeFrame(key, {
        ...bootstrap, kind: "REGISTER", policyBinding, origin, routes,
        validFrom: "2026-01-01T00:00:00.000Z", expiresAt: "2027-01-01T00:00:00.000Z",
        limits: { maxRequests: 3, requestTimeoutMs: 8000, executionTimeoutMs: 30000 },
      });
      assert(registration);
      const first = pack(canonicalJson(bootstrap));
      if (mode === "split") {
        await peer.send(first.subarray(0, 2));
        await peer.send(first.subarray(2, 9));
        await peer.send(first.subarray(9));
        const batch = Buffer.concat([material, pack(registration)]);
        try { await peer.send(batch); } finally { batch.fill(0); }
      } else {
        await peer.send(first);
        await peer.send(material);
        await peer.send(pack(registration));
      }
      const used = new Set<string>();
      for (const route of routes) {
        const raw = textFrame(await peer.read());
        const verify = decodeRuntimeFrame(key, { ...bootstrap, kind: "VERIFY" }, raw);
        assert(verify?.kind === "VERIFY" && isDeepStrictEqual(verify.route, route) && !used.has(verify.nonce));
        used.add(verify.nonce);
        if (route.index === 0) {
          if (mode === "normal") await checkSurfaces(tools, peer, seed, key);
          if (mode === "late") {
            await assert.rejects(peer.read(100), /CONTROL_TIMEOUT/);
            await assert.rejects(peer.send(pack(registration)), /CONTROL_CLOSED/);
            return;
          }
          if (mode === "eof") { peer.end(); return; }
          if (mode === "kill") { await peer.stopPeer(); return; }
          if (mode === "stop") {
            await tools.compose("stop", "-t", "3", "gateway");
            await assert.rejects(peer.read(), /CONTROL_(EOF|CLOSED)/);
            await assert.rejects(peer.send(pack(registration)), /CONTROL_CLOSED/);
            return;
          }
        }
        const deny = encodeRuntimeFrame(key, {
          ...bootstrap, kind: "DECISION", nonce: verify.nonce,
          sessionId: mode === "wrong-session" ? randomUUID() : bootstrap.sessionId,
          index: route.index, requestKey: route.requestKey, decision: "DENY",
        });
        assert(deny);
        if (mode === "bad-tag" || mode === "wrong-session") {
          const forged = deny.replace(/("integrityTag":")([a-f0-9])/, (_, prefix, c) => prefix + (c === "0" ? "1" : "0"));
          assert(forged !== deny);
          await peer.send(pack(mode === "bad-tag" ? forged : deny));
          await assert.rejects(peer.read(), /CONTROL_(EOF|CLOSED)/);
          return;
        }
        await peer.send(pack(deny));
      }
      assert(used.size === 3);
    } finally {
      material.fill(0);
      seed.fill(0);
      key.fill(0);
    }
  });
}

scenario("TC-CC-01 · đúng tiến trình, bootstrap, ba lượt HMAC và bề mặt chứa khóa", async tools => {
  assert.equal(await probe(tools, "normal"), 0);
});

scenario("TC-CC-02 · sai tag hoặc DECISION đúng chữ ký nhưng khác phiên", async tools => {
  assert.equal(await probe(tools, "bad-tag"), 42);
  assert.equal(await probe(tools, "wrong-session"), 42);
});

scenario("TC-CC-03 · chia header và payload, gộp frame, biên 2 MiB", async tools => {
  const pair = Buffer.concat([pack("một"), pack("hai")]);
  // Cố định ranh giới chunk ở bộ đọc. Docker có thể gộp lại các lần write.
  const reader = frames(Readable.from([pair.subarray(0, 1), pair.subarray(1, 5), pair.subarray(5)]));
  assert(textFrame(await receive(reader)) === "một" && textFrame(await receive(reader)) === "hai");
  assert((await reader.next()).done);
  const full = pack(Buffer.alloc(MAX_INPUT_BYTES));
  const max = frames(Readable.from([full]));
  assert((await receive(max)).length === MAX_INPUT_BYTES && (await max.next()).done);
  assert.equal(await probe(tools, "split"), 0);
});

scenario("TC-CC-04 · quá cỡ, rỗng, JSON lỗi, UTF-8 lỗi và EOF giữa frame", async tools => {
  const oversized = Buffer.alloc(4);
  oversized.writeUInt32BE(MAX_INPUT_BYTES + 1);
  assert.throws(() => pack(Buffer.alloc(MAX_INPUT_BYTES + 1)), /CONTROL_SIZE/);
  for (const bytes of [oversized, Buffer.alloc(4), pack("{"), pack(Buffer.from([0xff])), pack("{}").subarray(0, 5)]) {
    assert.equal(await withPeer(tools, async peer => { await peer.send(bytes); }), 42);
  }
});

scenario("TC-CC-05 · hết hạn bootstrap và chờ phản hồi, khóa kênh cũ", async tools => {
  assert.equal(await withPeer(tools, async peer => {
    await assert.rejects(peer.read(bootstrapMs + 3000), /CONTROL_(EOF|CLOSED)/);
  }), 41);
  assert.equal(await probe(tools, "late"), 42);
});

scenario("TC-CC-06 · mất stdin và dừng đúng tiến trình PoC", async tools => {
  assert.equal(await probe(tools, "eof"), 42);
  assert.equal(await probe(tools, "kill"), 137);
});

scenario("TC-CC-07 · dừng container, khởi động lại và dùng phiên mới", async tools => {
  const before = await identifyGateway(tools);
  const history = new Set<string>();
  const code = await probe(tools, "stop", history);
  assert(code !== null && code !== 0);
  await tools.compose("up", "-d", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "45");
  const after = await identifyGateway(tools);
  assert(before.id === after.id && before.started !== after.started);
  assert.equal(await probe(tools, "split", history), 0);
  assert.equal(history.size, 8);
});
