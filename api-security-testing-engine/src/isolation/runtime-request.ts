import type { Socket } from "node:net";
import { SESSION_HEADER } from "../gateways/scope.gateway.js";
import { MAX_RESOLVED_BYTES } from "../utils/variable-resolver.js";
import { origin } from "./contract.js";
import type { RuntimeRegistrationV2 } from "./runtime-contract.js";

const authority = new URL(origin).host;
const maxBytes = MAX_RESOLVED_BYTES + 512;
const terminator = "\r\n\r\n";

// Chỉ dùng cho REGISTER v2 đã xác thực. Đối chiếu byte gốc trước khi
// chuẩn hóa URL, gộp header hoặc diễn giải body.
export function matchesRuntimeRequest(plan: RuntimeRegistrationV2, index: number, bytes: Buffer) {
  const route = plan.routes[index];
  if (!route || route.index !== index || index >= plan.limits.maxRequests ||
      plan.origin !== origin || route.origin !== origin || route.method !== "GET" ||
      route.query !== "" || bytes.length > maxBytes) return false;
  const raw = bytes.toString("latin1");
  if (!raw.endsWith(terminator)) return false;
  const [line, ...headers] = raw.slice(0, -terminator.length).split("\r\n");
  if (line !== route.method + " " + route.path + " HTTP/1.1" || headers.length !== 3) return false;
  const required = new Map([
    ["host", authority], [SESSION_HEADER, route.requestKey], ["connection", "close"],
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

// Một vị trí duy nhất được giữ ngay khi accept. Không có RESPONSE ở
// GĐ 10.7.4.4 nên không được nhảy đến tuyến thứ hai, kể cả khi MATCHED.
export function createRuntimeIngress(
  plan: RuntimeRegistrationV2, budget: () => number, record: (status: RequestCheck) => void,
) {
  let used = false;
  let closed = false;
  let pending: Socket | undefined;
  let timer: NodeJS.Timeout | undefined;
  const buffer = Buffer.alloc(maxBytes);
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
    if (closed || used) {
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
      if (matched || !Buffer.isBuffer(chunk) || offset + chunk.length > maxBytes) return finish("REJECTED");
      const start = Math.max(0, offset - terminator.length + 1);
      offset += chunk.copy(buffer, offset);
      const bytes = buffer.subarray(0, offset);
      if (bytes.indexOf(terminator, start) < 0) return;
      matched = matchesRuntimeRequest(plan, 0, bytes);
      if (!matched) finish("REJECTED");
    });
    // Fixture đóng chiều ghi. Mọi byte sau CRLF CRLF, kể cả ở chunk
    // tiếp theo, đều bị từ chối trước khi xác nhận khớp.
    socket.once("end", () => {
      if (pending === socket) finish(!(remaining() > 0) ? "TIMEOUT" : matched ? "MATCHED" : "REJECTED");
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
