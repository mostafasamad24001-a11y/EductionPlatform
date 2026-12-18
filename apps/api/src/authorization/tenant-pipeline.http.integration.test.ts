import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import {
  setTestJwksOverride,
  clearTestJwksOverride,
  createTestJwks,
} from "../auth/jwt-verify.js";
import type { FastifyInstance, FastifyPluginAsync } from "fastify";
import { requireIdentity } from "./require-identity.js";
import { requireTenant } from "./require-tenant.js";

/**
 * Full HTTP tenant pipeline integration tests.
 *
 * Proves the complete pipeline via Fastify inject:
 * bearer parser → JWT verifier → requireIdentity → requireTenant → response.
 *
 * Uses controlled test keys — not production JWKS.
 * Uses mocked DB — not live database.
 */

const FAKE_SUPABASE_URL = "https://test-pipeline.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";
const INST_ID = "550e8400-e29b-41d4-a716-446655440000";
const MEMBERSHIP_ID = "550e8400-e29b-41d4-a716-446655440001";

const { mockDbReturnValue, mockGetDb } = vi.hoisted(() => ({
  mockDbReturnValue: {
    user: null as Record<string, unknown> | null,
    tenant: null as Record<string, unknown> | null,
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

const MOCK_TENANT = {
  membershipId: MEMBERSHIP_ID,
  membershipStatus: "active",
  institutionId: INST_ID,
  institutionName: "Test School",
  institutionSlug: "test-school",
  institutionStatus: "active",
};

function buildMockDb() {
  let executeCount = 0;

  const executeFn = vi.fn().mockImplementation(async () => {
    executeCount++;
    const tenant = mockDbReturnValue.tenant;
    const tenantRow = tenant
      ? {
          institution_id: tenant["institutionId"],
          institution_name: tenant["institutionName"],
          institution_slug: tenant["institutionSlug"],
          institution_status: tenant["institutionStatus"],
          membership_id: tenant["membershipId"],
          membership_status: tenant["membershipStatus"],
          enabled_features: tenant["enabledFeatures"] ?? [
            "announcements",
            "reports",
            "content",
          ],
        }
      : null;

    // resolveTenantContext -> application_user_id -> validateTenantContext
    // (role check, tenant re-check) -> applyValidatedTenantContext.
    if (executeCount === 1) return tenantRow ? [tenantRow] : [];
    if (executeCount === 2) return [{ application_user_id: "app-user-001" }];
    if (executeCount === 3) return [{ request_role: "authenticated" }];
    if (executeCount === 4) return tenantRow ? [tenantRow] : [];
    // applyValidatedTenantContext revalidates the role and membership before
    // writing tenant GUCs. These are separate reads, not the authorization query.
    if (executeCount === 5) return [{ request_role: "authenticated" }];
    if (executeCount === 6) return tenantRow ? [tenantRow] : [];
    if (executeCount === 7) return [];
    throw new Error(`Unexpected tenant fixture query #${executeCount}`);
  });

  const selectFn = vi.fn().mockReturnThis();
  const fromFn = vi.fn().mockReturnThis();
  const whereFn = vi.fn().mockReturnThis();
  const limitFn = vi.fn().mockImplementation(() => {
    return Promise.resolve(
      mockDbReturnValue.user ? [mockDbReturnValue.user] : [],
    );
  });
  const innerJoinFn = vi.fn().mockReturnThis();
  const leftJoinFn = vi.fn().mockReturnThis();

  return {
    select: selectFn,
    from: fromFn,
    where: whereFn,
    limit: limitFn,
    innerJoin: innerJoinFn,
    leftJoin: leftJoinFn,
    execute: executeFn,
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

/**
 * Test-only fixture route — NOT registered in production.
 * Proves the full requireIdentity + requireTenant pipeline.
 */
const testTenantContextRoutes: FastifyPluginAsync = async (app) => {
  app.get(
    "/api/v1/tenant-context",
    { preHandler: [requireIdentity, requireTenant] },
    async (request, reply) => {
      const { user } = request.auth;
      const { institution, membership } = request.tenant;

      return reply.status(200).send({
        success: true,
        data: {
          user: {
            id: user.applicationUserId,
            email: user.email,
          },
          institution: {
            id: institution.id,
            name: institution.name,
            slug: institution.slug,
          },
          membership: {
            id: membership.id,
            status: membership.status,
          },
        },
      });
    },
  );
};

describe("Full HTTP tenant pipeline", () => {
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
    mockDbReturnValue.tenant = MOCK_TENANT;

    mockGetDb.mockReturnValue(buildMockDb());

    app = await buildApp();

    // Register test-only fixture routes (NOT in production)
    await app.register(testTenantContextRoutes);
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

  it("valid JWT + active user + X-Institution-Id → 200 with tenant context", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/tenant-context",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: {
        user: { id: string; email: string };
        institution: { id: string; name: string; slug: string };
        membership: { id: string; status: string };
      };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.user.id).toBe("app-user-001");
    expect(body.data.institution.id).toBe(INST_ID);
    expect(body.data.institution.name).toBe("Test School");
    expect(body.data.membership.status).toBe("active");
  });

  it("missing X-Institution-Id → 400 INSTITUTION_CONTEXT_REQUIRED", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/tenant-context",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(400);
    const body = response.json<{
      success: boolean;
      error: { code: string };
    }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INSTITUTION_CONTEXT_REQUIRED");
  });

  it("malformed UUID → 400 INVALID_INSTITUTION_CONTEXT", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/tenant-context",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": "not-a-uuid",
      },
    });

    expect(response.statusCode).toBe(400);
    const body = response.json<{
      success: boolean;
      error: { code: string };
    }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INVALID_INSTITUTION_CONTEXT");
  });

  it("no matching DB user → 401 (requireIdentity fails before requireTenant)", async () => {
    mockDbReturnValue.user = null;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/tenant-context",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });

    expect(response.statusCode).toBe(401);
    const body = response.json<{
      success: boolean;
      error: { code: string };
    }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACCOUNT_NOT_LINKED");
  });

  it("no matching institution/membership → 403 INSTITUTION_ACCESS_DENIED", async () => {
    mockDbReturnValue.tenant = null;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/tenant-context",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });

    expect(response.statusCode).toBe(403);
    const body = response.json<{
      success: boolean;
      error: { code: string };
    }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INSTITUTION_ACCESS_DENIED");
  });

  it("institution suspended → 403 INSTITUTION_SUSPENDED", async () => {
    mockDbReturnValue.tenant = {
      ...MOCK_TENANT,
      institutionStatus: "suspended",
    };
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/tenant-context",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });

    expect(response.statusCode).toBe(403);
    const body = response.json<{
      success: boolean;
      error: { code: string };
    }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INSTITUTION_SUSPENDED");
  });

  it("membership suspended → 403 MEMBERSHIP_SUSPENDED", async () => {
    mockDbReturnValue.tenant = {
      ...MOCK_TENANT,
      membershipStatus: "suspended",
    };
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/tenant-context",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });

    expect(response.statusCode).toBe(403);
    const body = response.json<{
      success: boolean;
      error: { code: string };
    }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("MEMBERSHIP_SUSPENDED");
  });

  it("GET /api/v1/me still works without X-Institution-Id (no regression)", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { user: { id: string } };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.user.id).toBe("app-user-001");
  });
});
