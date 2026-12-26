import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import {
  canonicalJson, decodeRuntimeDecision, decodeRuntimeFrame, encodeRuntimeFrame, planDigest, registrationFields,
  type ExpectedMessage, type GatewayPlanRegistration,
} from "../isolation/runtime-policy.js";
import {
  createRuntimeCodecV2, labRoutes, planDigestV2, runtimeHelloV2, type RuntimeBootstrapV2, type RuntimeCodecV2,
  type RuntimeRegistrationV2, type RuntimeResultV2,
} from "../isolation/runtime-contract.js";
import type { BackendRecord } from "../isolation/runtime-evidence.js";
import { bootstrapMs, bounded, pack, textFrame } from "../isolation/control-channel.js";
import { withVerifiedProcess, type VerifiedPeer } from "./docker-channel.js";
import { inspectTcpTarget, provisionTcp, type EvidenceStatus } from "../security/tcp-receiver.js";
import type { TcpTarget } from "../isolation/tcp-policy.js";
import { openBackendEvidence } from "../security/backend-evidence.js";
import { dockerProject, type DockerProject } from "../isolation/docker-project.js";
import { withProject } from "../isolation/execution.js";
import { LabError, openLocalApproval, type LabCode } from "../security/local-approval.js";
import { RunnerError, type ScenarioExecution } from "../engines/newman/newman.types.js";
import { contentProof, scenarioObservation, scenarioRoute, tcpRoute } from "../isolation/scenario-wire.js";
import { isScenarioProjection, prepareScenario, type PreparedScenario, type ScenarioContext } from "../engines/newman/postman-scenario.js";
import { normalizeNewmanResult, normalizeNewmanScenario, normalizeVerifiedProbe, unsupportedNewmanScenario } from "../results/newman.normalizer.js";
import { sanitizeResult, sanitizeScenarioResult } from "../results/result.sanitizer.js";
import { openLabReceiver, verifyLabConfig } from "../security/lab-receiver.js";
import type { ExecutionPlan, ExecutionPolicy } from "../shared/execution-policy.types.js";
import { strictBoundedJson } from "../shared/input-limits.js";
import { policySchema } from "../security/scope-policy.validator.js";
import { isRouteOnlyPlan } from "./execution-plan.js";
import { createRuntimeChecks, type RuntimeContext } from "../security/runtime-authorization.js";

const expectedPolicy = strictBoundedJson.pipe(policySchema);
// Giữ cả ID đã đóng hoặc hủy trong tiến trình host. Không loại ID cũ
// để nhận phiên mới khi đầy vì làm vậy sẽ cho phép phát lại.
const spent = new Set<string>();
const spentChallenges = new Set<string>();
const maxExecutions = 4096;

type State = "VERIFIED" | "PENDING" | "REGISTERED" | "ACTIVATING" | "ACTIVE"
  | "AWAITING_VERIFY" | "VERIFYING" | "DECIDED" | "COMPLETED" | "ABORTED" | "CLOSED";

export interface RuntimeAuthorization {
  begin(route: unknown): string | null;
  verify(frame: unknown): Promise<string | null>;
  consume(frame: unknown): "ALLOW" | "DENY" | null;
}

type Activate = (context: RuntimeContext) => Promise<RuntimeAuthorization | null>;
const managed = new WeakMap<object, Activate>();

// Chỉ handle gốc mới kích hoạt được. Không gọi phương thức do bên gửi tự khai.
export async function activateRuntimeSession(
  session: unknown, context: RuntimeContext,
): Promise<RuntimeAuthorization | null> {
  const activate = typeof session === "object" && session !== null && managed.get(session);
  return activate ? activate(context) : null;
}

export interface RuntimeSession {
  readonly state: State;
  issue(): string | null;
  register(frame: unknown): boolean;
  abort(): void;
  close(): void;
}

// Hai phiên bản dùng cùng một sổ ID và cùng điều kiện về nguồn gốc plan.
function eligible(plan: unknown, expected: ExecutionPolicy, scenario = false): plan is ExecutionPlan {
  if (!isRouteOnlyPlan(plan) || isScenarioProjection(plan) !== scenario || expected === plan.policy) return false;
  const checked = expectedPolicy.safeParse(expected);
  return checked.success && isDeepStrictEqual(checked.data, plan.policy) &&
    spent.size < maxExecutions && !spent.has(plan.policy.executionId);
}

function keyedRoutes(plan: ExecutionPlan) {
  return plan.requests.map(route => ({ ...route, requestKey: randomUUID() }));
}

// Engine phải giữ Policy dự kiến riêng từ trước khi lập plan. Không nhận
// trường do Portal cấp làm bằng chứng. Chưa xác minh lại quyền hiện hành.
export function bindRuntimeSession(plan: unknown, expected: ExecutionPolicy): RuntimeSession | null {
  let key: Buffer | undefined;
  try {
    if (!eligible(plan, expected)) return null;
    const { executionId, scope, limits } = plan.policy;

    key = randomBytes(32);
    const sessionId = randomUUID();
    // Mô phỏng challenge khởi động nội bộ. Chưa truyền khóa sang tiến trình khác.
    const challenge = randomBytes(32).toString("hex");
    const policyBinding = createHmac("sha256", key).update("vnpt/runtime/v1/POLICY\n")
      .update(canonicalJson({ sessionId, challenge, policy: plan.policy })).digest("hex");
    const routes = keyedRoutes(plan);
    const binding: ExpectedMessage = {
      kind: "REGISTER", version: 1, sessionId, challenge, executionId,
      planDigest: planDigest(policyBinding, routes),
    };
    const frame = encodeRuntimeFrame(key, {
      ...binding, policyBinding, origin: scope.baseUrl, validFrom: scope.validFrom,
      expiresAt: scope.expiresAt, limits, routes,
    });
    if (frame === null) {
      key.fill(0);
      return null;
    }

    // Không có await giữa kiểm tra ID và giữ chỗ. Mỗi lần lập lại plan
    // cùng executionId cũng bị từ chối ngay cả khi chưa lấy frame.
    spent.add(executionId);
    return offlineSession(key, binding, frame, plan);
  } catch {
    key?.fill(0);
    return null;
  }
}

export interface RuntimeBindingV2 {
  readonly state: "RESERVED" | "BOUND" | "REGISTERED" | "ABORTED" | "CLOSED";
  bind(hello: unknown): { readonly bootstrap: Readonly<RuntimeBootstrapV2>; readonly registration: string } | null;
  confirm(registration: unknown): boolean;
  abort(): void;
  close(): void;
}

// Chung sổ ID và đúng một lần bind cho cả mô phỏng và Docker. Chỉ Host
// giữ policyKey. Seed độc lập do bên gọi nội bộ tạo và xóa sau khi dùng.
function reserveV2(plan: ExecutionPlan, profile: "mock" | "lab" | "tcp" = "mock", scenario?: PreparedScenario, network?: TcpTarget) {
  const { policy } = plan;
  const { executionId, scope, limits } = policy;
  const routes = scenario ? keyedRoutes(plan).map((r, index) => (profile === "tcp" ? tcpRoute : scenarioRoute).parse({
    ...r, ...(profile === "tcp" ? { tcp: true } : {}), scenario: true, query: scenario.queries[index],
  })) : (profile === "lab" ? labRoutes : registrationFields.shape.routes).parse(keyedRoutes(plan));
  const sessionId = randomUUID();
  spent.add(executionId);
  let bound = false;
  return (input: unknown, seed: Buffer) => {
    if (bound) throw new Error("ALREADY_BOUND");
    bound = true;
    const hello = runtimeHelloV2.parse(input);
    const { challenge } = hello;
    if (spentChallenges.has(challenge)) throw new Error("REUSED_CHALLENGE");
    spentChallenges.add(challenge);
    const policyKey = randomBytes(32);
    let host: RuntimeCodecV2 | null = null;
    try {
      const policyBinding = createHmac("sha256", policyKey).update("vnpt/runtime/v2/POLICY\n")
        .update(canonicalJson({ sessionId, challenge, policy,
          ...(scenario ? { inputDigest: scenario.inputDigest } : {}),
          ...(scenario?.bindings ? { bindings: scenario.bindings } : {}),
          ...(network ? { network } : {}) })).digest("hex");
      const bootstrap: RuntimeBootstrapV2 = Object.freeze({
        version: 2, kind: "BOOTSTRAP", sessionId, executionId, challenge,
        planDigest: planDigestV2(policyBinding, routes),
      });
      host = createRuntimeCodecV2("HOST", hello, bootstrap, seed, profile);
      const registration = host?.encode({
        kind: "REGISTER", policyBinding, origin: scope.baseUrl,
        validFrom: scope.validFrom, expiresAt: scope.expiresAt, limits, routes,
      });
      if (!host || !registration) throw new Error("INVALID_REGISTRATION");
      return { host, hello, bootstrap, registration, routes };
    } catch (error) {
      host?.close();
      throw error;
    } finally {
      policyKey.fill(0);
    }
  };
}

// Đường mô phỏng cũ vẫn xác nhận hai chiều trong bộ nhớ.
export function reserveRuntimeSessionV2(plan: unknown, expected: ExecutionPolicy): RuntimeBindingV2 | null {
  try {
    if (!eligible(plan, expected)) return null;
    const prepare = reserveV2(plan);
    let state: RuntimeBindingV2["state"] = "RESERVED";
    let host: RuntimeCodecV2 | undefined;
    let gateway: RuntimeCodecV2 | undefined;

    function dispose() {
      host?.close();
      gateway?.close();
      host = gateway = undefined;
    }
    function abort() {
      dispose();
      if (state !== "CLOSED") state = "ABORTED";
      return null;
    }
    function bind(input: unknown) {
      if (state !== "RESERVED") return abort();
      let seed: Buffer | undefined;
      try {
        seed = randomBytes(32);
        const data = prepare(input, seed);
        host = data.host;
        gateway = createRuntimeCodecV2("GATEWAY", data.hello, data.bootstrap, seed) ?? undefined;
        if (!gateway) return abort();
        state = "BOUND";
        return Object.freeze({ bootstrap: data.bootstrap, registration: data.registration });
      } catch {
        return abort();
      } finally {
        seed?.fill(0);
      }
    }
    function confirm(frame: unknown) {
      if (state !== "BOUND" || !host || !gateway || gateway.decode(frame)?.kind !== "REGISTER" ||
          host.decode(gateway.encode({ kind: "REGISTERED" }))?.kind !== "REGISTERED") {
        abort();
        return false;
      }
      state = "REGISTERED";
      dispose();
      return true;
    }
    return Object.freeze({
      get state() { return state; },
      bind, confirm, abort,
      close() { dispose(); state = "CLOSED"; },
    });
  } catch {
    return null;
  }
}

// Chỉ kiểm chứng kênh trong project runtime-mock do withProject quản lý.
// Không nhận transport, frame hoặc seed từ người gọi. READY là kết quả
// kiểm tra bắt tay sau khi đã đóng phiên, không phải quyền chuyển tiếp.
export async function checkRuntimeChannelV2(
  tools: DockerProject, plan: unknown, context: RuntimeContext,
): Promise<"READY" | null> {
  try {
    if (!eligible(plan, context.policy)) return null;
    const prepare = reserveV2(plan);
    const observe = await openBackendEvidence(tools);
    if (!observe) return null;
    const code = await withVerifiedProcess(tools, "runtime-mock", async peer => {
      await handshake(peer, prepare, plan, context);
    });
    return code === 0 && await observe([]) === "NO_REQUESTS" ? "READY" : null;
  } catch {
    return null;
  }
}

const newmanObservation = z.strictObject({
  index: z.int().nonnegative(),
  statusCode: z.int().min(200).max(599),
  assertion: z.enum(["PASSED", "FAILED"]),
});
type NewmanObservationResult = RuntimeResultV2 & z.infer<typeof newmanObservation>;
const probeObservation = newmanObservation.extend({ responseTime: z.number().finite().nonnegative() });

type ControlledRun = {
  lab?: true;
  tcp?: true;
  tools: DockerProject;
  expected: BackendRecord[];
} & ({ client: "fixture"; results: RuntimeResultV2[] } | { client: "newman"; results: NewmanObservationResult[] }
  | { client: "scenario"; scenario: PreparedScenario; results: ScenarioExecution[] });

// Chỉ dành cho project runtime-mock mới. Không trả frame, ID, URL, lỗi
// gốc hoặc kết quả một phần khi kênh hay bằng chứng không đáng tin cậy.
export async function runControlledMockV2(
  tools: DockerProject, plan: unknown, context: RuntimeContext,
): Promise<readonly RuntimeResultV2[] | null> {
  const results: RuntimeResultV2[] = [];
  return await runMockV2({ tools, expected: [], client: "fixture", results }, plan, context)
    ? Object.freeze(results) : null;
}

// Chỉ dùng nội bộ trên Docker mock. Không cho API hoặc Collection chọn client.
export async function runNewmanMockV2(
  tools: DockerProject, plan: unknown, context: RuntimeContext,
): Promise<readonly NewmanObservationResult[] | null> {
  const results: NewmanObservationResult[] = [];
  return await runMockV2({ tools, expected: [], client: "newman", results }, plan, context)
    ? Object.freeze(results) : null;
}

// Không cho truyền tools, quyền, plan hay URL từ bên ngoài vào luồng lab.
export async function runLocalLabV2() {
  const { plan, context, claim } = await openLocalApproval();
  if (!eligible(plan, context.policy)) throw new LabError("LAB_PLAN");
  const tools = dockerProject("runtime-lab");
  await verifyLabConfig(tools).catch(() => { throw new LabError("LAB_CONFIG"); });
  await claim();
  let stage: LabCode = "LAB_START";
  return withProject(tools, async () => {
    stage = "LAB_RECEIVER";
    const finish = await openLabReceiver(tools);
    stage = "LAB_RUNTIME";
    const results: NewmanObservationResult[] = [];
    const run: ControlledRun = { tools, lab: true, expected: [], client: "newman", results };
    const prepare = reserveV2(plan, "lab");
    let code: number | null = null;
    const started = performance.now();
    let durationMs: number;
    try {
      code = await withVerifiedProcess(tools, "runtime-lab", peer =>
        handshake(peer, prepare, plan, context, run));
      durationMs = performance.now() - started;
    } finally {
      stage = "LAB_EVIDENCE";
      if (!await finish()) throw new LabError(stage);
      stage = "LAB_RUNTIME";
    }
    if (code !== 0 || run.expected.length !== 1 || results.length !== 1) throw new Error("LAB_INCOMPLETE");
    stage = "LAB_RESULT";
    const report = sanitizeResult(normalizeVerifiedProbe(plan.policy.executionId, durationMs, results[0]));
    if (!report || !report.summary.requests || !report.summary.assertions || !report.requests[0]?.response) {
      throw new Error("LAB_INCOMPLETE");
    }
    return Object.freeze({
      requests: report.summary.requests.total, httpStatus: report.requests[0].response.statusCode,
      assertion: report.summary.assertions.status, evidence: "MATCH",
    });
  }).catch(e => {
    if (e instanceof RunnerError && e.code === "CLEANUP_FAILED") throw e;
    throw new LabError(stage);
  });
}

// No HTTP result escapes before withProject has verified cleanup.
export async function runNewmanTcpV2(
  input: unknown, context: ScenarioContext, network: TcpTarget, signal: AbortSignal,
) {
  const scenario = await prepareScenario(input, context, network).catch(() => null);
  if (!scenario) return null;
  try {
    const plan = scenario.plan;
    if (!eligible(plan, context.policy, true) || signal.aborted) return null;
    const tools = dockerProject("runtime-tcp", network.containerId);
    const started = await inspectTcpTarget(tools, network);
    return await withProject(tools, async () => {
      const observe = await provisionTcp(tools, network, started);
      const results: ScenarioExecution[] = [];
      const run: ControlledRun = { tools, tcp: true, client: "scenario", scenario, results, expected: [] };
      const prepare = reserveV2(plan, "tcp", scenario, network);
      const start = performance.now();
      const code = await withVerifiedProcess(tools, "runtime-tcp", peer =>
        handshake(peer, prepare, plan, context, run)).catch(() => null);
      const evidence: EvidenceStatus = await observe(run.expected);
      const verified = code === 0 && results.length > 0 && !signal.aborted &&
        evidence === (run.expected.length ? "MATCH" : "NO_REQUESTS");
      const id = plan.policy.executionId;
      const normalized = verified ? normalizeNewmanScenario({
        duration: performance.now() - start, planned: plan.requests.length, executions: results,
      }, id) : normalizeNewmanResult(new RunnerError("EVIDENCE_MISMATCH"), id);
      const result = sanitizeScenarioResult(normalized, plan.requests.map(r => r.method));
      if (!result) throw new RunnerError("INCOMPLETE_NEWMAN_RESULTS");
      return { result, evidence };
    });
  } finally { scenario.close(); }
}

// Internal mock entry point. The project must be owned by withProject and
// the trusted context never comes from Postman or the REST request.
export async function runNewmanScenarioMockV2(tools: DockerProject, input: unknown, context: ScenarioContext) {
  const id = context.policy.executionId;
  if (!z.uuidv4().safeParse(id).success) return null;
  let scenario: PreparedScenario;
  try { scenario = await prepareScenario(input, context); }
  catch (e) {
    const unsupported = e instanceof Error && ["UNSUPPORTED_SCRIPT", "UNSUPPORTED_AUTH",
      "UNSUPPORTED_HEADER", "UNSUPPORTED_BODY", "UNSUPPORTED_FEATURE"].includes(e.message);
    return sanitizeResult(unsupported ? unsupportedNewmanScenario(id) :
      normalizeNewmanResult(new Error("INVALID_LOCAL_INPUT"), id));
  }
  const results: ScenarioExecution[] = [];
  const start = performance.now();
  try {
    const ok = await runMockV2({ tools, expected: [], client: "scenario", scenario, results },
      scenario.plan, context);
    if (!ok) return sanitizeResult(normalizeNewmanResult(new RunnerError("EVIDENCE_MISMATCH"), id));
    return sanitizeScenarioResult(normalizeNewmanScenario({
      duration: performance.now() - start, planned: scenario.plan.requests.length, executions: results,
    }, id), scenario.plan.requests.map(r => r.method));
  } finally { scenario.close(); }
}

async function runMockV2(run: ControlledRun, plan: unknown, context: RuntimeContext) {
  try {
    if (!eligible(plan, context.policy, run.client === "scenario")) return false;
    const prepare = reserveV2(plan, "mock", run.client === "scenario" ? run.scenario : undefined);
    const observe = await openBackendEvidence(run.tools);
    if (!observe) return false;
    const code = await withVerifiedProcess(run.tools, "runtime-mock", peer =>
      handshake(peer, prepare, plan, context, run));
    const proof = await observe(run.expected);
    return code === 0 && run.results.length > 0 &&
      proof === (run.expected.length ? "MATCH" : "NO_REQUESTS");
  } catch {
    return false;
  }
}

async function controlRequests(
  peer: VerifiedPeer, host: RuntimeCodecV2, routes: RuntimeRegistrationV2["routes"],
  checks: ReturnType<typeof createRuntimeChecks>, run: ControlledRun,
) {
  function budget(request = false) {
    const ms = Math.floor(Math.min(bootstrapMs + 3000,
      request ? checks.remaining() : checks.remainingExecution()));
    if (!(ms > 0) || !checks.matchesHost()) throw new Error("RUNTIME_STOPPED");
    return ms;
  }
  async function read(request = false) {
    const message = host.decode(textFrame(await peer.read(budget(request))));
    budget(request);
    return message;
  }
  for (const route of routes) {
    const { index, requestKey } = route;
    const record = host.evidence(index);
    if (!record) throw new Error("NO_EVIDENCE");
    // Runner chỉ nhận một tuyến qua stdin. Khóa và kênh điều khiển ở ngoài Runner.
    // Tính cả thời gian khởi động Newman và assertion vào cùng hạn của request.
    const newman = run.client !== "fixture";
    if (newman && !checks.begin()) throw new Error("RUNTIME_STOPPED");
    const job = run.client === "scenario" ? run.scenario.render(index) : undefined;
    const content = job ? contentProof(record.evidenceId, route.method, route.path + route.query, job.payload) : undefined;
    const timeoutMs = budget(newman);
    const client = run.tools.exec("runner", newman ? "newman-v2.js" : "runtime-client.js",
      JSON.stringify(newman ? { route, timeoutMs, scenario: job } : route), timeoutMs)
      .catch(() => {
        if (newman) peer.end();
        return null;
      });
    try {
      const verify = await read(newman);
      if (verify?.kind !== "VERIFY" || !isDeepStrictEqual(verify.route, route) || (!newman && !checks.begin())) {
        throw new Error("INVALID_VERIFY");
      }
      const allow = verify.content === content && await bounded(budget(true), checks.review(index)) &&
        (run.client !== "scenario" || run.scenario.current());
      const remainingRequestMs = budget(true);
      const remainingExecutionMs = Math.floor(checks.remainingExecution());
      const decision = host.encode({
        kind: "DECISION", nonce: verify.nonce, index, requestKey,
        decision: allow ? "ALLOW" : "DENY",
        remainingRequestMs: allow ? Math.min(remainingRequestMs, remainingExecutionMs) : 0,
        remainingExecutionMs: allow ? remainingExecutionMs : 0,
      });
      if (!decision) throw new Error("INVALID_DECISION");
      await peer.send(pack(decision), budget(true));
      const result = await read(true);
      if (result?.kind !== "REQUEST_RESULT") throw new Error("INVALID_RESULT");
      const { outcome, backendStatusCode } = result;
      if (allow) run.expected.push(content ? { ...record, content } : record);
      const final = outcome !== "RESPONSE" || index + 1 === routes.length;
      if (final && (await read(newman))?.kind !== (outcome === "RESPONSE" ? "COMPLETE" : "ABORT")) {
        throw new Error("INVALID_END");
      }
      const status = outcome === "RESPONSE" ? backendStatusCode : outcome === "DENIED" ||
        (job && outcome === "REDIRECT_BLOCKED") ? 403 : outcome === "TIMEOUT" ? 504 : 502;
      const output = await client;
      budget(newman);
      if (run.client === "scenario") {
        if (!job || !output || output.length > 1024) throw new Error("CLIENT_MISMATCH");
        const obs = scenarioObservation.parse(JSON.parse(output));
        if (output !== JSON.stringify(obs) || obs.index !== index || obs.statusCode !== status ||
            !isDeepStrictEqual(obs.fields, result.fields ?? null) ||
            obs.assertions.length !== job.assertions.length || job.assertions.some((rule, i) => {
              const value = rule.field === "status" ? status : obs.fields?.[rule.field];
              return value === undefined && outcome === "RESPONSE" || obs.assertions[i] !== (value === rule.expected ? "PASSED" : "FAILED");
            })) throw new Error("CLIENT_MISMATCH");
        if (outcome === "RESPONSE" && result.fields) run.scenario.accept(index, result.fields, status);
        run.results.push({ outcome, backendStatusCode, index, method: route.method, statusCode: status,
          responseTime: obs.responseTime, expectedAssertions: job.assertions.length,
          assertions: outcome === "RESPONSE" ? obs.assertions : [] });
      } else if (run.client === "newman") {
        if (!output || output.length > 128) throw new Error("CLIENT_MISMATCH");
        const observation = (run.lab ? probeObservation : newmanObservation).parse(JSON.parse(output));
        if (output !== JSON.stringify(observation) || observation.index !== index ||
            observation.statusCode !== status || observation.assertion !== (status === 200 ? "PASSED" : "FAILED")) {
          throw new Error("CLIENT_MISMATCH");
        }
        run.results.push(Object.freeze({ outcome, backendStatusCode, ...observation }));
      } else {
        if (output !== String(status)) throw new Error("CLIENT_MISMATCH");
        run.results.push(Object.freeze({ outcome, backendStatusCode }));
      }
      if (final) return;
    } catch (error) {
      peer.end();
      await client;
      throw error;
    }
  }
}

async function handshake(
  peer: VerifiedPeer, prepare: ReturnType<typeof reserveV2>, plan: ExecutionPlan, context: RuntimeContext,
  controlled?: ControlledRun,
) {
  const controller = new AbortController();
  let host: RuntimeCodecV2 | undefined;
  let checks: ReturnType<typeof createRuntimeChecks> | undefined;
  function budget() {
    const ms = Math.floor(Math.min(peer.deadline - performance.now(),
      checks ? checks.remainingExecution() : Infinity));
    if (ms <= 0 || (checks && !checks.matchesHost())) throw new Error("CONTROL_STOPPED");
    return ms;
  }
  async function send(frame: string | null) {
    if (!frame) throw new Error("CONTROL_ENCODE");
    await peer.send(pack(frame), budget());
    budget();
  }
  async function expect(kind: "REGISTERED" | "READY") {
    const bytes = await peer.read(budget());
    if (host?.decode(textFrame(bytes))?.kind !== kind) throw new Error("CONTROL_REJECTED");
    budget();
  }

  try {
    const seed = randomBytes(32);
    let registration: string;
    let routes: RuntimeRegistrationV2["routes"];
    try {
      const data = prepare(peer.hello, seed);
      host = data.host;
      registration = data.registration;
      routes = data.routes;
      await send(canonicalJson(data.bootstrap));
      const material = pack(seed);
      try {
        await peer.send(material, budget());
      } finally {
        material.fill(0);
      }
    } finally {
      seed.fill(0);
    }
    await send(registration);
    await expect("REGISTERED");

    checks = createRuntimeChecks(plan, context, controller.signal);
    if (!await bounded(budget(), checks.review(null)) || checks.remaining() <= 0 ||
        (controlled?.client === "scenario" && !controlled.scenario.current())) {
      throw new Error("ACTIVATION_DENIED");
    }
    budget();
    const remainingExecutionMs = Math.floor(checks.remainingExecution());
    await send(host.encode({
      kind: "ACTIVATE", remainingExecutionMs, ...(controlled ? { mode: controlled.tcp ? "CONTROLLED_TCP" : controlled.client === "scenario" ? "CONTROLLED_SCENARIO" :
        controlled.lab ? "CONTROLLED_LAB" : "CONTROLLED_MOCK" } : {}),
    }));
    await expect("READY");
    if (controlled) await controlRequests(peer, host, routes, checks, controlled);
    else await send(host.encode({ kind: "ABORT" }));
  } finally {
    controller.abort();
    host?.close();
  }
}

function offlineSession(
  key: Buffer, binding: ExpectedMessage, frame: string | null, plan: ExecutionPlan,
): RuntimeSession {
  let state: State = "VERIFIED";
  const controller = new AbortController();
  const { signal } = controller;
  let registered: GatewayPlanRegistration | undefined;

  function stop(next: "CLOSED" | "ABORTED") {
    if (state !== "CLOSED") state = next;
    controller.abort();
    key.fill(0);
    frame = null;
    registered = undefined;
  }

  function abort() {
    stop("ABORTED");
    return null;
  }

  async function activate(context: RuntimeContext): Promise<RuntimeAuthorization | null> {
    if (state !== "REGISTERED" || !registered) return abort();
    state = "ACTIVATING";
    try {
      const checks = createRuntimeChecks(plan, context, signal);
      if (!await checks.review(null) || signal.aborted || checks.remaining() <= 0) return abort();
      state = "ACTIVE";
      let index = 0;
      const used = new Set<string>();
      let pending: { nonce: string; index: number; requestKey: string } | undefined;
      let issued: "ALLOW" | "DENY" | undefined;

      // Mô phỏng đầu gửi VERIFY. Bắt đầu tính timeout trước cả khi đọc route.
      function begin(input: unknown) {
        if (state !== "ACTIVE" || !registered) return abort();
        state = "AWAITING_VERIFY";
        try {
          if (!checks.begin() || index >= plan.policy.limits.maxRequests) return abort();
          const route = registered.routes[index];
          const actual = strictBoundedJson.safeParse(input);
          if (!route || !actual.success || !isDeepStrictEqual(actual.data, route)) return abort();
          const nonce = randomBytes(32).toString("hex");
          if (used.has(nonce)) return abort();
          used.add(nonce);
          pending = { index, requestKey: route.requestKey, nonce };
          const verify = encodeRuntimeFrame(key, { ...binding, kind: "VERIFY", nonce, route });
          return verify && checks.remaining() > 0 ? verify : abort();
        } catch {
          return abort();
        }
      }

      async function verify(input: unknown) {
        if (state !== "AWAITING_VERIFY" || !registered || !pending) return abort();
        state = "VERIFYING";
        try {
          const data = decodeRuntimeFrame(key, { ...binding, kind: "VERIFY" }, input);
          if (data?.kind !== "VERIFY" || data.nonce !== pending.nonce ||
              !isDeepStrictEqual(data.route, registered.routes[index]) || checks.remaining() <= 0) return abort();
          const allowed = await checks.review(index);
          if (signal.aborted || checks.remaining() <= 0) return abort();
          issued = allowed && checks.matchesHost() ? "ALLOW" : "DENY";
          const decision = encodeRuntimeFrame(key, { ...binding, kind: "DECISION", ...pending, decision: issued });
          if (!decision || checks.remaining() <= 0) return abort();
          state = "DECIDED";
          return decision;
        } catch {
          return abort();
        }
      }

      function consume(input: unknown) {
        if (state !== "DECIDED" || !pending) return abort();
        const expected = pending;
        pending = undefined;
        try {
          const decision = decodeRuntimeDecision(key, binding, input, expected);
          if (!decision || decision !== issued || checks.remaining() <= 0) return abort();
          if (decision === "DENY") {
            abort();
            return decision;
          }
          if (!checks.matchesHost() || checks.remaining() <= 0) return abort();
          issued = undefined;
          index++;
          state = index === plan.requests.length ? "COMPLETED" : "ACTIVE";
          return decision;
        } catch {
          return abort();
        }
      }

      return Object.freeze({ begin, verify, consume });
    } catch {
      return abort();
    }
  }

  const session = Object.freeze({
    get state() { return state; },
    issue() {
      if (state !== "VERIFIED") return abort();
      state = "PENDING";
      const issued = frame;
      frame = null;
      return issued;
    },
    register(input: unknown) {
      const data = state === "PENDING" && decodeRuntimeFrame(key, binding, input);
      if (!data || data.kind !== "REGISTER" || data.routes.length !== plan.requests.length ||
          !data.routes.every(({ requestKey, ...route }, i) => isDeepStrictEqual(route, plan.requests[i]))) {
        abort();
        return false;
      }
      registered = data;
      state = "REGISTERED";
      return true;
    },
    abort,
    close() { stop("CLOSED"); },
  });
  managed.set(session, activate);
  return session;
}
