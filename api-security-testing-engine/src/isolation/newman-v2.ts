import newman, { type NewmanRunSummary } from "newman";
import { z } from "zod";
import { SESSION_HEADER } from "../gateways/scope.gateway.js";
import { withNewmanAdapter } from "./newman-v2-adapter.js";
import { limits, readMessage } from "./plan.js";
import { runtimeRouteV2 } from "./runtime-contract.js";
import { localLab } from "./lab-profile.js";
import { verifyIsolation } from "./verify-runner.js";

const job = z.strictObject({
  route: runtimeRouteV2,
  timeoutMs: z.int().positive().max(limits.request),
});
const assertionName = "Expected status 200";

// Mỗi worker chỉ chạy một item. Không nhận Collection, script, auth,
// biến, header hoặc body từ stdin. Host giữ thứ tự và deadline của cả lô.
async function main() {
  const { route, timeoutMs } = job.parse(await readMessage());
  const end = performance.now() + timeoutMs;
  const watchdog = setTimeout(() => process.exit(1), timeoutMs);
  const remaining = () => {
    const ms = Math.floor(end - performance.now());
    if (ms <= 0) throw new Error("ADAPTER_TIMEOUT");
    return ms;
  };
  try {
    await verifyIsolation();
    const { status, result } = await withNewmanAdapter(route, remaining(), (url, agent) =>
      new Promise<NewmanRunSummary>((resolve, reject) => {
        const item = {
          id: route.requestKey, name: "Controlled GET",
          request: { method: route.method, url, header: [
            { key: "Connection", value: "close" }, { key: SESSION_HEADER, value: route.requestKey },
          ] },
          event: [{ listen: "test", script: { type: "text/javascript", exec: [
            'pm.test("Expected status 200", function () { pm.response.to.have.status(200); });',
          ] } }],
        };
        const ms = remaining();
        newman.run({
          collection: { info: { name: "Controlled v2" }, item: [item] },
          reporters: [], timeout: ms, timeoutRequest: ms, timeoutScript: Math.min(ms, limits.script),
          ignoreRedirects: true, insecureFileRead: false, requestAgents: { http: agent },
        }, (err, summary) => {
          const execution = summary?.run?.executions?.[0];
          if (err || summary?.error || !execution || execution.item?.id !== item.id ||
              execution.request?.method !== route.method || execution.request.url?.toString() !== url) {
            reject(new Error("NEWMAN_FAILED"));
          } else resolve(summary);
        });
      }));
    const { executions, stats, failures } = result.run;
    const { response, assertions } = executions[0];
    const failed = status === 200 ? 0 : 1;
    if (executions.length !== 1 || response?.code !== status || response.stream?.length !== 0 ||
        stats.requests.total !== 1 || stats.requests.pending !== 0 || stats.requests.failed !== 0 ||
        stats.assertions.total !== 1 || stats.assertions.pending !== 0 || stats.assertions.failed !== failed ||
        assertions.length !== 1 || assertions[0].assertion !== assertionName || assertions[0].skipped !== false ||
        failures.length !== failed || (failed ? assertions[0].error?.name !== "AssertionError" ||
          failures[0].error?.name !== "AssertionError" : !!assertions[0].error)) {
      throw new Error("INCOMPLETE_NEWMAN_RESULTS");
    }
    remaining();
    process.stdout.write(JSON.stringify({
      index: route.index, statusCode: response.code, assertion: assertions[0].error ? "FAILED" : "PASSED",
      ...(route.origin === localLab.origin ? {
        responseTime: z.number().finite().nonnegative().max(timeoutMs).parse(response.responseTime),
      } : {}),
    }));
  } finally {
    clearTimeout(watchdog);
  }
}

try {
  await main();
} catch {
  // Không đưa lỗi SDK, dữ liệu đầu vào hoặc phản hồi thô ra khỏi Runner.
  process.exitCode = 1;
}
