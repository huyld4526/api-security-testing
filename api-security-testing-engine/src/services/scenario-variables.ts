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

function checked(source: PostmanVariable[]) {
  for (const { key, value, enabled, disabled } of source) {
    requireScenario(variableName(key), "INVALID_VARIABLE");
    if (enabled === false || disabled) continue;
    requireScenario(typeof value === "boolean" || typeof value === "string" ||
      (typeof value === "number" && Number.isFinite(value)), "INVALID_VARIABLE");
    requireScenario(Buffer.byteLength(String(value)) <= MAX_RESOLVED_BYTES, "VARIABLE_LIMIT");
  }
  return source;
}

// Chỉ lưu trong closure của một execution. Không dùng globals của Newman.
export function scenarioVariables(collection: PostmanVariable[], environment: PostmanVariable[], baseUrl: string = origin) {
  const base = buildVariableMap(checked(collection), checked(environment));
  base.set("url", baseUrl);
  const local = new Map<string, string>();
  let closed = false;

  function set(name: string, value?: string) {
    requireScenario(!closed && variableName(name), "INVALID_VARIABLE");
    if (value === undefined) return local.delete(name);
    requireScenario((local.size < 128 || local.has(name)) && Buffer.byteLength(value) <= MAX_RESOLVED_BYTES &&
      !/[{}]/.test(value), "VARIABLE_LIMIT");
    local.set(name, value);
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
        const value = generated.get(key) ?? local.get(key) ?? base.get(key);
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
  return { step, set, close() { closed = true; local.clear(); base.clear(); } };
}
