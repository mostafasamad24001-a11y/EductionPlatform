import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { config as dotenvConfig } from "dotenv";
import Fastify, { type FastifyInstance } from "fastify";
import { healthRoutes, type ReadinessProbe } from "./health.routes.js";
import { buildApp } from "../../app.js";
import type { AppConfig } from "../../config/env.js";

/**
 * Readiness contract (RELEASE-HARDENING-PLAN 42).
 *
 * Stubbed cases prove the status mapping and that a failing probe can never
 * surface a 500 or any diagnostic detail. The live case proves the real route
 * wiring against the guarded test database.
 */

const config: AppConfig = {
  mode: "test",
  authMode: "supabase",
  port: 0,
  host: "127.0.0.1",
  corsOrigin: "http://localhost:5173",
  logLevel: "error",
};

async function stubbedApp(probe: ReadinessProbe): Promise<FastifyInstance> {
  const instance = Fastify({ logger: false });
  await instance.register(healthRoutes, { readinessProbe: probe });
  await instance.ready();
  return instance;
}

describe("health readiness", () => {
  it("returns 200 ready when the probe succeeds", async () => {
    const probe = vi.fn(async () => undefined);
    const app = await stubbedApp(probe);

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/health/ready",
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ status: string; timestamp: string }>();
    expect(body.status).toBe("ready");
    expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
    expect(probe).toHaveBeenCalledTimes(1);
    await app.close();
  });

  it("returns 503 unavailable when the probe fails, without diagnostics", async () => {
    const app = await stubbedApp(async () => {
      throw new Error("connection refused to postgres://user:secret@db:5432");
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/health/ready",
    });

    expect(response.statusCode).toBe(503);
    const body = response.json<{ status: string; timestamp: string }>();
    expect(body.status).toBe("unavailable");
    expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
    expect(Object.keys(body).sort()).toEqual(["status", "timestamp"]);
    expect(response.payload).not.toContain("connection refused");
    expect(response.payload).not.toContain("postgres://");
    expect(response.payload).not.toContain("stack");
    await app.close();
  });

  it("returns 503, never 500, when the probe throws synchronously", async () => {
    const app = await stubbedApp(() => {
      throw new Error("probe failed before returning a promise");
    });

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/health/ready",
    });

    expect(response.statusCode).toBe(503);
    expect(response.statusCode).not.toBe(500);
    expect(response.json()).toEqual({
      status: "unavailable",
      timestamp: expect.any(String),
    });
    expect(response.payload).not.toContain("probe failed");
    await app.close();
  });
});

describe("health readiness (live database)", () => {
  let app: FastifyInstance;
  let previousDatabaseUrl: string | undefined;

  beforeAll(async () => {
    const dotenvResult = dotenvConfig({ path: "../../.env" });
    if (dotenvResult.error) {
      throw new Error(`Failed to load .env: ${dotenvResult.error.message}`);
    }

    const url = process.env["TEST_DATABASE_URL"];
    const confirmation = process.env["DB_TEST_CONFIRMATION"];

    if (!url) {
      throw new Error(
        "TEST_DATABASE_URL is required. Set it to a safe development/test database URL.",
      );
    }
    if (confirmation !== "development") {
      throw new Error("DB_TEST_CONFIRMATION must be 'development'.");
    }

    // The probe reads the shared pool (DATABASE_URL); point it at the guarded
    // test database for this file only.
    previousDatabaseUrl = process.env["DATABASE_URL"];
    process.env["DATABASE_URL"] = url;

    app = await buildApp(config);
  });

  afterAll(async () => {
    if (app) await app.close();

    if (previousDatabaseUrl === undefined) {
      delete process.env["DATABASE_URL"];
    } else {
      process.env["DATABASE_URL"] = previousDatabaseUrl;
    }
  });

  it("returns 200 ready against the guarded test database", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/health/ready",
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ status: string; timestamp: string }>();
    expect(body.status).toBe("ready");
    expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
  });
});
