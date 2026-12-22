import { randomInt, randomUUID } from "node:crypto";
import type { PostmanVariable } from "../types/collection.types.js";
import { buildVariableMap, MAX_RESOLVED_BYTES } from "../utils/variable-resolver.js";
import { origin } from "../isolation/contract.js";

export function requireScenario(condition: unknown, code = "INVALID_SCENARIO"): asserts condition {
  if (!condition) throw new Error(code);
}

export function variableName(name: string) {
  return /^[a-zA-Z_][a-zA-Z0-9_.-]{0,63}$/.test(name) &&
    !/^(url|url_mail|labBearer|__proto__|prototype|constructor)$/i.test(name);
}

export type VariableScope = "collectionVariables" | "environment" | "variables";

function checked(source: PostmanVariable[], secret: string) {
  for (const { key, value, enabled, disabled, type } of source) {
    requireScenario(variableName(key) && key.toLowerCase() !== secret && type !== "secret", "INVALID_VARIABLE");
    if (enabled === false || disabled) continue;
    requireScenario(typeof value === "boolean" || typeof value === "string" ||
      (typeof value === "number" && Number.isFinite(value)), "INVALID_VARIABLE");
    requireScenario(Buffer.byteLength(String(value)) <= MAX_RESOLVED_BYTES, "VARIABLE_LIMIT");
  }
  return source;
}

// Chỉ lưu trong closure của một execution. Không dùng globals của Newman.
export function scenarioVariables(collection: PostmanVariable[], environment: PostmanVariable[],
  baseUrl: string = origin, bearerVariable = "labBearer") {
  const secret = bearerVariable.toLowerCase();
  const scopes = {
    collectionVariables: buildVariableMap(checked(collection, secret)),
    environment: buildVariableMap([], checked(environment, secret)),
    variables: new Map<string, string>(),
  };
  const assigned = new Set<string>();
  let closed = false;

  function get(name: string, scope: VariableScope = "variables") {
    requireScenario(!closed && variableName(name) && name.toLowerCase() !== secret, "INVALID_VARIABLE");
    return scope === "variables" ? scopes.variables.get(name) ?? scopes.environment.get(name) ??
      scopes.collectionVariables.get(name) : scopes[scope].get(name);
  }

  function set(name: string, value?: string, scope: VariableScope = "variables") {
    requireScenario(!closed && variableName(name) && name.toLowerCase() !== secret, "INVALID_VARIABLE");
    const key = scope + ":" + name;
    if (value === undefined) return scopes[scope].delete(name);
    requireScenario((assigned.has(key) || assigned.size < 128) && Buffer.byteLength(value) <= MAX_RESOLVED_BYTES &&
      !/[{}]/.test(value), "VARIABLE_LIMIT");
    assigned.add(key);
    scopes[scope].set(name, value);
  }

  function step() {
    const generated = new Map<string, string>();
    return (text: string, segment = false) => {
      requireScenario(!closed && Buffer.byteLength(text) <= MAX_RESOLVED_BYTES, "VARIABLE_LIMIT");
      let budget = MAX_RESOLVED_BYTES;
      const result = text.replace(/\{\{([^{}]+)\}\}/g, (_, raw: string) => {
        const key = raw.trim();
        if (key.startsWith("$") && !generated.has(key)) {
          const next = key === "$guid" || key === "$randomUUID" ? randomUUID() :
            key === "$timestamp" ? String(Math.floor(Date.now() / 1000)) :
            key === "$randomInt" ? String(randomInt(1001)) : null;
          requireScenario(next !== null, "UNSUPPORTED_DYNAMIC");
          generated.set(key, next);
        }
        const value = key === "url" ? baseUrl : generated.get(key) ?? get(key);
        requireScenario(value !== undefined && !/[{}]/.test(value), "UNRESOLVED_VARIABLE");
        if (segment) requireScenario(/^[A-Za-z0-9._~-]+$/.test(value) &&
          value !== "." && value !== "..", "INVALID_SEGMENT");
        budget -= Buffer.byteLength(value);
        requireScenario(budget >= 0, "VARIABLE_LIMIT");
        return value;
      });
      requireScenario(!result.includes("{{") && Buffer.byteLength(result) <= MAX_RESOLVED_BYTES, "INVALID_TEMPLATE");
      return result;
    };
  }
  return { step, set, get, close() {
    closed = true;
    assigned.clear();
    for (const scope of Object.values(scopes)) scope.clear();
  } };
}
