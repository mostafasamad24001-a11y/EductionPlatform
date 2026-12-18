import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { FastifyInstance } from "fastify";
import { SignJWT, generateKeyPair } from "jose";
import { findLocalPersona } from "@education-template/shared";
import type { AppConfig } from "../config/env.js";
import {
  createTestJwks,
  clearTestJwksOverride,
  setTestJwksOverride,
} from "./jwt-verify.js";

/**
 * HTTP contract for local development authentication.
 *
 * - Persona login/logout/me/refresh only exist in AUTH_MODE=local (fail-closed
 *   registration) and only serve allowlisted demo personas.
 * - Local auth routes reject non-loopback callers (403).
 * - requireIdentity has no cross-provider fallback in either direction: a
 *   local HS256 token is never accepted by the hosted pipeline and a hosted
 *   ES256 token is never accepted by the local pipeline.
 * - Identity resolution and account-status enforcement run on the same path
 *   as the hosted mode (resolveApplicationUser by auth_user_id = persona id).
 */

const { mockGetDb } = vi.hoisted(() => ({ mockGetDb: vi.fn() }));

vi.mock("../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(async () => {}),
}));

const TEST_SECRET = "local-routes-test-secret-0123456789-abcdef-0123456";
const ADMIN_EMAIL = "admin@education-template.local";
const STRANGER_EMAIL = "stranger@example.com";
const ADMIN_PERSONA = findLocalPersona(ADMIN_EMAIL);

if (!ADMIN_PERSONA) {
  throw new Error("Shared admin persona must exist for this suite.");
}

const ACTIVE_USER_ROW = {
  id: ADMIN_PERSONA.userId,
  authUserId: ADMIN_PERSONA.userId,
  email: ADMIN_PERSONA.email,
  displayName: ADMIN_PERSONA.displayName,
  preferredLanguage: "en",
  status: "active",
};

const SUPABASE_CONFIG: AppConfig = {
  mode: "test",
  authMode: "supabase",
  port: 0,
  host: "127.0.0.1",
  corsOrigin: "http://localhost:5173",
  logLevel: "error",
};

function mockDbReturning(row: Record<string, unknown> | null): void {
  mockGetDb.mockReturnValue({
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(row ? [row] : []),
  });
}

async function login(
  app: FastifyInstance,
  email: string,
  options: { password?: string; remoteAddress?: string } = {},
): Promise<{ statusCode: number; body: string }> {
  return app.inject({
    method: "POST",
    url: "/api/v1/auth/local/login",
    payload: { email, password: options.password ?? "local-dev" },
    ...(options.remoteAddress
      ? { remoteAddress: options.remoteAddress }
      : {}),
  });
}

function errorCode(body: string): string | undefined {
  return JSON.parse(body)?.error?.code as string | undefined;
}

describe("local auth routes (AUTH_MODE=local)", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.stubEnv("AUTH_MODE", "local");
    vi.stubEnv("AUTH_LOCAL_JWT_SECRET", TEST_SECRET);
    mockGetDb.mockClear();
    mockDbReturning(ACTIVE_USER_ROW);
    const { buildApp } = await import("../app.js");
    app = await buildApp();
  });

  afterEach(async () => {
    if (app) await app.close();
    vi.unstubAllEnvs();
  });

  describe("POST /api/v1/auth/local/login", () => {
    it("issues a local token for the admin persona", async () => {
      const response = await login(app, ADMIN_EMAIL);
      expect(response.statusCode).toBe(200);
      const payload = JSON.parse(response.body);
      expect(payload.success).toBe(true);
      expect(payload.data.role).toBe("admin");
      expect(payload.data.email).toBe(ADMIN_EMAIL);
      expect(payload.data.userId).toBe(ADMIN_PERSONA.userId);
      expect(payload.data.source).toBe("local");
      expect(typeof payload.data.token).toBe("string");
      expect(payload.data.token.split(".")).toHaveLength(3);
    });

    it("normalizes the persona email case-insensitively", async () => {
      const response = await login(app, "ADMIN@EDUCATION-TEMPLATE.LOCAL");
      expect(response.statusCode).toBe(200);
      const payload = JSON.parse(response.body);
      expect(payload.data.email).toBe(ADMIN_EMAIL);
    });

    it("rejects a non-allowlisted persona", async () => {
      const response = await login(app, STRANGER_EMAIL);
      expect(response.statusCode).toBe(403);
      expect(errorCode(response.body)).toBe("AUTH_PERSONA_NOT_ALLOWED");
      const payload = JSON.parse(response.body);
      expect(payload.success).toBe(false);
    });

    it("rejects a request without a password", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/auth/local/login",
        payload: { email: ADMIN_EMAIL },
      });
      expect(response.statusCode).toBe(400);
    });

    it("rejects an empty password", async () => {
      const response = await login(app, ADMIN_EMAIL, { password: "" });
      expect(response.statusCode).toBe(400);
    });

    it("rejects a malformed email", async () => {
      const response = await login(app, "not-an-email");
      expect(response.statusCode).toBe(400);
    });

    it("rejects a non-loopback caller", async () => {
      const response = await login(app, ADMIN_EMAIL, {
        remoteAddress: "203.0.113.10",
      });
      expect(response.statusCode).toBe(403);
      expect(errorCode(response.body)).toBe("AUTH_LOCAL_LOOPBACK_REQUIRED");
    });

    it("accepts the IPv4-mapped loopback address", async () => {
      const response = await login(app, ADMIN_EMAIL, {
        remoteAddress: "::ffff:127.0.0.1",
      });
      expect(response.statusCode).toBe(200);
    });
  });

  describe("GET /api/v1/auth/local/me", () => {
    async function token(): Promise<string> {
      const response = await login(app, ADMIN_EMAIL);
      return JSON.parse(response.body).data.token as string;
    }

    it("returns the verified local identity", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/auth/local/me",
        headers: { authorization: `Bearer ${await token()}` },
      });
      expect(response.statusCode).toBe(200);
      const payload = JSON.parse(response.body);
      expect(payload.data).toEqual({
        id: ADMIN_PERSONA.userId,
        userId: ADMIN_PERSONA.userId,
        email: ADMIN_EMAIL,
        source: "local",
      });
    });

    it("rejects a missing Authorization header", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/auth/local/me",
      });
      expect(response.statusCode).toBe(401);
      expect(errorCode(response.body)).toBe("AUTH_MISSING_TOKEN");
    });

    it("rejects a garbage bearer token", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/auth/local/me",
        headers: { authorization: "Bearer garbage" },
      });
      expect(response.statusCode).toBe(401);
      expect(errorCode(response.body)).toBe("AUTH_INVALID_TOKEN");
    });

    it("rejects a non-loopback caller even with a valid token", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/auth/local/me",
        headers: { authorization: `Bearer ${await token()}` },
        remoteAddress: "198.51.100.7",
      });
      expect(response.statusCode).toBe(403);
      expect(errorCode(response.body)).toBe("AUTH_LOCAL_LOOPBACK_REQUIRED");
    });
  });

  describe("POST /api/v1/auth/refresh and /api/v1/auth/logout", () => {
    it("are registered on the canonical auth lifecycle paths", async () => {
      // The legacy bearer refresh/logout routes were replaced by the
      // cookie-based canonical routes (see auth-session.routes.test.ts).
      for (const url of [
        "/api/v1/auth/local/refresh",
        "/api/v1/auth/local/logout",
      ]) {
        const response = await app.inject({ method: "POST", url });
        expect(response.statusCode).toBe(404);
      }
      // The canonical routes exist in local mode (they reject a cookie-less,
      // CSRF-less call rather than 404ing).
      const refresh = await app.inject({
        method: "POST",
        url: "/api/v1/auth/refresh",
      });
      expect(refresh.statusCode).toBe(403);
    });
  });

  describe("GET /api/v1/me (requireIdentity, local mode)", () => {
    async function token(): Promise<string> {
      const response = await login(app, ADMIN_EMAIL);
      return JSON.parse(response.body).data.token as string;
    }

    it("resolves the persona through resolveApplicationUser", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/me",
        headers: { authorization: `Bearer ${await token()}` },
      });
      expect(response.statusCode).toBe(200);
      const payload = JSON.parse(response.body);
      expect(payload.data.user.email).toBe(ADMIN_EMAIL);
      expect(payload.data.user.status).toBe("active");
      expect(payload.data.user.id).toBe(ADMIN_PERSONA.userId);
    });

    it("enforces account status (suspended -> 403)", async () => {
      mockDbReturning({ ...ACTIVE_USER_ROW, status: "suspended" });
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/me",
        headers: { authorization: `Bearer ${await token()}` },
      });
      expect(response.statusCode).toBe(403);
      expect(errorCode(response.body)).toBe("ACCOUNT_SUSPENDED");
    });

    it("never accepts a hosted ES256 token in local mode", async () => {
      const { privateKey } = await generateKeyPair("ES256", { extractable: true });
      const hostedToken = await new SignJWT({
        sub: ADMIN_PERSONA.userId,
        email: ADMIN_EMAIL,
        iss: "supabase",
        aud: "authenticated",
        exp: Math.floor(Date.now() / 1000) + 3600,
        iat: Math.floor(Date.now() / 1000),
      })
        .setProtectedHeader({ alg: "ES256", kid: "hosted-key" })
        .sign(privateKey);

      const response = await app.inject({
        method: "GET",
        url: "/api/v1/me",
        headers: { authorization: `Bearer ${hostedToken}` },
      });
      expect(response.statusCode).toBe(401);
      expect(errorCode(response.body)).toBe("AUTH_INVALID_TOKEN");
    });
  });
});

describe("fail-closed registration and cross-provider rejection (AUTH_MODE=supabase)", () => {
  let app: FastifyInstance;

  beforeEach(async () => {
    vi.stubEnv("AUTH_MODE", "supabase");
    vi.stubEnv("SUPABASE_URL", "https://example.supabase.co");
    mockGetDb.mockClear();
    const { privateKey } = await generateKeyPair("ES256", { extractable: true });
    setTestJwksOverride(await createTestJwks(privateKey, "test-key"));
    mockDbReturning(ACTIVE_USER_ROW);
    const { buildApp } = await import("../app.js");
    app = await buildApp(SUPABASE_CONFIG);
  });

  afterEach(async () => {
    if (app) await app.close();
    clearTestJwksOverride();
    vi.unstubAllEnvs();
  });

  it("does not register persona login routes", async () => {
    const response = await login(app, ADMIN_EMAIL);
    expect(response.statusCode).toBe(404);
  });

  it("does not register local identity or canonical lifecycle routes", async () => {
    for (const [method, url] of [
      ["GET", "/api/v1/auth/local/me"],
      ["POST", "/api/v1/auth/refresh"],
      ["POST", "/api/v1/auth/logout"],
    ] as const) {
      const response = await app.inject({ method, url });
      expect(response.statusCode).toBe(404);
    }
  });

  it("never accepts a local HS256 token in hosted mode", async () => {
    const identity = { userId: ADMIN_PERSONA.userId, email: ADMIN_EMAIL };
    const localToken = await new SignJWT({
      sub: identity.userId,
      email: identity.email,
      iss: "education-template-local",
      aud: "education-template-local-dev",
      exp: Math.floor(Date.now() / 1000) + 3600,
      iat: Math.floor(Date.now() / 1000),
    })
      .setProtectedHeader({ alg: "HS256" })
      .sign(new TextEncoder().encode(TEST_SECRET));

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me",
      headers: { authorization: `Bearer ${localToken}` },
    });
    expect(response.statusCode).toBe(401);
    expect(mockGetDb).not.toHaveBeenCalled();
  });
});
