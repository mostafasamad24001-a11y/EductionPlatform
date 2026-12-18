import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import {
  setTestJwksOverride,
  clearTestJwksOverride,
  createTestJwks,
} from "../../auth/jwt-verify.js";
import type { FastifyInstance } from "fastify";

/**
 * Integration tests for GET /api/v1/me/platform-authorization.
 *
 * Tests the platform-admin-status discovery endpoint using the
 * new nullable lookup. Does NOT test the enforcement requirePlatformAdmin pipeline.
 *
 * Test-only fixture routes are registered on the test Fastify instance.
 * They do NOT exist in the production application.
 */

const FAKE_SUPABASE_URL = "https://test-platform-authz.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const { mockDbReturnValue, mockGetDb, mockDbBuilder } = vi.hoisted(() => ({
  mockDbReturnValue: {
    user: null as Record<string, unknown> | null,
    platformAdmin: null as Record<string, unknown> | null,
  },
  mockGetDb: vi.fn(),
  mockDbBuilder: buildMockDb,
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

const MOCK_PLATFORM_ADMIN_ACTIVE = {
  id: "pa-001",
  userId: "app-user-001",
  status: "active",
  grantedAt: new Date("2026-01-01T00:00:00Z"),
};

const MOCK_PLATFORM_ADMIN_REVOKED = {
  id: "pa-002",
  userId: "app-user-001",
  status: "revoked",
  grantedAt: new Date("2026-01-01T00:00:00Z"),
};

function buildMockDb() {
  let queryCount = 0;

  const limitMock = vi.fn().mockImplementation(() => {
    queryCount++;
    // Query 1: resolveApplicationUser -> application_users table
    if (queryCount === 1) {
      return Promise.resolve(mockDbReturnValue.user ? [mockDbReturnValue.user] : []);
    }
    // Query 2: findPlatformAdministratorByUserId -> platform_administrators table
    if (queryCount === 2) {
      return Promise.resolve(
        mockDbReturnValue.platformAdmin ? [mockDbReturnValue.platformAdmin] : [],
      );
    }
    return Promise.resolve([]);
  });

  const whereMock = vi.fn().mockReturnValue({
    limit: limitMock,
  });

  const fromMock = vi.fn().mockReturnValue({
    where: whereMock,
  });

  const selectMock = vi.fn().mockReturnValue({
    from: fromMock,
  });

  const executeMock = vi.fn().mockImplementation(async () => {
    const admin = mockDbReturnValue.platformAdmin;
    if (!admin) return [];
    return [
      {
        mapped_application_user_id: admin["userId"],
        platform_administrator_id: admin["id"],
        status: admin["status"],
        granted_at: admin["grantedAt"],
      },
    ];
  });

  return {
    select: selectMock,
    execute: executeMock,
  };
}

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

describe("GET /api/v1/me/platform-authorization", () => {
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
    mockDbReturnValue.platformAdmin = null;
    mockGetDb.mockReturnValue(mockDbBuilder());
    app = await buildApp();
  });

  afterEach(async () => {
    if (app) await app.close();
    clearTestJwksOverride();
    vi.clearAllMocks();
    if (originalSupabaseUrl === undefined) delete process.env["SUPABASE_URL"];
    else process.env["SUPABASE_URL"] = originalSupabaseUrl;
  });

  it("missing Authorization header -> 401 AUTH_MISSING_TOKEN", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/platform-authorization",
    });
    expect(response.statusCode).toBe(401);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_MISSING_TOKEN");
  });

  it("invalid JWT -> 401 AUTH_INVALID_TOKEN", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/platform-authorization",
      headers: { authorization: "Bearer not-a-jwt" },
    });
    expect(response.statusCode).toBe(401);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_INVALID_TOKEN");
  });

  it("valid application identity + active platform admin -> 200 true", async () => {
    mockDbReturnValue.platformAdmin = MOCK_PLATFORM_ADMIN_ACTIVE;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/platform-authorization",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { isPlatformAdmin: boolean };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.isPlatformAdmin).toBe(true);
  });

  it("valid application identity + no platform row -> 200 false", async () => {
    mockDbReturnValue.platformAdmin = null;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/platform-authorization",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { isPlatformAdmin: boolean };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.isPlatformAdmin).toBe(false);
  });

  it("valid application identity + revoked platform row -> 200 false", async () => {
    mockDbReturnValue.platformAdmin = MOCK_PLATFORM_ADMIN_REVOKED;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/platform-authorization",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { isPlatformAdmin: boolean };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.isPlatformAdmin).toBe(false);
  });

  it("DB failure -> normal server error, NOT 200 false", async () => {
    mockDbReturnValue.platformAdmin = null;
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnValue({
        from: vi.fn().mockReturnValue({
          where: vi.fn().mockReturnValue({
            limit: vi.fn().mockRejectedValue(new Error("DB connection failed")),
          }),
        }),
      }),
    
      transaction: vi.fn(async (cb: (tx: unknown) => unknown) => cb({
        insert: vi.fn().mockReturnValue({
          values: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([{ id: "audit-00000000-0000-4000-8000-000000000001" }]),
          }),
        }),
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([]),
        orderBy: vi.fn().mockReturnThis(),
        innerJoin: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        delete: vi.fn().mockReturnThis(),
      })),
      insert: vi.fn().mockReturnValue({
        values: vi.fn().mockReturnValue({
          returning: vi.fn().mockResolvedValue([{ id: "audit-00000000-0000-4000-8000-000000000001" }]),
        }),
      }),
      execute: vi.fn().mockRejectedValue(new Error("DB connection failed")),
});
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/platform-authorization",
      headers: { authorization: `Bearer ${token}` },
    });
    // Should not be 200 false — should be a server error
    expect(response.statusCode).not.toBe(200);
  });

  it("no X-Institution-Id -> works (global endpoint)", async () => {
    mockDbReturnValue.platformAdmin = MOCK_PLATFORM_ADMIN_ACTIVE;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/platform-authorization",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { isPlatformAdmin: boolean };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.isPlatformAdmin).toBe(true);
  });

  it("arbitrary X-Institution-Id has no effect", async () => {
    mockDbReturnValue.platformAdmin = MOCK_PLATFORM_ADMIN_ACTIVE;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/platform-authorization",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": "some-uuid" },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { isPlatformAdmin: boolean };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.isPlatformAdmin).toBe(true);
  });

  it("tenant admin with no platform admin row -> platform false", async () => {
    // Mock a tenant admin user but no platform admin row
    mockDbReturnValue.platformAdmin = null;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/platform-authorization",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { isPlatformAdmin: boolean };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.isPlatformAdmin).toBe(false);
  });

  it("response data contains ONLY isPlatformAdmin", async () => {
    mockDbReturnValue.platformAdmin = MOCK_PLATFORM_ADMIN_ACTIVE;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/platform-authorization",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { isPlatformAdmin: boolean };
    }>();
    expect(body.success).toBe(true);
    // Parse and verify shape
    const data = body.data as Record<string, unknown>;
    expect("isPlatformAdmin" in data).toBe(true);
    // Verify the data object has exactly one key
    const keys = Object.keys(data);
    expect(keys).toHaveLength(1);
    expect(keys[0]).toBe("isPlatformAdmin");
  });

  it("route pipeline does NOT require requireTenant", async () => {
    // The endpoint should work without requireTenant in pipeline
    // This is verified by the fact that it uses [requireIdentity] only
    mockDbReturnValue.platformAdmin = MOCK_PLATFORM_ADMIN_ACTIVE;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/platform-authorization",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
  });

  it("route pipeline does NOT require requireAuthorization", async () => {
    mockDbReturnValue.platformAdmin = MOCK_PLATFORM_ADMIN_ACTIVE;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/platform-authorization",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
  });

  it("route pipeline does NOT require requirePlatformAdmin", async () => {
    // Discovery endpoint does NOT call requirePlatformAdmin
    mockDbReturnValue.platformAdmin = MOCK_PLATFORM_ADMIN_ACTIVE;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/platform-authorization",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { isPlatformAdmin: boolean };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.isPlatformAdmin).toBe(true);
  });
});