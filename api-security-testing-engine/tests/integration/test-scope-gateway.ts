import assert from "node:assert/strict";
import { once } from "node:events";
import http from "node:http";
import { test } from "node:test";

import { createScopeGateway } from "../../src/security/scope.gateway.js";
import type { TestingScope } from "../../src/shared/scope.types.js";

const host = "127.0.0.1";
const servers: http.Server[] = [];

async function listen(server: http.Server) {
  servers.push(server);
  server.listen(0, host);
  await once(server, "listening");
  const address = server.address();
  assert(address && typeof address !== "string");
  return `http://${host}:${address.port}`;
}

async function close(server: http.Server) {
  if (!server.listening) return;
  const closed = once(server, "close");
  server.close();
  server.closeAllConnections();
  await closed;
}

async function cleanup() {
  await Promise.all(servers.map(close));
}

type Hit = {
  path: string;
  method: string;
  headers: http.IncomingHttpHeaders;
  body: string;
};

const hits: Hit[] = [];
let redirectHits = 0;
let redirectOrigin: string;
let interrupted: http.ServerResponse | undefined;

const backend = http.createServer(async (req, res) => {
  // Đếm ngay lúc nhận header, kể cả khi body chưa hoàn tất.
  const hit: Hit = {
    path: req.url ?? "",
    method: req.method ?? "",
    headers: req.headers,
    body: "",
  };
  hits.push(hit);
  req.setEncoding("utf8");
  for await (const chunk of req) hit.body += chunk;

  switch (hit.path) {
    case "/api/redirect":
      res.writeHead(302, { Location: "/api/landing" });
      break;
    case "/api/other":
      res.writeHead(307, { Location: redirectOrigin + "/landing" });
      break;
    case "/api/headers":
      res.setHeader("Connection", "X-Response-Hop");
      res.setHeader("X-Response-Hop", "remove");
      res.setHeader("X-End", "keep");
      break;
    case "/api/404":
      res.statusCode = 404;
      break;
    case "/api/500":
      res.statusCode = 500;
      break;
    case "/api/partial":
      interrupted = res;
      res.writeHead(200, { "Content-Length": 100 });
      res.write("partial");
      return;
  }
  res.end(hit.path);
});

async function main() {
  const target = await listen(backend);
  redirectOrigin = await listen(http.createServer((_req, res) => {
    redirectHits++;
    res.end();
  }));
  const scope: TestingScope = {
    allowedOrigins: [target],
    allowedMethods: ["GET", "POST"],
    allowedPaths: ["/api"],
  };
  const gateway = createScopeGateway(target, scope);
  const origin = await listen(gateway);

  function send(
    path: string,
    method = "GET",
    headers: http.OutgoingHttpHeaders = {},
    body = "",
    destination = origin,
  ) {
    return new Promise<{
      status: number;
      headers: http.IncomingHttpHeaders;
      body: string;
    }>((resolve, reject) => {
      const req = http.request(destination, {
        path, method, headers, agent: false,
      }, (res) => {
        let data = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          data += chunk;
          // Chỉ ngắt sau khi client đã nhận một phần response.
          if (path === "/api/partial") interrupted?.destroy();
        });
        res.on("error", reject);
        res.on("aborted", () => reject(new Error("Response aborted")));
        res.on("end", () => resolve({
          status: res.statusCode ?? 0,
          headers: res.headers,
          body: data,
        }));
      });
      req.setTimeout(3000, () => req.destroy(new Error("Client timeout")));
      req.on("error", reject);
      req.end(body);
    });
  }

  await test("TC-GW-01 Khởi tạo target hợp lệ", () => {
    assert(gateway.listening);
  });
  await test("TC-GW-02 Target ngoài scope", () => {
    assert.throws(() => createScopeGateway(redirectOrigin, scope), /Invalid gateway target/);
  });
  await test("TC-GW-03 Không hỗ trợ HTTPS ở Gateway HTTP", () => {
    const https = target.replace("http:", "https:");
    assert.throws(() => createScopeGateway(https, {
      ...scope, allowedOrigins: [https],
    }), /Invalid gateway target/);
  });
  await test("TC-GW-04 GET chuyển tiếp đúng một lần", async () => {
    const response = await send("/api/users");
    assert.equal(response.status, 200);
    assert.equal(response.body, "/api/users");
    assert.equal(hits.length, 1);
    assert.equal(hits[0].method, "GET");
  });
  await test("TC-GW-05 POST giữ nguyên JSON", async () => {
    const body = JSON.stringify({ name: "Dữ liệu mẫu" });
    const response = await send("/api/items", "POST", {
      "Content-Type": "application/json",
    }, body);
    assert.equal(response.status, 200);
    const hit = hits.at(-1)!;
    assert.equal(hit.method, "POST");
    assert.equal(hit.headers["content-type"], "application/json");
    assert.equal(hit.body, body);
  });
  await test("TC-GW-06 Giữ nguyên query", async () => {
    const path = "/api/search?q=a%20b&id=1&id=2";
    assert.equal((await send(path)).body, path);
    assert.equal(hits.at(-1)?.path, path);
  });

  for (const [id, name, path, method, status] of [
    ["07", "Path ngoài scope", "/api-other", "GET", 403],
    ["08", "Method ngoài scope", "/api/items", "DELETE", 403],
    ["09", "Path sai định dạng", "//invalid", "GET", 400],
    ["10", "Path mã hóa", "/api/a%2Fb", "GET", 403],
  ] as const) {
    await test(`TC-GW-${id} ${name}`, async () => {
      const before = hits.length;
      const response = await send(path, method);
      assert.equal(hits.length - before, 0);
      assert.equal(response.status, status);
      assert.equal(JSON.parse(response.body).status,
        status === 400 ? "INVALID_REQUEST" : "BLOCKED");
    });
  }

  await test("TC-GW-11 Ghi lại Host theo target", async () => {
    const response = await send("/api/host", "GET", { Host: "127.0.0.1:1" });
    assert.equal(response.status, 200);
    assert.equal(hits.at(-1)?.headers.host, new URL(target).host);
  });
  await test("TC-GW-12 Lọc hop-by-hop hai chiều", async () => {
    const response = await send("/api/headers", "GET", {
      Connection: "X-Request-Hop",
      "X-Request-Hop": "remove",
      "X-End": "keep",
    });
    const headers = hits.at(-1)!.headers;
    assert.equal(headers["x-request-hop"], undefined);
    assert.equal(headers["x-end"], "keep");
    assert.equal(response.headers["x-response-hop"], undefined);
    assert.equal(response.headers["x-end"], "keep");
  });

  for (const [id, path] of [["13", "/api/redirect"], ["14", "/api/other"]]) {
    await test(`TC-GW-${id} Chặn redirect từ ${path}`, async () => {
      const before = hits.length;
      const response = await send(path);
      assert.equal(response.status, 403);
      assert.equal(response.headers.location, undefined);
      assert.equal(JSON.parse(response.body).status, "BLOCKED");
      assert.deepEqual(hits.slice(before).map(hit => hit.path), [path]);
      assert.equal(redirectHits, 0);
    });
  }
  for (const [id, status] of [[15, 404], [16, 500]]) {
    await test(`TC-GW-${id} Giữ nguyên HTTP ${status}`, async () => {
      const path = `/api/${status}`;
      const response = await send(path);
      assert.equal(response.status, status);
      assert.equal(response.body, path);
    });
  }
  await test("TC-GW-17 Backend dừng trả 502", async () => {
    const offline = http.createServer();
    const url = await listen(offline);
    const proxy = await listen(createScopeGateway(url, {
      ...scope, allowedOrigins: [url],
    }));
    await close(offline);
    const response = await send("/api", "GET", {}, "", proxy);
    assert.equal(response.status, 502);
    assert.deepEqual(JSON.parse(response.body), { status: "BAD_GATEWAY" });
  });
  await test("TC-GW-18 Backend ngắt giữa response, Gateway vẫn hoạt động", async () => {
    await assert.rejects(send("/api/partial"), /Response aborted/);
    assert.equal((await send("/api/recovery")).status, 200);
  });
  await test("TC-GW-19 Chuỗi request xen kẽ", async () => {
    const before = hits.length;
    const expected: string[] = [];
    for (let i = 0; i < 10; i++) {
      const allowed = i % 2 === 0;
      const path = allowed ? `/api/${i}` : `/outside/${i}`;
      if (allowed) expected.push(path);
      assert.equal((await send(path)).status, allowed ? 200 : 403);
    }
    assert.deepEqual(hits.slice(before).map(hit => hit.path), expected);
  });
  await test("TC-GW-20 Đóng toàn bộ server và đối chiếu số request", async () => {
    await cleanup();
    assert(servers.every(server => !server.listening));
    assert.equal(redirectHits, 0);
    // Đối chiếu cả các request đến muộn sau lần kiểm tra từng ca.
    assert.deepEqual(hits.map(hit => hit.path), [
      "/api/users", "/api/items", "/api/search?q=a%20b&id=1&id=2",
      "/api/host", "/api/headers", "/api/redirect", "/api/other",
      "/api/404", "/api/500", "/api/partial", "/api/recovery",
      "/api/0", "/api/2", "/api/4", "/api/6", "/api/8",
    ]);
    console.log(`Backend: ${hits.length}, redirect target: ${redirectHits}`);
  });
}

try {
  await main();
} finally {
  await cleanup();
}
