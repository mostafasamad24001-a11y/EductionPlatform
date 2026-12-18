import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import {
  setTestJwksOverride,
  clearTestJwksOverride,
  createTestJwks,
} from "../auth/jwt-verify.js";
import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { requireIdentity } from "./require-identity.js";
import { requirePlatformAdmin } from "./require-platform-admin.js";

/**
 * Full HTTP platform administrator pipeline integration tests.
 *
 * Proves the complete pipeline via Fastify inject:
 * bearer parser → JWT verifier → requireIdentity → requirePlatformAdmin → response.
 *
 * Uses controlled test keys — not production JWKS.
 * Uses mocked DB — not live database.
 *
 * Test-only fixture routes are registered on the test Fastify instance.
 * They do NOT exist in the production application.
 */

const FAKE_SUPABASE_URL = "https://test-pipeline.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const { mockDbReturnValue, mockGetDb } = vi.hoisted(() => ({
  mockDbReturnValue: {
    user: null as Record<string, unknown> | null,
    platformAdmin: null as Record<string, unknown> | null,
  },
  mockGetDb: vi.fn(),
}));

vi.mock("../lib/db/database.js", () => ({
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

const MOCK_PLATFORM_ADMIN = {
  id: "pa-001",
  userId: "app-user-001",
  status: "active",
  grantedAt: new Date("2026-01-01T00:00:00Z"),
};

function buildMockDb() {
  let callCount = 0;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db: any = {};

  db.select = vi.fn().mockReturnValue(db);
  db.from = vi.fn().mockReturnValue(db);
  db.where = vi.fn().mockReturnValue(db);
  db.limit = vi.fn().mockImplementation(() => {
    callCount++;
    // First call = user lookup, second call = platform admin lookup
    if (callCount === 1) {
      return Promise.resolve(
        mockDbReturnValue.user ? [mockDbReturnValue.user] : [],
      );
    }
    return Promise.resolve(
      mockDbReturnValue.platformAdmin ? [mockDbReturnValue.platformAdmin] : [],
    );
  });
  db.innerJoin = vi.fn().mockReturnValue(db);
  db.execute = vi.fn(() =>
    Promise.resolve(
      mockDbReturnValue.platformAdmin
        ? [
            {
              mapped_application_user_id:
                mockDbReturnValue.platformAdmin.userId,
              platform_administrator_id: mockDbReturnValue.platformAdmin.id,
              status: mockDbReturnValue.platformAdmin.status,
              granted_at: mockDbReturnValue.platformAdmin.grantedAt,
            },
          ]
        : [],
    ),
  );

  return db;
}

/**
 * Test-only fixture routes — NOT registered in production.
 */
const testPlatformAdminFixtureRoutes: FastifyPluginAsync = async (app) => {
  // Platform admin protected route
  app.get(
    "/test/platform-admin",
    { preHandler: [requireIdentity, requirePlatformAdmin] },
    async (request, reply) => {
      return reply.status(200).send({
        success: true,
        data: {
          userId: request.auth.user.applicationUserId,
          platformAdmin: {
            id: request.platformAdmin.id,
            status: request.platformAdmin.status,
          },
        },
      });
    },
  );
};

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

describe("Full HTTP platform administrator pipeline", () => {
  let app: FastifyInstance;
  const originalSupabaseUrl = process.env["SUPABASE_URL"];

  beforeEach(async () => {
    const { buildApp } = await import("../app.js");

    const keyPair = await jose.generateKeyPair("ES256");
    testPrivateKey = keyPair.privateKey;
    const jwks = await createTestJwks(keyPair.publicKey, "test-key-001");
    setTestJwksOverride(jwks);

    process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;
    mockDbReturnValue.user = MOCK_USER;
    mockDbReturnValue.platformAdmin = MOCK_PLATFORM_ADMIN;

    mockGetDb.mockReturnValue(buildMockDb());

    app = await buildApp();

    // Register test-only fixture routes (NOT in production)
    await app.register(testPlatformAdminFixtureRoutes);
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

  it("active platform admin → 200 with platform admin context", async () => {
    mockDbReturnValue.platformAdmin = MOCK_PLATFORM_ADMIN;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/test/platform-admin",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { userId: string; platformAdmin: { id: string; status: string } };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.userId).toBe("app-user-001");
    expect(body.data.platformAdmin.id).toBe("pa-001");
    expect(body.data.platformAdmin.status).toBe("active");
  });

  it("no platform admin row → 403 PLATFORM_ADMIN_REQUIRED", async () => {
    mockDbReturnValue.platformAdmin = null;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/test/platform-admin",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(403);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("PLATFORM_ADMIN_REQUIRED");
  });

  it("revoked platform admin → 403 PLATFORM_ADMIN_REVOKED", async () => {
    mockDbReturnValue.platformAdmin = {
      ...MOCK_PLATFORM_ADMIN,
      status: "revoked",
    };
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/test/platform-admin",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(403);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("PLATFORM_ADMIN_REVOKED");
  });

  it("no auth token → 401 AUTH_MISSING_TOKEN", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/test/platform-admin",
    });

    expect(response.statusCode).toBe(401);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_MISSING_TOKEN");
  });

  it("expired JWT → 401 AUTH_TOKEN_EXPIRED", async () => {
    const token = await createTestJwt({
      exp: Math.floor(Date.now() / 1000) - 3600,
    });
    const response = await app.inject({
      method: "GET",
      url: "/test/platform-admin",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(401);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_TOKEN_EXPIRED");
  });

  it("GET /api/v1/me still works (no regression)", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ success: boolean; data: { user: { id: string } } }>();
    expect(body.success).toBe(true);
    expect(body.data.user.id).toBe("app-user-001");
  });
});
