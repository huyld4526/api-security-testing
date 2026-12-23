import { randomUUID } from "node:crypto";
import { renameSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { z } from "zod";
import { contentProof, payloadSchema, scenarioHeader } from "./scenario-wire.js";
import { origin } from "./contract.js";
import { SESSION_HEADER } from "../gateways/scope.gateway.js";
import { maxRequests, routeFingerprint } from "./plan.js";

export const evidenceFile = "/tmp/runtime-evidence.json";
export const evidenceHeader = "x-engine-evidence-id";
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const record = z.strictObject({ evidenceId: digest, fingerprint: digest, content: digest.optional() });
export type BackendRecord = Readonly<z.infer<typeof record>>;
export const backendSnapshot = z.strictObject({
  instanceId: z.uuidv4(),
  overflow: z.boolean(),
  entries: z.array(record.nullable()).max(maxRequests),
});

// Backend quan sát request thật. Không đọc kế hoạch, kết quả Gateway hoặc khóa.
// null ghi nhận một lần gọi không thể đối chiếu, không được bỏ qua lần gọi đó.
export function createEvidenceRecorder(expected: string = origin) {
  const snapshot: z.infer<typeof backendSnapshot> = {
    instanceId: randomUUID(), overflow: false, entries: [],
  };
  function publish() {
    writeFileSync(evidenceFile + ".tmp", JSON.stringify(snapshot), { mode: 0o600 });
    renameSync(evidenceFile + ".tmp", evidenceFile);
  }
  publish();
  return (req: IncomingMessage, body?: Buffer) => {
    if (snapshot.overflow) return;
    if (snapshot.entries.length >= maxRequests) {
      snapshot.overflow = true;
    } else {
      const ids = req.headersDistinct[evidenceHeader];
      const id = digest.safeParse(ids?.length === 1 ? ids[0] : undefined);
      let entry: BackendRecord | null = null;
      if (id.success && !req.headersDistinct[SESSION_HEADER] && req.method && req.url) {
        const fingerprint = routeFingerprint(req.method, req.url);
        if (body === undefined) entry = { evidenceId: id.data, fingerprint };
        else {
          const headers: Record<string, string> = Object.create(null);
          const fixed: Record<string, string> = {
            host: new URL(expected).host, connection: "close", [evidenceHeader]: id.data,
            [scenarioHeader]: "1", "content-length": String(body.length),
          };
          let valid = req.complete && req.rawTrailers.length === 0;
          for (const [key, values] of Object.entries(req.headersDistinct)) {
            if (values?.length !== 1) { valid = false; break; }
            if (Object.hasOwn(fixed, key)) {
              if (fixed[key] !== values[0]) valid = false;
              delete fixed[key];
            } else headers[key] = values[0];
          }
          const payload = payloadSchema.safeParse({ headers, body: body.toString("utf8") || null });
          if (valid && !Object.keys(fixed).length && payload.success &&
              Buffer.from(payload.data.body ?? "").equals(body)) {
            entry = { evidenceId: id.data, fingerprint,
              content: contentProof(id.data, req.method, req.url, payload.data) };
          }
        }
      }
      snapshot.entries.push(entry);
    }
    publish();
  };
}
