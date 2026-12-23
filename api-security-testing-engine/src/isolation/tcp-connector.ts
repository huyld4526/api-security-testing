import http from "node:http";
import https from "node:https";
import { readFileSync } from "node:fs";
import { checkServerIdentity } from "node:tls";
import { backendSocket, checkSandbox, deadline } from "./contract.js";
import { bindingFile, verifyPin } from "./tcp-guard.js";
import { tcpPin, type TcpPin } from "./tcp-policy.js";
import { evidenceHeader } from "./runtime-evidence.js";
import { payloadSchema, scenarioHeader, tcpRoute, tcpFields } from "./scenario-wire.js";

checkSandbox();
deadline();
process.umask(0o077);
let active = false;
let binding: TcpPin | undefined;
const used = new Set<string>();

// Only the verified Gateway can reach this Unix socket. Recheck the pin
// after reading the bounded payload. Never resolve a user supplied URL.
async function handle(req: http.IncomingMessage, res: http.ServerResponse, signal: AbortSignal) {
  const pin = binding ??= tcpPin.parse(JSON.parse(readFileSync(bindingFile, "utf8")));
  const url = new URL(pin.baseUrl);
  const id = req.headers[evidenceHeader];
  const path = req.url ?? "";
  const split = path.indexOf("?");
  const headers: Record<string, string> = Object.create(null);
  if (typeof id !== "string" || !/^[0-9a-f]{64}$/.test(id) || used.has(id) || used.size >= 256 ||
      req.headers.host !== url.host || req.headers.connection !== "close" || req.headers[scenarioHeader] !== "1" ||
      !tcpRoute.shape.method.safeParse(req.method).success ||
      !tcpRoute.shape.path.safeParse(split < 0 ? path : path.slice(0, split)).success ||
      !tcpRoute.shape.query.safeParse(split < 0 ? "" : path.slice(split)).success) throw new Error();
  used.add(id);
  for (const [name, list] of Object.entries(req.headersDistinct)) {
    if (list?.length !== 1) throw new Error();
    if (!["host", "connection", "content-length", evidenceHeader, scenarioHeader, "x-engine-until"].includes(name)) headers[name] = list[0];
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    if ((size += chunk.length) > 8192) throw new Error();
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  const body = bytes.toString("utf8");
  if (!req.complete || req.rawTrailers.length || String(size) !== req.headers["content-length"] ||
      !Buffer.from(body).equals(bytes) || (size && req.method === "GET") ||
      !payloadSchema.safeParse({ headers, body: body || null }).success) throw new Error();
  await verifyPin(pin);
  if (signal.aborted || res.destroyed) throw new Error();
  const options = {
    host: pin.address, port: pin.port, family: 4, method: req.method, path,
    agent: false as const, signal, maxHeaderSize: 16 * 1024,
    headers: { ...headers, host: url.host, connection: "close", [evidenceHeader]: id,
      [scenarioHeader]: "1", "content-length": String(size) },
  };
  const upstream = url.protocol === "https:" ? https.request({
    ...options, servername: url.hostname, rejectUnauthorized: true, ca: pin.ca, minVersion: "TLSv1.2",
    checkServerIdentity: (_, cert) => checkServerIdentity(url.hostname, cert),
  }) : http.request(options);
  upstream.on("error", () => res.destroy());
  upstream.once("upgrade", (_, socket) => { socket.destroy(); res.destroy(); });
  upstream.once("response", response => {
    const buffers: Buffer[] = [];
    let length = 0;
    response.on("data", chunk => {
      if ((length += chunk.length) > 65536) return response.destroy(new Error());
      buffers.push(chunk);
    });
    response.on("error", () => res.destroy());
    response.once("end", () => {
      const status = response.statusCode;
      if (signal.aborted || !response.complete || !status || status < 200 || status > 599 ||
          response.socket?.remoteAddress && response.socket.remoteAddress !== pin.address) return res.destroy();
      // Only project fields covered by the G11 grammar. No raw response,
      // response headers or Location are ever returned to the runner.
      let fields = {};
      try {
        const json = JSON.parse(Buffer.concat(buffers).toString("utf8"));
        const parsed = tcpFields.strip().safeParse(json);
        if (parsed.success) fields = parsed.data;
      } catch { /* status-only response */ }
      res.writeHead(status, { connection: "close" });
      res.end(JSON.stringify(fields));
    });
  });
  // Validate the selected socket before transmitting any HTTP bytes.
  upstream.once("socket", socket => {
    socket.once(url.protocol === "https:" ? "secureConnect" : "connect", () => {
      if (signal.aborted || socket.remoteAddress !== pin.address || socket.remotePort !== pin.port ||
          (url.protocol === "https:" && (!("authorized" in socket) || socket.authorized !== true))) {
        upstream.destroy();
        res.destroy();
        return;
      }
      upstream.end(bytes);
    });
  });
}

const server = http.createServer({ maxHeaderSize: 16384 }, (req, res) => {
  if (active) return res.destroy();
  const controller = new AbortController();
  const remaining = Number(req.headers["x-engine-until"]) - Date.now();
  if (!Number.isSafeInteger(remaining) || remaining <= 0 || remaining > 10000) return res.destroy();
  active = true;
  const timer = setTimeout(() => { controller.abort(); res.destroy(); }, remaining);
  res.once("close", () => { clearTimeout(timer); controller.abort(); active = false; });
  void handle(req, res, controller.signal).catch(() => res.destroy());
});
server.on("clientError", (_, socket) => socket.destroy());
server.listen(backendSocket);
