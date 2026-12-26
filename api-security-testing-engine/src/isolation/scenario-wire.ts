import { createHmac } from "node:crypto";
import { z } from "zod";
import { SESSION_HEADER } from "../security/scope.gateway.js";
import { routeSchema } from "../security/target.validator.js";
import { strictBoundedJson } from "../shared/input-limits.js";
import { MAX_RESOLVED_BYTES } from "../engines/newman/variable-resolver.js";
import { tcpOrigin, tcpPath } from "./tcp-policy.js";
import { origin } from "./contract.js";
import { canonicalJson, registrationFields } from "./runtime-policy.js";

const query = z.string().max(1024).refine(value => {
  if (value === "") return true;
  if (!value.startsWith("?")) return false;
  const pairs = value.slice(1).split("&");
  return pairs.length <= 16 && pairs.every(p => /^[A-Za-z][\w.-]{0,31}=[A-Za-z0-9._~-]{1,128}$/.test(p)) &&
    new Set(pairs.map(p => p.split("=")[0])).size === pairs.length;
});
export const scenarioRoute = registrationFields.shape.routes.element.extend({
  scenario: z.literal(true), method: routeSchema.shape.method, query,
}).refine(r => Buffer.byteLength(origin + r.path + r.query) <= MAX_RESOLVED_BYTES);
export const tcpRoute = z.strictObject({
  ...scenarioRoute.shape, tcp: z.literal(true), origin: tcpOrigin, path: tcpPath,
}).refine(r => Buffer.byteLength(r.origin + r.path + r.query) <= MAX_RESOLVED_BYTES);
export type ScenarioRoute = z.infer<typeof scenarioRoute> | z.infer<typeof tcpRoute>;

const headerName = z.enum(["accept", "accept-language", "content-language", "content-type",
  "x-trace-id", "authorization", "user-agent"]);
export const payloadSchema = z.strictObject({
  headers: z.partialRecord(headerName, z.string().min(1).max(512).regex(/^[\x20-\x7e]+$/)
    .refine(s => s === s.trim() && !/[{}]/.test(s))),
  body: z.string().refine(s => Buffer.byteLength(s) <= MAX_RESOLVED_BYTES && s.length > 0 &&
    Buffer.from(s).toString("utf8") === s && !s.includes("{{")).nullable(),
}).refine(({ headers, body }) => {
  const auth = headers.authorization;
  if (auth && !/^Bearer [A-Za-z0-9._~-]{8,480}$/.test(auth)) return false;
  if (!body) return true;
  if (headers["content-type"] === "text/plain") return true;
  if (headers["content-type"] !== "application/json") return false;
  try {
    const parsed = JSON.parse(body);
    return parsed !== null && typeof parsed === "object" &&
      strictBoundedJson.safeParse(parsed).success && JSON.stringify(parsed) === body;
  } catch { return false; }
});
export type ScenarioPayload = z.infer<typeof payloadSchema>;
export const scenarioResponse = z.strictObject({
  id: z.int().positive().max(999999), ok: z.boolean(), method: routeSchema.shape.method,
});
export const tcpFields = scenarioResponse.partial();
export type ScenarioResponse = z.infer<typeof tcpFields>;
export const assertionRule = z.discriminatedUnion("field", [
  z.strictObject({ field: z.literal("status"), expected: z.int().min(200).max(599) }),
  z.strictObject({ field: z.literal("id"), expected: scenarioResponse.shape.id }),
  z.strictObject({ field: z.literal("method"), expected: scenarioResponse.shape.method }),
  z.strictObject({ field: z.literal("ok"), expected: z.boolean() }),
]);
export type AssertionRule = z.infer<typeof assertionRule>;
export const scenarioJob = z.strictObject({
  payload: payloadSchema, assertions: z.array(assertionRule).max(16),
});
export const scenarioObservation = z.strictObject({
  index: z.int().nonnegative(), statusCode: z.int().min(200).max(599),
  responseTime: z.number().finite().nonnegative(), fields: tcpFields.nullable(),
  assertions: z.array(z.enum(["PASSED", "FAILED"])).max(16),
});

export const scenarioMaxBytes = 24 * 1024;
export const scenarioHeader = "x-engine-scenario";

// The receiver derives this value from the HTTP request it actually read.
export function contentProof(id: string, method: string, target: string, payload: ScenarioPayload) {
  return createHmac("sha256", Buffer.from(id, "hex"))
    .update("vnpt/scenario/content\n").update(canonicalJson({ method, target, payload })).digest("hex");
}

export function scenarioBytes(route: ScenarioRoute, payload: ScenarioPayload) {
  const { body, headers } = payload;
  const lines = [
    route.method + " " + route.path + route.query + " HTTP/1.1",
    "Host: " + new URL(route.origin).host, SESSION_HEADER + ": " + route.requestKey, "Connection: close",
    ...Object.keys(headers).sort().map(key => key + ": " + headers[key as keyof typeof headers]),
    "Content-Length: " + Buffer.byteLength(body ?? ""),
  ];
  return Buffer.from(lines.join("\r\n") + "\r\n\r\n" + (body ?? ""));
}

// Parse only after FIN. Re-encoding rejects extra bytes, duplicate fields,
// ambiguous lengths, invalid UTF-8 and any change in the routing envelope.
export function readScenarioBytes(route: ScenarioRoute, bytes: Buffer): ScenarioPayload | null {
  const end = bytes.indexOf("\r\n\r\n");
  if (end < 0 || bytes.length > scenarioMaxBytes) return null;
  const lines = bytes.subarray(0, end).toString("latin1").split("\r\n");
  const headers: Record<string, string> = Object.create(null);
  for (const line of lines.slice(4, -1)) {
    const colon = line.indexOf(": ");
    if (colon <= 0) return null;
    headers[line.slice(0, colon)] = line.slice(colon + 2);
  }
  const body = bytes.subarray(end + 4).toString("utf8") || null;
  if (route.method === "GET" && body !== null) return null;
  const result = payloadSchema.safeParse({ headers, body });
  return result.success && scenarioBytes(route, result.data).equals(bytes) ? result.data : null;
}
