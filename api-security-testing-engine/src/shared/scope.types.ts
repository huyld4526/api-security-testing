export interface TestingScope {
  allowedOrigins: string[];
  allowedMethods: string[];
  allowedPaths: string[];
}

export interface ScopeValidationResult {
  allowed: boolean;
  url: string;
  method: string;
  reason: string;
}
