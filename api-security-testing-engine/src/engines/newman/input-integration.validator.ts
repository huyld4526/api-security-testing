import { validateHeaderValue } from "node:http";
import { z } from "zod";
import { batch, maxRequests } from "../../isolation/plan.js";
import type { PostmanItem, PostmanRequest, PostmanVariable } from "./collection.types.js";
import type { ExecutionPolicy } from "../../shared/execution-policy.types.js";
import type { ApprovedRoute, Target } from "../../shared/target.types.js";
import {
  buildVariableMap, hasUnresolvedVariables, MAX_RESOLVED_BYTES, resolveVariables,
} from "./variable-resolver.js";
import { strictBoundedJson } from "../../shared/input-limits.js";
import { collectionSchema, environmentSchema } from "./input.validator.js";
import { isStaticHttpUrl, matchesRawUrl } from "./postman-url.validator.js";
import {
  policySchema, validateScopePolicy, type ScopePolicyContext, type ScopePolicyValidationResult,
} from "../../security/scope-policy.validator.js";
import { referenceSchema, routeSchema } from "../../security/target.validator.js";

export interface InputIntegrationContext extends ScopePolicyContext {
  readonly policy: ExecutionPolicy;
}

type InputIssue = "INVALID_INPUT" | "PROTECTED_TARGET_VARIABLE" | "UNSUPPORTED_FEATURE"
  | "UNRESOLVED_VARIABLE" | "INVALID_URL" | "BASE_URL_MISMATCH" | "INVALID_LIMITS";
export type InputIntegrationResult = ScopePolicyValidationResult | { valid: false; code: InputIssue };
type IntegratedRequest = ApprovedRoute & { readonly target: Target };

const inputSchema = strictBoundedJson.pipe(z.strictObject({
  collection: collectionSchema,
  environment: environmentSchema,
  scopeReference: referenceSchema,
}));
const enginePolicy = strictBoundedJson.pipe(policySchema);
const noAuth = z.strictObject({ type: z.literal("noauth") });
const { headers, body } = batch.element.shape;

function declaresTarget(variables: PostmanVariable[] = []) {
  return variables.some(({ key }) => /^(url|url_mail)$/i.test(key.trim()));
}

// Schema Postman bảo toàn metadata. Chỉ diễn giải các trường tĩnh đã hỗ trợ.
function supported(node: Record<string, unknown>): boolean {
  return (node.event === undefined || (Array.isArray(node.event) && !node.event.length)) &&
    (node.auth == null || noAuth.safeParse(node.auth).success) &&
    !["script", "events", "proxy", "certificate", "protocolProfileBehavior", "target",
      "scope", "scopeReference", "policy", "grant", "subjectId", "now"].some(key => Object.hasOwn(node, key));
}

// Dùng lại schema header và body của lô tĩnh, không dựng plan hoặc cấp mã request.
function staticPayload(request: PostmanRequest): boolean {
  if (typeof request.header === "string") return false;
  for (const entry of request.header ?? []) {
    if (entry.disabled) continue;
    const checked = headers.element.safeParse({ key: entry.key, value: entry.value });
    if (!checked.success) return false;
    try {
      validateHeaderValue(checked.data.key, checked.data.value);
    } catch {
      return false;
    }
  }
  const payload = request.body;
  if (!payload || payload.disabled) return true;
  if (["file", "formdata", "urlencoded", "graphql"].some(key => Object.hasOwn(payload, key))) return false;
  return body.safeParse({ mode: payload.mode, raw: payload.raw }).success;
}

function resolveRoute(
  request: PostmanRequest, variables: Map<string, string>, target: Target,
): ApprovedRoute | InputIssue {
  const { url } = request;
  if (!supported(request) || request.variable !== undefined || !staticPayload(request)) {
    return "UNSUPPORTED_FEATURE";
  }
  if (typeof url !== "string") {
    if (declaresTarget(url.variable)) return "PROTECTED_TARGET_VARIABLE";
    if (url.variable?.length || url.query?.length || url.hash !== undefined) return "UNSUPPORTED_FEATURE";
  }
  const resolve = (text: string) => resolveVariables(text, variables);
  const raw = resolve(typeof url === "string" ? url : url.raw);
  const method = resolve(request.method);
  if (hasUnresolvedVariables(raw) || hasUnresolvedVariables(method)) return "UNRESOLVED_VARIABLE";
  const verb = routeSchema.shape.method.safeParse(method);
  if (!verb.success) return "INVALID_INPUT";
  if (Buffer.byteLength(raw) > MAX_RESOLVED_BYTES || !isStaticHttpUrl(raw) ||
      (typeof url !== "string" && !matchesRawUrl(url, resolve))) return "INVALID_URL";

  // Chặn cả userinfo rỗng, dấu ? hoặc # trống và các dạng URL bị parser viết lại.
  const parsed = URL.parse(raw);
  if (!parsed || (raw !== parsed.origin && raw !== parsed.origin + parsed.pathname)) return "INVALID_URL";
  if (parsed.origin !== target.baseUrl) return "BASE_URL_MISMATCH";
  // Với host dạng {{url}}, matchesRawUrl của mock cho phép biến chứa
  // cả prefix API. G10.5 yêu cầu phần host và cổng chỉ tạo đúng origin.
  if (typeof url !== "string" && url.host !== undefined && url.protocol === undefined) {
    const host = resolve(Array.isArray(url.host) ? url.host.join(".") : url.host);
    const port = url.port === undefined ? "" : ":" + resolve(url.port);
    if (host + port !== parsed.origin) return "INVALID_URL";
  }
  return { method: verb.data, path: parsed.pathname };
}

// Giữ hợp đồng GĐ 10.5. Quyết định riêng lẻ không đủ để lập kế hoạch.
export async function validateIntegratedInput(
  input: unknown,
  context: InputIntegrationContext,
): Promise<InputIntegrationResult> {
  const result = await readValidatedInput(input, context);
  return result.valid ? { valid: true } : result;
}

// Chỉ dùng nội bộ. Giữ đúng bản sao Policy và lô đã phân giải trước khi
// chờ nguồn phê duyệt, tránh đọc lại dữ liệu có thể đã thay đổi.
export async function readValidatedInput(
  input: unknown,
  context: InputIntegrationContext,
): Promise<Extract<InputIntegrationResult, { valid: false }> |
  { valid: true; policy: ExecutionPolicy; requests: readonly IntegratedRequest[]; routeOnly: boolean }> {
  try {
    const parsed = inputSchema.safeParse(input);
    if (!parsed.success) return { valid: false, code: "INVALID_INPUT" };
    const checked = enginePolicy.safeParse(context.policy);
    if (!checked.success) return { valid: false, code: "INVALID_INPUT" };
    const policy = checked.data;
    const { collection, environment, scopeReference } = parsed.data;
    if (declaresTarget(collection.variable) || declaresTarget(environment.values)) {
      return { valid: false, code: "PROTECTED_TARGET_VARIABLE" };
    }
    if (!supported(collection) || !supported(environment)) return { valid: false, code: "UNSUPPORTED_FEATURE" };

    // Origin này mới là ứng viên. G10.4 còn phải đối chiếu với nguồn hiện hành.
    const { projectId, targetId, targetRevision, baseUrl } = policy.scope;
    const target = { projectId, targetId, targetRevision, baseUrl };
    const variables = buildVariableMap(collection.variable, environment.values);
    variables.set("url", baseUrl);
    const requests: IntegratedRequest[] = [];
    let routeOnly = true;

    function visit(items: PostmanItem[]): InputIssue | undefined {
      for (const item of items) {
        if (declaresTarget(item.variable)) return "PROTECTED_TARGET_VARIABLE";
        if (!supported(item) || item.variable?.length) return "UNSUPPORTED_FEATURE";
        if (item.item) {
          const issue = visit(item.item);
          if (issue) return issue;
        } else if (item.request) {
          if (requests.length >= maxRequests) return "INVALID_LIMITS";
          const route = resolveRoute(item.request, variables, target);
          if (typeof route === "string") return route;
          // GĐ 10.7 chỉ đăng ký tuyến. Ghi nhận từ chính bản đã xét, kể cả
          // payload tắt, để không phải đọc lại Collection sau khi chờ nguồn.
          const { header, body } = item.request;
          if (header?.length || body != null) routeOnly = false;
          requests.push({ target, ...route });
        } else return "INVALID_INPUT";
      }
    }

    const issue = visit(collection.item);
    if (issue) return { valid: false, code: issue };
    // Một lần xét chung cho mọi request, không đọc Scope riêng cho từng URL.
    const decision = await validateScopePolicy({ scopeReference, policy, requests }, context);
    return decision.valid ? { valid: true, policy, requests, routeOnly } : decision;
  } catch {
    return { valid: false, code: "UNAVAILABLE" };
  }
}
