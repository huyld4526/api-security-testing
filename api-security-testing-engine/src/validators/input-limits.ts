import { z } from "zod";

export const MAX_INPUT_BYTES = 2 * 1024 * 1024;
export const MAX_JSON_DEPTH = 64;
export const MAX_FOLDER_DEPTH = 16;
export const MAX_JSON_NODES = 50_000;

// Kiểm tra trước z.lazy, kể cả metadata mà schema Postman không diễn giải.
// Tính theo JSON UTF-8 viết gọn, không tính khoảng trắng của file gốc.
function checkBudget(input: unknown): string | undefined {
  let remaining = MAX_INPUT_BYTES;
  let nodes = MAX_JSON_NODES;
  const ancestors = new Set<object>();

  function visit(value: unknown, depth: number): string | undefined {
    if (depth > MAX_JSON_DEPTH) return "JSON depth limit exceeded";
    if (--nodes < 0) return "JSON node limit exceeded";

    if (value === null || typeof value !== "object") {
      if (
        typeof value !== "string" && typeof value !== "boolean" &&
        value !== null && !Number.isFinite(value)
      ) return "Expected JSON data";
      if (typeof value === "string" && value.length > remaining) {
        return "Input size limit exceeded";
      }
      remaining -= Buffer.byteLength(JSON.stringify(value));
    } else {
      const array = Array.isArray(value);
      const proto = Object.getPrototypeOf(value);
      if (!array && proto !== Object.prototype && proto !== null) {
        return "Expected a JSON object";
      }
      if (ancestors.has(value)) return "Circular JSON data";
      const keys = Object.keys(value);
      if (keys.length > nodes) return "JSON node limit exceeded";
      if (array && keys.length !== value.length) return "Invalid JSON array";
      ancestors.add(value);
      remaining -= 2 + Math.max(0, keys.length - 1); // Ngoặc và dấu phẩy
      for (const key of keys) {
        const entry = Object.getOwnPropertyDescriptor(value, key);
        if (!entry || !("value" in entry) || key === "__proto__") {
          return "Invalid JSON property";
        }
        if (!array) remaining -= Buffer.byteLength(JSON.stringify(key)) + 1;
        if (remaining < 0) return "Input size limit exceeded";
        const issue = visit(entry.value, depth + 1);
        if (issue) return issue;
      }
      ancestors.delete(value);
    }
    return remaining < 0 ? "Input size limit exceeded" : undefined;
  }

  return visit(input, 0);
}

// Tách cả trường mở rộng khỏi tham chiếu gốc trước khi kiểm tra cấu trúc.
export const boundedJson = z.unknown().transform((input, ctx) => {
  const message = checkBudget(input);
  if (message) {
    ctx.addIssue({ code: "custom", message });
    return z.NEVER;
  }
  return structuredClone(input);
});
