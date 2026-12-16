import express from "express";
import { scope } from "./isolation/contract.js";
import { executionRoutes } from "./routes/execution.routes.js";
import { createExecutionService } from "./services/execution.service.js";

export function createApp(token?: string, service = createExecutionService(scope)) {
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
  return app;
}

const app = createApp(process.env.ENGINE_LOCAL_EXECUTION_TOKEN);
export default app;
