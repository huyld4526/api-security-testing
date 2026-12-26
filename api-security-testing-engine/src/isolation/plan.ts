import { createHash } from "node:crypto";
import { z } from "zod";
import { defaultScope } from "../security/scope.config.js";
import { validateScope } from "../security/scope.validator.js";
import { isStaticHttpUrl } from "../engines/newman/postman-url.validator.js";
import { MAX_INPUT_BYTES } from "../shared/input-limits.js";
import { MAX_RESOLVED_BYTES } from "../engines/newman/variable-resolver.js";
import { origin, scope } from "./contract.js";

// Hai tập quyền có sẵn. Không hợp nhất method và path giữa hai tập quyền.
export const profiles = { mock: scope, engine: defaultScope };
export type Profile = keyof typeof profiles;
export const maxRequests = 256;
export const limits = { execution: 90_000, request: 10_000, script: 5_000 };

const route = z.strictObject({
  key: z.uuid(),
  method: z.string().regex(/^[A-Z]{1,16}$/),
  path: z.string().max(MAX_RESOLVED_BYTES).refine(path => {
    if (!path.startsWith("/") || path.startsWith("//") || /[{}#]/.test(path)) return false;
    const url = origin + path;
    if (!isStaticHttpUrl(url) || !URL.canParse(url)) return false;
    const parsed = new URL(url);
    return parsed.origin === origin && parsed.pathname + parsed.search === path;
  }),
});

const payload = route.extend({
  headers: z.array(z.strictObject({
    key: z.string().regex(/^(accept|content-type|accept-language|content-language)$/i),
    value: z.string().refine(v => !v.includes("{{") && !/[\r\n]/.test(v)),
  })),
  body: z.strictObject({
    mode: z.literal("raw"),
    raw: z.string().refine(v => !v.includes("{{")),
  }).optional(),
});

export const registration = z.strictObject({
  profile: z.enum(["mock", "engine"]),
  routes: z.array(route).min(1).max(maxRequests),
}).refine(({ profile, routes }) =>
  new Set(routes.map(r => r.key)).size === routes.length &&
  routes.every(r => validateScope(origin + r.path, r.method, profiles[profile]).allowed),
);

export const batch = z.array(payload).min(1).max(maxRequests);
export type Batch = z.infer<typeof batch>;

// So khớp tại mock mà không đưa query vào báo cáo.
export function routeFingerprint(method: string, path: string) {
  return createHash("sha256").update(method + " " + path).digest("hex");
}

// Truyền qua stdin của docker exec, không ghi input vào argv, biến môi trường hoặc volume.
export async function readMessage(): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > MAX_INPUT_BYTES) throw new Error("PLAN_TOO_LARGE");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}
