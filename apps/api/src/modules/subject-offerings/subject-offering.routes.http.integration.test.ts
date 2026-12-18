import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";

const FAKE_SUPABASE_URL = "https://test-subject-offerings.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const OFFERING_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const SUBJECT_ID = "d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f80";
const TERM_ID = "e5f6a7b8-c9d0-4e1f-2a3b-4c5d6e7f8091";
const COHORT_ID = "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f809102";
const YEAR_ID = "b8c9d0e1-f2a3-4b4c-5d6e-7f809102a3b4";
const OTHER_INSTITUTION_ID = "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f";
const USER_ID = "123e4567-e89b-12d3-a456-426614174000";
const DIFFERENT_YEAR_ID = "11111111-1111-1111-1111-111111111111";

const {
  mockIdentityUser,
  mockGetDb,
  mockSubjectOfferingRepository,
  mockSubjectRepository,
  mockAcademicTermRepository,
  mockAcademicCohortRepository,
  mockAssignmentRepository,
  mockExistsAssessmentsForOffering,
  mockGradeItemRepository,
  mockContentRepository,
} = vi.hoisted(() => ({
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
  mockSubjectOfferingRepository: {
    listForInstitution: vi.fn(),
    listByTerm: vi.fn(),
    listByCohort: vi.fn(),
    findByIdForInstitution: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    findByIdForInstitutionLocked: vi.fn(),
    deleteWithExecutor: vi.fn(),
  },
  mockSubjectRepository: {
    findByIdForInstitution: vi.fn(),
  },
  mockAcademicTermRepository: {
    findByIdForInstitution: vi.fn(),
  },
  mockAcademicCohortRepository: {
    findByIdForInstitution: vi.fn(),
  },
  mockAssignmentRepository: { existsForOffering: vi.fn() },
  mockExistsAssessmentsForOffering: vi.fn(),
  mockGradeItemRepository: { existsItemsForOffering: vi.fn() },
  mockContentRepository: { hasItemsForOffering: vi.fn() },
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("./subject-offering.repository.js", () => ({
  subjectOfferingRepository: mockSubjectOfferingRepository,
}));

vi.mock("../subjects/subject.repository.js", () => ({
  subjectRepository: mockSubjectRepository,
}));

vi.mock("../academic-terms/academic-term.repository.js", () => ({
  academicTermRepository: mockAcademicTermRepository,
}));

vi.mock("../academic-cohorts/academic-cohort.repository.js", () => ({
  academicCohortRepository: mockAcademicCohortRepository,
}));

vi.mock("../assignments/assignment.repository.js", () => ({ assignmentRepository: mockAssignmentRepository }));

vi.mock("../assessments/assessment.repository.js", () => ({ existsAssessmentsForOffering: mockExistsAssessmentsForOffering }));

vi.mock("../grades/grade-item.repository.js", () => ({ gradeItemRepository: mockGradeItemRepository }));

vi.mock("../content/content.repository.js", () => ({ contentRepository: mockContentRepository }));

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
  mockSubjectOfferingRepository.findByIdForInstitutionLocked.mockImplementation(
    (db, id, institutionId) =>
      mockSubjectOfferingRepository.findByIdForInstitution(db, id, institutionId),
  );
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
  mockAssignmentRepository.existsForOffering.mockResolvedValue(false);
  mockExistsAssessmentsForOffering.mockResolvedValue(false);
  mockGradeItemRepository.existsItemsForOffering.mockResolvedValue(false);
  mockContentRepository.hasItemsForOffering.mockResolvedValue(false);
});

afterEach(() => {
  clearTestJwksOverride();
});

const mockSubject = {
  id: SUBJECT_ID,
  institutionId: INSTITUTION_ID,
  code: "MATH101",
  name: "Math 101",
  description: null,
  status: "active" as const,
  createdAt: new Date("2025-01-01T00:00:00.000Z"),
  updatedAt: new Date("2025-01-01T00:00:00.000Z"),
};

const mockTerm = {
  id: TERM_ID,
  institutionId: INSTITUTION_ID,
  academicYearId: YEAR_ID,
  sequence: 1,
  name: "Term 1",
  startDate: "2025-09-01",
  endDate: "2025-12-20",
  status: "active" as const,
  createdAt: new Date("2025-01-01T00:00:00.000Z"),
  updatedAt: new Date("2025-01-01T00:00:00.000Z"),
};

const mockCohort = {
  id: COHORT_ID,
  institutionId: INSTITUTION_ID,
  academicYearId: YEAR_ID,
  academicProgramId: "prog-uuid",
  academicLevelId: "level-uuid",
  parentCohortId: null,
  name: "Cohort A",
  capacity: 25,
  status: "active" as const,
  createdAt: new Date("2025-01-01T00:00:00.000Z"),
  updatedAt: new Date("2025-01-01T00:00:00.000Z"),
};

const mockOffering = {
  id: OFFERING_ID,
  institutionId: INSTITUTION_ID,
  subjectId: SUBJECT_ID,
  academicTermId: TERM_ID,
  academicCohortId: COHORT_ID,
  status: "active" as const,
  createdAt: new Date("2025-01-01T00:00:00.000Z"),
  updatedAt: new Date("2025-01-01T00:00:00.000Z"),
};

describe("Auth", () => {
  it("returns 401 when no token is provided", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/subject-offerings",
      headers: { "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(401);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_MISSING_TOKEN");
    await app.close();
  });
});

describe("Permission", () => {
  it("returns 403 when student lacks academics.read on GET", async () => {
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
      url: "/api/v1/subject-offerings",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("returns 403 when student lacks academics.read on GET by-id", async () => {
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
      url: `/api/v1/subject-offerings/${OFFERING_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });
});

describe("Permission", () => {
  it("returns 200 when teacher has academics.read on GET list", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["academics.read"]),
    });

    mockSubjectOfferingRepository.listForInstitution.mockResolvedValueOnce([mockOffering]);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/subject-offerings",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    await app.close();
  });

  it("returns 200 when teacher has academics.read on GET by-id", async () => {
    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValueOnce(mockOffering);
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
      url: `/api/v1/subject-offerings/${OFFERING_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(OFFERING_ID);
    expect(mockSubjectOfferingRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), OFFERING_ID, INSTITUTION_ID);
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
      url: "/api/v1/subject-offerings",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { subjectId: SUBJECT_ID, academicTermId: TERM_ID, academicCohortId: COHORT_ID },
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
      url: `/api/v1/subject-offerings/${OFFERING_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { subjectId: SUBJECT_ID },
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
      url: `/api/v1/subject-offerings/${OFFERING_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });
});

describe("Admin happy paths", () => {
  it("GET list returns 200 with subject offerings", async () => {
    mockSubjectOfferingRepository.listForInstitution.mockResolvedValueOnce([mockOffering]);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/subject-offerings",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.subjectOfferings).toHaveLength(1);
    expect(body.data.subjectOfferings[0].id).toBe(OFFERING_ID);
    expect(mockSubjectOfferingRepository.listForInstitution).toHaveBeenCalledWith(expect.anything(), INSTITUTION_ID);
    await app.close();
  });

  it("GET by ID returns 200 with subject offering", async () => {
    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValueOnce(mockOffering);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/subject-offerings/${OFFERING_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(OFFERING_ID);
    expect(mockSubjectOfferingRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), OFFERING_ID, INSTITUTION_ID);
    await app.close();
  });

  it("POST create returns 201 with created offering", async () => {
    mockSubjectRepository.findByIdForInstitution.mockResolvedValueOnce(mockSubject);
    mockAcademicTermRepository.findByIdForInstitution.mockResolvedValueOnce(mockTerm);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(mockCohort);
    mockSubjectOfferingRepository.create.mockResolvedValueOnce(mockOffering);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/subject-offerings",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { subjectId: SUBJECT_ID, academicTermId: TERM_ID, academicCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(OFFERING_ID);
    expect(mockSubjectOfferingRepository.create).toHaveBeenCalledWith(expect.anything(), {
      institution_id: INSTITUTION_ID,
      subject_id: SUBJECT_ID,
      academic_term_id: TERM_ID,
      academic_cohort_id: COHORT_ID,
      status: "active",
    });
    await app.close();
  });

  it("PATCH update returns 200 with updated offering", async () => {
    const updatedOffering = { ...mockOffering, status: "archived" as const };
    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValueOnce(mockOffering);
    mockSubjectRepository.findByIdForInstitution.mockResolvedValueOnce(mockSubject);
    mockAcademicTermRepository.findByIdForInstitution.mockResolvedValueOnce(mockTerm);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(mockCohort);
    mockSubjectOfferingRepository.update.mockResolvedValueOnce(updatedOffering);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/subject-offerings/${OFFERING_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { status: "archived" },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("archived");
    await app.close();
  });

  it("DELETE returns 200 with deleted true", async () => {
    mockSubjectOfferingRepository.findByIdForInstitutionLocked.mockResolvedValueOnce(mockOffering);
    mockSubjectOfferingRepository.deleteWithExecutor.mockResolvedValueOnce(true);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/subject-offerings/${OFFERING_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.deleted).toBe(true);
    expect(mockSubjectOfferingRepository.deleteWithExecutor).toHaveBeenCalledWith(expect.anything(), OFFERING_ID, INSTITUTION_ID);
    await app.close();
  });
});

describe("Cross-tenant isolation", () => {
  it("GET /:id with other institution returns 404", async () => {
    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/subject-offerings/${OFFERING_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(mockSubjectOfferingRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), OFFERING_ID, OTHER_INSTITUTION_ID);
    await app.close();
  });

  it("PATCH /:id with other institution returns 404", async () => {
    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/subject-offerings/${OFFERING_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
      payload: { status: "archived" },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    await app.close();
  });

  it("DELETE /:id with other institution returns 404", async () => {
    mockSubjectOfferingRepository.findByIdForInstitutionLocked.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/subject-offerings/${OFFERING_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    await app.close();
  });
});

describe("Offering domain validation", () => {
  it("matching term/cohort year succeeds with POST 201", async () => {
    mockSubjectRepository.findByIdForInstitution.mockResolvedValueOnce(mockSubject);
    mockAcademicTermRepository.findByIdForInstitution.mockResolvedValueOnce(mockTerm);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(mockCohort);
    mockSubjectOfferingRepository.create.mockResolvedValueOnce(mockOffering);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/subject-offerings",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { subjectId: SUBJECT_ID, academicTermId: TERM_ID, academicCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    await app.close();
  });

  it("mismatched year rejected with POST 409 SUBJECT_OFFERING_YEAR_MISMATCH", async () => {
    const termDifferentYear = { ...mockTerm, academicYearId: DIFFERENT_YEAR_ID };

    mockSubjectRepository.findByIdForInstitution.mockResolvedValueOnce(mockSubject);
    mockAcademicTermRepository.findByIdForInstitution.mockResolvedValueOnce(termDifferentYear);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(mockCohort);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/subject-offerings",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { subjectId: SUBJECT_ID, academicTermId: TERM_ID, academicCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("SUBJECT_OFFERING_YEAR_MISMATCH");
    await app.close();
  });

  it("PATCH term mismatch rejected with 409 SUBJECT_OFFERING_YEAR_MISMATCH", async () => {
    const termDifferentYear = { ...mockTerm, academicYearId: DIFFERENT_YEAR_ID };

    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValueOnce(mockOffering);
    mockSubjectRepository.findByIdForInstitution.mockResolvedValueOnce(mockSubject);
    mockAcademicTermRepository.findByIdForInstitution.mockResolvedValueOnce(termDifferentYear);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(mockCohort);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/subject-offerings/${OFFERING_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicTermId: TERM_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("SUBJECT_OFFERING_YEAR_MISMATCH");
    await app.close();
  });

  it("PATCH cohort mismatch rejected with 409 SUBJECT_OFFERING_YEAR_MISMATCH", async () => {
    const cohortDifferentYear = { ...mockCohort, academicYearId: DIFFERENT_YEAR_ID };

    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValueOnce(mockOffering);
    mockSubjectRepository.findByIdForInstitution.mockResolvedValueOnce(mockSubject);
    mockAcademicTermRepository.findByIdForInstitution.mockResolvedValueOnce(mockTerm);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(cohortDifferentYear);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/subject-offerings/${OFFERING_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("SUBJECT_OFFERING_YEAR_MISMATCH");
    await app.close();
  });

  it("archived subject rejected for active offering with POST 409 ACADEMIC_ARCHIVED_PARENT", async () => {
    const archivedSubject = { ...mockSubject, status: "archived" as const };

    mockSubjectRepository.findByIdForInstitution.mockResolvedValueOnce(archivedSubject);
    mockAcademicTermRepository.findByIdForInstitution.mockResolvedValueOnce(mockTerm);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(mockCohort);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/subject-offerings",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { subjectId: SUBJECT_ID, academicTermId: TERM_ID, academicCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_ARCHIVED_PARENT");
    await app.close();
  });

  it("archived term rejected for active offering with POST 409 ACADEMIC_ARCHIVED_PARENT", async () => {
    const archivedTerm = { ...mockTerm, status: "archived" as const };

    mockSubjectRepository.findByIdForInstitution.mockResolvedValueOnce(mockSubject);
    mockAcademicTermRepository.findByIdForInstitution.mockResolvedValueOnce(archivedTerm);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(mockCohort);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/subject-offerings",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { subjectId: SUBJECT_ID, academicTermId: TERM_ID, academicCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_ARCHIVED_PARENT");
    await app.close();
  });

  it("archived cohort rejected for active offering with POST 409 ACADEMIC_ARCHIVED_PARENT", async () => {
    const archivedCohort = { ...mockCohort, status: "archived" as const };

    mockSubjectRepository.findByIdForInstitution.mockResolvedValueOnce(mockSubject);
    mockAcademicTermRepository.findByIdForInstitution.mockResolvedValueOnce(mockTerm);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(archivedCohort);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/subject-offerings",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { subjectId: SUBJECT_ID, academicTermId: TERM_ID, academicCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_ARCHIVED_PARENT");
    await app.close();
  });

  it("archived offering may retain archived references with POST 201", async () => {
    const archivedSubject = { ...mockSubject, status: "archived" as const };
    const archivedOffering = { ...mockOffering, status: "archived" as const };

    mockSubjectRepository.findByIdForInstitution.mockResolvedValueOnce(archivedSubject);
    mockAcademicTermRepository.findByIdForInstitution.mockResolvedValueOnce(mockTerm);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(mockCohort);
    mockSubjectOfferingRepository.create.mockResolvedValueOnce(archivedOffering);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/subject-offerings",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { subjectId: SUBJECT_ID, academicTermId: TERM_ID, academicCohortId: COHORT_ID, status: "archived" },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("archived");
    await app.close();
  });
});

describe("Query validation", () => {
  it("GET with invalid academicTermId UUID returns 400", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/subject-offerings?academicTermId=not-a-uuid",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    await app.close();
  });

  it("GET with invalid academicCohortId UUID returns 400", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/subject-offerings?academicCohortId=not-a-uuid",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    await app.close();
  });
});

describe("Not found", () => {
  it("GET /:id with nonexistent ID returns 404", async () => {
    mockSubjectOfferingRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/subject-offerings/00000000-0000-0000-0000-000000000000",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("SUBJECT_OFFERING_NOT_FOUND");
    expect(mockSubjectOfferingRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "00000000-0000-0000-0000-000000000000",
      INSTITUTION_ID,
    );
    await app.close();
  });
});

describe("PG error mapping", () => {
  it("POST create with unique_violation (23505) returns 409 CONFLICT", async () => {
    mockSubjectRepository.findByIdForInstitution.mockResolvedValueOnce(mockSubject);
    mockAcademicTermRepository.findByIdForInstitution.mockResolvedValueOnce(mockTerm);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(mockCohort);
    mockSubjectOfferingRepository.create.mockImplementationOnce(() => {
      const error = new Error("duplicate key value violates unique constraint") as Error & { code: string };
      error.code = "23505";
      throw error;
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/subject-offerings",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { subjectId: SUBJECT_ID, academicTermId: TERM_ID, academicCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("CONFLICT");
    await app.close();
  });

  it("DELETE with foreign_key_violation (23503) returns 409 CONFLICT", async () => {
    mockSubjectOfferingRepository.findByIdForInstitutionLocked.mockResolvedValueOnce(mockOffering);
    mockSubjectOfferingRepository.deleteWithExecutor.mockImplementationOnce(() => {
      const error = new Error("foreign key constraint violates") as Error & { code: string };
      error.code = "23503";
      throw error;
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/subject-offerings/${OFFERING_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("CONFLICT");
    await app.close();
  });
});
