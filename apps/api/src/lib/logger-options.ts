import type { LogLevel } from "../config/env.js";
import type { FastifyRequest } from "fastify";

/**
 * Logger options (RELEASE-HARDENING-PLAN 41).
 *
 * Extracted so the Fastify composition root in `app.ts` stays declarative and
 * so the redaction set is unit-testable without booting the application.
 * Nothing here changes log level semantics beyond `LOG_LEVEL`.
 */

/** Fastify request-id header; the request id is a generated UUID. */
export const REQUEST_ID_HEADER = "x-request-id";

/** Value written in place of every redacted path. */
export const LOG_CENSOR = "[REDACTED]";

/** Paths censored before a log line is written (plan 41). */
export const REDACT_PATHS: readonly string[] = [
  "req.headers.authorization",
  "req.headers.cookie",
  "res.headers['set-cookie']",
];

function redactReportQuery(url: string | undefined): string | undefined {
  if (!url) return url;
  const queryStart = url.indexOf("?");
  if (queryStart < 0) return url;

  const pathname = url.slice(0, queryStart);
  return /^\/api\/v[12]\/reports(?:\/|$)/u.test(pathname) ? pathname : url;
}

function redactRequestUrl(url: string | undefined): string | undefined {
  if (!url) return url;
  const storageCapability = url.match(
    /^(\/api\/v1\/dev-storage\/(?:read|write))\/[^/?#]+/u,
  );
  if (storageCapability) {
    // Local storage URLs are bearer capabilities: omit the token and any
    // query string rather than allowing request logs to retain either.
    return `${storageCapability[1]}/${LOG_CENSOR}`;
  }
  return redactReportQuery(url);
}

function serializeRequest(request: FastifyRequest) {
  return {
    method: request.method,
    url: redactRequestUrl(request.url),
    host: request.headers.host,
    remoteAddress: request.ip,
  };
}

function hasDrizzleQueryError(error: unknown): boolean {
  const seen = new Set<object>();
  let current = error;

  for (let depth = 0; depth < 8; depth += 1) {
    if (typeof current !== "object" || current === null || seen.has(current)) {
      return false;
    }
    seen.add(current);
    if ("name" in current && current.name === "DrizzleQueryError") return true;
    current = "cause" in current ? current.cause : undefined;
  }
  return false;
}

function serializeError(error: Error) {
  if (hasDrizzleQueryError(error)) {
    // Drizzle includes SQL and bound parameters in its message and stack.
    // Keep the error category while excluding potentially private row values.
    const frames = error.stack
      ?.split("\n")
      .slice(1)
      .filter((line) => line.trimStart().startsWith("at "));
    return {
      type: error.name,
      message: "Database query failed",
      stack: [`Error: Database query failed`, ...(frames ?? [])].join("\n"),
    };
  }

  return {
    type: error.name,
    message: error.message,
    stack: error.stack ?? `${error.name}: ${error.message}`,
  };
}

export interface ApiLoggerOptions {
  level: LogLevel;
  redact: {
    paths: string[];
    censor: string;
  };
  serializers: {
    err: typeof serializeError;
    req: typeof serializeRequest;
  };
}

/** Build the pino options object passed to Fastify's `logger` key. */
export function buildLoggerOptions(level: LogLevel): ApiLoggerOptions {
  return {
    level,
    redact: {
      paths: [...REDACT_PATHS],
      censor: LOG_CENSOR,
    },
    serializers: {
      err: serializeError,
      req: serializeRequest,
    },
  };
}
