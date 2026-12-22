import { createServer, createConnection } from "node:net";
import { lstatSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { checkSandbox } from "./contract.js";
import { mustBeUnreachable } from "./tcp-guard.js";

// An isolated, byte-preserving TCP frontend. No HTTP parser, CONNECT,
// selectable upstream, forwarding headers or TLS termination here.
const root = "/ipc/target";
const endpoint = root + "/backend.sock";
const port = Number(process.argv[2]);
function socketIdentity() {
  const stat = lstatSync(endpoint, { bigint: true });
  if (!stat.isSocket() || readdirSync(root).length !== 1) throw new Error();
  return stat.dev + ":" + stat.ino;
}

async function start() {
  checkSandbox();
  if (!Number.isInteger(port) || port < 1024 || port > 65535 ||
      !/ \/ipc\/target ro,/.test(readFileSync("/proc/self/mountinfo", "utf8"))) throw new Error();
  const original = socketIdentity();
  await mustBeUnreachable("192.0.2.1", port, "ENETUNREACH");
  await mustBeUnreachable("127.0.0.1", port === 65535 ? 65534 : port + 1, "ECONNREFUSED");
  let busy = false;
  const server = createServer(client => {
    client.on("error", () => client.destroy());
    if (busy || client.remoteAddress !== "127.0.0.1") return client.destroy();
    try {
      if (socketIdentity() !== original) return client.destroy();
    } catch { return client.destroy(); }
    busy = true;
    const receiver = createConnection(endpoint);
    const stop = () => { client.destroy(); receiver.destroy(); };
    const timer = setTimeout(stop, 10_000);
    let closed = 0;
    function release() {
      if (++closed === 2) {
        clearTimeout(timer);
        busy = false;
      }
    }
    client.once("close", () => { receiver.destroy(); release(); });
    receiver.on("error", stop);
    receiver.once("close", () => {
      if (!receiver.readableEnded) stop();
      release();
    });
    receiver.once("connect", () => {
      try {
        if (socketIdentity() !== original) return stop();
        client.pipe(receiver);
        // One exchange per connection. After backend EOF, flush the last
        // bytes (including the TLS close alert) and close the TCP end locally.
        // Do not leave the slot waiting for a peer FIN or reuse either socket.
        receiver.pipe(client, { end: false });
        receiver.once("end", () => {
          client.unpipe(receiver);
          client.destroySoon();
        });
      } catch { stop(); }
    });
  });
  server.on("error", () => process.exit(1));
  server.listen(port, "127.0.0.1", () => writeFileSync("/tmp/ready", "READY", { flag: "wx" }));
}
void start().catch(() => { process.exitCode = 1; });
