import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { apiErrorResponseSchema } from "@education-template/shared";
import { buildApp } from "../../app.js";
import type { AppConfig } from "../../config/env.js";
import { AppError } from "./app-errors.js";
import {
  NotFoundError,
  ConflictError,
  BadRequestError,
  UnauthorizedError,
  ForbiddenError,
  RequestValidationError,
} from "./app-errors.js";
import { mapPgError } from "./map-pg-error.js";

/**
 * Focused error architecture regression tests.
 *
 * These lock in the canonical error behavior across all error types.
 */

const config: AppConfig = {
  mode: "test",
  authMode: "supabase",
  port: 0,
  host: "127.0.0.1",
  corsOrigin: "http://localhost:5173",
  logLevel: "error",
};

const PROBE = "/api/v1/__error-arch-probe";
let app: FastifyInstance;

beforeAll(async () => {
  app = await buildApp(config);

  // Unknown error
  app.get(`${PROBE}/unknown`, async () => {
    throw new Error("unexpected failure");
  });

  // Zod validation error
  app.get(`${PROBE}/validation`, async () => {
    z.object({ email: z.string().email() }).parse({ email: "not-an-email" });
  });
  app.get(`${PROBE}/validation/details`, async () => {
    throw new RequestValidationError([
      { path: "startDate", message: "Date range is invalid" },
    ]);
  });
  app.get(`${PROBE}/wrapped-5xx`, async () => {
    throw Object.assign(
      new Error("query failed: SELECT * FROM private_records"),
      { statusCode: 503, code: "FST_ERR_TEST_FAILURE" },
    );
  });

  // AppError subclasses
  app.get(`${PROBE}/not-found`, async () => {
    throw new NotFoundError("Resource not found", "RESOURCE_NOT_FOUND");
  });
  app.get(`${PROBE}/conflict`, async () => {
    throw new ConflictError("Already exists", "ALREADY_EXISTS");
  });
  app.get(`${PROBE}/bad-request`, async () => {
    throw new BadRequestError("Invalid input", "INVALID_INPUT");
  });
  app.get(`${PROBE}/unauthorized`, async () => {
    throw new UnauthorizedError("Auth failed", "AUTH_FAILED");
  });
  app.get(`${PROBE}/forbidden`, async () => {
    throw new ForbiddenError("Access denied", "ACCESS_DENIED");
  });

  // Simulated DB constraint error (unique violation)
  app.get(`${PROBE}/db-unique`, async () => {
    const error = new Error("unique violation") as Error & { code: string; constraint_name?: string };
    error.code = "23505";
    error.constraint_name = "some_unique_constraint";
    throw error;
  });

  // Simulated DB foreign key violation
  app.get(`${PROBE}/db-fk`, async () => {
    const error = new Error("foreign key violation") as Error & { code: string };
    error.code = "23503";
    throw error;
  });

  // Simulated DB check violation
  app.get(`${PROBE}/db-check`, async () => {
    const error = new Error("check violation") as Error & { code: string };
    error.code = "23514";
    throw error;
  });

  // AppError with statusCode 500 (infrastructure error)
  app.get(`${PROBE}/infra-error`, async () => {
    throw new AppError("Database unavailable", "DB_UNAVAILABLE", 503);
  });
});

afterAll(async () => {
  if (app) await app.close();
});

describe("Error architecture: validation error", () => {
  it("returns 400 with VALIDATION_ERROR code and structured details", async () => {
    const response = await app.inject({ method: "GET", url: `${PROBE}/validation` });
    expect(response.statusCode).toBe(400);
    const body = response.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.message).toBe("Request validation failed");
    expect(Array.isArray(body.error.details)).toBe(true);
    expect(body.error.details[0]).toHaveProperty("path");
    expect(body.error.details[0]).toHaveProperty("message");
    expect(typeof body.error.requestId).toBe("string");
    expect(body.error.requestId.length).toBeGreaterThan(0);
  });

  it("routes custom validation details through the canonical error envelope", async () => {
    const response = await app.inject({
      method: "GET",
      url: `${PROBE}/validation/details`,
    });
    expect(response.statusCode).toBe(400);
    expect(apiErrorResponseSchema.safeParse(response.json()).success).toBe(true);
    expect(response.json().error).toMatchObject({
      code: "VALIDATION_ERROR",
      message: "Request validation failed",
      details: [{ path: "startDate", message: "Date range is invalid" }],
    });
    expect(response.json().error.requestId).toBeDefined();
  });
});

describe("Error architecture: AppError subclasses", () => {
  it("NotFoundError → 404 with custom code", async () => {
    const response = await app.inject({ method: "GET", url: `${PROBE}/not-found` });
    expect(response.statusCode).toBe(404);
    const body = response.json();
    expect(body.error.code).toBe("RESOURCE_NOT_FOUND");
    expect(body.error.message).toBe("Resource not found");
    expect(body.error.requestId).toBeDefined();
  });

  it("ConflictError → 409 with custom code", async () => {
    const response = await app.inject({ method: "GET", url: `${PROBE}/conflict` });
    expect(response.statusCode).toBe(409);
    const body = response.json();
    expect(body.error.code).toBe("ALREADY_EXISTS");
    expect(body.error.requestId).toBeDefined();
  });

  it("BadRequestError → 400 with custom code", async () => {
    const response = await app.inject({ method: "GET", url: `${PROBE}/bad-request` });
    expect(response.statusCode).toBe(400);
    const body = response.json();
    expect(body.error.code).toBe("INVALID_INPUT");
    expect(body.error.requestId).toBeDefined();
  });

  it("UnauthorizedError → 401 with custom code", async () => {
    const response = await app.inject({ method: "GET", url: `${PROBE}/unauthorized` });
    expect(response.statusCode).toBe(401);
    const body = response.json();
    expect(body.error.code).toBe("AUTH_FAILED");
    expect(body.error.requestId).toBeDefined();
  });

  it("ForbiddenError → 403 with custom code", async () => {
    const response = await app.inject({ method: "GET", url: `${PROBE}/forbidden` });
    expect(response.statusCode).toBe(403);
    const body = response.json();
    expect(body.error.code).toBe("ACCESS_DENIED");
    expect(body.error.requestId).toBeDefined();
  });
});

describe("Error architecture: database errors mapped via mapPgError in services", () => {
  it("unique violation (23505) → generic CONFLICT AppError", () => {
    const error = { code: "23505", constraint_name: "some_unique_constraint" } as const;
    expect(() => mapPgError(error)).toThrow();
    try {
      mapPgError(error);
    } catch (e) {
      expect(e).toBeInstanceOf(ConflictError);
      expect((e as ConflictError).code).toBe("CONFLICT");
      expect((e as ConflictError).statusCode).toBe(409);
    }
  });

  it("foreign key violation (23503) → generic CONFLICT AppError", () => {
    const error = { code: "23503" } as const;
    try {
      mapPgError(error);
    } catch (e) {
      expect(e).toBeInstanceOf(ConflictError);
      expect((e as ConflictError).code).toBe("CONFLICT");
      expect((e as ConflictError).statusCode).toBe(409);
    }
  });

  it("check violation (23514) → BAD_REQUEST AppError", () => {
    const error = { code: "23514" } as const;
    try {
      mapPgError(error);
    } catch (e) {
      expect(e).toBeInstanceOf(BadRequestError);
      expect((e as BadRequestError).code).toBe("CHECK_VIOLATION");
      expect((e as BadRequestError).statusCode).toBe(400);
    }
  });

  it("known constraint (scheduled_sessions_offering_date_time_unique) → domain-specific error", () => {
    const error = { code: "23505", constraint_name: "scheduled_sessions_offering_date_time_unique" } as const;
    try {
      mapPgError(error);
    } catch (e) {
      expect(e).toBeInstanceOf(ConflictError);
      expect((e as ConflictError).code).toBe("SCHEDULED_SESSION_DUPLICATE");
      expect((e as ConflictError).statusCode).toBe(409);
    }
  });
});

describe("Error architecture: mapped DB errors through global handler", () => {
  // These test that when a service throws a mapped AppError, it passes through correctly
  it("mapped CONFLICT → 409 with correct code", async () => {
    const response = await app.inject({ method: "GET", url: `${PROBE}/conflict` });
    expect(response.statusCode).toBe(409);
    const body = response.json();
    expect(body.error.code).toBe("ALREADY_EXISTS");
    expect(body.error.requestId).toBeDefined();
  });

  it("mapped BAD_REQUEST → 400 with correct code", async () => {
    const response = await app.inject({ method: "GET", url: `${PROBE}/bad-request` });
    expect(response.statusCode).toBe(400);
    const body = response.json();
    expect(body.error.code).toBe("INVALID_INPUT");
    expect(body.error.requestId).toBeDefined();
  });
});

describe("Error architecture: unknown errors → safe 500", () => {
  it("returns 500 INTERNAL_ERROR with no stack/SQL leak", async () => {
    const response = await app.inject({ method: "GET", url: `${PROBE}/unknown` });
    expect(response.statusCode).toBe(500);
    const body = response.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INTERNAL_ERROR");
    expect(body.error.message).toBe("Internal server error");
    expect(body.error.requestId).toBeDefined();
    // No internal details leaked
    expect(response.payload).not.toContain("unexpected failure");
    expect(response.payload).not.toContain("stack");
    expect(response.payload).not.toContain("at ");
  });

  it("redacts arbitrary messages on wrapped framework 5xx errors", async () => {
    const response = await app.inject({
      method: "GET",
      url: `${PROBE}/wrapped-5xx`,
    });
    expect(response.statusCode).toBe(500);
    expect(response.json().error).toMatchObject({
      code: "INTERNAL_ERROR",
      message: "Internal server error",
    });
    expect(response.payload).not.toContain("private_records");
    expect(response.payload).not.toContain("SELECT");
  });
});

describe("Error architecture: infrastructure errors (5xx AppError)", () => {
  it("503 AppError passes through with its code", async () => {
    const response = await app.inject({ method: "GET", url: `${PROBE}/infra-error` });
    expect(response.statusCode).toBe(503);
    const body = response.json();
    expect(body.error.code).toBe("DB_UNAVAILABLE");
    expect(body.error.message).toBe("Database unavailable");
    expect(body.error.requestId).toBeDefined();
  });
});

describe("Error architecture: mapPgError function", () => {
  it("maps 23505 with known constraint to domain error", () => {
    const error = { code: "23505", constraint_name: "scheduled_sessions_offering_date_time_unique" } as const;
    expect(() => mapPgError(error)).toThrow();
    try {
      mapPgError(error);
    } catch (e) {
      expect(e).toBeInstanceOf(Error);
      expect((e as Error).message).toContain("already exists");
    }
  });

  it("maps 23505 with unknown constraint to generic CONFLICT", () => {
    const error = { code: "23505", constraint_name: "some_random_constraint" } as const;
    try {
      mapPgError(error);
    } catch (e) {
      expect(e).toBeInstanceOf(Error);
      expect((e as Error).name).toBe("ConflictError");
    }
  });

  it("maps 23503 to generic CONFLICT", () => {
    const error = { code: "23503" } as const;
    try {
      mapPgError(error);
    } catch (e) {
      expect(e).toBeInstanceOf(Error);
      expect((e as Error).name).toBe("ConflictError");
    }
  });

  it("maps 23514 to BAD_REQUEST", () => {
    const error = { code: "23514" } as const;
    try {
      mapPgError(error);
    } catch (e) {
      expect(e).toBeInstanceOf(Error);
      expect((e as Error).name).toBe("BadRequestError");
      expect((e as Error).message).toBe("Invalid data");
    }
  });

  it("rethrows unknown PG codes", () => {
    const error = { code: "XX999", message: "unknown" } as Error & { code: string };
    expect(() => mapPgError(error)).toThrow();
    try {
      mapPgError(error);
    } catch (e) {
      expect(e).toBe(error);
    }
  });

  it("rethrows non-PG errors", () => {
    const error = new Error("something else");
    expect(() => mapPgError(error)).toThrow("something else");
  });
});

describe("Error architecture: envelope consistency", () => {
  it("all error responses have success: false", async () => {
    const endpoints = [
      `${PROBE}/unknown`,
      `${PROBE}/validation`,
      `${PROBE}/validation/details`,
      `${PROBE}/wrapped-5xx`,
      `${PROBE}/not-found`,
      `${PROBE}/conflict`,
      `${PROBE}/bad-request`,
      `${PROBE}/unauthorized`,
      `${PROBE}/forbidden`,
      `${PROBE}/db-unique`,
      `${PROBE}/db-fk`,
      `${PROBE}/db-check`,
      `${PROBE}/infra-error`,
    ];
    for (const url of endpoints) {
      const response = await app.inject({ method: "GET", url });
      const body = response.json();
      expect(body.success).toBe(false);
      expect(body.error).toBeDefined();
      expect(typeof body.error.code).toBe("string");
      expect(typeof body.error.message).toBe("string");
      expect(body.error.requestId).toBeDefined();
      expect(apiErrorResponseSchema.safeParse(body).success).toBe(true);
    }
  });

  it("requestId is a non-empty string (UUID format)", async () => {
    const response = await app.inject({ method: "GET", url: `${PROBE}/unknown` });
    const body = response.json();
    expect(body.error.requestId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
  });

  it("preserves a caller-provided request ID as a non-UUID string", async () => {
    const response = await app.inject({
      method: "GET",
      url: `${PROBE}/not-found`,
      headers: { "x-request-id": "support-case-482" },
    });
    expect(response.json().error.requestId).toBe("support-case-482");
    expect(apiErrorResponseSchema.safeParse(response.json()).success).toBe(true);
  });
});