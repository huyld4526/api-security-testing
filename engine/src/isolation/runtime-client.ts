import { createConnection } from "node:net";
import { SESSION_HEADER } from "../gateways/scope.gateway.js";
import { checkSandbox, edgeSocket, origin } from "./contract.js";
import { limits, readMessage } from "./plan.js";
import { registrationFields } from "./runtime-policy.js";

// Fixture tổng hợp, chỉ nhận một route qua stdin. FIN xác nhận hết dữ
// liệu gửi đi, chiều đọc vẫn mở cho đúng một phản hồi rỗng từ Gateway.
try {
  checkSandbox();
  const route = registrationFields.shape.routes.element.parse(await readMessage());
  const socket = createConnection(edgeSocket);
  const timer = setTimeout(() => socket.destroy(), limits.request + 1000);
  let response = "";
  let failed = false;
  socket.once("connect", () => {
    socket.end("GET " + route.path + " HTTP/1.1\r\nHost: " + new URL(origin).host +
      "\r\n" + SESSION_HEADER + ": " + route.requestKey + "\r\nConnection: close\r\n\r\n");
  });
  socket.on("data", chunk => {
    if (response.length + chunk.length > 128) {
      failed = true;
      socket.destroy();
    } else response += chunk.toString("latin1");
  });
  socket.on("error", () => { failed = true; });
  socket.once("close", () => {
    clearTimeout(timer);
    const status = /^HTTP\/1\.1 ([2-5][0-9]{2}) Mock\r\nContent-Length: 0\r\nConnection: close\r\n\r\n$/.exec(response);
    if (failed || !socket.readableEnded || !status) process.exitCode = 1;
    else process.stdout.write(status[1]);
  });
} catch {
  process.exitCode = 1;
}
