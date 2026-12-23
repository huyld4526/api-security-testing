import { readFileSync, writeFileSync } from "node:fs";
import { readMessage } from "./plan.js";
import { checkSandbox } from "./contract.js";
import { bindingFile, mustBeUnreachable, verifyPin } from "./tcp-guard.js";
import { tcpPin } from "./tcp-policy.js";

// No target HTTP traffic. The host calls this in three verified containers.
try {
  checkSandbox();
  const pin = tcpPin.parse(await readMessage());
  await mustBeUnreachable("192.0.2.1", pin.port, "ENETUNREACH");
  const connector = / \/ipc\/backend rw,/.test(readFileSync("/proc/self/mountinfo", "utf8"));
  if (connector) {
    await verifyPin(pin);
    await mustBeUnreachable(pin.address, pin.port === 65535 ? 65534 : pin.port + 1, "ECONNREFUSED");
    writeFileSync(bindingFile, JSON.stringify(pin), { mode: 0o600, flag: "wx" });
  } else {
    await mustBeUnreachable(pin.address, pin.port, "ECONNREFUSED");
  }
  process.stdout.write(connector ? "BOUND" : "ISOLATED");
} catch { process.exitCode = 1; }
