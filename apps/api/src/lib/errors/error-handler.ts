import type { FastifyError, FastifyRequest, FastifyReply } from "fastify";
import { ZodError } from "zod";
import { AppError } from "./app-errors.js";
import { REQUEST_ID_HEADER } from "../logger-options.js";

/**
 * Centralized error handler for the Fastify application.
 *
 * Translates internal error types into a stable, safe HTTP error envelope.
 * Ensures:
 * - AppError instances pass through with their code/status/message
 * - Zod validation errors → 400 VALIDATION_ERROR with structured details
 * - Fastify errors with statusCode ≥ 400 → passed through safely
 * - Unknown errors → 500 INTERNAL_ERROR (logged, never leaked)
 * - Request ID is included in the error envelope when available
 * - No stack traces, SQL, or internal details are exposed to clients
 */
export function createErrorHandler(): (
  error: FastifyError,
  request: FastifyRequest,
  reply: FastifyReply,
) => Promise<void> {
  return async (error, request, reply) => {
    // Fastify generates request.id if not provided via the requestIdHeader.
    // The header is the client-provided value; request.id is the generated one.
    const requestId = (request.headers[REQUEST_ID_HEADER] as string | undefined) ?? request.id;

    // AppError instances carry their own statusCode and code
    if (error instanceof AppError) {
      const retryAfterSeconds =
        typeof error.retryAfterSeconds === "number" &&
        Number.isFinite(error.retryAfterSeconds)
          ? Math.max(1, Math.ceil(error.retryAfterSeconds))
          : undefined;
      if (retryAfterSeconds !== undefined) {
        // Header and body are fed from the same number so they never disagree
        // (429 contract: Retry-After header + error.retryAfter in the envelope).
        reply.header("retry-after", String(retryAfterSeconds));
      }
      const envelope = {
        success: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined && { details: error.details }),
          ...(retryAfterSeconds !== undefined && { retryAfter: retryAfterSeconds }),
          ...(requestId && { requestId }),
        },
      };
      return reply.status(error.statusCode).send(envelope);
    }

    // Zod validation errors — return 400 with structured details
    if (error instanceof ZodError) {
      const envelope = {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          details: error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
          })),
          ...(requestId && { requestId }),
        },
      };
      return reply.status(400).send(envelope);
    }

    // Fastify AJV schema validation errors — return 400 VALIDATION_ERROR with details
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      (error as { code: string }).code === "FST_ERR_VALIDATION"
    ) {
      const validationErrors = (error as { validation?: Array<{ instancePath?: string; message?: string }> })
        .validation;
      const envelope = {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Request validation failed",
          details: (validationErrors ?? []).map((item) => ({
            path: item.instancePath ?? "",
            message: item.message ?? "Invalid value",
          })),
          ...(requestId && { requestId }),
        },
      };
      return reply.status(400).send(envelope);
    }

    // Preserve framework-generated client errors, but never expose arbitrary
    // 5xx messages. Application 5xx errors with intentionally safe messages
    // are handled above through AppError.
    if (
      typeof error === "object" &&
      error !== null &&
      "statusCode" in error &&
      "code" in error &&
      typeof (error as { statusCode: number }).statusCode === "number" &&
      (error as { statusCode: number }).statusCode >= 400 &&
      (error as { statusCode: number }).statusCode < 500
    ) {
      const statusCode = (error as { statusCode: number }).statusCode;
      const code = (error as { code: string }).code;
      const message =
        "message" in error ? String((error as { message: string }).message) : "Request error";
      const envelope = {
        success: false,
        error: { code, message, ...(requestId && { requestId }) },
      };
      return reply.status(statusCode).send(envelope);
    }

    // Unknown errors — log and return 500
    request.log.error(error);
    const envelope = {
      success: false,
      error: {
        code: "INTERNAL_ERROR",
        message: "Internal server error",
        ...(requestId && { requestId }),
      },
    };
    return reply.status(500).send(envelope);
  };
}