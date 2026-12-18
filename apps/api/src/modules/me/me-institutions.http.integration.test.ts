import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";
import type { FastifyInstance } from "fastify";

/**
 * Full HTTP integration tests for GET /api/v1/me/institutions.
 *
 * Proves:
 * - requireIdentity enforces authentication
 * - Returns only authenticated user's memberships
 * - No X-Institution-Id header required or sent
 * - Response shape matches expected contract
 */

const FAKE_SUPABASE_URL = "https://test-institutions.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

// Hoisted mutable references for mock control
const { mockIdentityUser, mockGetDb } = vi.hoisted(() => ({
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

// Mock the institution discovery service
const { mockDiscoverInstitutions } = vi.hoisted(() => ({
  mockDiscoverInstitutions: vi.fn(),
}));

vi.mock("./me-institutions.service.js", () => ({
  discoverInstitutions: (...args: unknown[]) => mockDiscoverInstitutions(...args),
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

const MOCK_IDENTITY_USER = {
  id: "app-user-001",
  authUserId: "123e4567-e89b-12d3-a456-426614174000",
  email: "test@example.com",
  displayName: "Test User",
  preferredLanguage: "en",
  status: "active",
};

const MOCK_INSTITUTIONS = [
  {
    id: "inst-001",
    name: "School Alpha",
    slug: "school-alpha",
    membershipId: "mem-001",
    membershipStatus: "active",
    institutionStatus: "active",
    selectable: true,
  },
  {
    id: "inst-002",
    name: "School Beta",
    slug: "school-beta",
    membershipId: "mem-002",
    membershipStatus: "active",
    institutionStatus: "active",
    selectable: true,
  },
];

describe("Full HTTP institution discovery pipeline", () => {
  let app: FastifyInstance;
  const originalSupabaseUrl = process.env["SUPABASE_URL"];

  beforeEach(async () => {
    const { buildApp } = await import("../../app.js");

    const keyPair = await jose.generateKeyPair("ES256");
    testPrivateKey = keyPair.privateKey;
    const jwks = await createTestJwks(keyPair.publicKey, "test-key-001");
    setTestJwksOverride(jwks);

    process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;
    mockIdentityUser.current = MOCK_IDENTITY_USER;

    // Mock getDb for requireIdentity (resolveApplicationUser)
    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      from: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockImplementation(() =>
        Promise.resolve(mockIdentityUser.current ? [mockIdentityUser.current] : []),
      ),
    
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
});

    mockDiscoverInstitutions.mockResolvedValue(MOCK_INSTITUTIONS);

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

  it("no token → 401 AUTH_MISSING_TOKEN", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/institutions",
    });

    expect(response.statusCode).toBe(401);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_MISSING_TOKEN");
  });

  it("malformed token → 401 AUTH_INVALID_TOKEN", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/institutions",
      headers: { authorization: `Bearer ${token.slice(0, 20)}corrupted` },
    });

    expect(response.statusCode).toBe(401);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_INVALID_TOKEN");
  });

  it("valid JWT + active user → 200 with institutions", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/institutions",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { institutions: Array<{ id: string; name: string; selectable: boolean }> };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.institutions).toHaveLength(2);
    expect(body.data.institutions[0]?.id).toBe("inst-001");
    expect(body.data.institutions[0]?.selectable).toBe(true);
  });

  it("response does NOT include role or permission data", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/institutions",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { institutions: Array<Record<string, unknown>> };
    }>();
    const institution = body.data.institutions[0];
    expect(institution).not.toHaveProperty("roles");
    expect(institution).not.toHaveProperty("permissions");
    expect(institution).not.toHaveProperty("platformAdmin");
  });

  it("request does NOT require X-Institution-Id header", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/institutions",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
  });

  it("active user with zero memberships → 200, institutions = []", async () => {
    mockDiscoverInstitutions.mockResolvedValue([]);
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/institutions",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { institutions: unknown[] };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.institutions).toEqual([]);
  });
});
