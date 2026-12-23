import { open } from "node:fs/promises";
import { validateHeaderName, validateHeaderValue } from "node:http";
import { randomUUID } from "node:crypto";

import { defaultScope } from "../config/scope.config.js";
import { profiles, batch, type Batch } from "../isolation/plan.js";
import { runInDocker } from "../isolation/execution.js";
import { validateScope } from "../validators/scope.validator.js";
import type { FailureCode, NewmanExecution, NewmanResult, StaticReport } from "../types/newman.types.js";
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

// Runner chỉ chuyển phần dữ liệu tĩnh được hỗ trợ vào Newman.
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
  return { headers, body: { mode: "raw" as const, raw: body.raw } };
}

// Phân biệt quyết định policy, lỗi vận chuyển và lỗi đối chiếu bằng chứng.
export function summarize(
  report: StaticReport,
  events: GatewayEvent[],
  plan: Batch,
): NewmanResult {
  const byIndex = new Map(events.map(event => [event.requestIndex, event]));
  const executions = plan.map(({ method }, index): NewmanExecution => {
    const observed = report.observations[index];
    const event = byIndex.get(index) ?? null;
    let failureCode: FailureCode | null = null;
    if (observed?.timedOut) failureCode = "REQUEST_TIMEOUT";
    else if (!event) failureCode = "GATEWAY_UNAVAILABLE";
    else if (event.decision === "BLOCKED") failureCode = "GATEWAY_BLOCKED";
    else if (event.decision === "REDIRECT_BLOCKED") failureCode = "REDIRECT_BLOCKED";
    else if (event.backendStatusCode === null) {
      failureCode = observed?.statusCode === 504 ? "REQUEST_TIMEOUT" : "UPSTREAM_ERROR";
    }
    else if (!observed?.matched || observed.method !== method ||
        observed.requestIndex !== index || observed.statusCode !== event.backendStatusCode ||
        events[index] !== event) failureCode = "EVIDENCE_MISMATCH";

    return {
      name: `Request ${index + 1}`,
      method, url: null,
      statusCode: observed?.statusCode ?? null,
      responseTime: observed?.responseTime ?? null,
      gateway: event,
      status: failureCode ? "FAILED" : "NO_TESTS",
      failureCode,
      assertions: [],
    };
  });
  const mismatch = !plan.length || events.length !== plan.length ||
    report.observations.length !== plan.length || byIndex.size !== plan.length;
  const failureCode = executions.find(e => e.failureCode)?.failureCode ??
    (mismatch ? "EVIDENCE_MISMATCH" :
      report.failures || report.failed ? "NEWMAN_EXECUTION_FAILED" : null);
  return {
    status: failureCode ? "FAILED" : "PASSED",
    failureCode,
    requests: { total: report.observations.length, failed: report.failed },
    // Luồng tổng quát chỉ chấp nhận request tĩnh. Fixture GĐ 4 có báo cáo riêng.
    assertions: { total: 0, passed: 0, failed: 0, skipped: 0 },
    duration: report.duration,
    averageResponseTime: report.averageResponseTime,
    gateway: {
      allowed: events.filter(e => e.decision === "ALLOWED").length,
      blocked: events.filter(e => e.decision === "BLOCKED").length,
      redirectBlocked: events.filter(e => e.decision === "REDIRECT_BLOCKED").length,
      events,
    },
    executions,
  };
}

export async function prepareNewman(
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

  return { plan, scope };
}

// Điểm vào chung chỉ thực thi trong Docker. Không nhận tùy chọn tắt cô lập.
export async function runNewman(
  collectionPath: string | PostmanCollection,
  environmentPath: string | PostmanEnvironment,
  approvedScope: TestingScope = defaultScope,
): Promise<NewmanResult> {
  const { plan } = await prepareNewman(collectionPath, environmentPath, approvedScope);
  const allowed = (policy: TestingScope) => plan.every(({ target, method }) =>
    validateScope(target.href, method, policy).allowed);
  const profile = allowed(profiles.engine) ? "engine" : allowed(profiles.mock) ? "mock" : null;
  if (!profile) throw new Error("ISOLATED_SCOPE_REQUIRED");

  const result = batch.safeParse(plan.map(({ target, ...payload }) => ({
    ...payload, key: randomUUID(), path: target.pathname + target.search,
  })));
  if (!result.success || Buffer.byteLength(JSON.stringify(result.data)) > MAX_INPUT_BYTES) {
    throw new Error("INVALID_EXECUTION_PLAN");
  }
  const { report, events } = await runInDocker(profile, result.data);
  return summarize(report, events, result.data);
}
