import { Agent } from "node:http";
import newman, { type NewmanRunSummary } from "newman";
import { SESSION_HEADER } from "../../security/scope.gateway.js";
import { gatewayOrigin, type GatewayRoute } from "../../security/gateway-session.js";
import { limits, type Batch } from "../../isolation/plan.js";
import { withRelay } from "../../isolation/relay.js";
import { verifyIsolation } from "../../isolation/verify-runner.js";
import { reportSchema, RunnerError, type StaticReport } from "./newman.types.js";

// Hàm nội bộ của container và bộ kiểm thử loopback GĐ 3.
// Dựng lại các trường tĩnh. Không chuyển event, auth, proxy hoặc file sang SDK.
export async function runStaticCollection(
  requests: Batch,
  fixtureRoutes?: GatewayRoute[],
): Promise<StaticReport> {
  if (fixtureRoutes) {
    if (fixtureRoutes.length !== requests.length) throw new RunnerError("ISOLATION_FAILED");
    const origins = fixtureRoutes.map(route => {
      const origin = gatewayOrigin(route);
      if (!origin) throw new RunnerError("ISOLATION_FAILED");
      return origin;
    });
    return invokeNewman(requests, origins);
  }
  await verifyIsolation();
  return withRelay(url => invokeNewman(requests, requests.map(() => url)));
}

async function invokeNewman(
  requests: Batch,
  localOrigins: string[],
): Promise<StaticReport> {
  const items = requests.map(({ key, path, method, headers, body }, index) => {
    const origin = localOrigins[index];
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin)) throw new RunnerError("ISOLATION_FAILED");
    return {
      id: key,
      name: `Request ${index + 1}`,
      request: {
        method,
        url: origin + path,
        header: [...headers, { key: SESSION_HEADER, value: key }],
        body,
      },
    };
  });
  const agent = new Agent({ keepAlive: false });
  let timer: NodeJS.Timeout | undefined;
  try {
    const summary = await new Promise<NewmanRunSummary>((resolve, reject) => {
      timer = setTimeout(() => reject(new RunnerError("EXECUTION_TIMEOUT")), limits.execution);
      newman.run({
        collection: { info: { name: "Static gateway execution" }, item: items },
        reporters: [],
        timeoutRequest: limits.request,
        timeout: limits.execution,
        timeoutScript: limits.script,
        ignoreRedirects: true,
        insecureFileRead: false,
        requestAgents: { http: agent },
      }, (error, result) => {
        if (error || result?.error || !result?.run) {
          const message = String(error?.message ?? result?.error?.message ?? "");
          reject(new RunnerError(/timeout/i.test(message)
            ? (/script/i.test(message) ? "SCRIPT_TIMEOUT" : "EXECUTION_TIMEOUT")
            : "NEWMAN_EXECUTION_FAILED"));
        } else resolve(result);
      });
    });

    const { stats, timings, executions, failures } = summary.run;
    if (timings.started === undefined || timings.completed === undefined ||
        stats.assertions.total !== 0 || stats.requests.total !== executions.length) {
      throw new RunnerError("INCOMPLETE_NEWMAN_RESULTS");
    }
    // Chỉ đưa các trường cần đối chiếu ra khỏi tiến trình Newman.
    const observations = executions.map((run, index) => {
      const expected = items[index];
      const error = (run as { requestError?: { code?: string } }).requestError;
      return {
        requestIndex: index,
        method: run.request?.method,
        statusCode: run.response?.code ?? null,
        responseTime: run.response?.responseTime ?? null,
        matched: !!expected && run.item?.id === expected.id &&
          run.request?.method === expected.request.method &&
          run.request?.url?.toString() === expected.request.url,
        timedOut: error?.code === "ETIMEDOUT" || error?.code === "ESOCKETTIMEDOUT",
      };
    });
    return reportSchema.parse({
      observations,
      duration: timings.completed - timings.started,
      averageResponseTime: Number.isFinite(timings.responseAverage) ? timings.responseAverage : null,
      failed: stats.requests.failed ?? 0,
      failures: failures.length,
    });
  } catch (error) {
    if (error instanceof RunnerError) throw error;
    throw new RunnerError("NEWMAN_EXECUTION_FAILED");
  } finally {
    clearTimeout(timer);
    agent.destroy();
  }
}
