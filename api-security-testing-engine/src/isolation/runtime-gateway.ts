import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { lstatSync, readFileSync, renameSync } from "node:fs";
import { createServer } from "node:net";
import { checkSandbox, edgeSocket, manifest, runtimeTicket } from "./contract.js";
import { bootstrapMs, bounded, pack, writeBytes } from "./control-channel.js";
import { runtimeHelloV2 } from "./runtime-contract.js";
import { canonicalJson } from "./runtime-policy.js";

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
  if (!/^[1-9][0-9]*$/.test(pid) ||
      readFileSync("/proc/" + pid + "/cmdline", "utf8") !== "node\0dist/isolation/gateway.js\0runtime-mock\0" ||
      readFileSync(manifest, "utf8") !== "[]" ||
      lstatSync(edgeSocket, { throwIfNoEntry: false })) {
    throw new Error("RUNTIME_OWNER");
  }
}

async function run() {
  claimRuntime();
  process.umask(0o077);
  const stat = readFileSync("/proc/self/stat", "utf8");
  const hello = runtimeHelloV2.parse({
    kind: "HELLO", version: 2, pid: process.pid,
    started: stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19],
    challenge: randomBytes(32).toString("hex"),
  });

  // GĐ 10.7.4.2 chỉ kiểm chứng quyền sở hữu socket. Không có parser HTTP,
  // kết nối upstream, READY hoặc đường quay về Gateway tĩnh.
  const server = createServer(socket => {
    socket.on("error", () => socket.destroy());
    socket.destroy();
  });
  let stop!: () => void;
  const stopped = new Promise<void>(resolve => { stop = resolve; });
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
  process.stdin.once("end", stop);
  process.stdin.once("close", stop);
  process.stdin.on("error", stop);
  process.stdout.on("error", stop);
  process.stdout.once("close", stop);
  server.on("error", stop);
  // Chưa nhận BOOTSTRAP. Bất kỳ byte nào trên stdin cũng kết thúc phiên.
  process.stdin.once("data", stop);
  try {
    await bounded(bootstrapMs, (async () => {
      server.listen(edgeSocket);
      await once(server, "listening");
      await writeBytes(process.stdout, pack(canonicalJson(hello)));
      await stopped;
    })());
    process.exitCode = 42;
  } finally {
    if (server.listening) server.close();
    process.stdin.destroy();
    process.stdout.destroy();
    process.off("SIGTERM", stop);
    process.off("SIGINT", stop);
  }
}

try {
  await run();
} catch (error) {
  // Không xuất frame, lỗi thô, PID hay challenge ra log.
  process.exitCode = error instanceof Error && error.message === "CONTROL_TIMEOUT" ? 41 : 43;
}
