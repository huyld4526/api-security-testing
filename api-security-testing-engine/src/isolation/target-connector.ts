import { lstatSync } from "node:fs";
import { request } from "node:http";
import { backendSocket, origin } from "./contract.js";
import {
  takeMockDispatch, type RuntimeCodecV2, type RuntimeDecisionV2, type RuntimeResultV2,
} from "./runtime-contract.js";
import { evidenceHeader } from "./runtime-evidence.js";

function receiver() {
  const stat = lstatSync(backendSocket, { bigint: true });
  if (!stat.isSocket()) throw new Error("INVALID_RECEIVER");
  return [stat.dev, stat.ino, stat.ctimeNs].join("/");
}

// Chỉ dùng path từ VERIFY đã đối chiếu với REGISTER có chữ ký.
export function openMockTargetConnector(codec: RuntimeCodecV2, signal: AbortSignal) {
  const instance = receiver();
  return (decision: RuntimeDecisionV2, deadline: number) => {
    const dispatch = takeMockDispatch(codec, decision);
    if (!dispatch || signal.aborted || instance !== receiver()) throw new Error("DISPATCH_DENIED");
    const { route, record } = dispatch;
    const ms = Math.floor(deadline - performance.now());
    if (!Number.isSafeInteger(ms) || ms <= 0 || deadline > dispatch.until ||
        decision.decision !== "ALLOW" || route.index !== decision.index ||
        route.requestKey !== decision.requestKey || route.origin !== origin ||
        route.method !== "GET" || route.query !== "") throw new Error("DISPATCH_DENIED");
    return forward(route.path, record.evidenceId, ms, signal);
  };
}

// Không dùng URL, header hay body từ socket Runner. Không có agent dùng
// chung, xử lý Location, retry hoặc đường kết nối nào ngoài socket mock.
function forward(path: string, evidenceId: string, ms: number, signal: AbortSignal): Promise<RuntimeResultV2> {
  return new Promise(resolve => {
    const upstream = request({
      socketPath: backendSocket, method: "GET", path, agent: false, signal,
      headers: { host: new URL(origin).host, connection: "close", [evidenceHeader]: evidenceId },
    });
    function finish(outcome: RuntimeResultV2["outcome"], backendStatusCode: number | null = null) {
      clearTimeout(timer);
      resolve({ outcome, backendStatusCode });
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
      response.resume();
    });
    upstream.end();
  });
}
