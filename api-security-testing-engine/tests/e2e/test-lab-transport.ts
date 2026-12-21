import assert from "node:assert/strict";
import { test } from "node:test";
import { dockerProject } from "../../src/isolation/docker-project.js";

// Chỉ kiểm tra Connector trong một container Engine không mạng, socket thuộc tmpfs.
// Receiver tổng hợp này không phải bằng chứng nhận từ web thật.
const exercise = String.raw`
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { localLab } from "./dist/isolation/lab-profile.js";
import { checkSandbox } from "./dist/isolation/contract.js";
import { createRuntimeCodecV2, planDigestV2 } from "./dist/isolation/runtime-contract.js";
import { openLabTargetConnector } from "./dist/isolation/target-connector.js";

checkSandbox();
let seen = 0;
const receiver = createServer((request, response) => {
  seen++;
  assert.equal(request.method, "GET");
  assert.equal(request.url, "/health");
  assert.deepEqual(request.headers, { host: "crapi-web", connection: "close" });
  response.writeHead(200);
  response.end("fixture");
});
receiver.listen(localLab.transport.socketPath);
await once(receiver, "listening");
try {
  for (const allow of [false, true]) {
    const hex = () => randomBytes(32).toString("hex");
    const hello = { version: 2, kind: "HELLO", pid: 10, started: "1", challenge: hex() };
    const route = { index: 0, requestKey: randomUUID(), origin: localLab.origin, method: "GET", path: "/health", query: "" };
    const policyBinding = hex();
    const metadata = { kind: "BOOTSTRAP", version: 2, sessionId: randomUUID(), executionId: randomUUID(),
      challenge: hello.challenge, planDigest: planDigestV2(policyBinding, [route]) };
    const seed = randomBytes(32);
    const host = createRuntimeCodecV2("HOST", hello, metadata, seed, "lab");
    const peer = createRuntimeCodecV2("GATEWAY", hello, metadata, seed, "lab");
    seed.fill(0);
    const start = Date.now();
    assert(peer.decode(host.encode({ kind: "REGISTER", policyBinding, routes: [route],
      origin: localLab.origin, limits: localLab.limits, validFrom: new Date(start).toISOString(),
      expiresAt: new Date(start + localLab.scopeMs).toISOString() })));
    assert(host.decode(peer.encode({ kind: "REGISTERED" })));
    assert(peer.decode(host.encode({ kind: "ACTIVATE", remainingExecutionMs: 20000, mode: "CONTROLLED_LAB" })));
    assert(host.decode(peer.encode({ kind: "READY" })));
    const dispatch = openLabTargetConnector(peer, new AbortController().signal);
    const nonce = hex();
    assert(host.decode(peer.encode({ kind: "VERIFY", route, nonce })));
    const ms = allow ? 5000 : 0;
    const decision = peer.decode(host.encode({ kind: "DECISION", requestKey: route.requestKey,
      nonce, index: 0, decision: allow ? "ALLOW" : "DENY", remainingRequestMs: ms, remainingExecutionMs: ms }));
    assert(decision);
    const send = () => dispatch(decision, performance.now() + 2000);
    if (allow) assert.deepEqual(await send(), { outcome: "RESPONSE", backendStatusCode: 200 });
    assert.throws(send);
    assert.equal(seen, Number(allow));
    peer.close();
    host.close();
  }
} finally {
  receiver.close();
}
console.log("TRANSPORT_VERIFIED");
`;

test("TC-LT-01 · socket giả lập, DENY, ALLOW đúng một lượt, không chuyển ID hoặc header nội bộ", async () => {
  const tools = dockerProject("mock");
  await tools.verifyLocal();
  const result = await tools.docker("run", "--rm", "--pull=never", "--network=none", "--read-only",
    "--cap-drop=ALL", "--security-opt=no-new-privileges", "--user=1000:1000", "--pids-limit=64",
    "--memory=256m", "--cpus=0.5", "--tmpfs", "/ipc/backend:rw,noexec,nosuid,nodev,size=1m,mode=1777",
    "--name", tools.project + "-transport", "vnpt-engine-stage5:local",
    "node", "--input-type=module", "-e", exercise);
  assert.equal(result, "TRANSPORT_VERIFIED");
});
