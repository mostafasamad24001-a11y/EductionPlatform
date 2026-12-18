import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";

const FAKE_SUPABASE_URL = "https://test-academic-enrollments.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const OTHER_INSTITUTION_ID = "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f";
const USER_ID = "123e4567-e89b-12d3-a456-426614174000";
const MEMBERSHIP_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const COHORT_ID = "d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f80";
const YEAR_ID = "e5f6a7b8-c9d0-4e1f-2a3b-4c5d6e7f8091";
const ENROLLMENT_ID = "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f809102";

const {
  mockIdentityUser,
  mockGetDb,
  mockAcademicEnrollmentRepository,
  mockAcademicCohortRepository,
  mockInstitutionMembershipRepository,
} = vi.hoisted(() => ({
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
  mockAcademicEnrollmentRepository: {
    listForInstitution: vi.fn(),
    findByIdForInstitution: vi.fn(),
    findActiveForMembershipAndAcademicYear: vi.fn(),
    create: vi.fn(),
    updateStatus: vi.fn(),
    deleteForInstitution: vi.fn(),
  },
  mockAcademicCohortRepository: {
    findByIdForInstitution: vi.fn(),
  },
  mockInstitutionMembershipRepository: {
    findByIdForInstitution: vi.fn(),
    findByIdForInstitutionForUpdate: vi.fn(),
  },
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("../academic-enrollments/academic-enrollment.repository.js", () => ({
  academicEnrollmentRepository: mockAcademicEnrollmentRepository,
}));

vi.mock("../academic-cohorts/academic-cohort.repository.js", () => ({
  academicCohortRepository: mockAcademicCohortRepository,
}));

vi.mock("../memberships/institution-membership.repository.js", () => ({
  institutionMembershipRepository: mockInstitutionMembershipRepository,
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
const mockCohort = {
  id: COHORT_ID,
  institutionId: INSTITUTION_ID,
  academicYearId: YEAR_ID,
  academicProgramId: null,
  academicLevelId: null,
  parentCohortId: null,
  name: "Cohort A",
  capacity: null,
  status: "active" as const,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};
const mockEnrollment = {
  id: ENROLLMENT_ID,
  institutionId: INSTITUTION_ID,
  institutionMembershipId: MEMBERSHIP_ID,
  academicCohortId: COHORT_ID,
  status: "active" as const,
  createdAt: new Date("2025-01-01T00:00:00.000Z"),
  updatedAt: new Date("2025-01-01T00:00:00.000Z"),
};

function setupAdminMocks() {
  mockInstitutionMembershipRepository.findByIdForInstitution.mockResolvedValue(mockMembership);
  mockInstitutionMembershipRepository.findByIdForInstitutionForUpdate.mockImplementation(
    (_tx, id, institutionId) =>
      mockInstitutionMembershipRepository.findByIdForInstitution(id, institutionId),
  );
  mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValue(mockCohort);
  mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValue(mockEnrollment);
  mockAcademicEnrollmentRepository.create.mockResolvedValue(mockEnrollment);
  mockAcademicEnrollmentRepository.updateStatus.mockResolvedValue(mockEnrollment);
  mockAcademicEnrollmentRepository.deleteForInstitution.mockResolvedValue(true);
  mockAcademicEnrollmentRepository.listForInstitution.mockResolvedValue([mockEnrollment]);
  mockAcademicEnrollmentRepository.findActiveForMembershipAndAcademicYear.mockResolvedValue(null);
}

// ─── AUTH ───────────────────────────────────────────────────────────

describe("Auth", () => {
  it("returns 401 when no token is provided", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-enrollments",
      headers: { "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(401);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_MISSING_TOKEN");
    await app.close();
  });
});

// ─── PERMISSIONS ────────────────────────────────────────────────────

describe("Permission: academics.manage required for all AE routes", () => {
  it("returns 403 when teacher lacks academics.manage on GET list", async () => {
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
      method: "GET",
      url: "/api/v1/academic-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("returns 403 when teacher lacks academics.manage on GET by-id", async () => {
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
      method: "GET",
      url: `/api/v1/academic-enrollments/${ENROLLMENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("returns 403 when teacher lacks academics.manage on POST", async () => {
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
      url: "/api/v1/academic-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("returns 403 when teacher lacks academics.manage on PATCH", async () => {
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
      method: "PATCH",
      url: `/api/v1/academic-enrollments/${ENROLLMENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { status: "completed" },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("returns 403 when teacher lacks academics.manage on DELETE", async () => {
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
      url: `/api/v1/academic-enrollments/${ENROLLMENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });
});

// ─── ADMIN HAPPY PATHS ──────────────────────────────────────────────

describe("Admin happy paths", () => {
  it("GET list returns 200", async () => {
    setupAdminMocks();
    mockAcademicEnrollmentRepository.listForInstitution.mockResolvedValueOnce([mockEnrollment]);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.academicEnrollments).toHaveLength(1);
    await app.close();
  });

  it("GET by ID returns 200", async () => {
    setupAdminMocks();
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(mockEnrollment);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/academic-enrollments/${ENROLLMENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.id).toBe(ENROLLMENT_ID);
    await app.close();
  });

  it("POST create returns 201", async () => {
    setupAdminMocks();
    mockAcademicEnrollmentRepository.create.mockResolvedValueOnce(mockEnrollment);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(ENROLLMENT_ID);
    await app.close();
  });

  it("PATCH update returns 200", async () => {
    setupAdminMocks();
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(mockEnrollment);
    mockAcademicEnrollmentRepository.updateStatus.mockResolvedValueOnce({ ...mockEnrollment, status: "completed" });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-enrollments/${ENROLLMENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { status: "completed" },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.status).toBe("completed");
    await app.close();
  });

  it("DELETE returns 200", async () => {
    setupAdminMocks();
    mockAcademicEnrollmentRepository.deleteForInstitution.mockResolvedValueOnce(true);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/academic-enrollments/${ENROLLMENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.deleted).toBe(true);
    await app.close();
  });
});

// ─── CROSS-TENANT ───────────────────────────────────────────────────

describe("Cross-tenant isolation", () => {
  it("GET /:id with other institution returns 404", async () => {
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/academic-enrollments/${ENROLLMENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(mockAcademicEnrollmentRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), ENROLLMENT_ID, OTHER_INSTITUTION_ID);
    await app.close();
  });

  it("PATCH /:id with other institution returns 404", async () => {
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-enrollments/${ENROLLMENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
      payload: { status: "completed" },
    });

    expect(response.statusCode).toBe(404);
    await app.close();
  });

  it("DELETE /:id with other institution returns 404", async () => {
    mockAcademicEnrollmentRepository.deleteForInstitution.mockResolvedValueOnce(false);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/academic-enrollments/${ENROLLMENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    await app.close();
  });
});

// ─── DOMAIN: ACADEMIC ENROLLMENT HTTP DOMAIN ────────────────────────

describe("Domain: Academic Enrollment HTTP Domain", () => {
  it("inactive membership rejection returns 409", async () => {
    setupAdminMocks();
    mockInstitutionMembershipRepository.findByIdForInstitution.mockResolvedValueOnce({ ...mockMembership, status: "suspended" });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("ACADEMIC_PARTICIPATION_MEMBERSHIP_INACTIVE");
    await app.close();
  });

  it("archived cohort rejection returns 409", async () => {
    setupAdminMocks();
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce({ ...mockCohort, status: "archived" } as never);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("ACADEMIC_ARCHIVED_PARENT");
    await app.close();
  });

  it("active-year conflict returns 409", async () => {
    setupAdminMocks();
    mockAcademicEnrollmentRepository.findActiveForMembershipAndAcademicYear.mockResolvedValueOnce({ ...mockEnrollment, id: "other" } as never);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("ACADEMIC_ENROLLMENT_ACTIVE_YEAR_CONFLICT");
    await app.close();
  });

  it("historical completed create succeeds without active-year check", async () => {
    setupAdminMocks();
    const completedEnrollment = { ...mockEnrollment, status: "completed" as const };
    mockAcademicEnrollmentRepository.create.mockResolvedValueOnce(completedEnrollment);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID, status: "completed" },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.data.status).toBe("completed");
    expect(mockAcademicEnrollmentRepository.findActiveForMembershipAndAcademicYear).not.toHaveBeenCalled();
    await app.close();
  });

  it("active→completed PATCH succeeds", async () => {
    setupAdminMocks();
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(mockEnrollment);
    mockAcademicEnrollmentRepository.updateStatus.mockResolvedValueOnce({ ...mockEnrollment, status: "completed" as const });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-enrollments/${ENROLLMENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { status: "completed" },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.status).toBe("completed");
    await app.close();
  });

  it("completed→active PATCH succeeds when parents valid", async () => {
    setupAdminMocks();
    const completedEnrollment = { ...mockEnrollment, status: "completed" as const };
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(completedEnrollment);
    mockAcademicEnrollmentRepository.updateStatus.mockResolvedValueOnce(mockEnrollment);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-enrollments/${ENROLLMENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { status: "active" },
    });

    expect(response.statusCode).toBe(200);
    await app.close();
  });

  it("completed→active PATCH conflict returns 409", async () => {
    setupAdminMocks();
    const completedEnrollment = { ...mockEnrollment, status: "completed" as const };
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(completedEnrollment);
    mockAcademicEnrollmentRepository.findActiveForMembershipAndAcademicYear.mockResolvedValueOnce({ ...mockEnrollment, id: "other" } as never);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-enrollments/${ENROLLMENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { status: "active" },
    });

    expect(response.statusCode).toBe(409);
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
      url: "/api/v1/academic-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: "00000000-0000-0000-0000-000000000000", academicCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("INSTITUTION_MEMBERSHIP_NOT_FOUND");
    await app.close();
  });

  it("POST missing cohort returns 404", async () => {
    mockInstitutionMembershipRepository.findByIdForInstitution.mockResolvedValue(mockMembership);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValue(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: "00000000-0000-0000-0000-000000000000" },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("ACADEMIC_COHORT_NOT_FOUND");
    await app.close();
  });

  it("DELETE success returns 200", async () => {
    setupAdminMocks();
    mockAcademicEnrollmentRepository.deleteForInstitution.mockResolvedValueOnce(true);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/academic-enrollments/${ENROLLMENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    await app.close();
  });

  it("DELETE 23503 returns 409 CONFLICT", async () => {
    setupAdminMocks();
    mockAcademicEnrollmentRepository.deleteForInstitution.mockImplementationOnce(() => {
      const error = new Error("foreign key") as Error & { code: string };
      error.code = "23503";
      throw error;
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/academic-enrollments/${ENROLLMENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("CONFLICT");
    await app.close();
  });

  it("GET :id response shape validated", async () => {
    setupAdminMocks();
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(mockEnrollment);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/academic-enrollments/${ENROLLMENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data).toHaveProperty("id");
    expect(body.data).toHaveProperty("institutionId");
    expect(body.data).toHaveProperty("institutionMembershipId");
    expect(body.data).toHaveProperty("academicCohortId");
    expect(body.data).toHaveProperty("status");
    expect(body.data).toHaveProperty("createdAt");
    expect(body.data).toHaveProperty("updatedAt");
    await app.close();
  });

  it("POST with invalid body returns 400", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { invalidField: true },
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    await app.close();
  });

  it("GET with invalid query returns 400", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-enrollments?academicCohortId=not-a-uuid",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(400);
    await app.close();
  });

  it("GET /:id not found returns 404", async () => {
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/academic-enrollments/00000000-0000-0000-0000-000000000000`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("ACADEMIC_ENROLLMENT_NOT_FOUND");
    await app.close();
  });

  it("23505 unique violation returns 409 CONFLICT", async () => {
    setupAdminMocks();
    mockAcademicEnrollmentRepository.create.mockImplementationOnce(() => {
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
      url: "/api/v1/academic-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { institutionMembershipId: MEMBERSHIP_ID, academicCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("CONFLICT");
    await app.close();
  });
});
