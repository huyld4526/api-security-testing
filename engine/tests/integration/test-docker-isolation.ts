import assert from "node:assert/strict";
import { dockerProject, verifyContainer, verifyProject } from "../../src/isolation/docker-project.js";

const tools = dockerProject("fixture");
const { compose } = tools;

async function runner(mode: string) {
  console.log(await compose("exec", "-T", "runner", "node", "dist/isolation/runner.js", mode));
}

async function counts(approved: number[]) {
  const state = JSON.parse(await compose("exec", "-T", "backend", "cat", "/tmp/counts.json"));
  assert.deepEqual(state, { approved, unexpected: 0 });
  console.log("PASS backend counts", state);
}

async function events(expected: string[]) {
  const data: { decision: string }[] =
    JSON.parse(await compose("exec", "-T", "gateway", "cat", "/tmp/events.json"));
  assert.deepEqual(data.map(e => e.decision), expected);
  console.log("PASS Gateway decisions", expected);
}

const probeEvents = ["ALLOWED", "BLOCKED", "BLOCKED", "REDIRECT_BLOCKED"];

async function main() {
  await tools.verifyLocal();
  try {
    await compose("up", "-d", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "50");
    await verifyProject(tools);
    console.log("PASS Docker limits and isolation: backend, gateway, runner");
    await runner("probe");
    await counts([1, 1, 0, 0]);
    await events(probeEvents);
    await compose("stop", "gateway");
    await runner("offline");
    await counts([1, 1, 0, 0]);
    console.log("PASS network checks before scripts");
    if (process.argv.includes("--network-only")) return;
    await compose("up", "-d", "--no-build", "--pull", "never", "--wait", "--wait-timeout", "35", "gateway");
    await verifyContainer(tools, "gateway", ["/ipc/backend:ro", "/ipc/edge:rw"]);
    await runner("scripts");
    await counts([2, 2, 1, 1]);
    await events([...probeEvents, "ALLOWED", "ALLOWED", "BLOCKED"]);
    console.log("PASS trusted Postman fixture and backend verification");
  } finally {
    await compose("down", "--volumes", "--timeout", "3");
  }
}

await main();
