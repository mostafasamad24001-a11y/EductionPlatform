import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";

const FAKE_SUPABASE_URL = "https://test-teaching-assignments.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const OTHER_INSTITUTION_ID = "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f";
const USER_ID = "123e4567-e89b-12d3-a456-426614174000";
const MEMBERSHIP_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const SO_ID = "d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f80";
const TA_ID = "e5f6a7b8-c9d0-4e1f-2a3b-4c5d6e7f8091";

const {
  mockIdentityUser,
  mockGetDb,
  mockTeachingAssignmentRepository,
  mockInstitutionMembershipRepository,
  mockSubjectOfferingRepository,
} = vi.hoisted(() => ({
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
  mockTeachingAssignmentRepository: {
    listForInstitution: vi.fn(),
    findByIdForInstitution: vi.fn(),
    create: vi.fn(),
    deleteForInstitution: vi.fn(),
  },
  mockInstitutionMembershipRepository: {
    findByIdForInstitution: vi.fn(),
  },
  mockSubjectOfferingRepository: {
    findByIdForInstitution: vi.fn(),
  },
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("../teaching-assignments/teaching-assignment.repository.js", () => ({
  teachingAssignmentRepository: mockTeachingAssignmentRepository,
}));

vi.mock("../memberships/institution-membership.repository.js", () => ({
  institutionMembershipRepository: mockInstitutionMembershipRepository,
}));

vi.mock("../subject-offerings/subject-offering.repository.js", () => ({
  subjectOfferingRepository: mockSubjectOfferingRepository,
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

const mockMembership = { id: MEMBERSHIP_ID, institutionId: INSTITUTION_ID, status: "active" };
const mockSo = {
  id: SO_ID,
  institutionId: INSTITUTION_ID,
  subjectId: "subj-001",
  academicTermId: "term-001",
  academicCohortId: "cohort-001",
  status: "active" as const,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};
const mockTa = {
  id: TA_ID,
  institutionId: INSTITUTION_ID,
  institutionMembershipId: MEMBERSHIP_ID,
  subjectOfferingId: SO_ID,
  createdAt: new Date("2025-01-01T00:00:00.000Z"),
  updatedAt: new Date("2025-01-01T00:00:00.000Z"),
};

function setupAdminMocks() {
  mockInstitutionMembershipRepository.findByIdForInstitution.mockResolvedValue(mockMembership);
  mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValue(mockSo);
  mockTeachingAssignmentRepository.findByIdForInstitution.mockResolvedValue(mockTa);
  mockTeachingAssignmentRepository.create.mockResolvedValue(mockTa);
  mockTeachingAssignmentRepository.deleteForInstitution.mockResolvedValue(true);
  mockTeachingAssignmentRepository.listForInstitution.mockResolvedValue([mockTa]);
}

// ─── PERMISSIONS ────────────────────────────────────────────────────

describe("Permission: TA GET uses academics.read, POST/DELETE use academics.manage", () => {
  it("teacher GET list dispatches (academics.read)", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["academics.read"]),
    });
    mockTeachingAssignmentRepository.listForInstitution.mockResolvedValueOnce([mockTa]);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/teaching-assignments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    await app.close();
  });

  it("student GET list → 403", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["student"],
      permissions: new Set(["memberships.read"]),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/teaching-assignments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("teacher GET by-id dispatches (academics.read)", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["academics.read"]),
    });
    mockTeachingAssignmentRepository.findByIdForInstitution.mockResolvedValueOnce(mockTa);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/teaching-assignments/${TA_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    await app.close();
  });

  it("teacher POST → 403 (lacks academics.manage)", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["academics.read"]),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/teaching-assignments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("teacher DELETE → 403", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["academics.read"]),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/teaching-assignments/${TA_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("admin POST dispatches", async () => {
    setupAdminMocks();
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization)
      .mockResolvedValueOnce({ roles: ["admin"], permissions: new Set(["academics.read", "academics.manage"]) })
      .mockResolvedValueOnce({ roles: ["teacher"], permissions: new Set(["academics.read"]) });
    mockTeachingAssignmentRepository.create.mockResolvedValueOnce(mockTa);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/teaching-assignments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(201);
    await app.close();
  });

  it("admin DELETE dispatches", async () => {
    setupAdminMocks();
    mockTeachingAssignmentRepository.deleteForInstitution.mockResolvedValueOnce(true);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/teaching-assignments/${TA_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    await app.close();
  });
});

// ─── CROSS-TENANT ───────────────────────────────────────────────────

describe("Cross-tenant isolation", () => {
  it("GET /:id with other institution returns 404", async () => {
    mockTeachingAssignmentRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/teaching-assignments/${TA_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    await app.close();
  });

  it("DELETE /:id with other institution returns 404", async () => {
    mockTeachingAssignmentRepository.deleteForInstitution.mockResolvedValueOnce(false);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/teaching-assignments/${TA_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    await app.close();
  });
});

// ─── DOMAIN: TEACHING ASSIGNMENT HTTP DOMAIN ────────────────────────

describe("Domain: Teaching Assignment HTTP Domain", () => {
  it("eligible teacher → 201", async () => {
    setupAdminMocks();
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization)
      .mockResolvedValueOnce({ roles: ["admin"], permissions: new Set(["academics.read", "academics.manage"]) })
      .mockResolvedValueOnce({ roles: ["teacher"], permissions: new Set(["academics.read"]) });
    mockTeachingAssignmentRepository.create.mockResolvedValueOnce(mockTa);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/teaching-assignments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.data.id).toBe(TA_ID);
    await app.close();
  });

  it("non-teacher target → 409", async () => {
    setupAdminMocks();
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization)
      .mockResolvedValueOnce({ roles: ["admin"], permissions: new Set(["academics.read", "academics.manage"]) })
      .mockResolvedValueOnce({ roles: ["student"], permissions: new Set(["memberships.read"]) });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/teaching-assignments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("TEACHING_ASSIGNMENT_MEMBERSHIP_NOT_TEACHER");
    await app.close();
  });

  it("admin-only target role → 409", async () => {
    setupAdminMocks();
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization)
      .mockResolvedValueOnce({ roles: ["admin"], permissions: new Set(["academics.read", "academics.manage"]) })
      .mockResolvedValueOnce({ roles: ["admin"], permissions: new Set(["academics.manage"]) });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/teaching-assignments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(409);
    await app.close();
  });

  it("multi-role including teacher succeeds", async () => {
    setupAdminMocks();
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization)
      .mockResolvedValueOnce({ roles: ["admin"], permissions: new Set(["academics.read", "academics.manage"]) })
      .mockResolvedValueOnce({ roles: ["admin", "teacher"], permissions: new Set(["academics.manage"]) });
    mockTeachingAssignmentRepository.create.mockResolvedValueOnce(mockTa);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/teaching-assignments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(201);
    await app.close();
  });

  it("inactive target membership → 409", async () => {
    mockInstitutionMembershipRepository.findByIdForInstitution.mockResolvedValue({ ...mockMembership, status: "suspended" });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/teaching-assignments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("ACADEMIC_PARTICIPATION_MEMBERSHIP_INACTIVE");
    await app.close();
  });

  it("archived offering → 409", async () => {
    setupAdminMocks();
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization)
      .mockResolvedValueOnce({ roles: ["admin"], permissions: new Set(["academics.read", "academics.manage"]) })
      .mockResolvedValueOnce({ roles: ["teacher"], permissions: new Set(["academics.read"]) });
    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValueOnce({ ...mockSo, status: "archived" as const });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/teaching-assignments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("ACADEMIC_ARCHIVED_PARENT");
    await app.close();
  });

  it("duplicate → 409", async () => {
    setupAdminMocks();
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization)
      .mockResolvedValueOnce({ roles: ["admin"], permissions: new Set(["academics.read", "academics.manage"]) })
      .mockResolvedValueOnce({ roles: ["teacher"], permissions: new Set(["academics.read"]) });
    mockTeachingAssignmentRepository.create.mockImplementationOnce(() => {
      const error = new Error("duplicate key") as Error & { code: string };
      error.code = "23505";
      throw error;
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/teaching-assignments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(409);
    await app.close();
  });

  it("DELETE success returns 200", async () => {
    setupAdminMocks();
    mockTeachingAssignmentRepository.deleteForInstitution.mockResolvedValueOnce(true);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/teaching-assignments/${TA_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.deleted).toBe(true);
    await app.close();
  });

  it("filtered list by subjectOfferingId", async () => {
    setupAdminMocks();
    mockTeachingAssignmentRepository.listForInstitution.mockResolvedValueOnce([mockTa]);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/teaching-assignments?subjectOfferingId=${SO_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(mockTeachingAssignmentRepository.listForInstitution).toHaveBeenCalledWith(INSTITUTION_ID, { subjectOfferingId: SO_ID });
    await app.close();
  });

  it("target role resolver called with TARGET membership ID", async () => {
    setupAdminMocks();
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization)
      .mockResolvedValueOnce({ roles: ["admin"], permissions: new Set(["academics.read", "academics.manage"]) })
      .mockResolvedValueOnce({ roles: ["teacher"], permissions: new Set(["academics.read"]) });
    mockTeachingAssignmentRepository.create.mockResolvedValueOnce(mockTa);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    await app.inject({
      method: "POST",
      url: "/api/v1/teaching-assignments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: SO_ID },
    });

    expect(resolveMembershipAuthorization).toHaveBeenCalledWith(MEMBERSHIP_ID);
    await app.close();
  });

  it("GET /:id not found returns 404", async () => {
    mockTeachingAssignmentRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/teaching-assignments/00000000-0000-0000-0000-000000000000`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("TEACHING_ASSIGNMENT_NOT_FOUND");
    await app.close();
  });

  it("POST missing membership returns 404", async () => {
    mockInstitutionMembershipRepository.findByIdForInstitution.mockResolvedValue(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/teaching-assignments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: "00000000-0000-0000-0000-000000000000", subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("INSTITUTION_MEMBERSHIP_NOT_FOUND");
    await app.close();
  });

  it("POST missing offering returns 404", async () => {
    mockInstitutionMembershipRepository.findByIdForInstitution.mockResolvedValue(mockMembership);
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization)
      .mockResolvedValueOnce({ roles: ["admin"], permissions: new Set(["academics.read", "academics.manage"]) })
      .mockResolvedValueOnce({ roles: ["teacher"], permissions: new Set(["academics.read"]) });
    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValue(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/teaching-assignments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, subjectOfferingId: "00000000-0000-0000-0000-000000000000" },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("SUBJECT_OFFERING_NOT_FOUND");
    await app.close();
  });

  it("POST with invalid body returns 400", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/teaching-assignments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { invalidField: true },
    });

    expect(response.statusCode).toBe(400);
    await app.close();
  });

  it("GET :id response shape validated", async () => {
    setupAdminMocks();
    mockTeachingAssignmentRepository.findByIdForInstitution.mockResolvedValueOnce(mockTa);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/teaching-assignments/${TA_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data).toHaveProperty("id");
    expect(body.data).toHaveProperty("institutionId");
    expect(body.data).toHaveProperty("institutionMembershipId");
    expect(body.data).toHaveProperty("subjectOfferingId");
    expect(body.data).toHaveProperty("createdAt");
    expect(body.data).toHaveProperty("updatedAt");
    expect(body.data).not.toHaveProperty("status");
    await app.close();
  });
});
