// Dùng đúng entrypoint đã build. IPC chỉ để nhận cổng động và đóng listener.
import { once } from "node:events";
import { server } from "../../dist/server.js";

process.once("disconnect", () => server.close());
if (!server.listening) await once(server, "listening");
const address = server.address();
if (!address || address.address !== "127.0.0.1" || process.env.ENGINE_LOCAL_EXECUTION_TOKEN) {
  throw new Error("UNSAFE_ENGINE_STARTUP");
}
process.send(address.port);
