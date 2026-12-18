import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../auth/jwt-verify.js";
import type { FastifyInstance } from "fastify";

/**
 * Full HTTP pipeline integration tests.
 *
 * Proves the complete authentication pipeline via Fastify inject:
 * bearer parser → JWT verifier → requireIdentity → DB lookup → response.
 *
 * Uses controlled test keys — not production JWKS.
 * Uses module-level JWKS override (ESM-compatible — vi.spyOn cannot spy on ESM exports).
 */

const FAKE_SUPABASE_URL = "https://test-pipeline.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

// Hoisted mutable references accessible inside vi.mock factories
const { mockDbReturnValue, mockGetDb } = vi.hoisted(() => ({
  mockDbReturnValue: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
}));

vi.mock("../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

let testPrivateKey: jose.CryptoKey;

async function createTestJwt(
  overrides: Partial<{
    sub: string;
    email: string;
    iss: string;
    aud: string;
    exp: number;
    iat: number;
  }> = {},
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: "123e4567-e89b-12d3-a456-426614174000",
    email: "test@example.com",
    iss: EXPECTED_ISSUER,
    aud: EXPECTED_AUDIENCE,
    exp: now + 3600,
    iat: now,
    ...overrides,
  };

  return new jose.SignJWT(payload)
    .setProtectedHeader({ alg: "ES256", kid: "test-key-001" })
    .sign(testPrivateKey);
}

const MOCK_USER = {
  id: "app-user-001",
  authUserId: "123e4567-e89b-12d3-a456-426614174000",
  email: "test@example.com",
  displayName: "Test User",
  preferredLanguage: "en",
  status: "active",
};

const MOCK_USER_SUSPENDED = {
  ...MOCK_USER,
  status: "suspended",
};

describe("Full HTTP authentication pipeline", () => {
  let app: FastifyInstance;
  const originalSupabaseUrl = process.env["SUPABASE_URL"];

  beforeEach(async () => {
    const { buildApp } = await import("../app.js");

    const keyPair = await jose.generateKeyPair("ES256");
    testPrivateKey = keyPair.privateKey;
    const jwks = await createTestJwks(keyPair.publicKey, "test-key-001");
    setTestJwksOverride(jwks);

    process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;
    mockDbReturnValue.current = MOCK_USER;

    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockImplementation(() =>
        Promise.resolve(mockDbReturnValue.current ? [mockDbReturnValue.current] : []),
      ),
    });

    app = await buildApp();
  });

  afterEach(async () => {
    if (app) await app.close();
    clearTestJwksOverride();
    vi.clearAllMocks();
    if (originalSupabaseUrl === undefined) {
      delete process.env["SUPABASE_URL"];
    } else {
      process.env["SUPABASE_URL"] = originalSupabaseUrl;
    }
  });

  it("valid JWT + active user → 200 with identity", async () => {
    mockDbReturnValue.current = MOCK_USER;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { user: { id: string; email: string; status: string } };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.user.id).toBe("app-user-001");
    expect(body.data.user.email).toBe("test@example.com");
    expect(body.data.user.status).toBe("active");
  });

  it("same JWT after user suspended → 403 ACCOUNT_SUSPENDED", async () => {
    mockDbReturnValue.current = MOCK_USER_SUSPENDED;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(403);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACCOUNT_SUSPENDED");
  });

  it("JWT with wrong audience → 401 AUTH_INVALID_TOKEN", async () => {
    mockDbReturnValue.current = MOCK_USER;
    const token = await createTestJwt({ aud: "wrong-audience" });
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(401);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_INVALID_TOKEN");
  });

  it("expired JWT → 401 AUTH_TOKEN_EXPIRED", async () => {
    mockDbReturnValue.current = MOCK_USER;
    const token = await new jose.SignJWT({
      sub: "123e4567-e89b-12d3-a456-426614174000",
      email: "test@example.com",
      iss: EXPECTED_ISSUER,
      aud: EXPECTED_AUDIENCE,
      exp: Math.floor(Date.now() / 1000) - 3600,
      iat: Math.floor(Date.now() / 1000) - 7200,
    })
      .setProtectedHeader({ alg: "ES256", kid: "test-key-001" })
      .sign(testPrivateKey);

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(401);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_TOKEN_EXPIRED");
  });

  it("no matching DB user → 401 ACCOUNT_NOT_LINKED", async () => {
    mockDbReturnValue.current = null;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(401);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACCOUNT_NOT_LINKED");
  });
});
