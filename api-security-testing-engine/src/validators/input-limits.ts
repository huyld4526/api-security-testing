import { isProxy } from "node:util/types";
import { z } from "zod";

export const MAX_INPUT_BYTES = 2 * 1024 * 1024;
export const MAX_JSON_DEPTH = 64;
export const MAX_FOLDER_DEPTH = 16;
export const MAX_JSON_NODES = 50_000;

// Kiểm tra trước z.lazy, kể cả metadata mà schema Postman không diễn giải.
// Tính theo JSON UTF-8 viết gọn, không tính khoảng trắng của file gốc.
function checkBudget(input: unknown, strict: boolean): string | undefined {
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
      if (strict && isProxy(value)) return "Unexpected proxy";
      const array = Array.isArray(value);
      const proto = Object.getPrototypeOf(value);
      if (strict && array && proto !== Array.prototype) return "Unexpected array prototype";
      if (!array && proto !== Object.prototype && proto !== null) {
        return "Expected a JSON object";
      }
      if (ancestors.has(value)) return "Circular JSON data";
      // Báo cáo chỉ nhận thuộc tính dữ liệu JSON. Kiểm tra cả khóa ẩn
      // trước structuredClone, không gọi getter hoặc phương thức của input.
      const keys = strict ? Reflect.ownKeys(value) : Object.keys(value);
      if (array && strict && keys.pop() !== "length") return "Invalid array properties";
      if (keys.length > nodes) return "JSON node limit exceeded";
      if (array && keys.length !== value.length) return "Invalid JSON array";
      ancestors.add(value);
      remaining -= 2 + Math.max(0, keys.length - 1); // Ngoặc và dấu phẩy
      for (const key of keys) {
        if (typeof key !== "string") return "Invalid JSON key";
        const entry = Object.getOwnPropertyDescriptor(value, key);
        if (!entry?.enumerable || !("value" in entry) || key === "__proto__") {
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
function jsonSchema(strict: boolean) {
  return z.unknown().transform((input, ctx) => {
    const message = checkBudget(input, strict);
    if (message) {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    }
    return structuredClone(input);
  });
}

export const boundedJson = jsonSchema(false);
export const strictBoundedJson = jsonSchema(true);
