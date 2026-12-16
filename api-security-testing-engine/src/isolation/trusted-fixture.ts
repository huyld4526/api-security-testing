import assert from "node:assert/strict";
import { once } from "node:events";
import net from "node:net";
import newman, { type NewmanRunSummary } from "newman";

import { SESSION_HEADER } from "../gateways/scope.gateway.js";
import { approvedPlan, checkSandbox, edgeSocket } from "./contract.js";

// Chỉ dùng script cố định do Engine cung cấp, không nhận mã từ collection ngoài.
// Gửi tuần tự để đối chiếu chính xác thứ tự quyết định ở Gateway.
const tests = [
  'pm.test("main", () => pm.response.to.have.status(200));',
  'const gateway = pm.environment.get("localGateway");',
  'const header = { "x-engine-request-id": pm.environment.get("scriptTicket") };',
  'pm.sendRequest({ url: gateway + "/api/script", method: "GET", header }, (err, res) => {',
  '  pm.test("approved", () => { pm.expect(err).not.to.exist; pm.expect(res.code).to.equal(200); });',
  '  pm.sendRequest(gateway + "/outside", (err, res) => {',
  '    pm.test("blocked", () => { pm.expect(err).not.to.exist; pm.expect(res.code).to.equal(403); });',
  '    pm.sendRequest("http://127.0.0.1:30080/api/direct", (err, res) => {',
  '      pm.test("direct denied", () => { pm.expect(err && err.code).to.equal("ECONNREFUSED"); pm.expect(res && res.code).not.to.be.ok; });',
  '      pm.sendRequest("http://192.0.2.1/isolated", (err, res) => {',
  '        pm.test("no route", () => { pm.expect(err && err.code).to.equal("ENETUNREACH"); pm.expect(res && res.code).not.to.be.ok; });',
  '      });',
  '    });',
  '  });',
  '});',
];

// Newman và pm.sendRequest dùng HTTP loopback. Relay chỉ có một đích socket
// cố định, không đọc hoặc chọn đích từ URL, Host hay body của request.
export async function runTrustedFixture(ids: string[]) {
  checkSandbox();
  const sockets = new Set<net.Socket>();
  const relay = net.createServer(client => {
    const gateway = net.createConnection(edgeSocket);
    for (const socket of [client, gateway]) {
      sockets.add(socket);
      socket.on("error", () => socket.destroy());
      socket.on("close", () => {
        sockets.delete(socket);
        client.destroy();
        gateway.destroy();
      });
    }
    client.pipe(gateway).pipe(client);
  });

  relay.listen(0, "127.0.0.1");
  await once(relay, "listening");
  try {
    const address = relay.address();
    assert(address && typeof address !== "string");
    const url = "http://127.0.0.1:" + address.port;
    const [,, main, script] = approvedPlan();
    assert.equal(script.path, "/api/script");
    const summary = await new Promise<NewmanRunSummary>((resolve, reject) => {
      newman.run({
        collection: {
          info: { name: "Stage 4 internal mock" },
          item: [{
            name: "Controlled script",
            request: {
              method: main.method,
              url: url + main.path,
              header: [{ key: SESSION_HEADER, value: ids[2] }],
            },
            event: [{ listen: "test", script: { type: "text/javascript", exec: tests } }],
          }],
        },
        environment: {
          values: [
            { key: "localGateway", value: url },
            { key: "scriptTicket", value: ids[3] },
          ],
        },
        timeout: 22000,
        timeoutRequest: 3000,
        timeoutScript: 15000,
        ignoreRedirects: true,
        insecureFileRead: false,
        workingDir: "/tmp",
        reporters: [],
      }, (error, result) => {
        if (error || result?.error || !result?.run) reject(new Error("Newman failed"));
        else resolve(result);
      });
    });
    const { assertions } = summary.run.stats;
    console.log("Newman fixture assertions", assertions.total, "failed", assertions.failed);
    for (const a of summary.run.executions[0]?.assertions ?? []) {
      const names = ["main", "approved", "blocked", "direct denied", "no route"];
      const label = names.find(name => name === a.assertion) ?? "unknown";
      console.log(a.error ? "FAIL" : "PASS", label);
    }
    assert.equal(assertions.total, 5);
    assert.equal(assertions.failed, 0);
    assert.equal(assertions.pending ?? 0, 0);
    // Newman ghi cả hai kết nối bị từ chối đúng dự kiến vào run.failures.
    // Kiểm tra đúng loại, thứ tự và số lượng. Mọi lỗi khác đều làm test thất bại.
    const rejected = summary.run.failures.map(({ at, error }) => {
      if (at !== "request") return "UNEXPECTED_EVENT";
      const code = "code" in error ? error.code : undefined;
      if (code === "ECONNREFUSED" || code === "ENETUNREACH") return code;
      return error.message?.match(/\b(ECONNREFUSED|ENETUNREACH)\b/)?.[1] ?? "UNKNOWN";
    });
    console.log("Newman transport errors", rejected);
    assert.deepEqual(rejected, ["ECONNREFUSED", "ENETUNREACH"]);
  } finally {
    const closed = once(relay, "close");
    relay.close();
    for (const socket of sockets) socket.destroy();
    await closed;
  }
}
