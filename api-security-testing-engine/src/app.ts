import express from "express";
import { fileDirectory, type ApprovalDirectory } from "./services/tcp-approval.js";
import { scope } from "./isolation/contract.js";
import { executionRoutes } from "./routes/execution.routes.js";
import { createExecutionService } from "./services/execution.service.js";

export function createApp(token?: string, service = createExecutionService(scope),
  v2?: { token: string; directory: ApprovalDirectory }) {
  const app = express();
  app.disable("x-powered-by");

  app.get("/api/health", (_req, res) => {
    res.status(200).json({
      status: "success",
      message: "API Security Testing Engine is running",
    });
  });

  // Chỉ đọc body sau khi xác thực ở router.
  app.use("/api/executions", executionRoutes(service, token));
  // Separate token and operator-bound identity, sharing the v1 execution slot.
  const enabled = v2 && v2.token !== token && v2.directory.subjectId;
  app.use("/api/v2/executions", executionRoutes(service, enabled ? v2.token : undefined, v2?.directory));
  return app;
}

const { ENGINE_V2_EXECUTION_TOKEN: token, ENGINE_APPROVAL_FILE: path, ENGINE_V2_SUBJECT: subject } = process.env;
const app = createApp(process.env.ENGINE_LOCAL_EXECUTION_TOKEN, undefined,
  token && path && subject ? { token, directory: fileDirectory(subject, path) } : undefined);
export default app;
