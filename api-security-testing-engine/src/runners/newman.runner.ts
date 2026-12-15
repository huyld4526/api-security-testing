import { open } from "node:fs/promises";
import { Agent, validateHeaderName, validateHeaderValue } from "node:http";
import newman, { type NewmanRunOptions, type NewmanRunSummary } from "newman";

import { defaultScope } from "../config/scope.config.js";
import { withScopeGateways } from "../gateways/gateway-session.js";
import type {
  PostmanCollection,
  PostmanEnvironment,
  PostmanItem,
  PostmanRequest,
} from "../types/collection.types.js";
import type { GatewayEvent } from "../types/gateway.types.js";
import type { TestingScope } from "../types/scope.types.js";
import { validateCollection } from "../validators/collection.validator.js";
import { MAX_INPUT_BYTES } from "../validators/input-limits.js";
import { validateInput } from "../validators/input.validator.js";

// Giữ API nhận đường dẫn cục bộ. Không giao cho Newman đọc lại file hay URL.
async function readInput(source: string | PostmanCollection | PostmanEnvironment) {
  if (typeof source !== "string") return source;
  try {
    if (/^[a-z][\w+.-]*:\/\/|^[\\/]{2}/i.test(source)) throw new Error();
    const file = await open(source, "r");
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > MAX_INPUT_BYTES) throw new Error();
      return JSON.parse(await file.readFile("utf8")) as unknown;
    } finally {
      await file.close();
    }
  } catch {
    throw new Error("INVALID_LOCAL_INPUT");
  }
}

// GĐ 3 chỉ chuyển phần dữ liệu tĩnh được hỗ trợ vào Newman.
// Không truyền event, proxy, certificate, file hoặc tùy chọn runtime từ input.
function checkFeatures(node: PostmanCollection | PostmanItem | PostmanRequest) {
  if ((Array.isArray(node.event) ? node.event.length : node.event != null) ||
      node.script != null || node.events != null) {
    throw new Error("POSTMAN_SCRIPTS_DISABLED");
  }
  if (node.auth != null && (typeof node.auth !== "object" ||
      !("type" in node.auth) || node.auth.type !== "noauth")) {
    throw new Error("UNSUPPORTED_AUTH");
  }
  if (node.proxy || node.certificate || node.protocolProfileBehavior) {
    throw new Error("UNSUPPORTED_REQUEST_OPTIONS");
  }
}

function staticPayload(request: PostmanRequest) {
  checkFeatures(request);
  if (typeof request.header === "string") throw new Error("UNSUPPORTED_HEADERS");
  const headers = [];
  for (const entry of request.header ?? []) {
    if (entry.disabled) continue;
    const { key, value } = entry;
    if (typeof key !== "string" || typeof value !== "string" ||
        !/^(accept|content-type|accept-language|content-language)$/i.test(key) ||
        value.includes("{{")) {
      throw new Error("UNSUPPORTED_HEADERS");
    }
    try {
      validateHeaderName(key);
      validateHeaderValue(key, value);
    } catch {
      throw new Error("INVALID_HEADER");
    }
    headers.push({ key, value });
  }

  const body = request.body;
  if (!body || body.disabled) return { headers };
  if (body.mode !== "raw" || typeof body.raw !== "string" || body.raw.includes("{{")) {
    throw new Error("UNSUPPORTED_BODY");
  }
  return { headers, body: { mode: "raw", raw: body.raw } };
}

function runStaticCollection(collection: Exclude<NewmanRunOptions["collection"], string>) {
  const agent = new Agent({ keepAlive: false });
  return new Promise<NewmanRunSummary>((resolve, reject) => {
    newman.run({
      collection,
      reporters: [],
      timeoutRequest: 30000,
      timeout: 120000,
      ignoreRedirects: true,
      insecureFileRead: false,
      requestAgents: { http: agent },
    }, (error, summary) => {
      if (error || summary?.error || !summary?.run) {
        reject(new Error("NEWMAN_EXECUTION_FAILED"));
      } else {
        resolve(summary);
      }
    });
  }).catch(() => {
    // Lỗi đồng bộ từ thư viện cũng có thể chứa URL hoặc dữ liệu request.
    throw new Error("NEWMAN_EXECUTION_FAILED");
  }).finally(() => agent.destroy());
}

// Quyết định lấy trực tiếp từ Gateway, không suy luận từ status, header hay body.
function summarize(summary: NewmanRunSummary, events: GatewayEvent[], ids: string[]) {
  const { stats, timings, executions: runs, failures } = summary.run;
  const { total, failed, pending = 0 } = stats.assertions;
  const { started, completed } = timings;
  if (total === undefined || failed === undefined ||
      started === undefined || completed === undefined) {
    throw new Error("INCOMPLETE_NEWMAN_RESULTS");
  }

  const byIndex = new Map(events.map(event => [event.requestIndex, event]));
  const executions = runs.map((execution, index) => {
    const event = byIndex.get(index);
    const matches = execution.item?.id === ids[index] && event !== undefined;
    const assertions = (execution.assertions ?? []).map((assertion) => ({
      name: assertion.assertion,
      status: assertion.skipped ? "SKIPPED" : assertion.error ? "FAILED" : "PASSED",
      error: assertion.error ? "ASSERTION_FAILED" : null,
    }));
    const hasFailure = assertions.some(assertion => assertion.status === "FAILED");
    const hasPassed = assertions.some(assertion => assertion.status === "PASSED");
    const policyFailure = !matches || event.decision !== "ALLOWED" ||
      event.backendStatusCode == null || event.backendStatusCode !== execution.response?.code;
    return {
      name: `Request ${index + 1}`,
      method: execution.request?.method ?? null,
      url: null, // Không xuất URL nội bộ hay query từ collection.
      statusCode: execution.response?.code ?? null,
      responseTime: execution.response?.responseTime ?? null,
      gateway: matches ? event : null,
      status: policyFailure || hasFailure || !execution.response
        ? "FAILED"
        : assertions.length === 0 ? "NO_TESTS" : hasPassed ? "PASSED" : "SKIPPED",
      assertions,
    };
  });
  const complete = runs.length === ids.length && events.length === ids.length &&
    executions.every(entry => entry.status !== "FAILED");
  return {
    status: complete && !failures.length ? "PASSED" : "FAILED",
    requests: { total: stats.requests.total ?? 0, failed: stats.requests.failed ?? 0 },
    assertions: { total, passed: total - failed - pending, failed, skipped: pending },
    duration: completed - started,
    averageResponseTime: timings.responseAverage ?? null,
    gateway: {
      allowed: events.filter(e => e.decision === "ALLOWED").length,
      blocked: events.filter(e => e.decision === "BLOCKED").length,
      redirectBlocked: events.filter(e => e.decision === "REDIRECT_BLOCKED").length,
      events,
    },
    executions,
  };
}

export async function runNewman(
  collectionPath: string | PostmanCollection,
  environmentPath: string | PostmanEnvironment,
  // Chỉ cấu hình phía Engine được cấp scope, không lấy từ collection.
  approvedScope: TestingScope = defaultScope,
) {
  const input = validateInput({
    collection: await readInput(collectionPath),
    environment: await readInput(environmentPath),
    scope: approvedScope,
  });
  if (!input.valid) throw new Error("INPUT_VALIDATION_FAILED");
  const { collection, environment, scope } = input.data;
  const preflight = validateCollection(collection, environment, scope);
  if (!preflight.allowed) throw new Error("PREFLIGHT_BLOCKED");

  checkFeatures(collection);
  const requests: PostmanRequest[] = [];
  function walk(items: PostmanItem[]) {
    for (const item of items) {
      checkFeatures(item);
      if (item.item) walk(item.item);
      if (item.request) requests.push(item.request);
    }
  }
  walk(collection.item);
  if (requests.length !== preflight.totalRequests) throw new Error("PLAN_MISMATCH");
  const plan = requests.map((request, index) => {
    const { url, method } = preflight.results[index];
    return { target: new URL(url), method, ...staticPayload(request) };
  });

  // Không cho phép cấu hình proxy từ môi trường đổi tuyến loopback.
  if (Object.entries(process.env).some(([key, value]) =>
    /^(http|https|all)_proxy$/i.test(key) && value)) {
    throw new Error("PROXY_NOT_SUPPORTED");
  }

  return withScopeGateways(plan, scope, async (routes, events) => {
    const items = routes.map(({ url, header }, index) => ({
      id: header.value,
      name: `Request ${index + 1}`,
      request: {
        url,
        method: plan[index].method,
        header: [...plan[index].headers, header],
        body: plan[index].body,
      },
    }));
    const summary = await runStaticCollection({
      info: { name: "Local gateway execution" },
      item: items,
    });
    return summarize(summary, events, items.map(item => item.id));
  });
}
