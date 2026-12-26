import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { tcpPath, type TcpTarget } from "../../isolation/tcp-policy.js";
import { origin } from "../../isolation/contract.js";
import { canonicalJson } from "../../isolation/runtime-policy.js";
import { payloadSchema, scenarioResponse, scenarioRoute, tcpFields, type ScenarioResponse } from "../../isolation/scenario-wire.js";
import { maxRequests } from "../../isolation/plan.js";
import type { ExecutionPlan } from "../../shared/execution-policy.types.js";
import type { PostmanItem, PostmanEvent, PostmanRequest } from "./collection.types.js";
import { strictBoundedJson } from "../../shared/input-limits.js";
import { collectionSchema, environmentSchema } from "./input.validator.js";
import { matchesRawUrl } from "./postman-url.validator.js";
import { referenceSchema } from "../../security/target.validator.js";
import { createExecutionPlan } from "../../core/execution-plan.js";
import type { RuntimeContext } from "../../security/runtime-authorization.js";
import { compileRules, metadataId, type Rules } from "./scenario-rules.js";
import { requireScenario as check, scenarioVariables, variableName } from "./scenario-variables.js";

const inputSchema = z.strictObject({
  collection: collectionSchema, environment: environmentSchema, scopeReference: referenceSchema,
});
const route = z.strictObject({ method: scenarioRoute.shape.method, path: tcpPath,
  query: scenarioRoute.shape.query, bearer: z.boolean() });
export const scenarioBindings = z.strictObject({
  bearerVariable: z.string().refine(variableName).optional(),
  mailPath: tcpPath.refine(p => p !== "/" && !p.endsWith("/")).optional(),
});
const approval = strictBoundedJson.pipe(z.strictObject({
  executionId: z.uuidv4(), subjectId: z.string(), scopeReference: referenceSchema,
  inputDigest: z.string().regex(/^[0-9a-f]{64}$/),
  routes: z.array(route).min(1).max(maxRequests),
  bindings: scenarioBindings.optional(),
  token: z.string().regex(/^[A-Za-z0-9._~-]{8,480}$/).optional(),
}));

// A projection must never be reused as a legacy GET-only run.
const projections = new WeakSet<ExecutionPlan>();
export const isScenarioProjection = (plan: ExecutionPlan) => projections.has(plan);

export interface ScenarioContext extends RuntimeContext {
  // Supplied by the trusted host, independently of the Collection.
  readScenarioGrant(): unknown;
}

export function scenarioDigest(snapshot: unknown) {
  return createHash("sha256").update(canonicalJson(strictBoundedJson.parse(snapshot))).digest("hex");
}

type Step = { request: PostmanRequest; rules: Rules; bearer: boolean };
const auth = z.union([
  z.strictObject({ type: z.literal("noauth") }),
  z.strictObject({
    type: z.literal("bearer"),
    bearer: z.tuple([z.strictObject({
      key: z.literal("token"), value: z.string(), type: z.literal("string").optional(),
    })]),
  }),
]);

function allowed(obj: Record<string, unknown>, keys: string[]) {
  check(Object.keys(obj).every(k => keys.includes(k)), "UNSUPPORTED_FEATURE");
}

const behavior = z.strictObject({
  disableBodyPruning: z.boolean().optional(),
  disabledSystemHeaders: z.strictObject({ "content-type": z.boolean().optional() }).optional(),
});

function compile({ collection, environment }: z.infer<typeof inputSchema>, secret: string) {
  allowed(collection, ["info", "item", "auth", "variable", "event"]);
  allowed(environment, ["name", "id", "values", "_postman_variable_scope", "_postman_exported_at", "_postman_exported_using"]);
  const steps: Step[] = [];
  function inherit(value: unknown, parent: boolean) {
    if (value == null) return parent;
    const parsed = auth.safeParse(value);
    check(parsed.success, "UNSUPPORTED_AUTH");
    if (parsed.data.type === "noauth") return false;
    check(parsed.data.bearer[0].value === "{{" + secret + "}}", "AUTH_DENIED");
    return true;
  }
  function walk(items: PostmanItem[], parent: PostmanEvent[], inherited: boolean) {
    for (const item of items) {
      allowed(item, ["id", "uid", "name", "description", "item", "request", "event", "auth", "response", "protocolProfileBehavior"]);
      if (item.uid !== undefined) metadataId.parse(item.uid);
      if (item.id !== undefined) metadataId.parse(item.id);
      const events = [...parent, ...item.event ?? []];
      const bearer = inherit(item.auth, inherited);
      if (item.item) {
        check(item.protocolProfileBehavior === undefined, "UNSUPPORTED_FEATURE");
        compileRules(events, secret);
        walk(item.item, events, bearer);
        continue;
      }
      const request = item.request!;
      const profile = behavior.parse(item.protocolProfileBehavior === undefined ? {} : item.protocolProfileBehavior);
      const requestBearer = inherit(request.auth, bearer);
      allowed(request, ["method", "url", "header", "body", "auth", "description"]);
      if (typeof request.url !== "string") {
        allowed(request.url, ["raw", "protocol", "host", "port", "path", "query"]);
        for (const pair of request.url.query ?? []) allowed(pair, ["key", "value", "disabled", "description"]);
      }
      check(typeof request.header !== "string" && (request.header?.length ?? 0) <= 32, "INVALID_HEADER");
      const keys = new Set<string>();
      for (const header of request.header ?? []) {
        allowed(header, ["key", "value", "disabled", "type", "description"]);
        check(header.type === undefined || header.type === "text", "UNSUPPORTED_HEADER");
        if (header.disabled) continue;
        check(typeof header.key === "string" && /^(accept|accept-language|content-language|content-type|x-trace-id|user-agent|authorization)$/i.test(header.key) &&
          !keys.has(header.key.toLowerCase()), "UNSUPPORTED_HEADER");
        if (header.key.toLowerCase() === "authorization") {
          check(!requestBearer && header.value === "Bearer {{" + secret + "}}", "AUTH_DENIED");
        }
        keys.add(header.key.toLowerCase());
      }
      if (request.body) {
        allowed(request.body, ["mode", "raw", "options", "disabled"]);
        check(request.body.mode === "raw" && typeof request.body.raw === "string", "UNSUPPORTED_BODY");
        if (!request.body.disabled) {
          // Do not prune GET bodies, infer a media type or silently drop empty bodies.
          check(request.method !== "GET" && request.body.raw.length > 0 &&
            keys.has("content-type"), "UNSUPPORTED_BODY");
          if (profile.disabledSystemHeaders?.["content-type"]) {
            check(Array.isArray(request.header) && request.header.some(h => !h.disabled &&
              String(h.key).toLowerCase() === "content-type" && typeof h.value === "string" &&
              ["application/json", "text/plain"].includes(h.value)), "UNSUPPORTED_BODY");
          }
        }
        if (request.body.options) z.strictObject({
          raw: z.strictObject({ language: z.enum(["json", "text"]) }),
        }).parse(request.body.options);
      }
      check(steps.length < maxRequests, "REQUEST_LIMIT");
      steps.push({ request, bearer: requestBearer || keys.has("authorization"), rules: compileRules(events, secret) });
    }
  }
  walk(collection.item, collection.event ?? [], inherit(collection.auth, false));
  return steps;
}

type Expand = ReturnType<ReturnType<typeof scenarioVariables>["step"]>;

function resolveUrl(request: PostmanRequest, expand: Expand, origin: string, mailPath?: string) {
  const url = request.url;
  const raw = typeof url === "string" ? url : url.raw;
  // Values cannot introduce separators. Only the host may use the protected origin.
  const mail = raw.startsWith("{{url_mail}}/");
  check(!mail || mailPath, "ORIGIN_DENIED");
  const alias = mail ? "{{url_mail}}" : "{{url}}";
  const base = mail ? origin + mailPath : origin;
  const resolve = (s: string) => s.startsWith(alias) ? base + expand(s.slice(alias.length), true) : expand(s, true);
  if (typeof url !== "string") {
    check(matchesRawUrl(url, resolve), "URL_MISMATCH");
    if (url.host && !url.protocol) {
      check(resolve(Array.isArray(url.host) ? url.host.join(".") : url.host) === base, "URL_MISMATCH");
    }
  }
  check(raw.startsWith(alias + "/") || raw.startsWith(origin + "/"), "ORIGIN_DENIED");
  return resolve(raw);
}

function payload(step: Step, expand: Expand, token?: string) {
  const headers: Record<string, string> = Object.create(null);
  for (const h of step.request.header ?? []) {
    check(typeof h === "object" && typeof h.key === "string" && typeof h.value === "string");
    if (h.disabled) continue;
    const key = h.key.toLowerCase();
    if (key === "authorization" && step.bearer) continue; // Bound to the host credential below.
    headers[key] = expand(h.value);
  }
  if (step.bearer) {
    check(token, "AUTH_DENIED");
    headers.authorization = "Bearer " + token;
  }
  const data = step.request.body;
  let body: string | null = null;
  if (data && !data.disabled) {
    const raw = data.raw as string;
    check(Buffer.byteLength(raw) <= 8192, "BODY_LIMIT");
    if (data.options) {
      const language = (data.options as { raw: { language: string } }).raw.language;
      check(headers["content-type"] === (language === "json" ? "application/json" : "text/plain"), "INVALID_BODY");
    }
    if (headers["content-type"] === "application/json") {
      const value = strictBoundedJson.parse(JSON.parse(raw));
      // Reject duplicate keys and ambiguous number/escape encodings.
      check(JSON.stringify(value) === raw.replace(/"(?:[^"\\]|\\.)*"|\s+/g, s => s.startsWith('"') ? s : ""), "INVALID_JSON");
      let remaining = 8192;
      body = JSON.stringify(value, (key, val) => {
        check(!key.includes("{{"), "INVALID_JSON");
        if (typeof val !== "string") return val;
        const resolved = expand(val);
        remaining -= Buffer.byteLength(resolved);
        check(remaining >= 0, "BODY_LIMIT");
        return resolved;
      });
    } else body = expand(raw);
  }
  return payloadSchema.parse({ headers, body });
}

// The route-only projection never leaves this internal flow. The host also
// pins the complete approved template and per-step constraints across awaits.
export async function prepareScenario(input: unknown, context: ScenarioContext, network?: TcpTarget) {
  const baseUrl = network?.pin.baseUrl ?? origin;
  const snapshot = strictBoundedJson.parse(input);
  const parsed = inputSchema.parse(snapshot);
  const pinned = approval.parse(context.readScenarioGrant());
  check(pinned.inputDigest === scenarioDigest(snapshot) &&
    pinned.executionId === context.policy.executionId && pinned.subjectId === context.policy.subjectId &&
    isDeepStrictEqual(parsed.scopeReference, pinned.scopeReference) &&
    context.policy.scope.baseUrl === baseUrl && (network || pinned.routes.every(r => scenarioRoute.shape.path.safeParse(r.path).success)), "SCENARIO_DENIED");
  const secret = pinned.bindings?.bearerVariable ?? "labBearer";
  const steps = compile(parsed, secret);
  check(steps.length === pinned.routes.length && steps.every((s, i) => s.bearer === pinned.routes[i].bearer) &&
    steps.some(s => s.bearer) === !!pinned.token, "SCENARIO_DENIED");
  // Reject known structural errors even in later steps, before any side effect.
  for (const [index, { request }] of steps.entries()) {
    const expected = pinned.routes[index];
    const raw = typeof request.url === "string" ? request.url : request.url.raw;
    if (raw.startsWith("{{url_mail}}/")) {
      check(pinned.bindings?.mailPath && expected.path.startsWith(pinned.bindings.mailPath + "/"), "ORIGIN_DENIED");
    } else check(raw.startsWith("{{url}}/") || raw.startsWith(baseUrl + "/"), "ORIGIN_DENIED");
    check(expected.method !== "GET" || !request.body || request.body.disabled, "UNSUPPORTED_BODY");
  }
  const vars = scenarioVariables(parsed.collection.variable ?? [], parsed.environment.values, baseUrl, secret);
  function assign(op: Rules["before"][number], expand: Expand, data?: ScenarioResponse) {
    if (op.field) {
      check(data && data[op.field] !== undefined, "CAPTURE_DENIED");
      vars.set(op.name, String(data[op.field]), op.scope);
    } else if (op.from) {
      const value = vars.get(op.from.name, op.from.scope);
      check(value !== undefined, "UNRESOLVED_VARIABLE");
      vars.set(op.name, value, op.scope);
    } else vars.set(op.name, op.value === undefined ? undefined : expand(op.value), op.scope);
  }
  const current = () => {
    try { return isDeepStrictEqual(pinned, approval.parse(context.readScenarioGrant())); }
    catch { return false; }
  };
  let next = 0;
  let pending = false;
  function render(index: number) {
    check(index === next && index < steps.length && !pending && current(), "SCENARIO_DENIED");
    pending = true;
    const step = steps[index];
    const expected = pinned.routes[index];
    const expand = vars.step();
    for (const op of step.rules.before) assign(op, expand);
    const method = expand(step.request.method);
    const url = resolveUrl(step.request, expand, baseUrl, pinned.bindings?.mailPath);
    check(method === expected.method && url === baseUrl + expected.path + expected.query &&
      Buffer.byteLength(url) <= 8192, "ROUTE_DENIED");
    const resolved = payload(step, expand, pinned.token);
    check(method !== "GET" || resolved.body === null, "INVALID_BODY");
    return { payload: resolved, assertions: step.rules.assertions };
  }
  function accept(index: number, fields: ScenarioResponse, status: number) {
    check(index === next && pending && current(), "SCENARIO_DENIED");
    const data = (network ? tcpFields : scenarioResponse).parse(fields);
    check((data.method === pinned.routes[index].method || (network && data.method === undefined)) && Number.isInteger(status) && status >= 200 &&
      status <= 599 && (status < 300 || status >= 400), "CAPTURE_DENIED");
    const expand = vars.step();
    for (const op of steps[index].rules.after) {
      check(status < 300, "CAPTURE_DENIED");
      assign(op, expand, data);
    }
    pending = false;
    next++;
  }
  try {
    const result = await createExecutionPlan({
      scopeReference: parsed.scopeReference, environment: { values: [] },
      collection: { info: { name: "Approved scenario" }, item: pinned.routes.map(({ method, path }) =>
        ({ name: "Approved step", request: { method, url: baseUrl + path } })) },
    }, context);
    check(result.valid && current(), "SCENARIO_DENIED");
    projections.add(result.plan);
    return Object.freeze({
      plan: result.plan, inputDigest: pinned.inputDigest,
      bindings: pinned.bindings && Object.freeze({ ...pinned.bindings }),
      queries: Object.freeze(pinned.routes.map(r => r.query)),
      render, accept, current, close() { vars.close(); delete pinned.token; },
    });
  } catch (error) {
    vars.close();
    throw error;
  }
}
export type PreparedScenario = Awaited<ReturnType<typeof prepareScenario>>;
