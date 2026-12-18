import { describe, it, expect, afterEach } from "vitest";
import Fastify from "fastify";
import {
  buildLoggerOptions,
  LOG_CENSOR,
  REDACT_PATHS,
  REQUEST_ID_HEADER,
} from "./logger-options.js";

/**
 * Logger option + redaction contracts (RELEASE-HARDENING-PLAN 41).
 *
 * Fastify owns the pino instance, so the redaction proof builds a logger
 * through Fastify with a memory stream. Identity-style serializers keep the
 * header objects intact so the assertions exercise pino's redaction, not
 * Fastify's default header-dropping serializers.
 */

const AUTH_TOKEN = "DO_NOT_LEAK_AUTH_TOKEN_SENTINEL";
const COOKIE_SECRET = "DO_NOT_LEAK_COOKIE_SECRET_SENTINEL";
const SET_COOKIE_SECRET = "DO_NOT_LEAK_SET_COOKIE_SECRET_SENTINEL";
const QUERY_VALUE = "DO_NOT_LEAK_QUERY_VALUE_SENTINEL";
const STORAGE_CAPABILITY = "DO_NOT_LEAK_STORAGE_CAPABILITY_SENTINEL";

let instances: Array<{ close: () => Promise<void> }> = [];

afterEach(async () => {
  await Promise.all(instances.map((instance) => instance.close()));
  instances = [];
});

function createLoggingApp(includeRequestHeaders = false) {
  const chunks: string[] = [];
  const loggerOptions = buildLoggerOptions("info");
  const app = Fastify({
    logger: {
      ...loggerOptions,
      stream: {
        write: (chunk: string) => {
          chunks.push(chunk);
        },
      },
      serializers: {
        req: (req) => {
          const serialized = loggerOptions.serializers.req(req);
          return includeRequestHeaders ? { ...serialized, headers: req.headers } : serialized;
        },
        err: loggerOptions.serializers.err,
        res: (res) => ({
          statusCode: res.statusCode,
          headers: (
            res as unknown as {
              headers?: Record<string, string | undefined>;
            }
          ).headers,
        }),
      },
    },
  });

  instances.push(app);
  return { app, output: () => chunks.join("") };
}

describe("logger options", () => {
  it("builds the level, redaction paths, censor, and request-id header", () => {
    expect(REQUEST_ID_HEADER).toBe("x-request-id");
    expect(REDACT_PATHS).toEqual([
      "req.headers.authorization",
      "req.headers.cookie",
      "res.headers['set-cookie']",
    ]);
    expect(LOG_CENSOR).toBe("[REDACTED]");
    expect(buildLoggerOptions("info")).toMatchObject({
      level: "info",
      redact: {
        paths: [
          "req.headers.authorization",
          "req.headers.cookie",
          "res.headers['set-cookie']",
        ],
        censor: "[REDACTED]",
      },
    });
    expect(buildLoggerOptions("warn").level).toBe("warn");
  });

  it("keeps report query filters and identifiers out of request logs", () => {
    const { app, output } = createLoggingApp();
    app.log.info(
      {
        req: {
          method: "GET",
          url: "/api/v2/reports/grades?search=PRIVATE_STUDENT_NAME&subjectOfferingId=PRIVATE_OFFERING_ID",
          headers: { host: "localhost" },
        },
      },
      "request",
    );

    const logged = output();
    expect(logged).toContain("/api/v2/reports/grades");
    expect(logged).not.toContain("PRIVATE_STUDENT_NAME");
    expect(logged).not.toContain("PRIVATE_OFFERING_ID");
  });

  it("redacts local signed storage capabilities from request logs", () => {
    const { app, output } = createLoggingApp();
    app.log.info(
      {
        req: {
          method: "POST",
          url: `/api/v1/dev-storage/write/${STORAGE_CAPABILITY}?token=${STORAGE_CAPABILITY}`,
          headers: { host: "localhost" },
        },
      },
      "storage upload",
    );

    const logged = output();
    expect(logged).toContain("/api/v1/dev-storage/write/[REDACTED]");
    expect(logged).not.toContain(STORAGE_CAPABILITY);
  });

  it("writes no Authorization token substring to the log", () => {
    const { app, output } = createLoggingApp(true);

    app.log.info(
      {
        req: {
          method: "GET",
          url: "/api/v1/me",
          headers: { authorization: `Bearer ${AUTH_TOKEN}` },
        },
      },
      "request",
    );

    const logged = output();
    expect(logged).not.toContain(AUTH_TOKEN);
    expect(logged).not.toContain("DO_NOT_LEAK");
    expect(logged).toContain(LOG_CENSOR);
  });

  it("writes no cookie or set-cookie substring to the log", () => {
    const { app, output } = createLoggingApp(true);

    app.log.info(
      {
        req: {
          method: "GET",
          url: "/api/v1/me",
          headers: { cookie: `session=${COOKIE_SECRET}` },
        },
        res: {
          statusCode: 200,
          headers: { "set-cookie": `session=${SET_COOKIE_SECRET}` },
        },
      },
      "response",
    );

    const logged = output();
    expect(logged).not.toContain(COOKIE_SECRET);
    expect(logged).not.toContain(SET_COOKIE_SECRET);
    expect(logged).not.toContain("DO_NOT_LEAK");
    expect(logged).toContain(LOG_CENSOR);
  });

  it("omits Drizzle SQL and bound values from error logs", () => {
    const { app, output } = createLoggingApp();
    const databaseError = new Error(
      `Failed query: insert into students values ($1): ${QUERY_VALUE}`,
    ) as Error & { name: string; params: string[] };
    databaseError.name = "DrizzleQueryError";
    databaseError.params = [QUERY_VALUE];

    app.log.error({ err: databaseError }, "request failed");

    const logged = output();
    expect(logged).toContain("Database query failed");
    expect(logged).not.toContain(QUERY_VALUE);
    expect(logged).not.toContain("insert into students");
  });
});
