import { z } from "zod";

import type { PostmanItem } from "../types/collection.types.js";

// 1. Schema kiểm tra biến Postman
const postmanVariableSchema = z.object({
  key: z.string().min(1),
  value: z.unknown(),
  enabled: z.boolean().optional(),
});

// 2. Schema kiểm tra Environment
export const environmentSchema = z.object({
  name: z.string().optional(),
  values: z.array(postmanVariableSchema),
});

// 3. Schema kiểm tra HTTP Request
const requestSchema = z.object({
  method: z.string().min(1),

  url: z.union([
    z.string().min(1),

    z.object({
      raw: z.string().min(1),
    }),
  ]),
});

// 4. Schema kiểm tra Request và Folder
const itemSchema: z.ZodType<PostmanItem> = z.lazy(() =>
  z
    .object({
      name: z.string().min(1),

      request: requestSchema.optional(),

      item: z.array(itemSchema).optional(),
    })
    .refine(
      (data) => (data.request !== undefined) !== (data.item !== undefined),
      {
        message: "Item must contain either a request or a folder",
      },
    ),
);

// 5. Schema kiểm tra Postman Collection
export const collectionSchema = z.object({
  info: z.object({
    name: z.string().min(1),
  }),

  item: z.array(itemSchema).min(1),

  variable: z.array(postmanVariableSchema).optional(),
});

// 6. Schema kiểm tra Testing Scope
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

// 7. Schema tổng hợp dữ liệu đầu vào
const inputSchema = z.object({
  collection: collectionSchema,
  environment: environmentSchema,
  scope: scopeSchema,
});

// 8. Hàm kiểm tra toàn bộ Input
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
