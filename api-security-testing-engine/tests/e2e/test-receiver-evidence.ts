import assert from "node:assert/strict";
import { test } from "node:test";
import { dockerProject } from "../../src/isolation/docker-project.js";
import { withProject } from "../../src/isolation/execution.js";
import { evidenceFile } from "../../src/isolation/runtime-evidence.js";
import { openBackendEvidence } from "../../src/services/backend-evidence.js";
import { checkCleanup } from "../fixtures/docker-state.js";
import { execute } from "../fixtures/runtime-forwarding.js";
import { checkOwner } from "../fixtures/runtime-gateway.js";

test("TC-IE-01 · mất đồng thời hai bản ghi sau khi đã thấy GET", async () =>
  checkCleanup(async () => {
    const tools = dockerProject("runtime-mock");
    await withProject(tools, async () => {
      const observe = await openBackendEvidence(tools);
      assert(observe && await observe([]) === "NO_REQUESTS");
      // Host so khớp mã tính từ codec. Observer thứ hai không dùng dữ
      // liệu đọc từ Backend làm giá trị mong đợi cho chính Backend.
      const { result } = await execute(tools, ["/api/demo"]);
      assert(result?.length === 1 && result[0].outcome === "RESPONSE" && result[0].backendStatusCode === 200);
      await checkOwner(tools);
      assert.equal(await observe([]), "MISMATCH");
      await tools.compose("exec", "-T", "backend", "node", "-e", `
        const fs = require("node:fs");
        const file = process.argv[1];
        const data = JSON.parse(fs.readFileSync(file, "utf8"));
        if (data.entries.length !== 1) process.exit(1);
        data.entries = [];
        fs.writeFileSync(file, JSON.stringify(data));
        fs.writeFileSync("/tmp/counts.json", "[]");
      `, evidenceFile);
      assert.equal(await observe([]), "MISMATCH");
    });
  }));

test("TC-IE-02 · không tin biên nhận sau khi Receiver khởi động lại", async () =>
  checkCleanup(async () => {
    const tools = dockerProject("runtime-mock");
    await withProject(tools, async () => {
      const observe = await openBackendEvidence(tools);
      assert(observe && await observe([]) === "NO_REQUESTS");
      const id = await tools.compose("ps", "-q", "backend");
      assert(/^[a-f0-9]{64}$/.test(id));
      const started = () => tools.docker("inspect", "--format", "{{.State.StartedAt}}", id);
      const before = await started();
      await tools.docker("restart", "--time", "3", id);
      assert(before && await started() !== before);
      assert.equal(await observe([]), "UNAVAILABLE");
    });
  }));
