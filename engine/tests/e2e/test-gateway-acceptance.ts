import assert from "node:assert/strict";
import { test } from "node:test";
import { dockerProject } from "../../src/isolation/docker-project.js";
import { withProject } from "../../src/isolation/execution.js";
import { routeFingerprint } from "../../src/isolation/plan.js";
import { checkCleanup } from "../fixtures/docker-state.js";
import { execute } from "../fixtures/runtime-forwarding.js";
import { checkOwner, runnerProbe } from "../fixtures/runtime-gateway.js";

function acceptance(name: string, change: "substituteId" | "stopGateway") {
  test(name, async () => checkCleanup(async () => {
    const tools = dockerProject("runtime-mock");
    const filter = "label=com.docker.compose.project=" + tools.project;
    const empty = async () => {
      for (const type of ["container", "volume", "network"]) {
        assert(await tools.docker(type, "ls", ...(type === "container" ? ["-a"] : []),
          "-q", "--filter", filter) === "");
      }
    };
    await empty();
    try {
      await withProject(tools, async () => {
        const gateway = await tools.compose("ps", "-q", "gateway");
        assert(gateway && await tools.docker("inspect", "--format", "{{.State.Running}}", gateway) === "true");
        const paths = ["/api/demo", "/api/other"];
        const { result, reads, grants } = await execute(tools, paths, change);
        assert(result === null && reads === 3 && grants >= 2);
        const counts = await tools.compose("exec", "-T", "backend", "cat", "/tmp/counts.json");
        assert(counts === JSON.stringify([routeFingerprint("GET", paths[0])]));
        if (change === "stopGateway") {
          assert(await tools.docker("inspect", "--format", "{{.State.Running}}", gateway) === "false");
        } else {
          await checkOwner(tools);
        }
        await runnerProbe(tools, false);
      });
    } finally {
      await empty();
    }
  }));
}

acceptance("TC-GR-25 · bác biên nhận sai ID dù đúng dấu vết và bộ đếm", "substituteId");
acceptance("TC-GR-26 · dừng Gateway giữa hai lượt và kiểm tra tài nguyên theo nhãn project", "stopGateway");
