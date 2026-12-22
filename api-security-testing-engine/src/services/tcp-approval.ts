import { closeSync, fstatSync, openSync, readFileSync } from "node:fs";
import { isAbsolute } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { tcpTarget, tcpOrigin } from "../isolation/tcp-policy.js";
import { scenarioRoute } from "../isolation/scenario-wire.js";
import { maxRequests } from "../isolation/plan.js";
import { strictBoundedJson, MAX_INPUT_BYTES } from "../validators/input-limits.js";
import { approvedScopeSchema, referenceSchema, targetSchema, identifierSchema } from "../validators/target.validator.js";
import { policySchema } from "../validators/scope-policy.validator.js";
import { scenarioBindings, scenarioDigest, type ScenarioContext } from "./postman-scenario.js";
import type { ScopeReference } from "../types/target.types.js";

// Only the operator or an independent provider owns this data. Removing a
// record or replacing any of its fields invalidates the live execution.
export interface ApprovalDirectory {
  readonly subjectId: string;
  read(): unknown;
}
export function fileDirectory(subjectId: string, path: string): ApprovalDirectory {
  return Object.freeze({ subjectId, read() {
    if (!isAbsolute(path)) throw new Error("APPROVAL_SOURCE");
    const fd = openSync(path, "r");
    try {
      const stat = fstatSync(fd);
      if (!stat.isFile() || stat.size > MAX_INPUT_BYTES) throw new Error("APPROVAL_SOURCE");
      return JSON.parse(readFileSync(fd, "utf8"));
    } finally { closeSync(fd); }
  } });
}

const recordSchema = z.strictObject({
  target: targetSchema.extend({ baseUrl: tcpOrigin }), scope: approvedScopeSchema,
  grant: referenceSchema.extend({ subjectId: identifierSchema, validFrom: z.string(), expiresAt: z.string(),
    limits: policySchema.shape.limits }),
  network: tcpTarget,
  bindings: scenarioBindings.optional(),
  inputDigest: z.string().regex(/^[a-f0-9]{64}$/),
  steps: z.array(z.strictObject({ method: scenarioRoute.shape.method, path: z.string(),
    query: scenarioRoute.shape.query, bearer: z.boolean() })).min(1).max(maxRequests),
  token: z.string().regex(/^[A-Za-z0-9._~-]{8,480}$/).optional(),
});
const directorySchema = strictBoundedJson.pipe(z.array(recordSchema).max(128));
export type TcpApproval = z.infer<typeof recordSchema>;
export const v2Input = strictBoundedJson.pipe(targetSchema.extend({
  baseUrl: tcpOrigin,
  scopeReference: referenceSchema.pick({ scopeId: true, scopeRevision: true }),
  collection: z.looseObject({}), environment: z.looseObject({}),
}));

function current(directory: ApprovalDirectory, ref: ScopeReference) {
  const rows = directorySchema.parse(directory.read());
  const sameTarget = rows.filter(r => r.target.projectId === ref.projectId && r.target.targetId === ref.targetId);
  const matches = sameTarget.filter(r => r.scope.scopeId === ref.scopeId && r.grant.subjectId === directory.subjectId);
  if (matches.length !== 1) return null;
  const record = matches[0];
  const { target, scope, grant, network } = record;
  if (network.pin.baseUrl !== target.baseUrl || target.baseUrl !== scope.baseUrl ||
      !isDeepStrictEqual(referenceSchema.strip().parse(scope), ref) ||
      !isDeepStrictEqual(referenceSchema.strip().parse(grant), ref) ||
      !isDeepStrictEqual(targetSchema.strip().parse(scope), target) ||
      sameTarget.some(r => !isDeepStrictEqual(r.target, target) || !isDeepStrictEqual(r.network, network) ||
        (r.scope.scopeId === scope.scopeId && !isDeepStrictEqual(r.scope, scope)))) return null;
  return record;
}

export function authorizeTcp(request: z.infer<typeof v2Input>, directory: ApprovalDirectory, executionId: string) {
  const { collection, environment, baseUrl, scopeReference, ...ids } = request;
  const ref = { ...ids, ...scopeReference };
  const input = { collection, environment, scopeReference: ref };
  const record = current(directory, ref);
  if (!record || record.target.baseUrl !== baseUrl || record.inputDigest !== scenarioDigest(input)) return null;
  const { grant, target, scope, network, steps, token, inputDigest, bindings } = record;
  const matches = () => {
    try { return isDeepStrictEqual(record, current(directory, ref)); }
    catch { return false; }
  };
  const context: ScenarioContext = {
    policy: { runId: executionId, executionId, subjectId: grant.subjectId, limits: grant.limits, scope },
    now: Date.now, monotonic: () => performance.now(),
    source: { async readCurrent(reference) {
      if (!isDeepStrictEqual(reference, ref) || !matches()) return { status: "UNAVAILABLE" };
      return { status: "FOUND", target, scope };
    } },
    readSubjectGrant: () => matches() ? grant : null,
    readScenarioGrant: () => matches() ? {
      executionId, subjectId: grant.subjectId, scopeReference: ref, inputDigest, routes: steps,
      ...(bindings ? { bindings } : {}),
      ...(token ? { token } : {}),
    } : null,
  };
  return { input, context, network };
}
