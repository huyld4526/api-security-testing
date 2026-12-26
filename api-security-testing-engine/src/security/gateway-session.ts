import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { Server } from "node:http";

import type { GatewayEvent, GatewaySession } from "../shared/gateway.types.js";
import type { TestingScope } from "../shared/scope.types.js";
import { createScopeGateway, SESSION_HEADER } from "./scope.gateway.js";

interface PlannedRequest {
  method: string;
  target: URL;
}

export interface GatewayRoute {
  url: string;
  header: { key: string; value: string };
}

// Chỉ cấp origin của listener đang mở cho chính route do Gateway tạo ra.
// Không lấy đích kết nối từ URL do bên gọi cung cấp.
const activeOrigins = new WeakMap<GatewayRoute, string>();
export function gatewayOrigin(route: GatewayRoute) {
  return activeOrigins.get(route);
}

async function close(server: Server) {
  if (!server.listening) return;
  const closed = once(server, "close");
  server.close();
  server.closeAllConnections();
  await closed;
}

// Mỗi execution sở hữu một listener cho mỗi origin đã duyệt.
// Không dùng chung cổng, bảng mã hoặc danh sách quyết định giữa các lần chạy.
export async function withScopeGateways<T>(
  requests: PlannedRequest[],
  scope: TestingScope,
  execute: (routes: GatewayRoute[], events: GatewayEvent[]) => Promise<T>,
): Promise<T> {
  const servers: Server[] = [];
  const events: GatewayEvent[] = [];
  const gateways = new Map<string, { origin: string; session: GatewaySession }>();
  const routes: GatewayRoute[] = [];

  try {
    for (const [requestIndex, { target, method }] of requests.entries()) {
      // GĐ 3 chỉ chạy HTTP loopback, không phân giải tên miền.
      if (target.hostname !== "127.0.0.1" || target.protocol !== "http:") {
        throw new Error("LOCAL_HTTP_TARGET_REQUIRED");
      }
      let gateway = gateways.get(target.origin);
      if (!gateway) {
        const session: GatewaySession = { pending: new Map(), events };
        const server = createScopeGateway(target.origin, scope, session);
        servers.push(server);
        server.listen(0, "127.0.0.1");
        await once(server, "listening");
        const address = server.address();
        if (!address || typeof address === "string") throw new Error("GATEWAY_START_FAILED");
        gateway = { origin: `http://127.0.0.1:${address.port}`, session };
        gateways.set(target.origin, gateway);
      }
      const key = randomUUID();
      const path = target.pathname + target.search;
      gateway.session.pending.set(key, { requestIndex, method, path });
      const route = {
        url: gateway.origin + path,
        header: { key: SESSION_HEADER, value: key },
      };
      activeOrigins.set(route, gateway.origin);
      routes.push(route);
    }
    // await giữ listener sống tới khi Newman đã hoàn tất hoặc báo lỗi.
    return await execute(routes, events);
  } finally {
    for (const route of routes) activeOrigins.delete(route);
    await Promise.all(servers.map(close));
  }
}
