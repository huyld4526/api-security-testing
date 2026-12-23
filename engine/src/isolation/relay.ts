import assert from "node:assert/strict";
import { once } from "node:events";
import net from "node:net";
import { checkSandbox, edgeSocket } from "./contract.js";

// Newman và pm.sendRequest dùng HTTP loopback. Relay chỉ có một đích socket
// cố định, không đọc hoặc chọn đích từ URL, Host hay body của request.
export async function withRelay<T>(execute: (url: string) => Promise<T>): Promise<T> {
  checkSandbox();
  const sockets = new Set<net.Socket>();
  const relay = net.createServer(client => {
    const gateway = net.createConnection(edgeSocket);
    for (const socket of [client, gateway]) {
      sockets.add(socket);
      socket.on("error", () => socket.destroy());
      socket.on("close", () => {
        sockets.delete(socket);
        client.destroy();
        gateway.destroy();
      });
    }
    client.pipe(gateway).pipe(client);
  });

  relay.listen(0, "127.0.0.1");
  await once(relay, "listening");
  try {
    const address = relay.address();
    assert(address && typeof address !== "string");
    const url = "http://127.0.0.1:" + address.port;
    return await execute(url);
  } finally {
    const closed = once(relay, "close");
    relay.close();
    for (const socket of sockets) socket.destroy();
    await closed;
  }
}
