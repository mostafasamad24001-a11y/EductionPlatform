import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { buildApp } from "../app.js";
import type { AppConfig } from "../config/env.js";

/**
 * Security-header contract (RELEASE-HARDENING-PLAN 40).
 *
 * Six fixed headers on every response class, no HSTS/CSP from the app, and
 * route-set values preserved. Exercised through `buildApp` so the test proves
 * the production wiring, not just the hook in isolation.
 */

const config: AppConfig = {
  mode: "test",
  authMode: "supabase",
  port: 0,
  host: "127.0.0.1",
  corsOrigin: "http://localhost:5173",
  logLevel: "error",
};

const PROBE = "/api/v1/__security-headers-probe";

let app: FastifyInstance;

function expectSecurityHeaders(
  headers: Record<string, number | string | string[] | undefined>,
): void {
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["referrer-policy"]).toBe("no-referrer");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["cross-origin-opener-policy"]).toBe("same-origin");
  expect(headers["cross-origin-resource-policy"]).toBe("same-site");
  expect(headers["permissions-policy"]).toBe(
    "camera=(), microphone=(), geolocation=()",
  );
}

beforeAll(async () => {
  app = await buildApp(config);

  // Probe routes live on the root instance: they exercise the real error
  // handler for 400/500 and prove the hook reaches routes added after boot.
  app.get(`${PROBE}/validation`, async () => {
    z.object({ name: z.string() }).parse({ name: 1 });
  });

  app.get(`${PROBE}/internal`, async () => {
    throw new Error("internal probe failure");
  });

  app.get(`${PROBE}/custom`, async (_request, reply) => {
    reply.header("X-Frame-Options", "SAMEORIGIN");
    reply.header("Referrer-Policy", "strict-origin-when-cross-origin");
    return reply.status(200).send({ ok: true });
  });
});

afterAll(async () => {
  if (app) await app.close();
});

describe("security headers", () => {
  it("sets the six fixed headers on a 200 response and sets no HSTS/CSP", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/health",
    });

    expect(response.statusCode).toBe(200);
    expectSecurityHeaders(response.headers);
    expect(response.headers["strict-transport-security"]).toBeUndefined();
    expect(response.headers["content-security-policy"]).toBe(
      "default-src 'none'; frame-ancestors 'none'; base-uri 'self'",
    );
  });

  it("sets the six fixed headers on a 400 response", async () => {
    const response = await app.inject({
      method: "GET",
      url: `${PROBE}/validation`,
    });

    expect(response.statusCode).toBe(400);
    expectSecurityHeaders(response.headers);
  });

  it("sets the six fixed headers on a 404 response", async () => {
    const response = await app.inject({
      method: "GET",
      url: `${PROBE}/not-a-route`,
    });

    expect(response.statusCode).toBe(404);
    expectSecurityHeaders(response.headers);
  });

  it("sets the six fixed headers on a 500 response", async () => {
    const response = await app.inject({
      method: "GET",
      url: `${PROBE}/internal`,
    });

    expect(response.statusCode).toBe(500);
    expectSecurityHeaders(response.headers);
  });

  it("preserves values already set by a route", async () => {
    const response = await app.inject({
      method: "GET",
      url: `${PROBE}/custom`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers["x-frame-options"]).toBe("SAMEORIGIN");
    expect(response.headers["referrer-policy"]).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["cross-origin-opener-policy"]).toBe("same-origin");
    expect(response.headers["cross-origin-resource-policy"]).toBe("same-site");
    expect(response.headers["permissions-policy"]).toBe(
      "camera=(), microphone=(), geolocation=()",
    );
  });
});
