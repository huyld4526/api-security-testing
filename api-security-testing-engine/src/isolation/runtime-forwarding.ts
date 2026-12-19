import { randomBytes } from "node:crypto";
import { request } from "node:http";
import { setImmediate } from "node:timers/promises";
import { backendSocket, origin } from "./contract.js";
import { bounded, textFrame, type FrameReader } from "./control-channel.js";
import type {
  RuntimeCodecV2, RuntimeDecisionV2, RuntimeRegistrationV2, RuntimeResultV2,
} from "./runtime-contract.js";
import { evidenceHeader } from "./runtime-evidence.js";
import { createRuntimeIngress, type MatchedRequest } from "./runtime-request.js";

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

export function createControlledIngress(
  plan: RuntimeRegistrationV2, codec: RuntimeCodecV2, budget: () => number,
  send: (frame: string | null) => Promise<void>, stop: () => void,
) {
  const controller = new AbortController();
  const { signal } = controller;
  let pending: { request: MatchedRequest; nonce: string; started: number } | undefined;
  let terminal: Promise<void> | undefined;
  let executionEnd = Infinity;
  function remaining() {
    return Math.min(budget(), executionEnd - performance.now());
  }
  function cancel() {
    if (signal.aborted) return;
    controller.abort();
    pending = undefined;
    stop();
  }

  const ingress = createRuntimeIngress(plan, remaining, status => {
    if (status !== "READING" && status !== "MATCHED") cancel();
  }, entry => {
    const nonce = randomBytes(32).toString("hex");
    pending = { request: entry, nonce, started: performance.now() };
    void send(codec.encode({ kind: "VERIFY", route: plan.routes[entry.index], nonce })).catch(cancel);
  });

  // Codec đã kiểm tra HMAC, phiên, thứ tự và route. Rút đúng một
  // lượt đang chờ trước khi nhường event loop để xử lý EOF hoặc frame dư.
  function consume(decision: RuntimeDecisionV2, entry: MatchedRequest, nonce: string, end: number) {
    if (signal.aborted || process.stdin.readableEnded || process.stdin.destroyed ||
        decision.index !== entry.index || decision.nonce !== nonce ||
        decision.requestKey !== plan.routes[entry.index].requestKey ||
        !(entry.remaining() > 0) || !(end > performance.now())) throw new Error("INVALID_DECISION");
    return decision.decision;
  }

  async function apply(decision: RuntimeDecisionV2) {
    if (!pending) throw new Error("UNEXPECTED_DECISION");
    const { request: entry, nonce, started } = pending;
    pending = undefined;
    const { index } = entry;
    const record = codec.evidence(index);
    if (!record) throw new Error("NO_EVIDENCE");
    await setImmediate();
    // Bắt đầu từ lúc phát VERIFY, không cộng thêm thời gian vận chuyển
    // DECISION. Hạn đọc socket và hạn phiên gốc tiếp tục có hiệu lực.
    let end = Infinity;
    if (decision.decision === "ALLOW") {
      executionEnd = Math.min(executionEnd, started + decision.remainingExecutionMs);
      end = started + decision.remainingRequestMs;
    }
    let result: RuntimeResultV2 = { outcome: "DENIED", backendStatusCode: null };
    if (consume(decision, entry, nonce, end) === "ALLOW") {
      // Chừa thời gian trả REQUEST_RESULT trong hạn, không gia hạn upstream.
      const ms = Math.floor(Math.min(entry.remaining(), end - performance.now())) - 100;
      if (ms <= 0) throw new Error("CONTROL_TIMEOUT");
      result = await forward(plan.routes[index].path, record.evidenceId, ms, signal);
    }
    function check() {
      if (signal.aborted || !(entry.remaining() > 0) || !(end > performance.now())) {
        throw new Error("CONTROL_TIMEOUT");
      }
    }
    check();
    await send(codec.encode({
      kind: "REQUEST_RESULT", nonce, index, requestKey: decision.requestKey, ...result,
    }));
    check();
    const success = result.outcome === "RESPONSE";
    entry.reply(success ? result.backendStatusCode! : result.outcome === "DENIED" ? 403 :
      result.outcome === "TIMEOUT" ? 504 : 502, success);
    if (!success || index + 1 === plan.routes.length) {
      terminal = send(codec.encode(success
        ? { kind: "COMPLETE", requestCount: plan.routes.length } : { kind: "ABORT" }));
      await terminal;
    }
  }

  // Một đầu đọc liên tục, kể cả khi chờ HTTP. Mất kênh, replay hoặc
  // request đồng thời hủy cả thao tác đang chờ và socket upstream.
  async function run(reader: FrameReader) {
    try {
      for (;;) {
        const next = await bounded(remaining(), reader.next());
        if (next.done && terminal && !signal.aborted) {
          await terminal;
          if (!signal.aborted && remaining() > 0) return;
        }
        if (next.done || !pending || signal.aborted) throw new Error("CONTROL_CLOSED");
        const decision = codec.decode(textFrame(next.value));
        if (decision?.kind !== "DECISION") throw new Error("CONTROL_REJECTED");
        void apply(decision).catch(cancel);
      }
    } finally {
      controller.abort();
      ingress.close();
    }
  }
  return { ...ingress, run };
}
