import type { TestingScope } from "../shared/scope.types.js";

export const defaultScope: TestingScope = {
  allowedOrigins: ["http://127.0.0.1:30080"],

  allowedMethods: ["GET", "POST", "PUT", "PATCH", "DELETE"],

  allowedPaths: [
    "/identity/api",
    "/community/api",
    "/workshop/api",
    "/mailhog/api",
    "/.well-known/jwks.json",
  ],
};
