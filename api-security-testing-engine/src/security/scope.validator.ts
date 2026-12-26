import type {
  TestingScope,
  ScopeValidationResult,
} from "../shared/scope.types.js";

export function validateScope(
  requestUrl: string,
  method: string,
  scope: TestingScope,
): ScopeValidationResult {
  const normalizedMethod = method.toUpperCase();

  const result = {
    url: requestUrl,
    method: normalizedMethod,
  };

  let parsedUrl: URL;

  // 1. Kiểm tra URL
  try {
    parsedUrl = new URL(requestUrl);
  } catch {
    return {
      ...result,
      allowed: false,
      reason: "Invalid URL",
    };
  }

  // 2. Kiểm tra Protocol
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    return {
      ...result,
      allowed: false,
      reason: "Protocol is not allowed",
    };
  }

  // 3. Không cho phép credentials trong URL
  if (parsedUrl.username || parsedUrl.password) {
    return {
      ...result,
      allowed: false,
      reason: "URL credentials are not allowed",
    };
  }

  // 4. Kiểm tra Origin
  if (!scope.allowedOrigins.includes(parsedUrl.origin)) {
    return {
      ...result,
      allowed: false,
      reason: "Origin is outside testing scope",
    };
  }

  // 5. Kiểm tra HTTP Method
  if (!scope.allowedMethods.includes(normalizedMethod)) {
    return {
      ...result,
      allowed: false,
      reason: "HTTP method is not allowed",
    };
  }

  // 6. Từ chối đường dẫn mã hóa để tránh
  // cách diễn giải khác nhau giữa các hệ thống
  if (parsedUrl.pathname.includes("%")) {
    return {
      ...result,
      allowed: false,
      reason: "Encoded path is not allowed",
    };
  }

  // 7. Kiểm tra Path
  const isAllowedPath = scope.allowedPaths.some(
    (path) =>
      parsedUrl.pathname === path || parsedUrl.pathname.startsWith(path + "/"),
  );

  if (!isAllowedPath) {
    return {
      ...result,
      allowed: false,
      reason: "API path is outside testing scope",
    };
  }

  // 8. Cho phép kiểm thử
  return {
    ...result,
    allowed: true,
    reason: "Request is within testing scope",
  };
}
