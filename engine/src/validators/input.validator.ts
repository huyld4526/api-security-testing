import { z } from "zod";

import type { PostmanItem } from "../types/collection.types.js";
import { hasUnresolvedVariables, MAX_RESOLVED_BYTES } from "../utils/variable-resolver.js";
import { boundedJson, MAX_FOLDER_DEPTH } from "./input-limits.js";
import { matchesRawUrl } from "./postman-url.validator.js";

const nonBlank = z.string().refine(value => value.trim().length > 0, "Required");

// Giữ các trường mở rộng của Postman ở mọi cấp, không thay đổi giá trị.
const postmanVariableSchema = z.looseObject({
  key: nonBlank,
  value: z.unknown(),
  enabled: z.boolean().optional(),
  disabled: z.boolean().optional(),
});

const environmentObject = z.looseObject({
  name: z.string().optional(),
  values: z.array(postmanVariableSchema),
});

// Chỉ kiểm tra dữ liệu lưu trữ. Không nạp package, file hoặc thực thi script.
const eventSchema = z.looseObject({
  listen: nonBlank,
  disabled: z.boolean().optional(),
  script: z.looseObject({
    type: z.string().optional(),
    exec: z.union([z.string(), z.array(z.string())]),
  }),
});

const authSchema = z.looseObject({ type: nonBlank }).nullable();
const parameterSchema = z.looseObject({
  key: z.string(),
  value: z.string().nullable().optional(),
  disabled: z.boolean().optional(),
});

const bodySchema = z.looseObject({
  mode: z.enum(["raw", "urlencoded", "formdata", "file", "graphql"]).optional(),
  raw: z.string().optional(),
  urlencoded: z.array(parameterSchema).optional(),
  formdata: z.array(parameterSchema).optional(),
  file: z.looseObject({}).optional(),
  graphql: z.looseObject({}).optional(),
  disabled: z.boolean().optional(),
}).nullable();

const urlText = nonBlank
  .refine(value => Buffer.byteLength(value) <= MAX_RESOLVED_BYTES, "URL size limit exceeded")
  .refine(
    value => hasUnresolvedVariables(value) || URL.canParse(value),
    "Invalid literal URL",
  );

const structuredUrl = z.looseObject({
  raw: urlText,
  protocol: z.string().regex(/^(?:https?|\{\{[^{}]+\}\})$/i).optional(),
  host: z.union([nonBlank, z.array(nonBlank).min(1)]).optional(),
  port: z.string().regex(/^(?:\d+|\{\{[^{}]+\}\})$/).optional(),
  path: z.union([z.string(), z.array(z.string())]).optional(),
  query: z.array(parameterSchema).optional(),
  hash: z.string().optional(),
  variable: z.array(postmanVariableSchema).optional(),
  auth: z.never().optional(),
}).refine(url => matchesRawUrl(url), "URL components do not match raw");

const requestSchema = z.looseObject({
  method: nonBlank.max(128).regex(/^(?:[A-Za-z]+|\{\{[^{}]+\}\})$/),
  url: z.union([urlText, structuredUrl]),
  auth: authSchema.optional(),
  header: z.union([
    z.string(),
    z.array(z.looseObject({
      key: nonBlank,
      value: z.string(),
      disabled: z.boolean().optional(),
    })),
  ]).optional(),
  body: bodySchema.optional(),
});

const sharedFields = {
  auth: authSchema.optional(),
  event: z.array(eventSchema).optional(),
  variable: z.array(postmanVariableSchema).optional(),
};

const itemSchema: z.ZodType<PostmanItem> = z.lazy(() =>
  z.looseObject({
    ...sharedFields,
    name: nonBlank,
    request: requestSchema.optional(),
    item: z.array(itemSchema).optional(),
  }).refine(
    data => (data.request !== undefined) !== (data.item !== undefined),
    "Item must contain either a request or a folder",
  ),
);

function foldersWithinLimit(items: PostmanItem[], depth = 0): boolean {
  return items.every(({ item }) =>
    !item || (depth < MAX_FOLDER_DEPTH && foldersWithinLimit(item, depth + 1)),
  );
}

const collectionObject = z.looseObject({
  ...sharedFields,
  info: z.looseObject({ name: nonBlank }),
  item: z.array(itemSchema).min(1),
}).refine(data => foldersWithinLimit(data.item), "Folder depth limit exceeded");

// Kiểm tra ngân sách đúng một lần cho mỗi điểm vào công khai.
export const collectionSchema = boundedJson.pipe(collectionObject);
export const environmentSchema = boundedJson.pipe(environmentObject);

export const scopeSchema = z.object({
  allowedOrigins: z
    .array(
      z
        .string()
        .url()
        .refine(
          (value) => {
            try {
              const url = new URL(value);

              return (
                ["http:", "https:"].includes(url.protocol) &&
                value === url.origin
              );
            } catch {
              return false;
            }
          },
          {
            message: "Invalid HTTP origin",
          },
        ),
    )
    .min(1),

  allowedMethods: z
    .array(z.enum(["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"]))
    .min(1),

  allowedPaths: z.array(z.string().startsWith("/")).min(1),
});

// Kiểm tra trọn bộ dữ liệu đầu vào trước khi duyệt collection.
const inputSchema = boundedJson.pipe(z.object({
  collection: collectionObject,
  environment: environmentObject,
  scope: scopeSchema,
}));

// Kết quả hợp lệ không cấp quyền thực thi script.
export function validateInput(input: unknown) {
  const result = inputSchema.safeParse(input);

  if (!result.success) {
    return {
      valid: false as const,

      errors: result.error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    };
  }

  return {
    valid: true as const,
    data: result.data,
  };
}
