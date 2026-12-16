import http from "node:http";
import { pipeline } from "node:stream";

import { validateScope } from "../validators/scope.validator.js";

import type { TestingScope } from "../types/scope.types.js";
import type { GatewayDecision, GatewaySession } from "../types/gateway.types.js";

export const SESSION_HEADER = "x-engine-request-id";

// 1. Tạo Scope Enforcement Gateway
export function createScopeGateway(
  targetOrigin: string,
  scope: TestingScope,
  session?: GatewaySession,
  backendSocket?: string,
): http.Server {
  const target = new URL(targetOrigin);

  // MVP chỉ hỗ trợ HTTP nội bộ
  if (
    target.protocol !== "http:" ||
    targetOrigin !== target.origin ||
    !scope.allowedOrigins.includes(target.origin)
  ) {
    throw new Error("Invalid gateway target");
  }

  return http.createServer((req, res) => {
    const method = req.method ?? "";
    const requestPath = req.url ?? "";
    const key = req.headers[SESSION_HEADER];
    const expected = typeof key === "string" ? session?.pending.get(key) : undefined;
    if (typeof key === "string") session?.pending.delete(key);
    // Mã nội bộ chỉ dùng một lần, không chuyển tới Backend hay đưa vào báo cáo.
    function record(decision: GatewayDecision, backendStatusCode: number | null = null) {
      session?.events.push({
        requestIndex: expected?.requestIndex ?? null,
        decision,
        backendStatusCode,
      });
    }

    // 2. Kiểm tra định dạng Request
    if (
      !requestPath.startsWith("/") ||
      requestPath.startsWith("//") ||
      requestPath.includes("\\")
    ) {
      record("BLOCKED");
      res.writeHead(400, {
        "Content-Type": "application/json",
      });

      res.end(
        JSON.stringify({
          status: "INVALID_REQUEST",
        }),
      );

      return;
    }

    // 3. Xác định URL của Target Backend
    const targetUrl = new URL(requestPath, target.origin);

    // 4. Kiểm tra Testing Scope
    const validation = validateScope(targetUrl.toString(), method, scope);

    // 5. Chặn Request ngoài phạm vi
    const unexpected = session && (
      !expected || expected.method !== method || expected.path !== requestPath ||
      (session.nextIndex !== undefined && session.nextIndex !== expected.requestIndex)
    );
    if (unexpected || !validation.allowed || targetUrl.origin !== target.origin) {
      record("BLOCKED");
      console.log("[GATEWAY] BLOCKED:", method);
      console.log("Reason:", unexpected ? "Request differs from preflight" : validation.reason);

      res.writeHead(403, {
        "Content-Type": "application/json",
      });

      res.end(
        JSON.stringify({
          status: "BLOCKED",
          reason: "Request is outside testing scope",
        }),
      );

      return;
    }

    // 6. Chuẩn bị Header chuyển tiếp
    if (session?.nextIndex !== undefined) session.nextIndex++;
    const headers = { ...req.headers };

    const connectionHeaders = String(headers.connection ?? "")
      .split(",")
      .map((value) => value.trim().toLowerCase());

    for (const name of [
      SESSION_HEADER,
      ...connectionHeaders,
      "connection",
      "proxy-connection",
      "proxy-authorization",
      "keep-alive",
      "transfer-encoding",
      "upgrade",
      "te",
      "trailer",
    ]) {
      delete headers[name];
    }

    headers.host = target.host;

    // 7. Chuyển tiếp Request đến Backend
    const upstream = http.request(
      targetUrl,
      {
        method,
        headers,
        // Trong Docker, chỉ dùng socket do Gateway cấu hình, không lấy từ request.
        socketPath: backendSocket,
        agent: false,
        timeout: session?.upstreamTimeout ?? 30000,
      },
      (backendResponse) => {
        const statusCode = backendResponse.statusCode ?? 502;

        // 7.1. Kiểm soát HTTP Redirect
        if (
          statusCode >= 300 &&
          statusCode < 400 &&
          backendResponse.headers.location
        ) {
          record("REDIRECT_BLOCKED", statusCode);
          console.log("[GATEWAY] REDIRECT BLOCKED");

          backendResponse.destroy();

          // Không cho phép Client chuyển hướng
          res.writeHead(403, {
            "Content-Type": "application/json",
          });

          res.end(
            JSON.stringify({
              status: "BLOCKED",
              reason: "HTTP redirect is not allowed",
            }),
          );

          return;
        }

        // 7.2. Chuẩn bị Response Header
        record("ALLOWED", statusCode);
        console.log("[GATEWAY] ALLOWED:", method);
        const responseHeaders = {
          ...backendResponse.headers,
        };

        const connectionTokens = String(responseHeaders.connection ?? "")
          .split(",")
          .map((value) => value.trim().toLowerCase());

        for (const name of [
          SESSION_HEADER,
          ...connectionTokens,
          "connection",
          "keep-alive",
          "transfer-encoding",
          "upgrade",
          "te",
          "trailer",
        ]) {
          delete responseHeaders[name];
        }

        // 7.3. Trả Response về Client
        res.writeHead(statusCode, responseHeaders);

        // Header đã gửi. Nếu Backend ngắt giữa chừng, pipeline đóng
        // response còn dang dở để client nhận biết lỗi ngay.
        pipeline(backendResponse, res, (error) => {
          if (error) upstream.destroy();
        });
      },
    );

    // 8. Xử lý Timeout
    let timedOut = false;
    upstream.on("timeout", () => {
      timedOut = true;
      upstream.destroy(new Error("Backend timeout"));
    });

    // 9. Xử lý lỗi kết nối Backend
    upstream.on("error", () => {
      if (res.headersSent || res.destroyed) {
        res.destroy();
        return;
      }

      // Đã được phép chuyển tiếp nhưng Backend không trả HTTP response.
      record("ALLOWED");
      res.writeHead(timedOut ? 504 : 502, {
        "Content-Type": "application/json",
      });

      res.end(
        JSON.stringify({
          status: "BAD_GATEWAY",
        }),
      );
    });

    req.on("aborted", () => {
      upstream.destroy();
    });
    res.on("close", () => {
      if (!res.writableFinished) upstream.destroy();
    });

    // 10. Chuyển tiếp Request Body
    req.pipe(upstream);
  });
}
