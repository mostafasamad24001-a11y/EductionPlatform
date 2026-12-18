import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { buildApp } from "./app.js";
import type { AppConfig } from "./config/env.js";
import { MissingTokenError, NotFoundError } from "./lib/errors/app-errors.js";

/**
 * Error-disclosure regression lock (RELEASE-HARDENING-PLAN 21).
 *
 * The handler in app.ts is already the target behaviour; these cases freeze it
 * so a future edit cannot silently start leaking stack traces, internal
 * messages, or SQL over the wire.
 */

const config: AppConfig = {
  mode: "test",
  authMode: "supabase",
  port: 0,
  host: "127.0.0.1",
  corsOrigin: "http://localhost:5173",
  logLevel: "error",
};

const PROBE = "/api/v1/__error-responses-probe";
const LEAK_SENTINEL = "LEAK_INTERNAL_DETAIL_SENTINEL";

let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp(config);

  app.get(`${PROBE}/internal`, async () => {
    throw new Error(
      `query failed: SELECT * FROM users WHERE password = '${LEAK_SENTINEL}'`,
    );
  });

  app.get(`${PROBE}/validation`, async () => {
    z.object({ name: z.string() }).parse({ age: 1 });
  });

  app.get(`${PROBE}/app-error`, async () => {
    throw new NotFoundError("Widget not found", "WIDGET_NOT_FOUND");
  });

  app.get(`${PROBE}/missing-token`, async () => {
    throw new MissingTokenError();
  });
});

afterAll(async () => {
  if (app) await app.close();
});

describe("error responses", () => {
  it.each(["http://localhost:5173", "capacitor://localhost", "https://localhost"])(
    "allows only configured web/native origin %s with credentials",
    async (origin) => {
      const response = await app.inject({
        method: "GET",
        url: `${PROBE}/app-error`,
        headers: { origin },
      });

      expect(response.headers["access-control-allow-origin"]).toBe(origin);
      expect(response.headers["access-control-allow-credentials"]).toBe("true");
    },
  );

  it("does not grant CORS to an unknown origin", async () => {
    const response = await app.inject({
      method: "GET",
      url: `${PROBE}/app-error`,
      headers: { origin: "https://untrusted.example" },
    });

    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("does not grant CORS to a suffix-lookalike origin", async () => {
    const response = await app.inject({
      method: "GET",
      url: `${PROBE}/app-error`,
      headers: { origin: "http://localhost:5173.attacker.example" },
    });

    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("defaults API error responses to private no-store caching", async () => {
    const response = await app.inject({
      method: "GET",
      url: `${PROBE}/missing-token`,
    });

    expect(response.statusCode).toBe(401);
    expect(response.headers["cache-control"]).toContain("private");
    expect(response.headers["cache-control"]).toContain("no-store");
  });

  it("answers native authorization preflight only for the exact app origin", async () => {
    const allowed = await app.inject({
      method: "OPTIONS",
      url: `${PROBE}/app-error`,
      headers: {
        origin: "capacitor://localhost",
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type",
      },
    });
    expect(allowed.headers["access-control-allow-origin"]).toBe(
      "capacitor://localhost",
    );
    expect(allowed.headers["access-control-allow-credentials"]).toBe("true");

    const rejected = await app.inject({
      method: "OPTIONS",
      url: `${PROBE}/app-error`,
      headers: {
        origin: "https://untrusted.example",
        "access-control-request-method": "POST",
        "access-control-request-headers": "authorization,content-type",
      },
    });
    expect(rejected.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("returns a generic 500 for an unknown error with no stack, message, or SQL", async () => {
    const response = await app.inject({
      method: "GET",
      url: `${PROBE}/internal`,
    });

    expect(response.statusCode).toBe(500);
    const body = response.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(body.error.message).toBe("Internal server error");
    expect(body.error.requestId).toBeDefined();
    expect(typeof body.error.requestId).toBe("string");
    expect(response.payload).not.toContain(LEAK_SENTINEL);
    expect(response.payload).not.toContain("SELECT");
    expect(response.payload).not.toContain("password");
    expect(response.payload).not.toContain("stack");
    expect(response.payload).not.toContain("at Object");
  });

  it("returns 400 with structured details for a validation error", async () => {
    const response = await app.inject({
      method: "GET",
      url: `${PROBE}/validation`,
    });

    expect(response.statusCode).toBe(400);
    const body = response.json<{
      success: boolean;
      error: { code: string; message: string; details: unknown[]; requestId?: string };
    }>();

    expect(body.success).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.message).toBe("Request validation failed");
    expect(body.error.details).toEqual([
      { path: "name", message: expect.any(String) },
    ]);
    expect(body.error.requestId).toBeDefined();
    expect(typeof body.error.requestId).toBe("string");
    expect(response.payload).not.toContain("stack");
  });

  it("passes an AppError through with its own status, code, and message", async () => {
    const response = await app.inject({
      method: "GET",
      url: `${PROBE}/app-error`,
    });

    expect(response.statusCode).toBe(404);
    const body = response.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("WIDGET_NOT_FOUND");
    expect(body.error.message).toBe("Widget not found");
    expect(body.error.requestId).toBeDefined();
    expect(typeof body.error.requestId).toBe("string");
  });

  it("returns 401 AUTH_MISSING_TOKEN when the identity is absent", async () => {
    const response = await app.inject({
      method: "GET",
      url: `${PROBE}/missing-token`,
    });

    expect(response.statusCode).toBe(401);
    const body = response.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_MISSING_TOKEN");
    expect(body.error.message).toBe("Authentication required");
    expect(body.error.requestId).toBeDefined();
    expect(typeof body.error.requestId).toBe("string");
  });
});
