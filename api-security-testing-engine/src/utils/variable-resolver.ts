import type { PostmanVariable } from "../types/collection.types.js";

export function buildVariableMap(
  collectionVariables: PostmanVariable[] = [],
  environmentVariables: PostmanVariable[] = [],
): Map<string, string> {
  const variables = new Map<string, string>();

  // Collection variables
  for (const variable of collectionVariables) {
    if (
      variable.enabled !== false &&
      variable.value !== undefined &&
      variable.value !== null
    ) {
      variables.set(variable.key, String(variable.value));
    }
  }

  // Environment variables có độ ưu tiên cao hơn
  for (const variable of environmentVariables) {
    if (
      variable.enabled !== false &&
      variable.value !== undefined &&
      variable.value !== null
    ) {
      variables.set(variable.key, String(variable.value));
    }
  }

  return variables;
}

export function resolveVariables(
  value: string,
  variables: Map<string, string>,
): string {
  return value.replace(/\{\{([^{}]+)\}\}/g, (match, key: string) => {
    return variables.get(key.trim()) ?? match;
  });
}

export function hasUnresolvedVariables(value: string): boolean {
  return /\{\{[^{}]+\}\}/.test(value);
}
