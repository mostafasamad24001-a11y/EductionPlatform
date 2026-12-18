import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";

const FAKE_SUPABASE_URL = "https://test-offering-enrollments.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const OTHER_INSTITUTION_ID = "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f";
const USER_ID = "123e4567-e89b-12d3-a456-426614174000";
const MEMBERSHIP_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const COHORT_ID = "d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f80";
const AE_ID = "e5f6a7b8-c9d0-4e1f-2a3b-4c5d6e7f8091";
const SO_ID = "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f809102";
const OE_ID = "b8c9d0e1-f2a3-4b4c-5d6e-7f809102a3b4";

const {
  mockIdentityUser,
  mockGetDb,
  mockOfferingEnrollmentRepository,
  mockAcademicEnrollmentRepository,
  mockSubjectOfferingRepository,
  mockInstitutionMembershipRepository,
  mockAssignmentSubmissionRepository,
  mockExistsAttemptsForOfferingEnrollment,
  mockExistsEntriesForOfferingEnrollment,
} = vi.hoisted(() => ({
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
  mockOfferingEnrollmentRepository: {
    listForInstitution: vi.fn(),
    findByIdForInstitution: vi.fn(),
    create: vi.fn(),
    updateStatus: vi.fn(),
    deleteForInstitution: vi.fn(),
    findByIdForInstitutionLocked: vi.fn(),
    deleteForInstitutionWithExecutor: vi.fn(),
  },
  mockAcademicEnrollmentRepository: {
    findByIdForInstitution: vi.fn(),
  },
  mockSubjectOfferingRepository: {
    findByIdForInstitution: vi.fn(),
  },
  mockInstitutionMembershipRepository: {
    findByIdForInstitution: vi.fn(),
  },
  mockAssignmentSubmissionRepository: { existsForOfferingEnrollment: vi.fn() },
  mockExistsAttemptsForOfferingEnrollment: vi.fn(),
  mockExistsEntriesForOfferingEnrollment: vi.fn(),
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("../offering-enrollments/offering-enrollment.repository.js", () => ({
  offeringEnrollmentRepository: mockOfferingEnrollmentRepository,
}));

vi.mock("../academic-enrollments/academic-enrollment.repository.js", () => ({
  academicEnrollmentRepository: mockAcademicEnrollmentRepository,
}));

vi.mock("../subject-offerings/subject-offering.repository.js", () => ({
  subjectOfferingRepository: mockSubjectOfferingRepository,
}));

vi.mock("../memberships/institution-membership.repository.js", () => ({
  institutionMembershipRepository: mockInstitutionMembershipRepository,
}));

vi.mock("../attendance/attendance.repository.js", () => ({
  attendanceRepository: { existsForOfferingEnrollment: vi.fn().mockResolvedValue(false) },
}));

vi.mock("../assignments/assignment-submission.repository.js", () => ({
  assignmentSubmissionRepository: mockAssignmentSubmissionRepository,
}));

vi.mock("../assessments/assessment.repository.js", () => ({
  existsAttemptsForOfferingEnrollment: mockExistsAttemptsForOfferingEnrollment,
}));

vi.mock("../grades/grade-entry.repository.js", () => ({
  existsEntriesForOfferingEnrollment: mockExistsEntriesForOfferingEnrollment,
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
  mockExistsAttemptsForOfferingEnrollment.mockResolvedValue(false);
  mockExistsEntriesForOfferingEnrollment.mockResolvedValue(false);
});

afterEach(() => {
  clearTestJwksOverride();
});

const mockMembership = { id: MEMBERSHIP_ID, institutionId: INSTITUTION_ID, status: "active" };
const mockAe = {
  id: AE_ID,
  institutionId: INSTITUTION_ID,
  institutionMembershipId: MEMBERSHIP_ID,
  academicCohortId: COHORT_ID,
  status: "active" as const,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};
const mockSo = {
  id: SO_ID,
  institutionId: INSTITUTION_ID,
  subjectId: "subj-001",
  academicTermId: "term-001",
  academicCohortId: COHORT_ID,
  status: "active" as const,
  createdAt: new Date("2025-01-01"),
  updatedAt: new Date("2025-01-01"),
};
const mockOe = {
  id: OE_ID,
  institutionId: INSTITUTION_ID,
  academicEnrollmentId: AE_ID,
  institutionMembershipId: MEMBERSHIP_ID,
  subjectOfferingId: SO_ID,
  status: "active" as const,
  createdAt: new Date("2025-01-01T00:00:00.000Z"),
  updatedAt: new Date("2025-01-01T00:00:00.000Z"),
};

function setupAdminMocks() {
  mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValue(mockAe);
  mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValue(mockSo);
  mockInstitutionMembershipRepository.findByIdForInstitution.mockResolvedValue(mockMembership);
  mockOfferingEnrollmentRepository.findByIdForInstitution.mockResolvedValue(mockOe);
  mockOfferingEnrollmentRepository.create.mockResolvedValue(mockOe);
  mockOfferingEnrollmentRepository.updateStatus.mockResolvedValue(mockOe);
  mockOfferingEnrollmentRepository.deleteForInstitution.mockResolvedValue(true);
  mockOfferingEnrollmentRepository.findByIdForInstitutionLocked.mockResolvedValue(mockOe);
  mockOfferingEnrollmentRepository.deleteForInstitutionWithExecutor.mockResolvedValue(true);
  mockOfferingEnrollmentRepository.listForInstitution.mockResolvedValue([mockOe]);
  mockAssignmentSubmissionRepository.existsForOfferingEnrollment.mockResolvedValue(false);
}

// ─── PERMISSIONS ────────────────────────────────────────────────────

describe("Permission: academics.manage required for all OE routes", () => {
  it("teacher GET list → 403", async () => {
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
      url: "/api/v1/offering-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("teacher GET by-id → 403", async () => {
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
      url: `/api/v1/offering-enrollments/${OE_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("teacher POST → 403", async () => {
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
      url: "/api/v1/offering-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("teacher PATCH → 403", async () => {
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
      url: `/api/v1/offering-enrollments/${OE_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { status: "completed" },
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
      url: `/api/v1/offering-enrollments/${OE_ID}`,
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
    mockOfferingEnrollmentRepository.listForInstitution.mockResolvedValueOnce([mockOe]);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/offering-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.offeringEnrollments).toHaveLength(1);
    await app.close();
  });

  it("GET by ID returns 200", async () => {
    setupAdminMocks();
    mockOfferingEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(mockOe);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/offering-enrollments/${OE_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    await app.close();
  });

  it("POST create returns 201", async () => {
    setupAdminMocks();
    mockOfferingEnrollmentRepository.create.mockResolvedValueOnce(mockOe);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/offering-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.data.id).toBe(OE_ID);
    await app.close();
  });

  it("PATCH update returns 200", async () => {
    setupAdminMocks();
    mockOfferingEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(mockOe);
    mockOfferingEnrollmentRepository.updateStatus.mockResolvedValueOnce({ ...mockOe, status: "completed" });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/offering-enrollments/${OE_ID}`,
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
    mockOfferingEnrollmentRepository.findByIdForInstitutionLocked.mockResolvedValueOnce(mockOe);
    mockOfferingEnrollmentRepository.deleteForInstitutionWithExecutor.mockResolvedValueOnce(true);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/offering-enrollments/${OE_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    await app.close();
  });
});

// ─── CROSS-TENANT ───────────────────────────────────────────────────

describe("Cross-tenant isolation", () => {
  it("GET /:id with other institution returns 404", async () => {
    mockOfferingEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/offering-enrollments/${OE_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    await app.close();
  });

  it("PATCH /:id with other institution returns 404", async () => {
    mockOfferingEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/offering-enrollments/${OE_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
      payload: { status: "completed" },
    });

    expect(response.statusCode).toBe(404);
    await app.close();
  });

  it("DELETE /:id with other institution returns 404", async () => {
    mockOfferingEnrollmentRepository.findByIdForInstitutionLocked.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/offering-enrollments/${OE_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    await app.close();
  });
});

// ─── DOMAIN: OFFERING ENROLLMENT HTTP DOMAIN ────────────────────────

describe("Domain: Offering Enrollment HTTP Domain", () => {
  it("cohort mismatch returns 409", async () => {
    setupAdminMocks();
    const aeDiffCohort = { ...mockAe, academicCohortId: "other-cohort" };
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(aeDiffCohort);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/offering-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("OFFERING_ENROLLMENT_COHORT_MISMATCH");
    await app.close();
  });

  it("missing derived membership returns 404", async () => {
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValue(mockSo);
    mockInstitutionMembershipRepository.findByIdForInstitution.mockResolvedValue(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/offering-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("INSTITUTION_MEMBERSHIP_NOT_FOUND");
    await app.close();
  });

  it("active + inactive membership returns 409", async () => {
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValue(mockSo);
    mockInstitutionMembershipRepository.findByIdForInstitution.mockResolvedValue({ ...mockMembership, status: "suspended" });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/offering-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(409);
    await app.close();
  });

  it("historical completed/withdrawn + inactive membership → success", async () => {
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValue(mockSo);
    mockInstitutionMembershipRepository.findByIdForInstitution.mockResolvedValue({ ...mockMembership, status: "archived" });
    mockOfferingEnrollmentRepository.create.mockResolvedValueOnce({ ...mockOe, status: "completed" as const });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/offering-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID, status: "completed" },
    });

    expect(response.statusCode).toBe(201);
    await app.close();
  });

  it("active + completed AE returns 409", async () => {
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValue({ ...mockAe, status: "completed" });
    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValue(mockSo);
    mockInstitutionMembershipRepository.findByIdForInstitution.mockResolvedValue(mockMembership);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/offering-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(409);
    await app.close();
  });

  it("active + archived offering returns 409", async () => {
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValue({ ...mockSo, status: "archived" as const });
    mockInstitutionMembershipRepository.findByIdForInstitution.mockResolvedValue(mockMembership);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/offering-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(409);
    await app.close();
  });

  it("missing AE returns 404", async () => {
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValue(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/offering-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicEnrollmentId: "00000000-0000-0000-0000-000000000000", subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("ACADEMIC_ENROLLMENT_NOT_FOUND");
    await app.close();
  });

  it("missing SO returns 404", async () => {
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValue(mockAe);
    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValue(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/offering-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicEnrollmentId: AE_ID, subjectOfferingId: "00000000-0000-0000-0000-000000000000" },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("SUBJECT_OFFERING_NOT_FOUND");
    await app.close();
  });

  it("active→withdrawn PATCH succeeds", async () => {
    setupAdminMocks();
    mockOfferingEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(mockOe);
    mockOfferingEnrollmentRepository.updateStatus.mockResolvedValueOnce({ ...mockOe, status: "withdrawn" as const });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/offering-enrollments/${OE_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { status: "withdrawn" },
    });

    expect(response.statusCode).toBe(200);
    await app.close();
  });

  it("withdrawn→active PATCH succeeds", async () => {
    setupAdminMocks();
    mockOfferingEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce({ ...mockOe, status: "withdrawn" as const });
    mockOfferingEnrollmentRepository.updateStatus.mockResolvedValueOnce(mockOe);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/offering-enrollments/${OE_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { status: "active" },
    });

    expect(response.statusCode).toBe(200);
    await app.close();
  });

  it("reactivation + inactive membership → 409", async () => {
    setupAdminMocks();
    mockOfferingEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce({ ...mockOe, status: "withdrawn" as const });
    mockInstitutionMembershipRepository.findByIdForInstitution.mockResolvedValueOnce({ ...mockMembership, status: "suspended" });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/offering-enrollments/${OE_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { status: "active" },
    });

    expect(response.statusCode).toBe(409);
    await app.close();
  });

  it("historical PATCH still rejects cohort inconsistency", async () => {
    setupAdminMocks();
    const completedOe = { ...mockOe, status: "completed" as const };
    mockOfferingEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(completedOe);
    const aeDiffCohort = { ...mockAe, academicCohortId: "other-cohort" };
    mockAcademicEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(aeDiffCohort);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/offering-enrollments/${OE_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { status: "withdrawn" },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("OFFERING_ENROLLMENT_COHORT_MISMATCH");
    await app.close();
  });

  it("23505 returns 409 CONFLICT", async () => {
    setupAdminMocks();
    mockOfferingEnrollmentRepository.create.mockImplementationOnce(() => {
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
      url: "/api/v1/offering-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicEnrollmentId: AE_ID, subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(409);
    await app.close();
  });

  it("GET /:id not found returns 404", async () => {
    mockOfferingEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/offering-enrollments/00000000-0000-0000-0000-000000000000`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("OFFERING_ENROLLMENT_NOT_FOUND");
    await app.close();
  });

  it("POST with invalid body returns 400", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/offering-enrollments",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { invalidField: true },
    });

    expect(response.statusCode).toBe(400);
    await app.close();
  });

  it("GET :id response shape validated", async () => {
    setupAdminMocks();
    mockOfferingEnrollmentRepository.findByIdForInstitution.mockResolvedValueOnce(mockOe);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/offering-enrollments/${OE_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data).toHaveProperty("id");
    expect(body.data).toHaveProperty("institutionId");
    expect(body.data).toHaveProperty("academicEnrollmentId");
    expect(body.data).toHaveProperty("institutionMembershipId");
    expect(body.data).toHaveProperty("subjectOfferingId");
    expect(body.data).toHaveProperty("status");
    expect(body.data).toHaveProperty("createdAt");
    expect(body.data).toHaveProperty("updatedAt");
    await app.close();
  });
});
