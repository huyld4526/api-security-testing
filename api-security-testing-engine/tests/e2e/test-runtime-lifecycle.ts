import assert from "node:assert/strict";
import { test } from "node:test";
import { bootstrapMs, pack } from "../../src/isolation/control-channel.js";
import { dockerProject, verifyProject } from "../../src/isolation/docker-project.js";
import { withProject } from "../../src/isolation/execution.js";
import { identifyGateway, withRuntimeGateway } from "../fixtures/docker-channel.js";
import { checkCleanup } from "../fixtures/docker-state.js";
import { checkOwner, refused, runnerProbe, scenario } from "../fixtures/runtime-gateway.js";

scenario("RL-01 · supervisor không listen, HELLO v2, đúng một chủ socket, EOF", async (tools, id) => {
  await runnerProbe(tools, false);
  const code = await withRuntimeGateway(tools, async peer => {
    await checkOwner(tools, peer.pid);
    await refused(id);
    await runnerProbe(tools, true);
    await checkOwner(tools, peer.pid);
    peer.end();
  });
  assert.equal(code, 42);
  await checkOwner(tools);
  await runnerProbe(tools, false);
  await refused(id);
  await verifyProject(tools);
});

scenario("RL-02 · dữ liệu điều khiển trước bootstrap phải đóng phiên", async (tools, id) => {
  const code = await withRuntimeGateway(tools, async peer => {
    await peer.send(pack('{"kind":"READY","version":1}'));
    await assert.rejects(peer.read(), /CONTROL_(EOF|CLOSED)/);
    await assert.rejects(peer.send(pack("{}")), /CONTROL_CLOSED/);
  });
  assert.equal(code, 42);
  await checkOwner(tools);
  await refused(id);
});

scenario("RL-03 · hết hạn chờ sau HELLO, không tự kết nối lại", async (tools, id) => {
  const code = await withRuntimeGateway(tools, async peer => {
    await assert.rejects(peer.read(bootstrapMs + 3000), /CONTROL_(EOF|CLOSED)/);
  });
  assert.equal(code, 41);
  await checkOwner(tools);
  await runnerProbe(tools, false);
  await refused(id);
});

scenario("RL-04 · dừng PID runtime, không còn listener hoặc Gateway dự phòng", async (tools, id) => {
  const code = await withRuntimeGateway(tools, async peer => {
    await checkOwner(tools, peer.pid);
    await peer.stopPeer();
  });
  assert.equal(code, 137);
  await checkOwner(tools);
  await runnerProbe(tools, false);
  await refused(id);
});

scenario("RL-05 · dừng container và từ chối khởi động lại trên volume cũ", async (tools, id) => {
  const code = await withRuntimeGateway(tools, async peer => {
    await tools.compose("stop", "-t", "3", "gateway");
    await assert.rejects(peer.read(), /CONTROL_(EOF|CLOSED)/);
  });
  assert(code !== null && code !== 0);
  await tools.docker("start", id);
  assert(await tools.docker("wait", id) === "1");
  assert(await tools.docker("inspect", "--format", "{{.State.Running}}", id) === "false");
  await runnerProbe(tools, false);
});

test("RL-06 · không dùng Gateway mock v1 làm runtime-mock", async () => checkCleanup(async () => {
  const tools = dockerProject("mock");
  await withProject(tools, async () => {
    const { id } = await identifyGateway(tools);
    await assert.rejects(identifyGateway(tools, "runtime-mock"), { code: "ERR_ASSERTION" });
    await refused(id);
    assert(await tools.compose("exec", "-T", "backend", "cat", "/tmp/counts.json") === "[]");
    await verifyProject(tools);
  });
}));
