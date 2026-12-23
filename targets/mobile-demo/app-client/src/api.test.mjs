import test from "node:test";
import assert from "node:assert/strict";
import { ApiClient, ApiError } from "./api.js";

function jsonResponse(data, status = 200) {
  return { ok: status >= 200 && status < 300, status, text: async () => JSON.stringify(data) };
}

test("v1/v2 target selection sends requests to the selected base URL", async () => {
  const calls = [];
  const api = new ApiClient({ fetchImpl: async (url, init) => { calls.push({ url, init }); return jsonResponse({ status: "ok" }); } });
  await api.health();
  api.switchVersion("v2");
  await api.health();
  assert.equal(calls[0].url, "http://127.0.0.1:8001/health");
  assert.equal(calls[1].url, "http://127.0.0.1:8002/health");
});

test("authenticated requests use Bearer and never persist the token", async () => {
  const calls = [];
  const api = new ApiClient({ fetchImpl: async (url, init) => { calls.push(init); return jsonResponse({ id: 1 }); } });
  api.setToken("synthetic-test-jwt");
  await api.profile(1);
  assert.equal(calls[0].headers.Authorization, "Bearer synthetic-test-jwt");
  assert.equal(Object.hasOwn(globalThis, "localStorage"), false);
  api.switchVersion("v2");
  assert.equal(api.token, null);
});

test("login uses the observed Credentials request schema", async () => {
  let call;
  const api = new ApiClient({ fetchImpl: async (url, init) => { call = { url, init }; return jsonResponse({ access_token: "fixture", token_type: "bearer" }); } });
  const result = await api.login("alice", "fixture-password");
  assert.equal(call.url, "http://127.0.0.1:8001/api/login");
  assert.deepEqual(JSON.parse(call.init.body), { username: "alice", password: "fixture-password" });
  assert.equal(result.token_type, "bearer");
});

test("HTTP errors retain status for UI handling and display safe messages", async () => {
  const api = new ApiClient({ fetchImpl: async () => jsonResponse({ detail: "forbidden" }, 403) });
  await assert.rejects(api.adminUsers(), (error) => error instanceof ApiError && error.status === 403 && /прав|quyền/.test(error.message));
});

test("custom URL rejects embedded credentials and public hosts", () => {
  const api = new ApiClient();
  assert.throws(() => api.setBaseUrl("v1", "https://user:password@example.test"));
  assert.throws(() => api.setBaseUrl("v1", "https://example.org"));
  assert.doesNotThrow(() => api.setBaseUrl("v1", "http://192.168.1.20:8001"));
});

test("request timeout is surfaced without exposing request contents", async () => {
  const api = new ApiClient({ fetchImpl: (_url, { signal }) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")))), timeoutMs: 5 });
  await assert.rejects(api.health(), (error) => error instanceof ApiError && /hết thời gian/.test(error.message));
});
