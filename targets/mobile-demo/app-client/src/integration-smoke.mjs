import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { ApiClient, ApiError } from "./api.js";

const version = process.env.VERSION;
const baseUrl = process.env.BASE_URL;
const username = process.env.CAP3_TEST_USERNAME;
const password = process.env.CAP3_TEST_PASSWORD;
if (!["v1", "v2"].includes(version) || !baseUrl || !username || !password) {
  throw new Error("Set VERSION, BASE_URL, CAP3_TEST_USERNAME, and CAP3_TEST_PASSWORD before integration smoke.");
}

const api = new ApiClient({ baseUrls: { v1: baseUrl, v2: baseUrl } });
api.switchVersion(version);
const health = await api.health();
assert.equal(health.status, "ok");
await assert.rejects(api.login(username, `${password}-wrong`), (error) => error.status === 401);

// Register a unique synthetic account to verify the request schema; the password is ephemeral.
const suffix = randomBytes(4).toString("hex");
const registered = await api.register(`client_${suffix}`, randomBytes(24).toString("base64url"));
assert.match(registered.username, /^client_/);

const login = await api.login(username, password);
api.setToken(login.access_token);
const claims = JSON.parse(Buffer.from(login.access_token.split(".")[1], "base64url").toString("utf8"));
const profile = await api.profile(claims.sub);
assert.equal(profile.username, username);
const updated = await api.updateProfile(claims.sub, { email: `client_${suffix}@example.test` });
assert.equal(updated.email, `client_${suffix}@example.test`);
const order = await api.order("1001");
assert.equal(order.id, "1001");
await assert.rejects(api.order("does-not-exist"), (error) => error.status === 404);

let adminStatus;
try { await api.adminUsers(); adminStatus = 200; }
catch (error) { if (!(error instanceof ApiError)) throw error; adminStatus = error.status; }
assert.equal(adminStatus, version === "v1" ? 200 : 403);

api.logout();
await assert.rejects(api.profile(claims.sub), (error) => error.status === 401);
api.setToken(login.access_token);
api.switchVersion(version === "v1" ? "v2" : "v1");
assert.equal(api.token, null);
console.log(`Actual HTTP API smoke passed for ${version}: health, register, invalid/valid login, profile GET/PATCH, order 200/404, admin=${adminStatus}, logout, backend-switch token clearing.`);
