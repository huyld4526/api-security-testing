import assert from "node:assert/strict";
import { fork, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { devNull } from "node:os";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";

import { sanitizeResult } from "../../src/sanitizers/result.sanitizer.js";
import { checkCleanup, containers } from "../fixtures/docker-state.js";

// Portal mock và Engine là hai tiến trình riêng. Chỉ trao đổi dữ liệu nghiệp vụ
// qua HTTP loopback. Không truyền secret vào argv, file hoặc thông báo assertion.
const token = randomBytes(32).toString("hex");
const marker = "synthetic-" + randomBytes(16).toString("hex");
const fixture = JSON.parse(readFileSync("tests/collections/mock.postman_collection.json", "utf8"));
const environment = JSON.parse(readFileSync("tests/environments/crAPI.postman_environment.example.json", "utf8"));
const seen = new Set<string>();
let engine: ChildProcess;
let closed: Promise<unknown[]>;
let base: string;
let logs = "";

function input() {
  return { engine: "NEWMAN", collection: structuredClone(fixture), environment: structuredClone(environment) };
}

function noLeak(text: string) {
  assert(!text.includes(marker) && !text.includes(token), "Dữ liệu giả lập bị lộ");
}

before(async () => {
  engine = fork(new URL("../fixtures/engine-host.mjs", import.meta.url), [], {
    silent: true, execArgv: [],
    env: { ...process.env, DOTENV_CONFIG_PATH: devNull, DOTENV_CONFIG_QUIET: "true",
      ENGINE_LOCAL_EXECUTION_TOKEN: token, PORT: "0", NODE_USE_ENV_PROXY: "0" },
  });
  closed = once(engine, "close");
  for (const stream of [engine.stdout!, engine.stderr!]) {
    stream.setEncoding("utf8");
    stream.on("data", chunk => { logs += chunk; });
  }
  const [port] = await Promise.race([
    once(engine, "message", { signal: AbortSignal.timeout(20_000) }),
    closed.then(() => { throw new Error("ENGINE_NOT_READY"); }),
  ]);
  assert(Number.isInteger(port) && port > 0 && port <= 65535);
  base = "http://127.0.0.1:" + port + "/api/";
  const health = await fetch(base + "health", { redirect: "error", signal: AbortSignal.timeout(5000) });
  assert.equal(health.status, 200);
  noLeak(await health.text());
});

after(async () => {
  if (engine?.connected) engine.disconnect();
  if (closed) assert.equal((await closed)[0], 0);
  noLeak(logs);
});

async function submit(body: unknown, signal?: AbortSignal) {
  const deadline = AbortSignal.timeout(180_000);
  const response = await fetch(base + "executions", {
    method: "POST", redirect: "error",
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  noLeak(text + JSON.stringify([...response.headers]));
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert(response.headers.get("content-type")?.startsWith("application/json"));
  return { status: response.status, body: JSON.parse(text) };
}

type Reply = Awaited<ReturnType<typeof submit>>;

function rejected(reply: Reply, status: number, code: string, admitted = false) {
  assert.equal(reply.status, status);
  const id = reply.body.error?.executionId;
  if (admitted) assert(typeof id === "string" && /^[0-9a-f-]{36}$/.test(id));
  else assert.equal(id, null);
  assert(isDeepStrictEqual(reply.body, { error: { code, executionId: id } }));
  if (id) seen.add(id);
}

function report(reply: Reply) {
  assert.equal(reply.status, 200);
  const safe = sanitizeResult(reply.body.result);
  assert(safe && isDeepStrictEqual(reply.body, { result: safe }), "Sai hợp đồng báo cáo đã lọc");
  assert(!seen.has(safe.executionId), "Trùng Execution ID");
  seen.add(safe.executionId);
  return safe;
}

test("TC-E2E-01 từ chối cả lô lồng nhau, lỗi input và lỗi scope không lộ dữ liệu", async () => {
  await checkCleanup(async () => {
    const body = input();
    const rows = body.collection.item[0].item;
    rows[0].name = marker;
    rows[1].request = { method: "GET" };
    rejected(await submit(body), 422, "INPUT_REJECTED");
    rows[1].request.url = "{{url}}/outside?value=" + marker;
    rejected(await submit(body), 403, "PREFLIGHT_BLOCKED", true);
  });
});

test("TC-E2E-02 phân biệt timeout Backend và HTTP của Engine, giữ thứ tự sau lỗi", async () => {
  await checkCleanup(async () => {
    const body = input();
    const rows = body.collection.item[0].item;
    rows.unshift({ name: marker, request: { method: "GET", url: "{{url}}/api/slow" } });
    body.environment.values.push({ key: "unused", value: marker });
    const safe = report(await submit(body));
    assert.equal(safe.status, "FAILED");
    assert.deepEqual(safe.errors, [{ requestIndex: 0, code: "REQUEST_TIMEOUT" }]);
    assert.deepEqual(safe.requests.map(r => r.response?.statusCode), [504, 200, 403]);
    assert.deepEqual(safe.requests.map(r => r.scope?.backendStatusCode), [null, 200, 403]);
    assert.equal(safe.summary.scope?.allowed, 3);
    assert.equal(safe.summary.requests?.completed, 2);
  });
});

test("TC-E2E-03 Portal ngắt, đợi dọn phiên và thực thi lô mới trên cùng Engine", async () => {
  await checkCleanup(async initial => {
    const abort = new AbortController();
    const pending = submit(input(), abort.signal).then(() => false,
      error => error instanceof Error && error.name === "AbortError");
    try {
      const deadline = Date.now() + 50_000;
      while (!(await containers()).split("\n").some(name => name && !initial.includes(name))) {
        assert(Date.now() < deadline, "Không thấy container kiểm thử");
        await delay(250);
      }
      abort.abort();
      assert(await pending);
      // Body rỗng không thể khởi tạo thêm phiên. Chỉ dò khi Service đã nhả chỗ.
      rejected(await submit({}), 429, "EXECUTION_BUSY");
    } finally {
      abort.abort();
      const deadline = Date.now() + 180_000;
      for (;;) {
        await delay(500);
        const probe = await submit({});
        if (probe.status !== 429) {
          rejected(probe, 400, "INVALID_REQUEST");
          break;
        }
        assert(Date.now() < deadline, "Engine chưa nhả chỗ");
      }
    }
  });
  await checkCleanup(async () => {
    const body = input();
    const first = body.collection.item[0].item[0];
    first.request.url += "?trace=" + marker;
    first.request.header = [{ key: "Accept-Language", value: marker }];
    first.request.body = { mode: "raw", raw: JSON.stringify({ password: marker }) };
    body.collection.info.description = marker;
    const safe = report(await submit(body));
    assert.equal(safe.status, "COMPLETED");
    assert.equal(safe.summary.assertions?.status, "NO_TESTS");
    assert.deepEqual(safe.requests.map(r => r.response?.statusCode), [200, 403]);
    assert.equal(safe.summary.scope?.allowed, 2);
  });
});
