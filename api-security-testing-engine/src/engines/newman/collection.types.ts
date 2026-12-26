import type { ScopeValidationResult } from "../../shared/scope.types.js";

// Các trường mở rộng được giữ dưới dạng dữ liệu, không phải mã thực thi.
interface PostmanObject {
  [key: string]: unknown;
}

export interface PostmanVariable extends PostmanObject {
  key: string;
  value: unknown;
  enabled?: boolean;
  disabled?: boolean;
}

export interface PostmanEnvironment extends PostmanObject {
  name?: string;
  values: PostmanVariable[];
}

export interface PostmanEvent extends PostmanObject {
  listen: string;
  script: PostmanObject & { exec: string | string[] };
}

export interface PostmanUrl extends PostmanObject {
  raw: string;
  protocol?: string;
  host?: string | string[];
  port?: string;
  path?: string | string[];
  query?: (PostmanObject & {
    key: string;
    value?: string | null;
    disabled?: boolean;
  })[];
  hash?: string;
  variable?: PostmanVariable[];
}

export interface PostmanRequest extends PostmanObject {
  method: string;
  url: string | PostmanUrl;
  header?: string | PostmanObject[];
  body?: PostmanObject | null;
  auth?: PostmanObject | null;
}

export interface PostmanItem extends PostmanObject {
  name: string;
  request?: PostmanRequest;
  item?: PostmanItem[];
  event?: PostmanEvent[];
  variable?: PostmanVariable[];
}

export interface PostmanCollection extends PostmanObject {
  info: PostmanObject & {
    name: string;
  };

  item: PostmanItem[];
  event?: PostmanEvent[];
  variable?: PostmanVariable[];
}

export interface CollectionRequestResult extends ScopeValidationResult {
  name: string;
}

export interface CollectionValidationResult {
  allowed: boolean;
  inputErrors?: { field: string; message: string }[];
  collectionName: string;
  totalRequests: number;
  allowedRequests: number;
  blockedRequests: number;
  results: CollectionRequestResult[];
}
