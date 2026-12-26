import { randomUUID } from "node:crypto";
import { origin } from "../../src/isolation/contract.js";
import { scenarioDigest } from "../../src/engines/newman/postman-scenario.js";
import type { PostmanItem } from "../../src/engines/newman/collection.types.js";
import type { ApprovedScope } from "../../src/shared/target.types.js";
import { integratedExample } from "./integrated-input.js";
import { windowUtc } from "./runtime-gateway.js";

export function scenarioFixture(firstPath = "/api/first") {
  const f = integratedExample(0, origin);
  const routes = [
    { method: "GET", path: firstPath, query: "", bearer: false },
    { method: "POST", path: "/api/items/42", query: "?page=1", bearer: true },
    { method: "PUT", path: "/api/update", query: "", bearer: false },
    { method: "PATCH", path: "/api/edit", query: "", bearer: false },
    { method: "DELETE", path: "/api/forbidden", query: "", bearer: false },
  ] as const;
  const scope: ApprovedScope = { ...f.scope, ...windowUtc(), routes: routes.map(({ method, path }) =>
    ({ method, path })) as unknown as ApprovedScope["routes"] };
  f.replaceSnapshot({ targets: [f.target], scopes: [scope] });
  const policy = { ...f.policy, scope, executionId: randomUUID(),
    limits: { maxRequests: 5, requestTimeoutMs: 10000, executionTimeoutMs: 60000 } };
  const test = (exec: string[]) => ({ listen: "test", script: { exec } });
  const status = (n: number) => 'pm.test("status", function () { pm.response.to.have.status(' + n + '); });';
  const items: PostmanItem[] = [
    { name: "First", request: { method: "GET", url: "{{url}}" + firstPath }, event: [
      test([status(200), 'pm.variables.set("item", pm.response.json().id);']),
    ] },
    { name: "Create", request: {
      method: "POST", url: { raw: "{{url}}/api/items/{{item}}?page={{page}}", host: ["{{url}}"],
        path: ["api", "items", "{{item}}"], query: [{ key: "page", value: "{{page}}" }] },
      header: [{ key: "Content-Type", value: "application/json" }, { key: "X-Trace-Id", value: "{{trace}}" }],
      auth: { type: "bearer", bearer: [{ key: "token", value: "{{labBearer}}" }] },
      body: { mode: "raw", raw: '{"id":"{{item}}","trace":"{{trace}}","text":"{{text}}"}' },
    }, event: [
      { listen: "prerequest", script: { exec: ['pm.variables.set("trace", "{{$guid}}");'] } },
      test([status(200), 'pm.test("method", function () { pm.expect(pm.response.json().method).to.eql("POST"); });']),
    ] },
    { name: "Update", request: { method: "PUT", url: "{{url}}/api/update",
      header: [{ key: "Content-Type", value: "text/plain" }], body: { mode: "raw", raw: "item={{item}}" } } },
    { name: "Edit", request: { method: "PATCH", url: "{{url}}/api/edit" }, event: [test([status(201)])] },
    { name: "Delete", request: { method: "DELETE", url: "{{url}}/api/forbidden" }, event: [test([status(403)])] },
  ];
  const input = f.input;
  input.collection.variable = [{ key: "page", value: 8 }, { key: "text", value: 'thử "mock"' }];
  input.environment.values = [{ key: "page", value: 1 }];
  input.collection.item = [{ name: "Nested", item: items }];
  const grant = { ...f.grant, validFrom: scope.validFrom, expiresAt: scope.expiresAt };
  const access = { executionId: policy.executionId, subjectId: policy.subjectId,
    scopeReference: structuredClone(input.scopeReference), inputDigest: scenarioDigest(input),
    routes: structuredClone(routes), token: "dummy-" + randomUUID() };
  const context = { ...f.context, policy, now: Date.now, monotonic: () => performance.now(),
    readSubjectGrant: () => grant, readScenarioGrant: () => access };
  return { input, items, context, access, grant, scope };
}
