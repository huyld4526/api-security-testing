import type {
  PostmanCollection,
  PostmanEnvironment,
  PostmanItem,
  CollectionRequestResult,
  CollectionValidationResult,
} from "./collection.types.js";

import type { TestingScope } from "../../shared/scope.types.js";

import {
  buildVariableMap,
  MAX_RESOLVED_BYTES,
  resolveVariables,
  hasUnresolvedVariables,
} from "./variable-resolver.js";

import { validateScope } from "../../security/scope.validator.js";
import { validateInput } from "./input.validator.js";
import { isStaticHttpUrl, matchesRawUrl } from "./postman-url.validator.js";

export function validateCollection(
  collection: PostmanCollection,
  environment: PostmanEnvironment,
  scope: TestingScope,
): CollectionValidationResult {
  // TypeScript không kiểm tra JSON đọc từ file. Chỉ duyệt bản đã xác thực.
  const input = validateInput({ collection, environment, scope });
  if (!input.valid) {
    return {
      allowed: false,
      collectionName: "",
      totalRequests: 0,
      allowedRequests: 0,
      blockedRequests: 0,
      results: [],
      inputErrors: input.errors,
    };
  }
  const data = input.data;
  const variables = buildVariableMap(
    data.collection.variable,
    data.environment.values,
  );

  const results: CollectionRequestResult[] = [];

  // Chưa mô phỏng biến cục bộ. Không dùng nhầm biến cùng tên ở nguồn khác.
  function walkItems(items: PostmanItem[], inherited = new Set<string>()): void {
    for (const item of items) {
      const local = new Set(inherited);
      for (const variable of item.variable ?? []) {
        if (!variable.disabled && variable.enabled !== false) local.add(variable.key);
      }
      if (item.item) {
        walkItems(item.item, local);
      }

      // Nếu không có Request thì bỏ qua
      if (!item.request) {
        continue;
      }

      const request = item.request;

      const url = request.url;
      if (typeof url !== "string") {
        for (const variable of url.variable ?? []) {
          if (!variable.disabled && variable.enabled !== false) local.add(variable.key);
        }
      }
      const resolve = (text: string) => resolveVariables(text, variables, local);
      const resolvedUrl = resolve(typeof url === "string" ? url : url.raw);
      const method = resolve(request.method);
      const unresolved =
        hasUnresolvedVariables(resolvedUrl) || hasUnresolvedVariables(method);
      if (
        unresolved ||
        Buffer.byteLength(resolvedUrl) > MAX_RESOLVED_BYTES ||
        !isStaticHttpUrl(resolvedUrl) ||
        (typeof url !== "string" && !matchesRawUrl(url, resolve))
      ) {
        results.push({
          name: item.name,
          url: resolvedUrl,
          method,
          allowed: false,
          reason: unresolved ? "Unresolved variables" : "Invalid or ambiguous URL",
        });

        continue;
      }

      // Gọi Scope Validator
      const validation = validateScope(resolvedUrl, method, data.scope);

      results.push({
        name: item.name,
        ...validation,
      });
    }
  }

  // Bắt đầu duyệt Collection
  walkItems(data.collection.item);

  // Tổng hợp kết quả
  const allowedRequests = results.filter((result) => result.allowed).length;

  const blockedRequests = results.filter((result) => !result.allowed).length;

  return {
    allowed: results.length > 0 && blockedRequests === 0,

    collectionName: data.collection.info.name,

    totalRequests: results.length,

    allowedRequests,

    blockedRequests,

    results,
  };
}
