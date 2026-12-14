import type {
  PostmanCollection,
  PostmanEnvironment,
  PostmanItem,
  CollectionRequestResult,
  CollectionValidationResult,
} from "../types/collection.types.js";

import type { TestingScope } from "../types/scope.types.js";

import {
  buildVariableMap,
  resolveVariables,
  hasUnresolvedVariables,
} from "../utils/variable-resolver.js";

import { validateScope } from "./scope.validator.js";

export function validateCollection(
  collection: PostmanCollection,
  environment: PostmanEnvironment,
  scope: TestingScope,
): CollectionValidationResult {
  const variables = buildVariableMap(
    collection.variable ?? [],
    environment.values ?? [],
  );

  const results: CollectionRequestResult[] = [];

  // Duyệt Request và Folder
  function walkItems(items: PostmanItem[]): void {
    for (const item of items) {
      // Nếu là Folder
      if (item.item) {
        walkItems(item.item);
      }

      // Nếu không có Request thì bỏ qua
      if (!item.request) {
        continue;
      }

      const request = item.request;

      // Lấy URL
      const rawUrl =
        typeof request.url === "string"
          ? request.url
          : (request.url?.raw ?? "");

      // Thay thế biến
      const resolvedUrl = resolveVariables(rawUrl, variables);

      const method = resolveVariables(request.method, variables);

      // Kiểm tra biến chưa được giải quyết
      if (
        hasUnresolvedVariables(resolvedUrl) ||
        hasUnresolvedVariables(method)
      ) {
        results.push({
          name: item.name,
          url: resolvedUrl,
          method,
          allowed: false,
          reason: "Unresolved variables",
        });

        continue;
      }

      // Gọi Scope Validator
      const validation = validateScope(resolvedUrl, method, scope);

      results.push({
        name: item.name,
        ...validation,
      });
    }
  }

  // Bắt đầu duyệt Collection
  walkItems(collection.item);

  // Tổng hợp kết quả
  const allowedRequests = results.filter((result) => result.allowed).length;

  const blockedRequests = results.filter((result) => !result.allowed).length;

  return {
    allowed: results.length > 0 && blockedRequests === 0,

    collectionName: collection.info.name,

    totalRequests: results.length,

    allowedRequests,

    blockedRequests,

    results,
  };
}
