import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { lstatSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { checkSandbox, edgeSocket, manifest, runtimeTicket } from "./contract.js";
import { bootstrapMs, bounded, frames, metadata, pack, receive, textFrame, writeBytes } from "./control-channel.js";
import { createRuntimeCodecV2, runtimeBootstrapV2, runtimeHelloV2, type RuntimeCodecV2 } from "./runtime-contract.js";
import { canonicalJson } from "./runtime-policy.js";
import { createRuntimeIngress } from "./runtime-request.js";
import { createControlledIngress } from "./runtime-forwarding.js";

function claimRuntime() {
  checkSandbox();
  if (process.argv.length !== 2 || process.stdin.isTTY || process.stdout.isTTY || process.stderr.isTTY) {
    throw new Error("RUNTIME_IO");
  }
  // Một lần duy nhất ngay cả khi hai docker exec bắt đầu đồng thời.
  // Không cấp lại vé sau EOF, timeout, lỗi bind hoặc tiến trình bị kill.
  const claimed = runtimeTicket + ".claimed";
  renameSync(runtimeTicket, claimed);
  const pid = readFileSync(claimed, "utf8");
  if (!/^[1-9][0-9]*$/.test(pid)) throw new Error("RUNTIME_OWNER");
  const cmd = readFileSync("/proc/" + pid + "/cmdline", "utf8");
  const lab = cmd === "node\0dist/isolation/gateway.js\0runtime-lab\0";
  const tcp = cmd === "node\0dist/isolation/gateway.js\0runtime-tcp\0";
  if ((!tcp && !lab && cmd !== "node\0dist/isolation/gateway.js\0runtime-mock\0") ||
      readFileSync(manifest, "utf8") !== "[]" ||
      lstatSync(edgeSocket, { throwIfNoEntry: false })) {
    throw new Error("RUNTIME_OWNER");
  }
  return tcp ? "tcp" : lab ? "lab" : "mock";
}

async function run() {
  const profile = claimRuntime();
  process.umask(0o077);
  const stat = readFileSync("/proc/self/stat", "utf8");
  const hello = runtimeHelloV2.parse({
    kind: "HELLO", version: 2, pid: process.pid,
    started: stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19],
    challenge: randomBytes(32).toString("hex"),
  });

  let ingress: ReturnType<typeof createRuntimeIngress> | undefined;
  const server = createServer({ allowHalfOpen: true }, socket => {
    if (ingress && !stopped) return ingress.accept(socket);
    socket.on("error", () => socket.destroy());
    socket.destroy();
  });
  const reader = frames(process.stdin);
  let codec: RuntimeCodecV2 | null = null;
  let deadline = performance.now() + bootstrapMs;
  let validFrom = 0;
  let expiresAt = Infinity;
  let lastUtc = Date.now();
  let stopped = false;
  function stop() {
    stopped = true;
    process.stdin.destroy();
    process.stdout.destroy();
  }
  function budget() {
    if (stopped) throw new Error("CONTROL_CLOSED");
    const utc = Date.now();
    const ms = Math.min(deadline - performance.now(), expiresAt - utc);
    if (!Number.isSafeInteger(utc) || utc < lastUtc || utc < validFrom || !(ms > 0)) {
      throw new Error("CONTROL_TIMEOUT");
    }
    lastUtc = utc;
    return ms;
  }
  const read = () => bounded(budget(), receive(reader));
  async function send(frame: string | null) {
    if (!frame) throw new Error("CONTROL_ENCODE");
    await bounded(budget(), writeBytes(process.stdout, pack(frame)));
    budget();
  }

  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  process.stdin.on("error", stop);
  process.stdout.on("error", stop);
  process.stdout.once("close", stop);
  server.on("error", stop);
  try {
    server.listen(edgeSocket);
    await bounded(budget(), once(server, "listening"));
    await send(canonicalJson(hello));
    const bootstrap = metadata(runtimeBootstrapV2, await read());
    if (bootstrap.challenge !== hello.challenge) throw new Error("CONTROL_CHALLENGE");
    const seed = await read();
    try {
      codec = createRuntimeCodecV2("GATEWAY", hello, bootstrap, seed, profile);
    } finally {
      seed.fill(0);
    }
    if (!codec) throw new Error("CONTROL_BINDING");
    const plan = codec.decode(textFrame(await read()));
    if (plan?.kind !== "REGISTER") throw new Error("CONTROL_REGISTER");
    validFrom = Date.parse(plan.validFrom);
    expiresAt = Date.parse(plan.expiresAt);
    // Tính cả thời gian chờ ACTIVATE, không đặt lại hạn khi nhận frame.
    const registeredAt = performance.now();
    deadline = Math.min(deadline, registeredAt + plan.limits.executionTimeoutMs);
    await send(codec.encode({ kind: "REGISTERED" }));
    const activation = codec.decode(textFrame(await read()));
    if (activation?.kind !== "ACTIVATE") throw new Error("CONTROL_ACTIVATE");
    deadline = Math.min(deadline, registeredAt + activation.remainingExecutionMs);
    await send(codec.encode({ kind: "READY" }));
    if (activation.mode !== undefined) {
      // Hết giai đoạn bootstrap. Không đặt lại mốc REGISTER hoặc hạn Scope.
      deadline = registeredAt + activation.remainingExecutionMs;
      const controlled = createControlledIngress(plan, codec, budget, send, stop);
      ingress = controlled;
      await controlled.run(reader);
      return;
    }
    ingress = createRuntimeIngress(plan, budget, status => {
      // Dấu kiểm tra cục bộ, không có khóa, tuyến hay dữ liệu Runner.
      // Chỉ Backend mới có thể xác nhận số request thực nhận.
      try {
        writeFileSync("/tmp/runtime-check", status, { mode: 0o600 });
      } catch {
        stop();
      }
    });

    // Chỉ kết thúc sạch sau ABORT đúng phiên và EOF không có dữ liệu thừa.
    if (codec.decode(textFrame(await read()))?.kind !== "ABORT") throw new Error("CONTROL_STOP");
    ingress.close();
    if (ingress.attempted || !(await bounded(budget(), reader.next())).done) throw new Error("CONTROL_STOP");
    budget();
  } catch (error) {
    process.exitCode = error instanceof Error && error.message === "CONTROL_TIMEOUT" ? 41 : 42;
  } finally {
    ingress?.close();
    codec?.close();
    if (server.listening) server.close();
    stop();
    process.off("SIGTERM", stop);
    process.off("SIGINT", stop);
    await reader.return(undefined);
  }
}

try {
  await run();
} catch {
  // Không xuất frame, lỗi thô, PID hay challenge ra log.
  process.exitCode = 43;
}
