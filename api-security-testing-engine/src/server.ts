import "dotenv/config";
import app from "./api/app.js";

const PORT = Number(process.env.PORT || 3001);

// app đã đọc cấu hình. Không chuyển khóa cục bộ cho tiến trình con Docker CLI.
delete process.env.ENGINE_LOCAL_EXECUTION_TOKEN;
delete process.env.ENGINE_V2_EXECUTION_TOKEN;
delete process.env.ENGINE_APPROVAL_FILE;
delete process.env.ENGINE_V2_SUBJECT;
export const server = app.listen(PORT, "127.0.0.1", () => {
  console.log("Engine listening on loopback");
});
server.headersTimeout = 10_000;
server.requestTimeout = 30_000;
