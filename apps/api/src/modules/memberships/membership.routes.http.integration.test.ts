import { describe, it, expect, vi, beforeEach, afterEach, beforeAll, afterAll } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";
import { buildApp } from "../../app.js";
import type { FastifyInstance } from "fastify";

const FAKE_SUPABASE_URL = "https://test-memberships.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const USER_ID = "123e4567-e89b-12d3-a456-426614174000";
const MEMBERSHIP_ID_A = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const MEMBERSHIP_ID_B = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6f";

const {
  mockIdentityUser,
  mockGetDb,
  mockMembershipIdentityRepository,
} = vi.hoisted(() => ({
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
  mockMembershipIdentityRepository: {
    resolveIdentities: vi.fn(),
    findCandidateMemberships: vi.fn(),
  },
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("./membership-identity.repository.js", () => ({
  membershipIdentityRepository: mockMembershipIdentityRepository,
}));

vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi.fn().mockResolvedValue({
    roles: ["admin"],
    permissions: new Set(["academics.read", "academics.manage"]),
  }),
}));

vi.mock("../../authorization/tenant-context.js", () => ({
  parseInstitutionId: vi.fn().mockImplementation((val: string) => val),
  resolveTenantContext: vi.fn().mockImplementation((_userId: string, institutionId: string) =>
    Promise.resolve({
      institution: { id: institutionId, name: "Test Institution", slug: "test-inst" },
      membership: { id: "actor-membership-001", status: "active" },
    }),
  ),
}));

vi.mock("../../identity/resolve-user.js", () => ({
  resolveApplicationUser: vi.fn().mockImplementation(() => {
    if (mockIdentityUser.current) return Promise.resolve(mockIdentityUser.current);
    throw new Error("No mock user configured");
  }),
}));

let testPrivateKey: jose.CryptoKey;

async function createTestJwt(overrides: Partial<{ sub: string; email: string }> = {}): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload = {
    sub: USER_ID,
    email: "admin@example.com",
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

beforeEach(async () => {
  vi.clearAllMocks();
  process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;
  const { privateKey, publicKey } = await jose.generateKeyPair("ES256");
  testPrivateKey = privateKey;
  const jwks = await createTestJwks(publicKey, "test-key-001");
  setTestJwksOverride(jwks);
  mockIdentityUser.current = {
    id: "app-user-001",
    authUserId: USER_ID,
    email: "admin@example.com",
    displayName: "Admin User",
    preferredLanguage: "en",
    status: "active",
  };
  mockGetDb.mockReturnValue({
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockImplementation(() =>
      Promise.resolve(mockIdentityUser.current ? [mockIdentityUser.current] : []),
    ),
    innerJoin: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
  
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
});

afterEach(() => {
  clearTestJwksOverride();
});

const mockResolvedIdentity = {
  membershipId: MEMBERSHIP_ID_A,
  displayName: "Test User",
  avatarUrl: null,
};

const mockCandidateIdentity = {
  membershipId: MEMBERSHIP_ID_A,
  displayName: "Test User",
  email: "test@example.com",
  avatarUrl: null,
  role: "student",
  status: "active",
};

describe("Membership Identity Routes (HTTP Integration)", () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    // buildApp captures the hosted provider configuration at construction.
    // Set the fake project URL before creating that provider.
    process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;
    app = await buildApp();
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  describe("POST /api/v1/memberships/resolve", () => {
    it("should return 401 without authentication", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        payload: { membershipIds: [MEMBERSHIP_ID_A] },
      });

      expect(response.statusCode).toBe(401);
    });

    it("should return 401 with invalid token", async () => {
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: { authorization: "Bearer invalid-token" },
        payload: { membershipIds: [MEMBERSHIP_ID_A] },
      });

      expect(response.statusCode, response.payload).toBe(401);
    });

    it("should return 403 without academics.read permission", async () => {
      const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
      vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
        roles: ["student"],
        permissions: new Set([]),
      });

      const token = await createTestJwt();
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: { membershipIds: [MEMBERSHIP_ID_A] },
      });

      expect(response.statusCode).toBe(403);
    });

    it("should return 400 for empty membership IDs", async () => {
      const token = await createTestJwt();
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: { membershipIds: [] },
      });

      expect(response.statusCode).toBe(400);
    });

    it("should return 400 for invalid UUID format", async () => {
      const token = await createTestJwt();
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: { membershipIds: ["not-a-uuid"] },
      });

      expect(response.statusCode).toBe(400);
    });

    it("should return 400 when batch exceeds 100 IDs", async () => {
      const token = await createTestJwt();
      const ids = Array.from({ length: 101 }, (_, i) => `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`);
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: { membershipIds: ids },
      });

      expect(response.statusCode).toBe(400);
    });

    it("should resolve valid membership IDs for current tenant", async () => {
      mockMembershipIdentityRepository.resolveIdentities.mockResolvedValue([mockResolvedIdentity]);

      const token = await createTestJwt();
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: { membershipIds: [MEMBERSHIP_ID_A] },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
      expect(body.data.identities).toHaveLength(1);
      expect(body.data.identities[0].membershipId).toBe(MEMBERSHIP_ID_A);
      expect(body.data.identities[0].displayName).toBe("Test User");
    });

    it("should return minimal response shape only", async () => {
      mockMembershipIdentityRepository.resolveIdentities.mockResolvedValue([mockResolvedIdentity]);

      const token = await createTestJwt();
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: { membershipIds: [MEMBERSHIP_ID_A] },
      });

      const body = JSON.parse(response.payload);
      const identity = body.data.identities[0];

      // Allowed fields
      expect(identity).toHaveProperty("membershipId");
      expect(identity).toHaveProperty("displayName");
      expect(identity).toHaveProperty("avatarUrl");

      // Forbidden fields
      expect(identity).not.toHaveProperty("userId");
      expect(identity).not.toHaveProperty("user_id");
      expect(identity).not.toHaveProperty("authUserId");
      expect(identity).not.toHaveProperty("auth_user_id");
      expect(identity).not.toHaveProperty("firstName");
      expect(identity).not.toHaveProperty("lastName");
      expect(identity).not.toHaveProperty("email");
      expect(identity).not.toHaveProperty("permissions");
      expect(identity).not.toHaveProperty("roles");
      expect(identity).not.toHaveProperty("status");
      expect(identity).not.toHaveProperty("phone");
      expect(identity).not.toHaveProperty("preferredLanguage");
      expect(identity).not.toHaveProperty("sessionVersion");
    });

    it("should return empty array for unknown same-tenant IDs", async () => {
      mockMembershipIdentityRepository.resolveIdentities.mockResolvedValue([]);

      const token = await createTestJwt();
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: { membershipIds: ["00000000-0000-0000-0000-999999999999"] },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.identities).toHaveLength(0);
    });

    it("should resolve tenant-scoped identities only (foreign tenant excluded)", async () => {
      mockMembershipIdentityRepository.resolveIdentities.mockResolvedValue([]);

      const token = await createTestJwt();
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: { membershipIds: [MEMBERSHIP_ID_B] },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.identities).toHaveLength(0);
      expect(mockMembershipIdentityRepository.resolveIdentities).toHaveBeenCalledWith(
        [MEMBERSHIP_ID_B],
        INSTITUTION_ID,
      );
    });
  });

  describe("GET /api/v1/memberships/candidates", () => {
    it("should return 401 without authentication", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/memberships/candidates",
      });

      expect(response.statusCode).toBe(401);
    });

    it("should return 401 with invalid token", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/memberships/candidates",
        headers: { authorization: "Bearer invalid-token" },
      });

      expect(response.statusCode, response.payload).toBe(401);
    });

    it("should return 403 without academics.manage permission", async () => {
      const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
      vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
        roles: ["student"],
        permissions: new Set(["academics.read"]),
      });

      const token = await createTestJwt();
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/memberships/candidates",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
      });

      expect(response.statusCode).toBe(403);
    });

    it("should return candidates for current tenant with academics.manage", async () => {
      mockMembershipIdentityRepository.findCandidateMemberships.mockResolvedValue({
        candidates: [mockCandidateIdentity],
        total: 1,
      });

      const token = await createTestJwt();
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/memberships/candidates",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
      expect(body.data.candidates).toHaveLength(1);
      expect(body.data.total).toBe(1);
    });

    it("should return candidate response shape with role and status", async () => {
      mockMembershipIdentityRepository.findCandidateMemberships.mockResolvedValue({
        candidates: [mockCandidateIdentity],
        total: 1,
      });

      const token = await createTestJwt();
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/memberships/candidates",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
      });

      const body = JSON.parse(response.payload);
      const candidate = body.data.candidates[0];

      // Allowed fields
      expect(candidate).toHaveProperty("membershipId");
      expect(candidate).toHaveProperty("displayName");
      expect(candidate).toHaveProperty("email");
      expect(candidate).toHaveProperty("avatarUrl");
      expect(candidate).toHaveProperty("role");
      expect(candidate).toHaveProperty("status");

      // Forbidden fields
      expect(candidate).not.toHaveProperty("userId");
      expect(candidate).not.toHaveProperty("user_id");
      expect(candidate).not.toHaveProperty("authUserId");
      expect(candidate).not.toHaveProperty("auth_user_id");
      expect(candidate).not.toHaveProperty("firstName");
      expect(candidate).not.toHaveProperty("lastName");
      expect(candidate).not.toHaveProperty("permissions");
      expect(candidate).not.toHaveProperty("sessionVersion");
    });

    it("should pass tenant ID from request context, not query param", async () => {
      mockMembershipIdentityRepository.findCandidateMemberships.mockResolvedValue({
        candidates: [],
        total: 0,
      });

      const token = await createTestJwt();
      await app.inject({
        method: "GET",
        url: "/api/v1/memberships/candidates",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
      });

      expect(mockMembershipIdentityRepository.findCandidateMemberships).toHaveBeenCalledWith(
        INSTITUTION_ID,
        expect.anything(),
      );
    });

    it("should enforce limit parameter", async () => {
      mockMembershipIdentityRepository.findCandidateMemberships.mockResolvedValue({
        candidates: [],
        total: 0,
      });

      const token = await createTestJwt();
      await app.inject({
        method: "GET",
        url: "/api/v1/memberships/candidates?limit=10",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
      });

      expect(mockMembershipIdentityRepository.findCandidateMemberships).toHaveBeenCalledWith(
        INSTITUTION_ID,
        expect.objectContaining({ limit: 10 }),
      );
    });
  });

  describe("Historical status resolution", () => {
    it("should resolve same-tenant ACTIVE membership", async () => {
      mockMembershipIdentityRepository.resolveIdentities.mockResolvedValue([
        { membershipId: MEMBERSHIP_ID_A, displayName: "Active User", avatarUrl: null },
      ]);

      const token = await createTestJwt();
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: { membershipIds: [MEMBERSHIP_ID_A] },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.identities).toHaveLength(1);
    });

    it("should resolve same-tenant SUSPENDED membership", async () => {
      mockMembershipIdentityRepository.resolveIdentities.mockResolvedValue([
        { membershipId: MEMBERSHIP_ID_A, displayName: "Suspended User", avatarUrl: null },
      ]);

      const token = await createTestJwt();
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: { membershipIds: [MEMBERSHIP_ID_A] },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.identities).toHaveLength(1);
    });

    it("should resolve same-tenant ARCHIVED membership", async () => {
      mockMembershipIdentityRepository.resolveIdentities.mockResolvedValue([
        { membershipId: MEMBERSHIP_ID_A, displayName: "Archived User", avatarUrl: null },
      ]);

      const token = await createTestJwt();
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: { membershipIds: [MEMBERSHIP_ID_A] },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.identities).toHaveLength(1);
    });

    it("should return empty for foreign-tenant membership", async () => {
      mockMembershipIdentityRepository.resolveIdentities.mockResolvedValue([]);

      const token = await createTestJwt();
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: { membershipIds: [MEMBERSHIP_ID_B] },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.identities).toHaveLength(0);
    });

    it("should return empty for unknown UUID", async () => {
      mockMembershipIdentityRepository.resolveIdentities.mockResolvedValue([]);

      const token = await createTestJwt();
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: { membershipIds: ["00000000-0000-0000-0000-999999999999"] },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.identities).toHaveLength(0);
    });

    it("should handle mixed batch: active + suspended + archived + foreign + unknown", async () => {
      // Only same-tenant memberships resolve; foreign/unknown are silently skipped
      mockMembershipIdentityRepository.resolveIdentities.mockResolvedValue([
        { membershipId: MEMBERSHIP_ID_A, displayName: "Active User", avatarUrl: null },
      ]);

      const token = await createTestJwt();
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: {
          membershipIds: [
            MEMBERSHIP_ID_A,       // same-tenant
            MEMBERSHIP_ID_B,       // foreign-tenant
            "00000000-0000-0000-0000-999999999999", // unknown
          ],
        },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.data.identities).toHaveLength(1);
      expect(body.data.identities[0].membershipId).toBe(MEMBERSHIP_ID_A);
    });

    it("should deduplicate input IDs", async () => {
      mockMembershipIdentityRepository.resolveIdentities.mockResolvedValue([
        { membershipId: MEMBERSHIP_ID_A, displayName: "User", avatarUrl: null },
      ]);

      const token = await createTestJwt();
      await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: { membershipIds: [MEMBERSHIP_ID_A, MEMBERSHIP_ID_A] },
      });

      expect(mockMembershipIdentityRepository.resolveIdentities).toHaveBeenCalledWith(
        [MEMBERSHIP_ID_A],
        INSTITUTION_ID,
      );
    });

    it("should reject batch of 101 IDs", async () => {
      const token = await createTestJwt();
      const ids = Array.from({ length: 101 }, (_, i) =>
        `00000000-0000-0000-0000-${String(i).padStart(12, "0")}`,
      );
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/memberships/resolve",
        headers: {
          authorization: `Bearer ${token}`,
          "x-institution-id": INSTITUTION_ID,
        },
        payload: { membershipIds: ids },
      });

      expect(response.statusCode).toBe(400);
    });
  });
});
