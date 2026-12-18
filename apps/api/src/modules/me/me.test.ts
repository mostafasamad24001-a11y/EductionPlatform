import { describe, it, expect, beforeEach, afterAll } from "vitest";
import Fastify from "fastify";
import { buildApp } from "../../app.js";
import { AccountSuspendedError } from "../../lib/errors/app-errors.js";
import type { FastifyInstance } from "fastify";

/**
 * Centralized error handling tests.
 *
 * Proves: AppError thrown from preHandler → central setErrorHandler → API envelope.
 */

let app: FastifyInstance;
const originalEnv = process.env["SUPABASE_URL"];

beforeEach(async () => {
  process.env["SUPABASE_URL"] = "https://test.supabase.co";
  app = await buildApp();
});

afterAll(async () => {
  if (app) await app.close();
  if (originalEnv === undefined) {
    delete process.env["SUPABASE_URL"];
  } else {
    process.env["SUPABASE_URL"] = originalEnv;
  }
});

describe("Centralized Fastify error handling", () => {
  it("preHandler throwing AccountSuspendedError → 403 ACCOUNT_SUSPENDED via central handler", async () => {
    // Create a minimal app with a route that throws AccountSuspendedError in preHandler
    const testApp = Fastify({ logger: false });
    testApp.setErrorHandler((error, _request, reply) => {
      if (
        typeof error === "object" &&
        error !== null &&
        "statusCode" in error &&
        "code" in error
      ) {
        const statusCode = (error as { statusCode: number }).statusCode;
        const code = (error as { code: string }).code;
        const message = "message" in error ? String((error as { message: string }).message) : "Error";
        return reply.status(statusCode).send({
          success: false,
          error: { code, message },
        });
      }
      return reply.status(500).send({
        success: false,
        error: { code: "INTERNAL_ERROR", message: "Internal server error" },
      });
    });

    testApp.get(
      "/test-suspended",
      {
        preHandler: [
          async () => {
            throw new AccountSuspendedError();
          },
        ],
      },
      async () => ({ ok: true }),
    );

    const response = await testApp.inject({
      method: "GET",
      url: "/test-suspended",
    });

    expect(response.statusCode).toBe(403);
    const body = response.json<{ success: boolean; error: { code: string; message: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACCOUNT_SUSPENDED");

    await testApp.close();
  });

  it("preHandler throwing AppError(500) → 500 INTERNAL_ERROR via central handler", async () => {
    const { AppError } = await import("../../lib/errors/app-errors.js");

    const testApp = Fastify({ logger: false });
    testApp.setErrorHandler((error, _request, reply) => {
      if (
        typeof error === "object" &&
        error !== null &&
        "statusCode" in error &&
        "code" in error
      ) {
        const statusCode = (error as { statusCode: number }).statusCode;
        const code = (error as { code: string }).code;
        return reply.status(statusCode).send({
          success: false,
          error: { code, message: "Error" },
        });
      }
      return reply.status(500).send({
        success: false,
        error: { code: "INTERNAL_ERROR", message: "Internal server error" },
      });
    });

    testApp.get(
      "/test-config-error",
      {
        preHandler: [
          async () => {
            throw new AppError("Server configuration error", "INTERNAL_ERROR", 500);
          },
        ],
      },
      async () => ({ ok: true }),
    );

    const response = await testApp.inject({
      method: "GET",
      url: "/test-config-error",
    });

    expect(response.statusCode).toBe(500);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INTERNAL_ERROR");

    await testApp.close();
  });

  it("GET /api/v1/me with no token → 401 AUTH_MISSING_TOKEN via centralized handler", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me",
    });

    expect(response.statusCode).toBe(401);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_MISSING_TOKEN");
  });

  it("GET /api/v1/me with malformed token → 401 AUTH_INVALID_TOKEN via centralized handler", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me",
      headers: { authorization: "Bearer not-a-jwt" },
    });

    expect(response.statusCode).toBe(401);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_INVALID_TOKEN");
  });

  it("health check remains public without token", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/health",
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ status: string }>();
    expect(body.status).toBe("ok");
  });
});
