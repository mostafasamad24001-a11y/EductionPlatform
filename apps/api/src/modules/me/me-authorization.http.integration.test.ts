import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import {
  setTestJwksOverride,
  clearTestJwksOverride,
  createTestJwks,
} from "../../auth/jwt-verify.js";
import type { FastifyInstance } from "fastify";

const FAKE_SUPABASE_URL = "https://test-authz.supabase.co";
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

const ADMIN_AUTH_ROWS = [
  { roleKey: "admin", permissionKey: "users.read" },
  { roleKey: "admin", permissionKey: "users.manage" },
  { roleKey: "admin", permissionKey: "institutions.read" },
  { roleKey: "admin", permissionKey: "institutions.manage" },
  { roleKey: "admin", permissionKey: "memberships.read" },
  { roleKey: "admin", permissionKey: "memberships.manage" },
  { roleKey: "admin", permissionKey: "attendance.read" },
  { roleKey: "admin", permissionKey: "attendance.record" },
  { roleKey: "admin", permissionKey: "assignments.read" },
  { roleKey: "admin", permissionKey: "assignments.manage" },
  { roleKey: "admin", permissionKey: "assessments.read" },
  { roleKey: "admin", permissionKey: "assessments.manage" },
  { roleKey: "admin", permissionKey: "grades.read_own" },
  { roleKey: "admin", permissionKey: "grades.read_authorized" },
  { roleKey: "admin", permissionKey: "grades.manage" },
  { roleKey: "admin", permissionKey: "content.read" },
  { roleKey: "admin", permissionKey: "content.manage" },
  { roleKey: "admin", permissionKey: "timetable.read" },
  { roleKey: "admin", permissionKey: "timetable.manage" },
  { roleKey: "admin", permissionKey: "notifications.read" },
  { roleKey: "admin", permissionKey: "notifications.manage" },
  { roleKey: "admin", permissionKey: "reports.read" },
];

function buildAuthorizationMockDb() {
  let executeCount = 0;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db: any = {};

  db.select = vi.fn().mockReturnValue(db);
  db.from = vi.fn().mockReturnValue(db);
  db.where = vi.fn().mockReturnValue(db);
  db.limit = vi.fn().mockImplementation(() => {
    return Promise.resolve(mockDbReturnValue.user ? [mockDbReturnValue.user] : []);
  });
  db.innerJoin = vi.fn().mockReturnValue(db);
  db.leftJoin = vi.fn().mockReturnValue(db);

  db.execute = vi.fn().mockImplementation(async () => {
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

async function createTestJwt(overrides: Record<string, unknown> = {}): Promise<string> {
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

describe("GET /api/v1/me/authorization", () => {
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
    mockDbReturnValue.tenant = MOCK_TENANT;
    mockDbReturnValue.authorization = STUDENT_AUTH_ROWS;
    mockGetDb.mockReturnValue(buildAuthorizationMockDb());
    app = await buildApp();
  });

  afterEach(async () => {
    if (app) await app.close();
    clearTestJwksOverride();
    vi.clearAllMocks();
    if (originalSupabaseUrl === undefined) delete process.env["SUPABASE_URL"];
    else process.env["SUPABASE_URL"] = originalSupabaseUrl;
  });

  it("no Authorization header -> 401 AUTH_MISSING_TOKEN", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/authorization",
      headers: { "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(401);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_MISSING_TOKEN");
  });

  it("invalid JWT -> 401 AUTH_INVALID_TOKEN", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/authorization",
      headers: { authorization: "Bearer not-a-jwt", "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(401);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_INVALID_TOKEN");
  });

  it("no X-Institution-Id -> 400 INSTITUTION_CONTEXT_REQUIRED", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/authorization",
      headers: { authorization: `Bearer ${token}` },
    });
    expect(response.statusCode).toBe(400);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INSTITUTION_CONTEXT_REQUIRED");
  });

  it("invalid UUID -> 400 INVALID_INSTITUTION_CONTEXT", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/authorization",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": "not-a-uuid" },
    });
    expect(response.statusCode).toBe(400);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INVALID_INSTITUTION_CONTEXT");
  });

  it("no matching membership -> 403 INSTITUTION_ACCESS_DENIED", async () => {
    mockDbReturnValue.tenant = null;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/authorization",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(403);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INSTITUTION_ACCESS_DENIED");
  });

  it("suspended membership -> 403 MEMBERSHIP_SUSPENDED", async () => {
    mockDbReturnValue.tenant = { ...MOCK_TENANT, membershipStatus: "suspended" };
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/authorization",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(403);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("MEMBERSHIP_SUSPENDED");
  });

  it("suspended institution -> 403 INSTITUTION_SUSPENDED", async () => {
    mockDbReturnValue.tenant = { ...MOCK_TENANT, institutionStatus: "suspended" };
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/authorization",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(403);
    const body = response.json<{ success: boolean; error: { code: string } }>();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INSTITUTION_SUSPENDED");
  });

  it("valid student request -> 200 with correct shape and 9 permissions", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/authorization",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: {
        institutionId: string;
        membershipId: string;
        roles: string[];
        permissions: string[];
        enabledFeatures: string[];
      };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.institutionId).toBe(INST_ID);
    expect(body.data.membershipId).toBe(MEMBERSHIP_ID);
    expect(body.data.roles).toEqual(["student"]);
    expect(body.data.permissions).toHaveLength(9);
    expect(body.data.permissions).toContain("users.read");
    expect(body.data.permissions).toContain("content.read");
    // No institution_configs row in the fixture → tenant-context defaults
    // to every known feature flag.
    expect(body.data.enabledFeatures).toEqual([
      "announcements",
      "reports",
      "content",
    ]);
  });

  it("institution config feature subset flows through to the response", async () => {
    mockDbReturnValue.tenant = {
      ...MOCK_TENANT,
      enabledFeatures: ["content"],
    };
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/authorization",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { enabledFeatures?: string[] };
    }>();
    expect(body.data.enabledFeatures).toEqual(["content"]);
    mockDbReturnValue.tenant = { ...MOCK_TENANT };
  });

  it("valid admin request -> 200 with admin permissions", async () => {
    mockDbReturnValue.authorization = ADMIN_AUTH_ROWS;
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/authorization",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { roles: string[]; permissions: string[] };
    }>();
    expect(body.success).toBe(true);
    expect(body.data.roles).toEqual(["admin"]);
    expect(body.data.permissions).toContain("users.manage");
    expect(body.data.permissions).toContain("memberships.manage");
  });

  it("response follows success/data envelope", async () => {
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/authorization",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    const body = response.json<{ success: boolean; data: Record<string, unknown> }>();
    expect(body.success).toBe(true);
    expect(body.data).toBeDefined();
    expect(typeof body.data.institutionId).toBe("string");
    expect(typeof body.data.membershipId).toBe("string");
    expect(Array.isArray(body.data.roles)).toBe(true);
    expect(Array.isArray(body.data.permissions)).toBe(true);
  });

  it("empty authorization returns empty arrays", async () => {
    mockDbReturnValue.authorization = [];
    const token = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/me/authorization",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      success: boolean;
      data: { roles: string[]; permissions: string[] };
    }>();
    expect(body.data.roles).toEqual([]);
    expect(body.data.permissions).toEqual([]);
  });
});
