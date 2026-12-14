import type { ScopeValidationResult } from "./scope.types.js";

export interface PostmanVariable {
  key: string;
  value: unknown;
  enabled?: boolean;
}

export interface PostmanEnvironment {
  name?: string;
  values: PostmanVariable[];
}

export interface PostmanRequest {
  method: string;

  url:
    | string
    | {
        raw: string;
      };
}

export interface PostmanItem {
  name: string;
  request?: PostmanRequest;
  item?: PostmanItem[];
}

export interface PostmanCollection {
  info: {
    name: string;
  };

  item: PostmanItem[];
  variable?: PostmanVariable[];
}

export interface CollectionRequestResult extends ScopeValidationResult {
  name: string;
}

export interface CollectionValidationResult {
  allowed: boolean;
  collectionName: string;
  totalRequests: number;
  allowedRequests: number;
  blockedRequests: number;
  results: CollectionRequestResult[];
}
