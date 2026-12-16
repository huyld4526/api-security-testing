import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import http from "node:http";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { isDeepStrictEqual } from "node:util";
import { createApp } from "../app.js";
import { origin, scope } from "../isolation/contract.js";
import { dockerProject } from "../isolation/docker-project.js";
import { normalizeNewmanResult, type NormalizedNewmanResult } from "../normalizers/newman.normalizer.js";
import { runNewman, summarize } from "../runners/newman.runner.js";
import { sanitizeResult } from "../sanitizers/result.sanitizer.js";
import { createExecutionService, type ExecutionService } from "../services/execution.service.js";
import { RunnerError } from "../types/newman.types.js";
import { MAX_INPUT_BYTES } from "../validators/input-limits.js";

const token = randomBytes(32).toString("hex");
const marker = "synthetic-only-api-marker";
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const endpoint = "/api/executions";

function input(...paths: string[]) {
  return {
    engine: "NEWMAN",
    collection: {
      info: { name: marker },
      item: (paths.length ? paths : ["main"]).map(path => ({
        name: marker, request: { method: "GET", url: "{{url}}/api/" + path },
      })),
    },
    environment: { values: [{ key: "url", value: origin }, { key: "unused", value: marker }] },
  };
}

function report() {
  return summarize({
    observations: [{ requestIndex: 0, method: "GET", statusCode: 403, responseTime: 8,
      matched: true, timedOut: false }],
    duration: 10, averageResponseTime: 8, failed: 0, failures: 0,
  }, [{ requestIndex: 0, decision: "ALLOWED", backendStatusCode: 403 }],
  [{ method: "GET", key: "unused", path: "/api/main", headers: [] }]);
}

const stub = async () => report();
function service(options: Parameters<typeof createExecutionService>[1] = {}) {
  return createExecutionService(scope, { run: stub, ...options });
}

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
}

interface Reply {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: {
    error?: { code: string; executionId: string | null };
    result?: NormalizedNewmanResult;
    status?: string;
    message?: string;
  };
}

interface Options {
  path?: string;
  method?: string;
  body?: unknown;
  raw?: string;
  headers?: Record<string, string | string[] | undefined>;
  signal?: AbortSignal;
}

function send(port: number, options: Options = {}) {
  return new Promise<Reply>((resolve, reject) => {
    const headers: http.OutgoingHttpHeaders = { authorization: "Bearer " + token, ...options.headers };
    if (headers.authorization === undefined) delete headers.authorization;
    const req = http.request({
      host: "127.0.0.1", port, agent: false, path: options.path ?? endpoint,
      method: options.method ?? "POST", signal: options.signal,
      headers: {
        "content-type": "application/json", ...headers,
      },
    }, res => {
      let text = "";
      res.setEncoding("utf8");
      res.on("error", reject);
      res.on("data", chunk => { text += chunk; });
      res.on("end", () => {
        try {
          const output = text + JSON.stringify(res.headers);
          assert(![marker, token, "stack", "rawHeaders", "127.0.0.1", "Request 1"].some(s => output.includes(s)),
            "Response chứa dữ liệu ngoài chính sách");
          assert.match(res.headers["content-type"] ?? "", /^application\/json/);
          if (options.path !== "/api/health") assert.equal(res.headers["cache-control"], "no-store");
          resolve({ status: res.statusCode!, headers: res.headers, body: JSON.parse(text) });
        } catch {
          reject(new Error("HTTP_OUTPUT_REJECTED"));
        }
      });
    });
    req.setTimeout(170_000, () => req.destroy(new Error("TEST_TIMEOUT")));
    req.on("error", reject);
    req.end(options.raw ?? JSON.stringify(options.body ?? input()));
  });
}

type Client = (options?: Options) => Promise<Reply>;

async function withApi(
  instance: ExecutionService | undefined, check: (call: Client) => Promise<void>,
  credential: string | null = token,
) {
  const server = createApp(credential ?? undefined, instance).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address !== "string");
    await check(options => send(address.port, options));
  } finally {
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
}

function error(reply: Reply, status: number, code: string, admitted = false) {
  assert.equal(reply.status, status);
  assert(reply.body.error);
  const { executionId } = reply.body.error;
  if (admitted) assert.match(executionId ?? "", uuid);
  else assert.equal(executionId, null);
  assert(isDeepStrictEqual(reply.body, { error: { code, executionId } }), "Sai hợp đồng lỗi");
  return executionId;
}

function result(reply: Reply) {
  assert.equal(reply.status, 200);
  assert.deepEqual(Object.keys(reply.body), ["result"]);
  const safe = reply.body.result;
  assert(safe && isDeepStrictEqual(sanitizeResult(safe), safe));
  assert.match(safe.executionId, uuid);
  return safe;
}

test("TC-EX-01 Service giữ scope cấu hình và bản sao dữ liệu đầu vào", async () => {
  const policy = structuredClone(scope);
  let checked = false;
  const engine = createExecutionService(policy, { run: async (collection, environment, approved) => {
    assert(typeof collection === "object" && typeof environment === "object");
    assert(isDeepStrictEqual(approved, scope));
    collection.info.name = "changed";
    environment.values.length = 0;
    checked = true;
    return report();
  } });
  policy.allowedPaths.push("/");
  const body = input();
  assert("result" in await engine.execute(body));
  assert(checked && isDeepStrictEqual(input(), body));
});

test("TC-EX-02 chỉ cấp một ID mỗi phiên, giữ ID qua normalize, sanitize và HTTP", async () => {
  const ids: string[] = [];
  await withApi(service({
    normalize(value, id) {
      assert(id);
      ids.push(id);
      return { ...normalizeNewmanResult(value, id), debug: marker };
    },
    sanitize(value) {
      const safe = sanitizeResult(value);
      assert.equal(safe?.executionId, ids.at(-1));
      return safe;
    },
  }), async call => {
    const a = result(await call());
    const b = result(await call());
    assert.notEqual(a.executionId, b.executionId);
    assert.deepEqual(ids, [a.executionId, b.executionId]);
    assert.equal(a.status, "COMPLETED");
    assert.equal(a.requests[0].response?.statusCode, 403);
    assert.equal(a.requests[0].scope?.decision, "ALLOWED");
    assert.equal(a.summary.assertions?.status, "NO_TESTS");
  });
});

test("TC-EX-03 Service không đọc đường dẫn hoặc gọi Runner với input sai", async () => {
  let calls = 0;
  const engine = service({ run: async () => { calls++; return report(); } });
  const circular = { ...input(), value: {} };
  circular.value = circular;
  for (const body of [null, [], circular, { ...input(), collection: "local-file.json" },
    { ...input(), environment: "local-file.json" }, { ...input(), environment: {} }]) {
    const out = await engine.execute(body);
    assert("error" in out && out.error.executionId === null);
  }
  assert.equal(calls, 0);
});

test("TC-EX-04 health giữ nguyên khi API tắt", async () => {
  await withApi(service(), async call => {
    const reply = await call({ method: "GET", path: "/api/health", raw: "", headers: { authorization: undefined } });
    assert.equal(reply.status, 200);
    assert.deepEqual(reply.body, { status: "success", message: "API Security Testing Engine is running" });
  }, null);
});

test("TC-EX-05 khóa chưa cấu hình hoặc sai định dạng đều đóng API", async () => {
  for (const secret of [null, "short"]) {
    await withApi(service(), async call => { error(await call(), 503, "API_DISABLED"); }, secret);
  }
});

test("TC-EX-06 thiếu, sai hoặc trùng Authorization bị chặn trước khi đọc JSON", async () => {
  await withApi(service(), async call => {
    for (const authorization of [undefined, "", "Bearer " + "0".repeat(64), ["Bearer " + token, "Bearer " + token]]) {
      const reply = await call({ raw: "{", headers: { authorization } });
      error(reply, 401, "UNAUTHORIZED");
      assert.equal(reply.headers["www-authenticate"], "Bearer");
    }
  });
});

test("TC-EX-07 từ chối yêu cầu qua proxy", async () => {
  await withApi(service(), async call => {
    for (const key of ["forwarded", "x-forwarded-for"]) {
      error(await call({ headers: { [key]: "127.0.0.1" } }), 403, "LOCAL_ONLY");
    }
  });
});

test("TC-EX-08 chỉ nhận POST và không nhận query hay đường dẫn con", async () => {
  await withApi(service(), async call => {
    const reply = await call({ method: "GET", raw: "" });
    error(reply, 405, "METHOD_NOT_ALLOWED");
    assert.equal(reply.headers.allow, "POST");
    for (const suffix of ["?scope=" + marker, "/" + marker]) {
      error(await call({ path: endpoint + suffix }), 400, "INVALID_REQUEST");
    }
  });
});

test("TC-EX-09 từ chối sai media type và body nén", async () => {
  await withApi(service(), async call => {
    error(await call({ headers: { "content-type": "text/plain" } }), 415, "UNSUPPORTED_MEDIA_TYPE");
    error(await call({ headers: { "content-encoding": "gzip" } }), 415, "UNSUPPORTED_MEDIA_TYPE");
  });
});

test("TC-EX-10 JSON lỗi không phản chiếu dữ liệu", async () => {
  await withApi(service(), async call => {
    error(await call({ raw: '{"password":"' + marker + '"' }), 400, "INVALID_JSON");
  });
});

test("TC-EX-11 giới hạn byte HTTP trước khi gọi Service", async () => {
  let calls = 0;
  await withApi({ async execute() { calls++; throw new Error(marker); } }, async call => {
    error(await call({ raw: " ".repeat(MAX_INPUT_BYTES) + "{}" }), 413, "PAYLOAD_TOO_LARGE");
    assert.equal(calls, 0);
  });
});

test("TC-EX-12 từ chối engine khác, đường dẫn, ID và quyền tự khai", async () => {
  await withApi(service(), async call => {
    for (const override of [{ engine: "OTHER" }, { collection: "file" }, { environment: "file" },
      { scope }, { approvedScope: scope }, { executionId: randomUUID() }, { timeoutMs: 1 }]) {
      error(await call({ body: { ...input(), ...override } }), 400, "INVALID_REQUEST");
    }
  });
});

test("TC-EX-13 thiếu Collection, item trống, Environment sai", async () => {
  await withApi(service(), async call => {
    error(await call({ body: { engine: "NEWMAN", environment: input().environment } }), 400, "INVALID_REQUEST");
    for (const override of [{ collection: {} }, { collection: { info: { name: "t" }, item: [] } },
      { environment: { values: [{ key: "" }] } }]) {
      error(await call({ body: { ...input(), ...override } }), 422, "INPUT_REJECTED");
    }
  });
});

test("TC-EX-14 chạy preflight thật, từ chối sai origin, path, method và biến thiếu", async () => {
  await withApi(undefined, async call => {
    for (const [method, url] of [["GET", "http://127.0.0.1:1/api"], ["GET", "{{url}}/identity/api"],
      ["POST", "{{url}}/api/main"], ["GET", "{{missing}}/api/main"]]) {
      const body = input();
      body.collection.item[0].request = { method, url };
      error(await call({ body }), 403, "PREFLIGHT_BLOCKED", true);
    }
  });
});

test("TC-EX-15 Runner thật chặn script, proxy, file và header xác thực", async () => {
  await withApi(undefined, async call => {
    for (const option of [{ script: { exec: [marker] } }, { proxy: {} },
      { body: { mode: "file", file: {} } }, { header: [{ key: "Authorization", value: marker }] }]) {
      const body = input();
      Object.assign(body.collection.item[0].request, option);
      error(await call({ body }), 422, "INPUT_REJECTED", true);
    }
  });
});

test("TC-EX-16 RunnerError hạ tầng, Gateway và timeout", async () => {
  for (const [cause, status, code] of [
    ["ISOLATION_FAILED", 503, "RUNNER_UNAVAILABLE"], ["GATEWAY_UNAVAILABLE", 503, "RUNNER_UNAVAILABLE"],
    ["NEWMAN_EXECUTION_FAILED", 502, "RUNNER_FAILED"], ["EXECUTION_TIMEOUT", 504, "EXECUTION_TIMEOUT"],
  ] as const) {
    await withApi(service({ run: async () => { throw new RunnerError(cause); } }), async call => {
      error(await call(), status, code, true);
    });
  }
});

test("TC-EX-17 lỗi dọn phiên khóa lượt tiếp theo", async () => {
  let calls = 0;
  await withApi(service({ run: async () => { calls++; throw new RunnerError("CLEANUP_FAILED"); } }),
    async call => {
      error(await call(), 503, "CLEANUP_FAILED", true);
      error(await call(), 503, "RUNNER_UNAVAILABLE");
      assert.equal(calls, 1);
    });
});

test("TC-EX-18 thiếu bằng chứng hoặc sai số liệu giữ INCOMPLETE", async () => {
  for (const run of [
    async () => { throw new RunnerError("EVIDENCE_MISMATCH"); },
    async () => { const raw = report(); raw.requests.total++; return raw; },
  ]) {
    await withApi(service({ run }), async call => {
      const safe = result(await call());
      assert.equal(safe.status, "INCOMPLETE");
      assert.equal(safe.errors[0].code, "EVIDENCE_MISMATCH");
    });
  }
});

test("TC-EX-19 không tin exception lạ hoặc object bị throw", async () => {
  for (const cause of [new Error(marker), report(), marker]) {
    await withApi(service({ run: async () => { throw cause; } }), async call => {
      error(await call(), 500, "INTERNAL_ERROR", true);
    });
  }
});

test("TC-EX-20 Sanitizer trả null phải dừng xuất kể cả trên đường lỗi", async () => {
  for (const run of [stub, async () => { throw new RunnerError("ISOLATION_FAILED"); }]) {
    let id: string | undefined;
    await withApi(service({ run, normalize(value, executionId) {
      id = executionId;
      return normalizeNewmanResult(value, executionId);
    }, sanitize: () => null }), async call => {
      assert.equal(error(await call(), 500, "RESULT_REJECTED", true), id);
    });
  }
});

test("TC-EX-21 từ chối báo cáo đổi ID giữa phiên", async () => {
  await withApi(service({ normalize: value => normalizeNewmanResult(value) }), async call => {
    error(await call(), 500, "RESULT_REJECTED", true);
  });
});

test("TC-EX-22 Normalizer hoặc Sanitizer ném lỗi không làm rò rỉ dữ liệu", async () => {
  const fail = () => { throw new Error(marker); };
  for (const deps of [{ normalize: fail }, { sanitize: fail }]) {
    await withApi(service(deps), async call => { error(await call(), 500, "INTERNAL_ERROR", true); });
  }
});

test("TC-EX-23 lỗi ngoài dự kiến tại Controller có JSON an toàn", async () => {
  await withApi({ async execute() { throw new Error(marker); } }, async call => {
    error(await call(), 500, "INTERNAL_ERROR");
  });
});

test("TC-EX-24 một phiên, không xếp hàng, mở lại sau khi hoàn tất", async () => {
  const start = deferred(), finish = deferred();
  let runs = 0;
  await withApi(service({ run: async () => {
    runs++;
    start.resolve();
    await finish.promise;
    return report();
  } }), async call => {
    const first = call();
    try {
      await start.promise;
      error(await call(), 429, "EXECUTION_BUSY");
      assert.equal(runs, 1);
    } finally {
      finish.resolve();
    }
    result(await first);
    result(await call());
    assert.equal(runs, 2);
  });
});

test("TC-EX-25 HTTP 504 giữ chỗ khi Runner còn chạy và giữ ID khi lỗi muộn", async () => {
  const finish = deferred(), done = deferred();
  let id: string | undefined;
  await withApi(service({
    timeoutMs: 25,
    run: async () => { await finish.promise; throw new RunnerError("NEWMAN_EXECUTION_FAILED"); },
    normalize(value, executionId) {
      id = executionId;
      done.resolve();
      return normalizeNewmanResult(value, executionId);
    },
  }), async call => {
    const firstId = error(await call(), 504, "EXECUTION_TIMEOUT", true);
    try {
      error(await call(), 429, "EXECUTION_BUSY");
    } finally {
      finish.resolve();
    }
    await done.promise;
    assert.equal(id, firstId);
    error(await call(), 502, "RUNNER_FAILED", true);
  });
});

test("TC-EX-26 client ngắt sau khi nhận phiên vẫn giữ chỗ đến hết cleanup", async () => {
  const start = deferred(), finish = deferred(), done = deferred();
  await withApi(service({
    run: async () => { start.resolve(); await finish.promise; return report(); },
    sanitize(value) { done.resolve(); return sanitizeResult(value); },
  }), async call => {
    const client = new AbortController();
    const disconnected = assert.rejects(call({ signal: client.signal }), { name: "AbortError" });
    try {
      await start.promise;
      client.abort();
      await disconnected;
      error(await call(), 429, "EXECUTION_BUSY");
    } finally {
      finish.resolve();
    }
    await done.promise;
    result(await call());
  });
});

test("TC-EX-27 không gọi service sau khi client hủy upload dở", async () => {
  let calls = 0;
  const app = createApp(token, { async execute() { calls++; throw new Error(marker); } });
  const server = app.listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address !== "string");
    const received = deferred(), closed = deferred();
    server.once("request", req => {
      req.once("data", received.resolve);
      req.once("close", closed.resolve);
    });
    const req = http.request({
      host: "127.0.0.1", port: address.port, method: "POST", path: endpoint,
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    });
    req.on("error", () => {});
    req.write("{");
    await received.promise;
    req.destroy();
    await closed.promise;
    assert.equal(calls, 0);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

test("TC-EX-28 từ chối JSON sâu và khóa prototype", async () => {
  await withApi(service(), async call => {
    const raw = JSON.stringify(input());
    for (const extra of ['"__proto__":{}', '"deep":' + "[".repeat(70) + "]".repeat(70)]) {
      error(await call({ raw: "{" + extra + "," + raw.slice(1) }), 400, "INVALID_REQUEST");
    }
  });
});

test("TC-EX-29 lỗi host có proxy được phân loại hạ tầng", async () => {
  await withApi(service({ run: async () => { throw new Error("PROXY_NOT_SUPPORTED"); } }), async call => {
    error(await call(), 503, "RUNNER_UNAVAILABLE", true);
  });
});

test("TC-EX-30 đường lỗi và thành công không ghi log dữ liệu đầu vào", async t => {
  let writes = 0;
  for (const key of ["log", "error", "warn", "debug", "info"] as const) {
    t.mock.method(console, key, () => { writes++; });
  }
  try {
    await withApi(service(), async call => {
      error(await call({ raw: marker }), 400, "INVALID_JSON");
      result(await call());
    });
    await withApi(service({ run: async () => { throw new Error(marker); } }), async call => {
      error(await call(), 500, "INTERNAL_ERROR", true);
    });
  } finally {
    t.mock.restoreAll();
  }
  assert.equal(writes, 0);
});

if (process.argv.includes("--docker")) {
  // Chỉ đọc tên tài nguyên kiểm thử. Không dọn tài nguyên bằng wildcard.
  const docker = dockerProject("mock");
  async function containers() {
    return docker.docker("ps", "-a", "--filter", "name=vnpt-g5-", "--format", "{{.Names}}");
  }
  async function resources() {
    const names = await containers();
    const volumes = await docker.docker("volume", "ls", "--filter", "name=vnpt-g5-", "--format", "{{.Name}}");
    return [names, volumes].map(list => list.split("\n").sort());
  }

  async function checkCleanup(check: (initial: string[]) => Promise<void>) {
    await docker.verifyLocal();
    const before = await resources();
    try {
      await check(before[0]);
    } finally {
      assert(isDeepStrictEqual(await resources(), before), "Tài nguyên Docker thay đổi sau kiểm thử");
    }
  }

  test("TC-EX-31 HTTP → Docker → Sanitizer giữ 200 và 403 Backend, cleanup", async () => {
    await checkCleanup(() => withApi(undefined, async call => {
      const safe = result(await call({ body: input("main", "forbidden") }));
      assert.equal(safe.status, "COMPLETED");
      assert.equal(safe.summary.scope?.allowed, 2);
      assert.equal(safe.summary.assertions?.status, "NO_TESTS");
      assert.deepEqual(safe.requests.map(row => row.response?.statusCode), [200, 403]);
      assert.deepEqual(safe.requests.map(row => row.scope?.backendStatusCode), [200, 403]);
    }));
  });

  test("TC-EX-32 HTTP → Docker trả báo cáo FAILED khi chặn redirect, mất kết nối và phục hồi", async () => {
    await checkCleanup(() => withApi(undefined, async call => {
      const safe = result(await call({ body: input("redirect", "drop", "main") }));
      assert.equal(safe.status, "FAILED");
      assert.equal(safe.requests[0].scope?.decision, "REDIRECT_BLOCKED");
      assert.equal(safe.requests[0].scope?.backendStatusCode, 302);
      assert.deepEqual(safe.requests.map(row => row.response?.statusCode), [403, 502, 200]);
      assert.deepEqual(safe.errors.map(row => row.code), ["REDIRECT_BLOCKED", "UPSTREAM_ERROR"]);
    }));
  });

  // Quan sát promise thật để chờ cả down --volumes sau khi HTTP đã đóng.
  function observedService(timeoutMs?: number) {
    let pending: ReturnType<typeof runNewman> | undefined;
    let id: string | undefined;
    const instance = createExecutionService(scope, {
      timeoutMs,
      run(...args) {
        pending = runNewman(...args);
        return pending;
      },
      normalize(value, executionId) {
        id = executionId;
        return normalizeNewmanResult(value, executionId);
      },
    });
    return {
      instance,
      async drained() {
        assert(pending, "Runner chưa nhận phiên");
        const raw = await pending;
        assert.equal(raw.status, "PASSED");
        assert.match(id ?? "", uuid);
        return id;
      },
    };
  }

  test("TC-EX-33 HTTP hết giờ khi Docker đang xử lý, không mở lượt mới trước cleanup", async () => {
    await checkCleanup(async () => {
      const observed = observedService(150);
      await withApi(observed.instance, async call => {
        let executionId;
        try {
          executionId = error(await call(), 504, "EXECUTION_TIMEOUT", true);
          error(await call(), 429, "EXECUTION_BUSY");
        } finally {
          const id = await observed.drained();
          assert.equal(id, executionId);
        }
      });
    });
  });

  test("TC-EX-34 ngắt HTTP khi Docker đã tạo container, Runner vẫn dọn phiên", async () => {
    await checkCleanup(async initial => {
      const observed = observedService();
      await withApi(observed.instance, async call => {
        const client = new AbortController();
        const outcome = call({ signal: client.signal }).then(() => false,
          cause => cause instanceof Error && cause.name === "AbortError");
        try {
          const deadline = Date.now() + 45_000;
          while (!(await containers()).split("\n").some(name => name && !initial.includes(name))) {
            assert(Date.now() < deadline, "Không thấy phiên Docker");
            await delay(250);
          }
          client.abort();
          assert(await outcome);
          error(await call(), 429, "EXECUTION_BUSY");
        } finally {
          client.abort();
          await observed.drained();
        }
      });
    });
  });
}
