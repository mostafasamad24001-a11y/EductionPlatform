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
import { requireAuthorization } from "./require-authorization.js";
import { requirePermission } from "./require-permission.js";
import { parsePermissionKey } from "@education-template/shared";

/**
 * Full HTTP RBAC pipeline integration tests.
 *
 * Proves the complete pipeline via Fastify inject:
 * bearer parser → JWT verifier → requireIdentity → requireTenant → requireAuthorization → requirePermission → response.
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
const INST_ID = "550e8400-e29b-41d4-a716-446655440000";
const MEMBERSHIP_ID = "550e8400-e29b-41d4-a716-446655440001";

const { mockDbReturnValue, mockGetDb } = vi.hoisted(() => ({
  mockDbReturnValue: {
    user: null as Record<string, unknown> | null,
    tenant: null as Record<string, unknown> | null,
    authorization: null as Array<{ roleKey: string; permissionKey: string }> | null,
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

const STUDENT_AUTH_ROWS = [
  { roleKey: "student", permissionKey: "users.read" },
  { roleKey: "student", permissionKey: "assignments.read" },
  { roleKey: "student", permissionKey: "assignments.submit" },
  { roleKey: "student", permissionKey: "assessments.read" },
  { roleKey: "student", permissionKey: "assessments.take" },
  { roleKey: "student", permissionKey: "grades.read_own" },
  { roleKey: "student", permissionKey: "content.read" },
  { roleKey: "student", permissionKey: "timetable.read" },
  { roleKey: "student", permissionKey: "notifications.read" },
];

const TEACHER_AUTH_ROWS = [
  { roleKey: "teacher", permissionKey: "users.read" },
  { roleKey: "teacher", permissionKey: "institutions.read" },
  { roleKey: "teacher", permissionKey: "memberships.read" },
  { roleKey: "teacher", permissionKey: "attendance.read" },
  { roleKey: "teacher", permissionKey: "attendance.record" },
  { roleKey: "teacher", permissionKey: "assignments.read" },
  { roleKey: "teacher", permissionKey: "assignments.manage" },
  { roleKey: "teacher", permissionKey: "assessments.read" },
  { roleKey: "teacher", permissionKey: "assessments.manage" },
  { roleKey: "teacher", permissionKey: "grades.read_authorized" },
  { roleKey: "teacher", permissionKey: "grades.manage" },
  { roleKey: "teacher", permissionKey: "content.read" },
  { roleKey: "teacher", permissionKey: "content.manage" },
  { roleKey: "teacher", permissionKey: "timetable.read" },
  { roleKey: "teacher", permissionKey: "notifications.read" },
  { roleKey: "teacher", permissionKey: "reports.read" },
];

function tenantExecuteRow() {
  const tenant = mockDbReturnValue.tenant;
  if (!tenant) return null;
  return {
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
  };
}

function buildMockDb() {
  let executeCount = 0;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db: any = {};

  db.select = vi.fn().mockReturnValue(db);
  db.from = vi.fn().mockReturnValue(db);
  db.where = vi.fn().mockReturnValue(db);
  db.limit = vi.fn().mockImplementation(() => {
    return Promise.resolve(
      mockDbReturnValue.user ? [mockDbReturnValue.user] : [],
    );
  });
  db.innerJoin = vi.fn().mockReturnValue(db);
  db.leftJoin = vi.fn().mockReturnValue(db);

  db.execute = vi.fn().mockImplementation(async () => {
    executeCount++;
    const tenantRow = tenantExecuteRow();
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

  return db;
}

function buildAuthorizationMockDb() {
  let executeCount = 0;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db: any = {};

  db.select = vi.fn().mockReturnValue(db);
  db.from = vi.fn().mockReturnValue(db);
  db.where = vi.fn().mockReturnValue(db);
  db.limit = vi.fn().mockImplementation(() => {
    return Promise.resolve(
      mockDbReturnValue.user ? [mockDbReturnValue.user] : [],
    );
  });
  db.innerJoin = vi.fn().mockReturnValue(db);
  db.leftJoin = vi.fn().mockReturnValue(db);

  db.execute = vi.fn().mockImplementation(async () => {
    executeCount++;
    const tenantRow = tenantExecuteRow();
    if (executeCount === 1) return tenantRow ? [tenantRow] : [];
    if (executeCount === 2) return [{ application_user_id: "app-user-001" }];
    if (executeCount === 3) return [{ request_role: "authenticated" }];
    if (executeCount === 4) return tenantRow ? [tenantRow] : [];
    // applyValidatedTenantContext revalidates the role and membership before
    // writing tenant GUCs. These are separate reads, not the authorization query.
    if (executeCount === 5) return [{ request_role: "authenticated" }];
    if (executeCount === 6) return tenantRow ? [tenantRow] : [];
    if (executeCount === 7) return [];
    if (executeCount !== 8) throw new Error(`Unexpected authorization fixture query #${executeCount}`);
    return (mockDbReturnValue.authorization ?? []).map((row) => ({
      role_key: row.roleKey,
      permission_key: row.permissionKey,
    }));
  });

  return db;
}

/**
 * Test-only fixture routes — NOT registered in production.
 * These prove the full RBAC pipeline without exposing proof endpoints to users.
 */
const testRbacFixtureRoutes: FastifyPluginAsync = async (app) => {
  // Tenant context proof (moved from production — NOT registered in production)
  app.get(
    "/api/v1/tenant-context",
    { preHandler: [requireIdentity, requireTenant] },
    async (request, reply) => {
      const { user } = request.auth;
      const { institution, membership } = request.tenant;

      return reply.status(200).send({
        success: true,
        data: {
          user: { id: user.applicationUserId, email: user.email },
          institution: { id: institution.id, name: institution.name, slug: institution.slug },
          membership: { id: membership.id, status: membership.status },
        },
      });
    },
  );

  // Full authorization context proof
  app.get(
    "/test/authorization-context",
    { preHandler: [requireIdentity, requireTenant, requireAuthorization] },
    async (request, reply) => {
      const { user } = request.auth;
      const { institution, membership } = request.tenant;
      const { roles, permissions } = request.authorization;

      return reply.status(200).send({
        success: true,
        data: {
          user: { id: user.applicationUserId, email: user.email },
          institution: { id: institution.id, name: institution.name, slug: institution.slug },
          membership: { id: membership.id, status: membership.status },
          roles,
          permissions: Array.from(permissions),
        },
      });
    },
  );

  // Permission-protected: content.read
  app.get(
    "/test/content-read",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission(parsePermissionKey("content.read")),
      ],
    },
    async (_request, reply) => {
      return reply.status(200).send({
        success: true,
        data: { message: "content.read granted" },
      });
    },
  );

  // Permission-protected: users.manage (admin-only)
  app.get(
    "/test/users-manage",
    {
      preHandler: [
        requireIdentity,
        requireTenant,
        requireAuthorization,
        requirePermission(parsePermissionKey("users.manage")),
      ],
    },
    async (_request, reply) => {
      return reply.status(200).send({
        success: true,
        data: { message: "users.manage granted" },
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

describe("Full HTTP RBAC pipeline", () => {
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
    mockDbReturnValue.authorization = STUDENT_AUTH_ROWS;

    mockGetDb.mockReturnValue(buildAuthorizationMockDb());

    app = await buildApp();

    // Register test-only fixture routes (NOT in production)
    await app.register(testRbacFixtureRoutes);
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

  it("student with content.read → 200 on /test/content-read", async () => {
    mockDbReturnValue.authorization = STUDENT_AUTH_ROWS;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/test/content-read",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });

    expect(response.statusCode).toBe(200);
    const body = response.json<{ success: boolean; data: { message: string } }>();
    expect(body.success).toBe(true);
    expect(body.data.message).toBe("content.read granted");
  });

  it("student without users.manage → 403 PERMISSION_DENIED on /test/users-manage", async () => {
    mockDbReturnValue.authorization = STUDENT_AUTH_ROWS;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/test/users-manage",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });

    expect(response.statusCode).toBe(403);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("PERMISSION_DENIED");
  });

  it("teacher with content.read → 200 on /test/content-read", async () => {
    mockDbReturnValue.authorization = TEACHER_AUTH_ROWS;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/test/content-read",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });

    expect(response.statusCode).toBe(200);
  });

  it("zero permissions → 403 PERMISSION_DENIED on /test/content-read", async () => {
    mockDbReturnValue.authorization = [];
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/test/content-read",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });

    expect(response.statusCode).toBe(403);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("PERMISSION_DENIED");
  });

  it("authorization-context route returns roles and permissions", async () => {
    mockDbReturnValue.authorization = STUDENT_AUTH_ROWS;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/test/authorization-context",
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
        institution: { id: string };
        membership: { id: string; status: string };
        roles: string[];
        permissions: string[];
      };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.roles).toContain("student");
    expect(body.data.permissions).toContain("users.read");
    expect(body.data.permissions).toContain("content.read");
    expect(body.data.permissions.length).toBe(9);
  });

  it("no tenant context → /test/authorization-context fails at requireTenant", async () => {
    mockDbReturnValue.authorization = STUDENT_AUTH_ROWS;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/test/authorization-context",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(response.statusCode).toBe(400);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INSTITUTION_CONTEXT_REQUIRED");
  });

  it("no authorization rows → /test/content-read fails at requirePermission", async () => {
    mockDbReturnValue.authorization = [];
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/test/content-read",
      headers: {
        authorization: `Bearer ${token}`,
        "x-institution-id": INST_ID,
      },
    });

    expect(response.statusCode).toBe(403);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.error.code).toBe("PERMISSION_DENIED");
  });

  it("GET /api/v1/me still works without X-Institution-Id (no regression)", async () => {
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

  it("GET /api/v1/tenant-context still works (no regression)", async () => {
    mockGetDb.mockReturnValue(buildMockDb());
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
      data: { membership: { status: string } };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.membership.status).toBe("active");
  });
});
