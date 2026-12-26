import type { Socket } from "node:net";
import { SESSION_HEADER } from "../security/scope.gateway.js";
import { MAX_RESOLVED_BYTES } from "../engines/newman/variable-resolver.js";
import { readScenarioBytes, scenarioMaxBytes, type ScenarioPayload, type ScenarioResponse } from "./scenario-wire.js";
import { origin } from "./contract.js";
import { localLab } from "./lab-profile.js";
import type { RuntimeRegistrationV2 } from "./runtime-contract.js";

const maxBytes = MAX_RESOLVED_BYTES + 512;
const terminator = "\r\n\r\n";

// Chỉ dùng cho REGISTER v2 đã xác thực. Đối chiếu byte gốc trước khi
// chuẩn hóa URL, gộp header hoặc diễn giải body.
export function matchesRuntimeRequest(plan: RuntimeRegistrationV2, index: number, bytes: Buffer) {
  const route = plan.routes[index];
  if (route && "scenario" in route) return route.index === index && index < plan.limits.maxRequests &&
    route.origin === plan.origin && readScenarioBytes(route, bytes) !== null;
  if (!route || route.index !== index || index >= plan.limits.maxRequests ||
      (plan.origin !== origin && (plan.origin !== localLab.origin || route.path !== localLab.path)) ||
      route.origin !== plan.origin || route.method !== "GET" ||
      route.query !== "" || bytes.length > maxBytes) return false;
  const raw = bytes.toString("latin1");
  if (!raw.endsWith(terminator)) return false;
  const [line, ...headers] = raw.slice(0, -terminator.length).split("\r\n");
  if (line !== route.method + " " + route.path + " HTTP/1.1" || headers.length !== 3) return false;
  const required = new Map([
    ["host", new URL(plan.origin).host], [SESSION_HEADER, route.requestKey], ["connection", "close"],
  ]);
  for (const header of headers) {
    const sep = header.indexOf(": ");
    if (sep <= 0) return false;
    const name = header.slice(0, sep).toLowerCase();
    if (required.get(name) !== header.slice(sep + 2)) return false;
    required.delete(name);
  }
  return required.size === 0;
}

export type RequestCheck = "READING" | "REJECTED" | "CONCURRENT" | "TIMEOUT" | "MATCHED" | "EXHAUSTED";

export interface MatchedRequest {
  index: number;
  remaining(): number;
  payload?: ScenarioPayload;
  reply(status: number, advance: boolean, fields?: ScenarioResponse): void;
}

// Giữ chỗ từ lúc accept đến khi gửi REQUEST_RESULT. Chế độ kiểm tra
// thụ động không có callback, luôn đóng ngay sau lần thử đầu tiên.
export function createRuntimeIngress(
  plan: RuntimeRegistrationV2, budget: () => number, record: (status: RequestCheck) => void,
  onMatch?: (request: MatchedRequest) => void,
) {
  let index = 0;
  let used = false;
  let closed = false;
  let pending: Socket | undefined;
  let timer: NodeJS.Timeout | undefined;
  const buffer = Buffer.alloc(plan.routes[0] && "scenario" in plan.routes[0] ? scenarioMaxBytes : maxBytes);
  function finish(result: RequestCheck) {
    if (!pending) return;
    const socket = pending;
    pending = undefined;
    clearTimeout(timer);
    buffer.fill(0);
    socket.destroy();
    record(result);
  }

  function accept(socket: Socket) {
    socket.on("error", () => {
      if (pending === socket) finish("REJECTED");
    });
    if (closed || pending || (used && !onMatch) || index >= plan.routes.length) {
      if (pending) finish("CONCURRENT");
      else if (!closed) record("EXHAUSTED");
      closed = true;
      socket.destroy();
      return;
    }
    used = true;
    pending = socket;
    record("READING");
    let offset = 0;
    let matched = false;
    const end = performance.now() + plan.limits.requestTimeoutMs;
    function remaining() {
      try { return Math.min(end - performance.now(), budget()); } catch { return 0; }
    }
    const ms = remaining();
    if (!(ms > 0)) return finish("TIMEOUT");
    timer = setTimeout(() => finish("TIMEOUT"), Math.ceil(ms));
    socket.on("data", chunk => {
      if (pending !== socket) return;
      if (!(remaining() > 0)) return finish("TIMEOUT");
      if (matched || !Buffer.isBuffer(chunk) || offset + chunk.length > buffer.length) return finish("REJECTED");
      const start = Math.max(0, offset - terminator.length + 1);
      offset += chunk.copy(buffer, offset);
      if ("scenario" in plan.routes[index]) return;
      const bytes = buffer.subarray(0, offset);
      if (bytes.indexOf(terminator, start) < 0) return;
      matched = matchesRuntimeRequest(plan, index, bytes);
      if (!matched) finish("REJECTED");
    });
    // Fixture đóng chiều ghi. Mọi byte sau CRLF CRLF, kể cả ở chunk
    // tiếp theo, đều bị từ chối trước khi xác nhận khớp.
    socket.once("end", () => {
      if (pending !== socket) return;
      if (!(remaining() > 0)) return finish("TIMEOUT");
      const route = plan.routes[index];
      const payload = "scenario" in route ? readScenarioBytes(route, buffer.subarray(0, offset)) : null;
      if (payload) matched = true;
      if (!matched || !onMatch) return finish(matched ? "MATCHED" : "REJECTED");
      buffer.fill(0);
      record("MATCHED");
      onMatch({
        index, remaining, ...(payload ? { payload } : {}),
        reply(status, advance, fields) {
          if (pending !== socket || !socket.writable || !(remaining() > 0)) throw new Error("EDGE_CLOSED");
          clearTimeout(timer);
          pending = undefined;
          if (advance) index++;
          else closed = true;
          const label = plan.origin === localLab.origin ? "Lab" : "Mock";
          const body = fields ? JSON.stringify(fields) : "";
          socket.end("HTTP/1.1 " + status + " " + label + "\r\nContent-Length: " +
            Buffer.byteLength(body) + "\r\nConnection: close\r\n\r\n" + body);
        },
      });
    });
    socket.once("close", () => {
      if (pending === socket) finish("REJECTED");
    });
  }

  return {
    accept,
    get attempted() { return used; },
    close() {
      closed = true;
      finish("REJECTED");
    },
  };
}
