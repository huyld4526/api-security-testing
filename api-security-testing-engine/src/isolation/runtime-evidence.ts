import { randomUUID } from "node:crypto";
import { renameSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { z } from "zod";
import { SESSION_HEADER } from "../gateways/scope.gateway.js";
import { maxRequests, routeFingerprint } from "./plan.js";

export const evidenceFile = "/tmp/runtime-evidence.json";
export const evidenceHeader = "x-engine-evidence-id";
const digest = z.string().regex(/^[0-9a-f]{64}$/);
const record = z.strictObject({ evidenceId: digest, fingerprint: digest });
export type BackendRecord = Readonly<z.infer<typeof record>>;
export const backendSnapshot = z.strictObject({
  instanceId: z.uuidv4(),
  overflow: z.boolean(),
  entries: z.array(record.nullable()).max(maxRequests),
});

// Backend quan sát request thật. Không đọc kế hoạch, kết quả Gateway hoặc khóa.
// null ghi nhận một lần gọi không thể đối chiếu, không được bỏ qua lần gọi đó.
export function createEvidenceRecorder() {
  const snapshot: z.infer<typeof backendSnapshot> = {
    instanceId: randomUUID(), overflow: false, entries: [],
  };
  function publish() {
    writeFileSync(evidenceFile + ".tmp", JSON.stringify(snapshot), { mode: 0o600 });
    renameSync(evidenceFile + ".tmp", evidenceFile);
  }
  publish();
  return (req: IncomingMessage) => {
    if (snapshot.overflow) return;
    if (snapshot.entries.length >= maxRequests) {
      snapshot.overflow = true;
    } else {
      const ids = req.headersDistinct[evidenceHeader];
      const id = digest.safeParse(ids?.length === 1 ? ids[0] : undefined);
      snapshot.entries.push(id.success && !req.headersDistinct[SESSION_HEADER] && req.method && req.url ? {
        evidenceId: id.data, fingerprint: routeFingerprint(req.method, req.url),
      } : null);
    }
    publish();
  };
}
