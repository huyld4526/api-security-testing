import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { checkSandbox } from "./contract.js";
import {
  bootstrapMs, bootstrapSchema, bounded, exchangeMs, frames, helloSchema, metadata,
  pack, receive, sessionKey, textFrame, writeBytes,
} from "./control-channel.js";
import { canonicalJson, decodeRuntimeDecision, decodeRuntimeFrame, encodeRuntimeFrame } from "./runtime-policy.js";

// Tiến trình tạm của docker exec. Không nạp plan của Gateway,
// không đăng ký socket và không có nhánh cấp quyền.
async function probe() {
  checkSandbox();
  if (process.stdin.isTTY || process.stdout.isTTY || process.stderr.isTTY) throw new Error();
  const reader = frames(process.stdin);
  const challenge = randomBytes(32).toString("hex");
  const stat = readFileSync("/proc/self/stat", "utf8");
  const hello = helloSchema.parse({
    kind: "HELLO", version: 1, pid: process.pid, challenge,
    started: stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19],
  });
  let key: Buffer | undefined;
  let deadline = performance.now() + bootstrapMs;
  function remaining() {
    const ms = deadline - performance.now();
    if (ms <= 0) throw new Error("CONTROL_TIMEOUT");
    return ms;
  }
  const read = () => bounded(remaining(), receive(reader));
  const send = (data: string) => bounded(remaining(), writeBytes(process.stdout, pack(data)));
  try {
    await send(canonicalJson(hello));
    const bootstrap = metadata(bootstrapSchema, await read());
    if (bootstrap.challenge !== challenge) throw new Error();
    const seed = await read();
    try {
      key = sessionKey(seed, bootstrap);
    } finally {
      seed.fill(0);
    }
    const registration = decodeRuntimeFrame(key, { ...bootstrap, kind: "REGISTER" }, textFrame(await read()));
    if (registration?.kind !== "REGISTER" || registration.routes.length !== 3) throw new Error();
    remaining();
    for (const route of registration.routes) {
      deadline = performance.now() + exchangeMs;
      const nonce = randomBytes(32).toString("hex");
      const verify = encodeRuntimeFrame(key, { ...bootstrap, kind: "VERIFY", nonce, route });
      if (!verify) throw new Error();
      await send(verify);
      const result = decodeRuntimeDecision(key, { ...bootstrap, kind: "DECISION" },
        textFrame(await read()), { nonce, index: route.index, requestKey: route.requestKey });
      if (result !== "DENY") throw new Error();
      remaining();
    }
    // Bắt buộc EOF sạch. Từ chối cả frame thừa sau lượt cuối.
    if (!(await bounded(remaining(), reader.next())).done) throw new Error();
  } finally {
    key?.fill(0);
    process.stdin.destroy();
    process.stdout.destroy();
  }
}

process.stdin.on("error", () => process.stdin.destroy());
process.stdout.on("error", () => process.stdin.destroy());
try {
  await probe();
} catch (error) {
  // Mã thoát cố định. Không in stack, stdin hoặc lỗi Zod.
  process.exitCode = error instanceof Error && error.message === "CONTROL_TIMEOUT" ? 41 : 42;
}
