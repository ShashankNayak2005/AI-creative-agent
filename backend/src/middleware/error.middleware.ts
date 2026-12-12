import { AgentProtocolError, AgentRequestError, ApiError } from "@fal-ai/client";
import type { NextFunction, Request, Response } from "express";
import multer from "multer";

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;

  constructor(message: string, statusCode = 400, code = "BAD_REQUEST") {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

export class FalConfigError extends AppError {
  constructor(message: string) {
    super(message, 503, "FAL_NOT_CONFIGURED");
    this.name = "FalConfigError";
  }
}

export interface NormalizedErrorPayload {
  error: string;
  code: string;
  statusCode: number;
}

export function normalizeError(err: unknown): NormalizedErrorPayload {
  if (err instanceof AppError) {
    return {
      error: err.message,
      code: err.code,
      statusCode: err.statusCode,
    };
  }

  if (err instanceof multer.MulterError) {
    const message =
      err.code === "LIMIT_FILE_SIZE"
        ? "Uploaded file exceeds the 25 MB limit."
        : err.message;
    return {
      error: message,
      code: err.code || "UPLOAD_ERROR",
      statusCode: 400,
    };
  }

  if (err instanceof SyntaxError && "body" in err) {
    return {
      error: "Invalid JSON request body.",
      code: "INVALID_JSON",
      statusCode: 400,
    };
  }

  if (err instanceof DOMException && err.name === "TimeoutError") {
    return {
      error: "The request to the fal Agent SDK timed out. Please retry or reconnect.",
      code: "AGENT_TIMEOUT",
      statusCode: 504,
    };
  }

  if (err instanceof DOMException && err.name === "AbortError") {
    return {
      error: "The stream connection was interrupted.",
      code: "STREAM_ABORTED",
      statusCode: 499,
    };
  }

  if (err instanceof AgentRequestError) {
    return {
      error: err.message || "fal Agent SDK request failed.",
      code: "AGENT_REQUEST_ERROR",
      statusCode: err.status ?? 502,
    };
  }

  if (err instanceof AgentProtocolError) {
    return {
      error: err.message || "fal Agent SDK stream protocol error.",
      code: "AGENT_PROTOCOL_ERROR",
      statusCode: 502,
    };
  }

  if (err instanceof ApiError) {
    const body = err.body as
      | { detail?: unknown; error?: { message?: unknown } | unknown; message?: unknown }
      | undefined;
    const detail =
      typeof body?.detail === "string"
        ? body.detail
        : typeof body?.message === "string"
        ? body.message
        : body?.error &&
          typeof body.error === "object" &&
          "message" in body.error &&
          typeof (body.error as { message?: unknown }).message === "string"
        ? ((body.error as { message: string }).message)
        : "";
    return {
      error: detail || err.message || "fal API error.",
      code: "FAL_API_ERROR",
      statusCode: err.status ?? 502,
    };
  }

  if (err instanceof Error) {
    if (
      err.message.includes("schema cache") &&
      err.message.includes("public.")
    ) {
      return {
        error: `${err.message}. Run supabase/schema.sql in your Supabase SQL Editor to create the tables.`,
        code: "SUPABASE_SCHEMA_MISSING",
        statusCode: 503,
      };
    }
    if (err.message.includes("permission denied for table")) {
      return {
        error: `${err.message}. Run the GRANT statements at the bottom of supabase/schema.sql in your Supabase SQL Editor.`,
        code: "SUPABASE_PERMISSION_DENIED",
        statusCode: 503,
      };
    }
    return {
      error: err.message,
      code: "INTERNAL_ERROR",
      statusCode: 500,
    };
  }

  return {
    error: "An unexpected server error occurred.",
    code: "UNKNOWN_ERROR",
    statusCode: 500,
  };
}

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  const normalized = normalizeError(err);
  if (res.headersSent) {
    res.end();
    return;
  }
  res.status(normalized.statusCode).json({
    error: normalized.error,
    code: normalized.code,
  });
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
}) {
  const hits = new Map<string, { count: number; resetAt: number }>();

  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const record = hits.get(key);

    if (!record || now >= record.resetAt) {
      hits.set(key, { count: 1, resetAt: now + options.windowMs });
      next();
      return;
    }

    if (record.count >= options.maxRequests) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((record.resetAt - now) / 1000)
      );
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        error: `Rate limit exceeded. Try again in ${retryAfterSec}s.`,
        code: "RATE_LIMIT_EXCEEDED",
      });
      return;
    }

    record.count += 1;
    next();
  };
}
