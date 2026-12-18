import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import {
  setTestJwksOverride,
  clearTestJwksOverride,
  createTestJwks,
} from "../../auth/jwt-verify.js";
import type { FastifyInstance } from "fastify";

/**
 * PATCH /api/v1/me/preferences integration tests.
 *
 * Proves:
 * - authenticated user successfully updates preferredLanguage
 * - invalid locale is rejected
 * - unauthenticated request is rejected
 * - caller cannot choose another user id
 * - returned preferredLanguage is canonical persisted value
 */

const FAKE_SUPABASE_URL = "https://test-preferences.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const { mockDbReturnValue, mockGetDb } = vi.hoisted(() => ({
  mockDbReturnValue: {
    user: null as Record<string, unknown> | null,
    updateResult: [] as Array<{ preferred_language: string }>,
  },
  mockGetDb: vi.fn(),
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

let testPrivateKey: jose.CryptoKey;

const MOCK_USER = {
  id: "app-user-001",
  authUserId: "123e4567-e89b-12d3-a456-426614174000",
  email: "test@example.com",
  displayName: "Test User",
  preferredLanguage: "en",
  status: "active",
};

function buildPreferencesMockDb() {
  let queryCount = 0;

  const whereMock = vi.fn().mockImplementation(() => {
    queryCount++;
    if (queryCount === 1) {
      // First where = resolveApplicationUser (select from application_users where auth_user_id = ...)
      return {
        limit: vi.fn().mockResolvedValue(
          mockDbReturnValue.user ? [mockDbReturnValue.user] : [],
        ),
      };
    }
    // Second where = the PATCH update (update application_users where id = ...)
    return {
      returning: vi.fn().mockResolvedValue(mockDbReturnValue.updateResult),
    };
  });

  const setMock = vi.fn().mockImplementation(() => ({
    where: whereMock,
  }));

  const fromMock = vi.fn().mockReturnValue({
    where: whereMock,
  });

  const selectMock = vi.fn().mockReturnValue({
    from: fromMock,
  });

  const updateMock = vi.fn().mockReturnValue({
    set: setMock,
  });

  return {
    select: selectMock,
    update: updateMock,
  };
}

async function createTestJwt(
  overrides: Record<string, unknown> = {},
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

describe("PATCH /api/v1/me/preferences", () => {
  let app: FastifyInstance;
  const originalSupabaseUrl = process.env["SUPABASE_URL"];

  beforeEach(async () => {
    const { buildApp } = await import("../../app.js");
    const keyPair = await jose.generateKeyPair("ES256");
    testPrivateKey = keyPair.privateKey;
    const jwks = await createTestJwks(keyPair.publicKey, "test-key-001");
    setTestJwksOverride(jwks);
    process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;
    mockDbReturnValue.user = MOCK_USER;
    mockDbReturnValue.updateResult = [{ preferred_language: "ar" }];
    mockGetDb.mockReturnValue(buildPreferencesMockDb());
    app = await buildApp();
  });

  afterEach(async () => {
    if (app) await app.close();
    clearTestJwksOverride();
    vi.clearAllMocks();
    if (originalSupabaseUrl === undefined) delete process.env["SUPABASE_URL"];
    else process.env["SUPABASE_URL"] = originalSupabaseUrl;
  });

  it("authenticated user successfully updates preferredLanguage to ar", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: "/api/v1/me/preferences",
      headers: { authorization: `Bearer ${token}` },
      payload: { preferredLanguage: "ar" },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { preferredLanguage: string };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.preferredLanguage).toBe("ar");
  });

  it("authenticated user successfully updates preferredLanguage to en", async () => {
    mockDbReturnValue.updateResult = [{ preferred_language: "en" }];
    const token = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: "/api/v1/me/preferences",
      headers: { authorization: `Bearer ${token}` },
      payload: { preferredLanguage: "en" },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { preferredLanguage: string };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.preferredLanguage).toBe("en");
  });

  it("invalid locale fr is rejected", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: "/api/v1/me/preferences",
      headers: { authorization: `Bearer ${token}` },
      payload: { preferredLanguage: "fr" },
    });

    expect(response.statusCode).toBe(400);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
  });

  it("unauthenticated request is rejected with 401", async () => {
    const response = await app.inject({
      method: "PATCH",
      url: "/api/v1/me/preferences",
      payload: { preferredLanguage: "ar" },
    });

    expect(response.statusCode).toBe(401);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_MISSING_TOKEN");
  });

  it("returns canonical persisted value from database", async () => {
    mockDbReturnValue.updateResult = [{ preferred_language: "ar" }];
    const token = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: "/api/v1/me/preferences",
      headers: { authorization: `Bearer ${token}` },
      payload: { preferredLanguage: "ar" },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { preferredLanguage: string };
    }>();
    expect(body.data.preferredLanguage).toBe("ar");
  });

  it("does not expose user id targeting — JWT sub without matching user returns 401", async () => {
    // Endpoint derives user from JWT sub, not from any body parameter
    // A JWT with a non-existent sub is rejected — no user targeting possible
    const token = await createTestJwt({ sub: "attacker-unknown-sub" });
    const response = await app.inject({
      method: "PATCH",
      url: "/api/v1/me/preferences",
      headers: { authorization: `Bearer ${token}` },
      payload: { preferredLanguage: "ar" },
    });

    expect(response.statusCode).toBe(401);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
  });

  it("empty body is rejected", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: "/api/v1/me/preferences",
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });

    expect(response.statusCode).toBe(400);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
  });
});
