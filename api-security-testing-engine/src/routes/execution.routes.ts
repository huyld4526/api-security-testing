import { timingSafeEqual } from "node:crypto";
import express, { type ErrorRequestHandler, type RequestHandler } from "express";
import { executionController, sendExecutionError } from "../controllers/execution.controller.js";
import type { ApprovalDirectory } from "../services/tcp-approval.js";
import type { ExecutionService } from "../services/execution.service.js";
import { MAX_INPUT_BYTES } from "../validators/input-limits.js";

function localAccess(token?: string): RequestHandler {
  const expected = token && /^[a-f0-9]{64}$/.test(token) ? Buffer.from("Bearer " + token) : null;
  return (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.socket.remoteAddress !== "127.0.0.1" ||
        req.headers.forwarded !== undefined || req.headers["x-forwarded-for"] !== undefined) {
      return sendExecutionError(res, "LOCAL_ONLY");
    }
    if (!expected) return sendExecutionError(res, "API_DISABLED");
    const credentials = req.headersDistinct.authorization;
    const actual = Buffer.from(credentials?.length === 1 ? credentials[0] : "");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      res.set("WWW-Authenticate", "Bearer");
      return sendExecutionError(res, "UNAUTHORIZED");
    }
    if (req.method !== "POST") {
      res.set("Allow", "POST");
      return sendExecutionError(res, "METHOD_NOT_ALLOWED");
    }
    if (req.originalUrl.includes("?")) return sendExecutionError(res, "INVALID_REQUEST");
    if (!req.is("application/json")) return sendExecutionError(res, "UNSUPPORTED_MEDIA_TYPE");
    next();
  };
}

// body-parser có thể đính kèm body hoặc thông báo chi tiết vào lỗi.
const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
  if (res.headersSent) return res.destroy();
  switch (error?.type) {
    case "entity.too.large": return sendExecutionError(res, "PAYLOAD_TOO_LARGE");
    case "encoding.unsupported": case "charset.unsupported":
      return sendExecutionError(res, "UNSUPPORTED_MEDIA_TYPE");
    case "entity.parse.failed": case "request.size.invalid": case "request.aborted":
      return sendExecutionError(res, "INVALID_JSON");
    default: return sendExecutionError(res, "INTERNAL_ERROR");
  }
};

export function executionRoutes(service: ExecutionService, token?: string, directory?: ApprovalDirectory) {
  const router = express.Router();
  router.use(localAccess(token));
  router.post("/", express.json({ limit: MAX_INPUT_BYTES, inflate: false, strict: true }),
    executionController(service, directory));
  router.use((_req, res) => sendExecutionError(res, "INVALID_REQUEST"));
  router.use(handleError);
  return router;
}
