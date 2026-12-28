import { createSchemathesisApp } from "./app.js";

let approval: unknown;
try { approval = JSON.parse(process.env.SCHEMATHESIS_LAB ?? "null"); }
catch { approval = null; }
const app = createSchemathesisApp(process.env.ENGINE_LOCAL_EXECUTION_TOKEN, approval);
delete process.env.ENGINE_LOCAL_EXECUTION_TOKEN;
delete process.env.SCHEMATHESIS_LAB;

const server = app.listen(3103, "127.0.0.1", () => {
  console.log("Schemathesis API listening on loopback port 3103");
});
server.headersTimeout = 10_000;
server.requestTimeout = 15_000;
server.on("error", () => {
  console.error("Schemathesis API could not listen on loopback port 3103");
  process.exitCode = 1;
});
