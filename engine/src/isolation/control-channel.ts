import { createHmac } from "node:crypto";
import type { Readable, Writable } from "node:stream";
import { z } from "zod";
import { MAX_INPUT_BYTES } from "../validators/input-limits.js";
import { canonicalJson, runtimeBindingSchema } from "./runtime-policy.js";

// Chỉ hai cấu trúc khởi động. Sau đó dùng nguyên codec runtime v1.
export const helloSchema = z.strictObject({
  kind: z.literal("HELLO"), version: z.literal(1),
  pid: z.int().gt(1), started: z.string().regex(/^[0-9]{1,20}$/),
  challenge: runtimeBindingSchema.shape.challenge,
});
export const bootstrapSchema = runtimeBindingSchema.extend({ kind: z.literal("BOOTSTRAP") });
export const bootstrapMs = 10_000;
export const exchangeMs = 8_000;

export function sessionKey(seed: Buffer, bootstrap: z.infer<typeof bootstrapSchema>) {
  if (seed.length !== 32) throw new Error("CONTROL_SEED");
  return createHmac("sha256", seed).update("vnpt/control/poc/v1/KEY\n")
    .update(canonicalJson(bootstrap)).digest();
}

export function textFrame(bytes: Buffer) {
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
}

export function metadata<T>(schema: z.ZodType<T>, bytes: Buffer): T {
  if (bytes.length > 1024) throw new Error("CONTROL_METADATA");
  const raw = textFrame(bytes);
  const data = schema.parse(JSON.parse(raw));
  if (canonicalJson(data) !== raw) throw new Error("CONTROL_METADATA");
  return data;
}

// Mỗi frame gồm uint32 BE + payload. Không ghép toàn bộ stdin hoặc
// giữ hàng đợi các frame đã đọc. Bộ đệm đầu vào thuộc riêng kênh này.
function checkLength(size: number) {
  if (!size || size > MAX_INPUT_BYTES) throw new Error("CONTROL_SIZE");
}

export function pack(payload: string | Buffer) {
  const size = Buffer.byteLength(payload);
  checkLength(size);
  const bytes = Buffer.alloc(4 + size);
  bytes.writeUInt32BE(size);
  if (typeof payload === "string") bytes.write(payload, 4);
  else payload.copy(bytes, 4);
  return bytes;
}

export async function* frames(input: Readable) {
  const header = Buffer.alloc(4);
  let payload: Buffer | undefined;
  let offset = 0;
  try {
    for await (const chunk of input) {
      if (!Buffer.isBuffer(chunk)) throw new Error("CONTROL_BINARY");
      try {
        let pos = 0;
        while (pos < chunk.length) {
          const dest = payload ?? header;
          const count = Math.min(chunk.length - pos, dest.length - offset);
          chunk.copy(dest, offset, pos, pos + count);
          pos += count;
          offset += count;
          if (offset !== dest.length) continue;
          offset = 0;
          if (!payload) {
            const size = header.readUInt32BE();
            checkLength(size);
            payload = Buffer.alloc(size);
          } else {
            const frame = payload;
            payload = undefined;
            yield frame;
          }
        }
      } finally {
        chunk.fill(0);
      }
    }
    if (payload || offset) throw new Error("CONTROL_TRUNCATED");
  } finally {
    payload?.fill(0);
  }
}

export type FrameReader = ReturnType<typeof frames>;

export async function receive(reader: FrameReader) {
  const next = await reader.next();
  if (next.done) throw new Error("CONTROL_EOF");
  return next.value;
}

// Chờ callback ghi xong cả khi write trả false. Hai đầu lần lượt
// gửi và nhận, không xếp thêm lượt ghi trong khi chờ.
export function writeBytes(output: Writable, bytes: Buffer): Promise<void> {
  return new Promise((resolve, reject) => {
    output.write(bytes, error => error ? reject(new Error("CONTROL_WRITE")) : resolve());
  });
}

export async function bounded<T>(ms: number, pending: Promise<T>): Promise<T> {
  const deadline = performance.now() + ms;
  let timer: NodeJS.Timeout | undefined;
  try {
    const result = await Promise.race([pending, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("CONTROL_TIMEOUT")), ms);
    })]);
    if (performance.now() >= deadline) throw new Error("CONTROL_TIMEOUT");
    return result;
  } finally {
    clearTimeout(timer);
  }
}
