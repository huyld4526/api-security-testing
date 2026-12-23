import { writeFileSync } from "node:fs";
import { checkSandbox } from "./contract.js";
import { readMessage, registration } from "./plan.js";

// Chỉ docker exec trong Gateway có thể ghi kế hoạch vào tmpfs riêng.
try {
  checkSandbox();
  const plan = registration.parse(await readMessage());
  writeFileSync("/tmp/registration.json", JSON.stringify(plan), { flag: "wx", mode: 0o600 });
  console.log("READY");
} catch {
  process.exitCode = 1;
}
