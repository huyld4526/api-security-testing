import { lookup } from "node:dns/promises";
import { readFileSync } from "node:fs";
import { createConnection } from "node:net";
import { checkSandbox } from "./contract.js";
import { verifyAnswers, type TcpPin } from "./tcp-policy.js";

export const bindingFile = "/tmp/connector.json";

function listeners(file: string) {
  return readFileSync("/proc/net/" + file, "utf8").trim().split("\n").slice(1)
    .map(line => line.trim().split(/\s+/)).filter(fields => fields[3] === "0A");
}

export async function verifyPin(pin: TcpPin) {
  checkSandbox();
  const host = new URL(pin.baseUrl).hostname;
  const answers = await lookup(host, { all: true, order: "verbatim" });
  if (!verifyAnswers(pin, answers)) throw new Error("DNS_DENIED");
  // Nothing except one approved listener may be reachable in this namespace.
  const rows = listeners("tcp");
  const port = pin.port.toString(16).toUpperCase().padStart(4, "0");
  if (rows.length !== 1 || rows[0][1] !== "0100007F:" + port || listeners("tcp6").length) {
    throw new Error("EGRESS_DENIED");
  }
}

export async function mustBeUnreachable(host: string, port: number, code: string) {
  checkSandbox();
  await new Promise<void>((resolve, reject) => {
    const socket = createConnection({ host, port, family: 4 });
    function failed() { socket.destroy(); reject(new Error("ISOLATION_FAILED")); }
    socket.once("connect", failed);
    socket.setTimeout(1500, failed);
    socket.once("error", e => (e as NodeJS.ErrnoException).code === code ? resolve() : failed());
  });
}
