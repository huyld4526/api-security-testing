import { createZapApp } from "./app.js";

const app = createZapApp({
  containerId: process.env.ZAP_LAB_CONTAINER_ID ?? "",
  url: process.env.ZAP_LAB_URL ?? "http://target-api:8080",
});
const server = app.listen(3102, "127.0.0.1", () => console.log("ZAP API listening on loopback port 3102"));
server.headersTimeout = 10_000;
server.requestTimeout = 15_000;
server.on("error", () => {
  console.error("ZAP API could not listen on loopback port 3102");
  process.exitCode = 1;
});
