import { lstatSync } from "node:fs";
import { contentProof, scenarioHeader, scenarioResponse, tcpFields, type ScenarioPayload } from "./scenario-wire.js";
import { localLab } from "./lab-profile.js";
import { request } from "node:http";
import { backendSocket, origin } from "./contract.js";
import {
  takeDispatch, type RuntimeCodecV2, type RuntimeDecisionV2, type RuntimeResultV2,
} from "./runtime-contract.js";
import { evidenceHeader } from "./runtime-evidence.js";

function receiver(socketPath: string) {
  const stat = lstatSync(socketPath, { bigint: true });
  if (!stat.isSocket()) throw new Error("INVALID_RECEIVER");
  return [stat.dev, stat.ino, stat.ctimeNs].join("/");
}

// Chỉ dùng path từ VERIFY đã đối chiếu với REGISTER có chữ ký.
export function openMockTargetConnector(codec: RuntimeCodecV2, signal: AbortSignal) {
  return openUnixConnector(codec, signal, origin, backendSocket);
}

export function openTcpTargetConnector(codec: RuntimeCodecV2, signal: AbortSignal, expected: string) {
  return openUnixConnector(codec, signal, expected, backendSocket, true);
}

export function openLabTargetConnector(codec: RuntimeCodecV2, signal: AbortSignal) {
  return openUnixConnector(codec, signal, localLab.origin, localLab.transport.socketPath);
}

// Chỉ các profile nội bộ cung cấp transport. Không dùng socketPath từ frame.
function openUnixConnector(codec: RuntimeCodecV2, signal: AbortSignal,
  expected: string, socketPath: string, tcp = false) {
  const instance = receiver(socketPath);
  return (decision: RuntimeDecisionV2, deadline: number, payload?: ScenarioPayload) => {
    const dispatch = takeDispatch(codec, decision, expected);
    if (!dispatch || signal.aborted || instance !== receiver(socketPath)) throw new Error("DISPATCH_DENIED");
    const { route, record } = dispatch;
    const ms = Math.floor(deadline - performance.now());
    if (!Number.isSafeInteger(ms) || ms <= 0 || deadline > dispatch.until ||
        decision.decision !== "ALLOW" || route.index !== decision.index ||
        route.requestKey !== decision.requestKey || route.origin !== expected ||
        (expected === localLab.origin && (route.index !== 0 || route.path !== localLab.path)) ||
        ("scenario" in route ? ("tcp" in route) !== tcp || (!tcp && expected !== origin) || !payload || !dispatch.content ||
          contentProof(record.evidenceId, route.method, route.path + route.query, payload) !== dispatch.content :
          !!payload || route.method !== "GET" || route.query !== "")) throw new Error("DISPATCH_DENIED");
    const headers: Record<string, string> = { host: new URL(expected).host, connection: "close" };
    if (tcp) headers["x-engine-until"] = String(Date.now() + ms);
    if (tcp || expected === origin) headers[evidenceHeader] = record.evidenceId;
    if (payload) {
      Object.assign(headers, payload.headers);
      headers[scenarioHeader] = "1";
      headers["content-length"] = String(Buffer.byteLength(payload.body ?? ""));
    }
    return forward(socketPath, route.path + route.query, headers, ms, signal, route.method, payload);
  };
}

// Chỉ dùng payload đã đối chiếu với VERIFY. Không có agent dùng
// chung, xử lý Location, retry hoặc đường kết nối nào ngoài socket đã ghim.
function forward(socketPath: string, path: string, headers: Record<string, string>, ms: number, signal: AbortSignal,
  method: string, payload?: ScenarioPayload): Promise<RuntimeResultV2> {
  return new Promise(resolve => {
    const upstream = request({
      socketPath, method, path, agent: false, signal, headers,
    });
    let data = "";
    function finish(outcome: RuntimeResultV2["outcome"], backendStatusCode: number | null = null) {
      clearTimeout(timer);
      if (payload && outcome === "RESPONSE") {
        try {
          const fields = (headers["x-engine-until"] ? tcpFields : scenarioResponse).parse(JSON.parse(data));
          if (JSON.stringify(fields) !== data || (fields.method !== undefined && fields.method !== method)) throw new Error();
          resolve({ outcome, backendStatusCode, fields });
        } catch { resolve({ outcome: "UPSTREAM_ERROR", backendStatusCode: null }); }
      } else resolve({ outcome, backendStatusCode });
      upstream.destroy();
    }
    const timer = setTimeout(() => finish("TIMEOUT"), ms);
    upstream.once("error", () => finish("UPSTREAM_ERROR"));
    upstream.once("upgrade", (_response, socket) => {
      socket.destroy();
      finish("UPSTREAM_ERROR");
    });
    upstream.once("response", response => {
      const status = response.statusCode;
      response.once("error", () => finish("UPSTREAM_ERROR"));
      response.once("end", () => {
        if (!response.complete || !status || status < 200) return finish("UPSTREAM_ERROR");
        finish(status >= 300 && status < 400 ? "REDIRECT_BLOCKED" : "RESPONSE", status);
      });
      if (payload || socketPath === localLab.transport.socketPath) {
        let size = 0;
        response.on("data", chunk => {
          size += chunk.length;
          if (size > 4096) response.destroy();
          else if (payload) data += chunk.toString("latin1");
        });
      }
      response.resume();
    });
    upstream.end(payload?.body ?? undefined);
  });
}
