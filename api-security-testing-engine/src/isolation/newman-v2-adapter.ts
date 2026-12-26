import { once } from "node:events";
import { Agent, type ClientRequest, type RequestOptions } from "node:http";
import { createConnection, createServer, type Socket } from "node:net";
import { SESSION_HEADER } from "../security/scope.gateway.js";
import { MAX_RESOLVED_BYTES } from "../engines/newman/variable-resolver.js";
import { scenarioBytes, scenarioMaxBytes, scenarioResponse, tcpFields, type ScenarioPayload } from "./scenario-wire.js";
import { edgeSocket } from "./contract.js";
import { localLab } from "./lab-profile.js";
import { type RuntimeRegistrationV2, runtimeRouteV2 } from "./runtime-contract.js";

type Route = RuntimeRegistrationV2["routes"][number];
const loopback = "127.0.0.1";
const maxBytes = MAX_RESOLVED_BYTES + 1024;

// Đúng một request của worker Newman. Chỉ chuyển định dạng sau khi đã nhận
// FIN và đối chiếu đủ các byte, kể cả phần nằm ở chunk tiếp theo.
function translate(route: Route, port: number, raw: string, payload?: ScenarioPayload) {
  const line = route.method + " " + route.path + route.query + " HTTP/1.1";
  const boundary = raw.indexOf("\r\n\r\n");
  const bytes = Buffer.from(payload?.body ?? "");
  if (boundary < 0 || !Buffer.from(raw.slice(boundary + 4), "latin1").equals(bytes)) return null;
  const [first, ...headers] = raw.slice(0, boundary).split("\r\n");
  const expected = new Map<string, string | RegExp>([
    ["host", loopback + ":" + port], [SESSION_HEADER, route.requestKey], ["connection", "close"],
    ["user-agent", /^PostmanRuntime\/\d+\.\d+\.\d+$/], ["accept", "*/*"],
    ["cache-control", "no-cache"], ["accept-encoding", "gzip, deflate, br"],
    ["postman-token", /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/],
  ]);
  if (payload) {
    for (const [name, value] of Object.entries(payload.headers)) expected.set(name, value);
    // Node does not send a length for a bodyless GET or DELETE.
    if (payload.body !== null || ["POST", "PUT", "PATCH"].includes(route.method)) {
      expected.set("content-length", String(bytes.length));
    }
  }
  if (first !== line || headers.length !== expected.size) return null;
  for (const header of headers) {
    const sep = header.indexOf(": ");
    if (sep <= 0 || /[\r\n]/.test(header)) return null;
    const name = header.slice(0, sep).toLowerCase();
    const value = header.slice(sep + 2);
    const rule = expected.get(name);
    if (rule instanceof RegExp ? !rule.test(value) : value !== rule) return null;
    expected.delete(name);
  }
  if (expected.size) return null;
  if ("scenario" in route) return payload ? scenarioBytes(route, payload) : null;
  return line + "\r\nHost: " + new URL(route.origin).host + "\r\n" +
    SESSION_HEADER + ": " + route.requestKey + "\r\nConnection: close\r\n\r\n";
}

// Một kết nối nội bộ trong Runner. Sau finish, SDK giữ chiều đọc.
// Không chọn đích từ request, dùng proxy, kết nối lại hoặc gửi lượt thứ hai.
export async function withNewmanAdapter<T>(
  input: Route, timeoutMs: number, invoke: (url: string, agent: Agent) => Promise<T>, payload?: ScenarioPayload,
) {
  const route = runtimeRouteV2.parse(input);
  if (("scenario" in route) !== !!payload) throw new Error("ADAPTER_PROFILE");
  const end = performance.now() + timeoutMs;
  let client: Socket | undefined;
  let incoming: Socket | undefined;
  let edge: Socket | undefined;
  let finished = false;
  let stopped = false;
  let rejectExchange!: (reason: Error) => void;
  let acceptResponse!: (status: number) => void;
  const response = new Promise<number>((resolve, reject) => {
    acceptResponse = resolve;
    rejectExchange = reject;
  });
  function fail(code = "ADAPTER_FAILED") {
    stopped = true;
    rejectExchange(new Error(code));
  }
  function active() { return !stopped && performance.now() < end; }

  const server = createServer({ allowHalfOpen: true });
  server.listen(0, loopback);
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") {
    server.close();
    throw new Error("ADAPTER_BIND");
  }
  const port = address.port;
  class LocalAgent extends Agent {
    addRequest(req: ClientRequest, options: RequestOptions) {
      if (!active() || client || options.socketPath || options.host !== loopback || Number(options.port) !== port) {
        req.destroy();
        return fail();
      }
      const socket = client = createConnection({ host: loopback, port });
      socket.on("error", () => fail());
      req.once("finish", () => {
        if (!active() || req.socket !== socket || !socket.writable) return fail();
        finished = true;
        socket.end();
      });
      req.onSocket(socket);
    }
  }
  const agent = new LocalAgent({ keepAlive: false, maxSockets: 1 });
  server.on("error", () => fail());
  server.on("connection", socket => {
    socket.on("error", () => fail());
    if (!active() || incoming || !client) {
      socket.destroy();
      return fail();
    }
    incoming = socket;
    let raw = "";
    socket.on("data", chunk => {
      if (!active() || raw.length + chunk.length > (payload ? scenarioMaxBytes : maxBytes)) return fail("INVALID_NEWMAN_REQUEST");
      raw += chunk.toString("latin1");
    });
    socket.once("end", () => {
      if (!active() || !finished || socket.remotePort !== client?.localPort || !socket.writable) return fail();
      const request = translate(route, port, raw, payload);
      raw = "";
      if (!request) return fail("INVALID_NEWMAN_REQUEST");
      // Chỉ mở socket Gateway đã cố định. VERIFY và DECISION vẫn do phiên v2 kiểm soát.
      const gateway = edge = createConnection(edgeSocket);
      let reply = "";
      gateway.once("connect", () => {
        if (!active()) return fail();
        gateway.end(request);
      });
      gateway.on("error", () => fail());
      gateway.on("data", chunk => {
        if (!active() || reply.length + chunk.length > 128) return fail();
        reply += chunk.toString("latin1");
      });
      gateway.once("close", () => {
        const match = /^HTTP\/1\.1 ([2-5][0-9]{2}) (Mock|Lab)\r\nContent-Length: (0|[1-9][0-9]?)\r\nConnection: close\r\n\r\n([^\r\n]*)$/.exec(reply);
        if (!active() || !gateway.readableEnded || !match || match[0] !== reply || !socket.writable ||
            match[2] !== (route.origin === localLab.origin ? "Lab" : "Mock") ||
            Number(match[3]) !== match[4].length) return fail();
        if (match[4]) {
          try {
            if (!payload || JSON.stringify(("tcp" in route ? tcpFields : scenarioResponse).parse(JSON.parse(match[4]))) !== match[4]) return fail();
          } catch { return fail(); }
        }
        socket.end(reply);
        acceptResponse(Number(match[1]));
      });
    });
  });
  const timer = setTimeout(() => fail(), Math.max(1, end - performance.now()));
  try {
    const url = "http://" + loopback + ":" + port + route.path + route.query;
    const [status, result] = await Promise.all([response, invoke(url, agent)]);
    if (!active()) throw new Error("ADAPTER_STOPPED");
    return { status, result };
  } finally {
    stopped = true;
    clearTimeout(timer);
    server.close();
    client?.destroy();
    incoming?.destroy();
    edge?.destroy();
    agent.destroy();
  }
}
