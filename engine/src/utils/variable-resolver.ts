import type { PostmanVariable } from "../types/collection.types.js";

export const MAX_RESOLVED_BYTES = 8 * 1024;

export function buildVariableMap(
  collectionVariables: PostmanVariable[] = [],
  environmentVariables: PostmanVariable[] = [],
): Map<string, string> {
  const variables = new Map<string, string>();

  // Cùng nguồn: giá trị bật cuối cùng thắng. Environment ghi đè Collection.
  for (const source of [collectionVariables, environmentVariables]) {
    for (const { key, value, enabled, disabled } of source) {
      if (enabled === false || disabled || value == null || !key.trim()) continue;
      if (
        typeof value === "string" || typeof value === "boolean" ||
        (typeof value === "number" && Number.isFinite(value))
      ) {
        variables.set(key, String(value));
      } else {
        // Không ép object thành URL, cũng không dùng nhầm giá trị cấp thấp hơn.
        variables.delete(key);
      }
    }
  }

  return variables;
}

export function resolveVariables(
  value: string,
  variables: Map<string, string>,
  unsupported?: ReadonlySet<string>,
): string {
  // Chỉ thay một lượt. Biến lồng, biến động và tham chiếu vòng phải bị
  // preflight từ chối nếu không thể xác định giá trị tĩnh.
  if (Buffer.byteLength(value) > MAX_RESOLVED_BYTES) return value;
  let budget = MAX_RESOLVED_BYTES;
  return value.replace(/\{\{([^{}]+)\}\}/g, (match, key: string) => {
    const name = key.trim();
    if (!name || name.startsWith("$") || unsupported?.has(name)) return match;
    const replacement = variables.get(name);
    if (replacement === undefined || replacement.length > budget) return match;
    const bytes = Buffer.byteLength(replacement);
    if (bytes > budget) return match;
    budget -= bytes;
    return replacement;
  });
}

export function hasUnresolvedVariables(value: string): boolean {
  // Cả dấu ngoặc không khép kín hoặc placeholder rỗng đều không an toàn.
  return /[{}]/.test(value);
}
