import type { PostmanCollection, PostmanEnvironment, PostmanRequest } from "../../src/engines/newman/collection.types.js";
import type { ExecutionPolicy } from "../../src/shared/execution-policy.types.js";
import type { Target } from "../../src/shared/target.types.js";
import type { InputIntegrationContext } from "../../src/engines/newman/input-integration.validator.js";
import { createApprovalFixture } from "./approved-targets.js";
import { createMockApprovalSource } from "./mock-approval-source.js";

export function postmanItem(url: PostmanRequest["url"], method = "GET") {
  const request: PostmanRequest = { method, url };
  return { name: "Demo", request };
}

export function integratedExample(index = 0, origin?: string) {
  const data = createApprovalFixture();
  const target: Target = { ...data.targets[index], baseUrl: origin ?? data.targets[index].baseUrl };
  data.targets[index] = target;
  const scope = { ...data.scopes[index], ...target };
  data.scopes[index] = scope;
  const { source, replaceSnapshot } = createMockApprovalSource(data);
  const { projectId, targetId, targetRevision, scopeId, scopeRevision } = scope;
  const scopeReference = { projectId, targetId, targetRevision, scopeId, scopeRevision };
  const grant = {
    ...scopeReference, subjectId: "actor-demo",
    validFrom: "2026-01-01T00:00:00.000Z", expiresAt: "2027-01-01T00:00:00.000Z",
    limits: { maxRequests: 256, requestTimeoutMs: 10_000, executionTimeoutMs: 90_000 },
  };
  const policy: ExecutionPolicy = {
    runId: "run-demo-01", executionId: "ed34dace-14d0-4933-af85-b7e260b367bf",
    subjectId: "actor-demo", scope: structuredClone(scope),
    limits: { maxRequests: 2, requestTimeoutMs: 5_000, executionTimeoutMs: 15_000 },
  };
  const context: InputIntegrationContext = {
    policy, source, readSubjectGrant: () => grant,
    now: () => Date.parse("2026-12-18T08:10:00.000Z"),
  };
  const collection: PostmanCollection = {
    info: { name: "Demo" },
    item: scope.routes.map(route => postmanItem("{{url}}" + route.path, route.method)),
  };
  const environment: PostmanEnvironment = { values: [] };
  const input = { scopeReference, collection, environment };
  return { input, context, policy, grant, scope, target, data, replaceSnapshot };
}
