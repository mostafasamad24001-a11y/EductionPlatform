import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";

const FAKE_SUPABASE_URL = "https://test-academic-cohorts.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const COHORT_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const YEAR_ID = "d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f80";
const PROGRAM_ID = "e5f6a7b8-c9d0-4e1f-2a3b-4c5d6e7f8091";
const LEVEL_ID = "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f809102";
const PARENT_COHORT_ID = "b8c9d0e1-f2a3-4b4c-5d6e-7f809102a3b4";
const OTHER_INSTITUTION_ID = "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f";
const USER_ID = "123e4567-e89b-12d3-a456-426614174000";
const DIFFERENT_YEAR_ID = "11111111-1111-1111-1111-111111111111";
const DIFFERENT_PROGRAM_ID = "22222222-2222-2222-2222-222222222222";
const DIFFERENT_LEVEL_ID = "33333333-3333-3333-3333-333333333333";

const {
  mockIdentityUser,
  mockGetDb,
  mockAcademicCohortRepository,
  mockAcademicYearRepository,
  mockAcademicProgramRepository,
  mockAcademicLevelRepository,
} = vi.hoisted(() => ({
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
  mockAcademicCohortRepository: {
    listForInstitution: vi.fn(),
    listByYear: vi.fn(),
    findByIdForInstitution: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    findAncestorsForInstitution: vi.fn(),
  },
  mockAcademicYearRepository: {
    findByIdForInstitution: vi.fn(),
  },
  mockAcademicProgramRepository: {
    findByIdForInstitution: vi.fn(),
  },
  mockAcademicLevelRepository: {
    findByIdForInstitution: vi.fn(),
  },
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("./academic-cohort.repository.js", () => ({
  academicCohortRepository: mockAcademicCohortRepository,
}));

vi.mock("../academic-years/academic-year.repository.js", () => ({
  academicYearRepository: mockAcademicYearRepository,
}));

vi.mock("../academic-programs/academic-program.repository.js", () => ({
  academicProgramRepository: mockAcademicProgramRepository,
}));

vi.mock("../academic-levels/academic-level.repository.js", () => ({
  academicLevelRepository: mockAcademicLevelRepository,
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

const mockYear = {
  id: YEAR_ID,
  institutionId: INSTITUTION_ID,
  name: "2025-2026",
  startDate: "2025-09-01",
  endDate: "2026-06-30",
  status: "active" as const,
  createdAt: new Date("2025-01-01T00:00:00.000Z"),
  updatedAt: new Date("2025-01-01T00:00:00.000Z"),
};

const mockProgram = {
  id: PROGRAM_ID,
  institutionId: INSTITUTION_ID,
  code: "SCI",
  name: "Science",
  description: null,
  status: "active" as const,
  createdAt: new Date("2025-01-01T00:00:00.000Z"),
  updatedAt: new Date("2025-01-01T00:00:00.000Z"),
};

const mockLevel = {
  id: LEVEL_ID,
  institutionId: INSTITUTION_ID,
  academicProgramId: PROGRAM_ID,
  sequence: 1,
  name: "Level 1",
  description: null,
  status: "active" as const,
  createdAt: new Date("2025-01-01T00:00:00.000Z"),
  updatedAt: new Date("2025-01-01T00:00:00.000Z"),
};

const mockParentCohort = {
  id: PARENT_COHORT_ID,
  institutionId: INSTITUTION_ID,
  academicYearId: YEAR_ID,
  academicProgramId: PROGRAM_ID,
  academicLevelId: LEVEL_ID,
  parentCohortId: null,
  name: "Parent",
  capacity: 30,
  status: "active" as const,
  createdAt: new Date("2025-01-01T00:00:00.000Z"),
  updatedAt: new Date("2025-01-01T00:00:00.000Z"),
};

const mockCohort = {
  id: COHORT_ID,
  institutionId: INSTITUTION_ID,
  academicYearId: YEAR_ID,
  academicProgramId: PROGRAM_ID,
  academicLevelId: LEVEL_ID,
  parentCohortId: null,
  name: "Cohort A",
  capacity: 25,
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
      url: "/api/v1/academic-cohorts",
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
      url: "/api/v1/academic-cohorts",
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
      url: `/api/v1/academic-cohorts/${COHORT_ID}`,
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

    mockAcademicCohortRepository.listForInstitution.mockResolvedValueOnce([mockCohort]);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    await app.close();
  });

  it("returns 200 when teacher has academics.read on GET by-id", async () => {
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(mockCohort);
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
      url: `/api/v1/academic-cohorts/${COHORT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(COHORT_ID);
    expect(mockAcademicCohortRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), COHORT_ID, INSTITUTION_ID);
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
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: YEAR_ID, name: "Cohort A" },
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
      url: `/api/v1/academic-cohorts/${COHORT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { name: "Hacked" },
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
      url: `/api/v1/academic-cohorts/${COHORT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });
});

describe("Admin happy paths", () => {
  it("GET list returns 200 with cohorts", async () => {
    mockAcademicCohortRepository.listForInstitution.mockResolvedValueOnce([mockCohort]);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.academicCohorts).toHaveLength(1);
    expect(body.data.academicCohorts[0].id).toBe(COHORT_ID);
    expect(mockAcademicCohortRepository.listForInstitution).toHaveBeenCalledWith(expect.anything(), INSTITUTION_ID);
    await app.close();
  });

  it("GET by ID returns 200 with cohort", async () => {
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(mockCohort);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/academic-cohorts/${COHORT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(COHORT_ID);
    expect(mockAcademicCohortRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), COHORT_ID, INSTITUTION_ID);
    await app.close();
  });

  it("POST create returns 201 with created cohort", async () => {
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicCohortRepository.create.mockResolvedValueOnce(mockCohort);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        academicYearId: YEAR_ID,
        academicProgramId: PROGRAM_ID,
        academicLevelId: LEVEL_ID,
        name: "Cohort A",
        capacity: 25,
      },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(COHORT_ID);
    expect(mockAcademicYearRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), YEAR_ID, INSTITUTION_ID);
    expect(mockAcademicProgramRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), PROGRAM_ID, INSTITUTION_ID);
    expect(mockAcademicLevelRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), LEVEL_ID, INSTITUTION_ID);
    expect(mockAcademicCohortRepository.create).toHaveBeenCalledWith(expect.anything(), {
      institution_id: INSTITUTION_ID,
      academic_year_id: YEAR_ID,
      academic_program_id: PROGRAM_ID,
      academic_level_id: LEVEL_ID,
      parent_cohort_id: null,
      name: "Cohort A",
      capacity: 25,
      status: "active",
    });
    await app.close();
  });

  it("PATCH update returns 200 with updated cohort", async () => {
    const updatedCohort = { ...mockCohort, name: "Updated Cohort" };
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(mockCohort);
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicCohortRepository.update.mockResolvedValueOnce(updatedCohort);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-cohorts/${COHORT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { name: "Updated Cohort" },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.name).toBe("Updated Cohort");
    await app.close();
  });

  it("DELETE returns 200 with deleted true", async () => {
    mockAcademicCohortRepository.delete.mockResolvedValueOnce(true);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/academic-cohorts/${COHORT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.deleted).toBe(true);
    expect(mockAcademicCohortRepository.delete).toHaveBeenCalledWith(expect.anything(), COHORT_ID, INSTITUTION_ID);
    await app.close();
  });
});

describe("Cross-tenant isolation", () => {
  it("GET /:id with other institution returns 404", async () => {
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/academic-cohorts/${COHORT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(mockAcademicCohortRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), COHORT_ID, OTHER_INSTITUTION_ID);
    await app.close();
  });

  it("PATCH /:id with other institution returns 404", async () => {
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-cohorts/${COHORT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
      payload: { name: "Hacked" },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(mockAcademicCohortRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), COHORT_ID, OTHER_INSTITUTION_ID);
    await app.close();
  });

  it("DELETE /:id with other institution returns 404", async () => {
    mockAcademicCohortRepository.delete.mockResolvedValueOnce(false);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/academic-cohorts/${COHORT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(mockAcademicCohortRepository.delete).toHaveBeenCalledWith(expect.anything(), COHORT_ID, OTHER_INSTITUTION_ID);
    await app.close();
  });
});

describe("Domain: Cohort HTTP Domain — Parent Scope", () => {
  it("matching parent succeeds with POST 201", async () => {
    const cohortWithParent = { ...mockCohort, parentCohortId: PARENT_COHORT_ID };
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(mockParentCohort);
    mockAcademicCohortRepository.findAncestorsForInstitution.mockResolvedValueOnce({ ancestorIds: [], cycleDetected: false });
    mockAcademicCohortRepository.create.mockResolvedValueOnce(cohortWithParent);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        academicYearId: YEAR_ID,
        academicProgramId: PROGRAM_ID,
        academicLevelId: LEVEL_ID,
        parentCohortId: PARENT_COHORT_ID,
        name: "Child Cohort",
      },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    await app.close();
  });

  it("different year rejected with POST 409 ACADEMIC_COHORT_PARENT_MISMATCH", async () => {
    const parentDiffYear = { ...mockParentCohort, academicYearId: DIFFERENT_YEAR_ID };
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(parentDiffYear);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        academicYearId: YEAR_ID,
        academicProgramId: PROGRAM_ID,
        academicLevelId: LEVEL_ID,
        parentCohortId: PARENT_COHORT_ID,
        name: "Child Cohort",
      },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_COHORT_PARENT_MISMATCH");
    await app.close();
  });

  it("different program rejected with POST 409 ACADEMIC_COHORT_PARENT_MISMATCH", async () => {
    const parentDiffProgram = { ...mockParentCohort, academicProgramId: DIFFERENT_PROGRAM_ID };
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(parentDiffProgram);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        academicYearId: YEAR_ID,
        academicProgramId: PROGRAM_ID,
        academicLevelId: LEVEL_ID,
        parentCohortId: PARENT_COHORT_ID,
        name: "Child Cohort",
      },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_COHORT_PARENT_MISMATCH");
    await app.close();
  });

  it("different level rejected with POST 409 ACADEMIC_COHORT_PARENT_MISMATCH", async () => {
    const parentDiffLevel = { ...mockParentCohort, academicLevelId: DIFFERENT_LEVEL_ID };
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(parentDiffLevel);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        academicYearId: YEAR_ID,
        academicProgramId: PROGRAM_ID,
        academicLevelId: LEVEL_ID,
        parentCohortId: PARENT_COHORT_ID,
        name: "Child Cohort",
      },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_COHORT_PARENT_MISMATCH");
    await app.close();
  });

  it("NULL program mismatch rejected — parent has null program but child has program", async () => {
    const parentNullProgram = { ...mockParentCohort, academicProgramId: null };
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(parentNullProgram);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        academicYearId: YEAR_ID,
        academicProgramId: PROGRAM_ID,
        academicLevelId: LEVEL_ID,
        parentCohortId: PARENT_COHORT_ID,
        name: "Child Cohort",
      },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_COHORT_PARENT_MISMATCH");
    await app.close();
  });

  it("NULL level mismatch rejected — parent has null level but child has level", async () => {
    const parentNullLevel = { ...mockParentCohort, academicLevelId: null };
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(parentNullLevel);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        academicYearId: YEAR_ID,
        academicProgramId: PROGRAM_ID,
        academicLevelId: LEVEL_ID,
        parentCohortId: PARENT_COHORT_ID,
        name: "Child Cohort",
      },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_COHORT_PARENT_MISMATCH");
    await app.close();
  });
});

describe("Domain: Cohort HTTP Domain — Cycle Detection", () => {
  it("malformed existing ancestry rejected with POST 409 ACADEMIC_COHORT_CYCLE_DETECTED", async () => {
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(mockParentCohort);
    mockAcademicCohortRepository.findAncestorsForInstitution.mockResolvedValueOnce({
      ancestorIds: [],
      cycleDetected: true,
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        academicYearId: YEAR_ID,
        academicProgramId: PROGRAM_ID,
        academicLevelId: LEVEL_ID,
        parentCohortId: PARENT_COHORT_ID,
        name: "Child Cohort",
      },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_COHORT_CYCLE_DETECTED");
    await app.close();
  });

  it("self-parent rejected with PATCH 409 ACADEMIC_COHORT_CYCLE_DETECTED", async () => {
    mockAcademicCohortRepository.findByIdForInstitution
      .mockResolvedValueOnce(mockCohort)
      .mockResolvedValueOnce(mockCohort);
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-cohorts/${COHORT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { parentCohortId: COHORT_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_COHORT_CYCLE_DETECTED");
    await app.close();
  });

  it("two-node cycle rejected with PATCH 409 — child ID appears in parent ancestorIds", async () => {
    mockAcademicCohortRepository.findByIdForInstitution
      .mockResolvedValueOnce(mockCohort)
      .mockResolvedValueOnce(mockParentCohort);
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicCohortRepository.findAncestorsForInstitution.mockResolvedValueOnce({
      ancestorIds: [COHORT_ID],
      cycleDetected: false,
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-cohorts/${COHORT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { parentCohortId: PARENT_COHORT_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_COHORT_CYCLE_DETECTED");
    await app.close();
  });

  it("deeper cycle rejected with PATCH 409 — child ID appears deeper in ancestry", async () => {
    const grandparentId = "c0d1e2f3-a4b5-4c6d-8e7f-9a0b1c2d3e4f";
    const mockGrandparent = { ...mockParentCohort, id: grandparentId, parentCohortId: null };
    mockAcademicCohortRepository.findByIdForInstitution
      .mockResolvedValueOnce(mockCohort)
      .mockResolvedValueOnce(mockGrandparent);
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicCohortRepository.findAncestorsForInstitution.mockResolvedValueOnce({
      ancestorIds: [PARENT_COHORT_ID, COHORT_ID],
      cycleDetected: false,
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-cohorts/${COHORT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { parentCohortId: grandparentId },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_COHORT_CYCLE_DETECTED");
    await app.close();
  });
});

describe("Domain: Cohort HTTP Domain — Archived Resources", () => {
  it("archived year rejected for active child with POST 409 ACADEMIC_ARCHIVED_PARENT", async () => {
    const archivedYear = { ...mockYear, status: "archived" as const };
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(archivedYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        academicYearId: YEAR_ID,
        academicProgramId: PROGRAM_ID,
        academicLevelId: LEVEL_ID,
        name: "Child Cohort",
      },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_ARCHIVED_PARENT");
    await app.close();
  });

  it("archived program rejected with POST 409 ACADEMIC_ARCHIVED_PARENT", async () => {
    const archivedProgram = { ...mockProgram, status: "archived" as const };
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(archivedProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        academicYearId: YEAR_ID,
        academicProgramId: PROGRAM_ID,
        academicLevelId: LEVEL_ID,
        name: "Child Cohort",
      },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_ARCHIVED_PARENT");
    await app.close();
  });

  it("archived level rejected with POST 409 ACADEMIC_ARCHIVED_PARENT", async () => {
    const archivedLevel = { ...mockLevel, status: "archived" as const };
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(archivedLevel);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        academicYearId: YEAR_ID,
        academicProgramId: PROGRAM_ID,
        academicLevelId: LEVEL_ID,
        name: "Child Cohort",
      },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_ARCHIVED_PARENT");
    await app.close();
  });

  it("archived parent cohort rejected with POST 409 ACADEMIC_ARCHIVED_PARENT", async () => {
    const archivedParent = { ...mockParentCohort, status: "archived" as const };
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(archivedParent);
    mockAcademicCohortRepository.findAncestorsForInstitution.mockResolvedValueOnce({
      ancestorIds: [],
      cycleDetected: false,
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        academicYearId: YEAR_ID,
        academicProgramId: PROGRAM_ID,
        academicLevelId: LEVEL_ID,
        parentCohortId: PARENT_COHORT_ID,
        name: "Child Cohort",
      },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_ARCHIVED_PARENT");
    await app.close();
  });
});

describe("Domain: Cohort HTTP Domain — PATCH", () => {
  it("effective-state relationship validation — PATCH changes year, new year loaded and validated", async () => {
    const newYear = { ...mockYear, id: DIFFERENT_YEAR_ID, name: "2026-2027" };
    const updatedCohort = { ...mockCohort, academicYearId: DIFFERENT_YEAR_ID };
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(mockCohort);
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(newYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicCohortRepository.update.mockResolvedValueOnce(updatedCohort);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-cohorts/${COHORT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: DIFFERENT_YEAR_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(mockAcademicYearRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), DIFFERENT_YEAR_ID, INSTITUTION_ID);
    await app.close();
  });
});

describe("Archive transition", () => {
  it("PATCH from active to archived with archived parent succeeds", async () => {
    const archivedParent = { ...mockParentCohort, status: "archived" as const };
    const activeCohort = { ...mockCohort, parentCohortId: PARENT_COHORT_ID, status: "active" as const };
    const archivedCohort = { ...activeCohort, status: "archived" as const };

    mockAcademicCohortRepository.findByIdForInstitution
      .mockResolvedValueOnce(activeCohort)
      .mockResolvedValueOnce(archivedParent);
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicCohortRepository.findAncestorsForInstitution.mockResolvedValueOnce({
      ancestorIds: [],
      cycleDetected: false,
    });
    mockAcademicCohortRepository.update.mockResolvedValueOnce(archivedCohort);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-cohorts/${COHORT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { status: "archived" },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("archived");
    await app.close();
  });
});

describe("Query validation", () => {
  it("GET with invalid academicYearId returns 400", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-cohorts?academicYearId=not-a-uuid",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    await app.close();
  });

  it("POST with invalid body returns 400 VALIDATION_ERROR", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { invalidField: true },
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    await app.close();
  });
});

describe("Not found", () => {
  it("GET /:id with nonexistent ID returns 404", async () => {
    mockAcademicCohortRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-cohorts/00000000-0000-0000-0000-000000000000",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_COHORT_NOT_FOUND");
    expect(mockAcademicCohortRepository.findByIdForInstitution).toHaveBeenCalledWith(expect.anything(), "00000000-0000-0000-0000-000000000000",
      INSTITUTION_ID,
    );
    await app.close();
  });
});

describe("PG error mapping", () => {
  it("POST create with unique_violation (23505) returns 409 CONFLICT", async () => {
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicProgramRepository.findByIdForInstitution.mockResolvedValueOnce(mockProgram);
    mockAcademicLevelRepository.findByIdForInstitution.mockResolvedValueOnce(mockLevel);
    mockAcademicCohortRepository.create.mockImplementationOnce(() => {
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
      url: "/api/v1/academic-cohorts",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        academicYearId: YEAR_ID,
        academicProgramId: PROGRAM_ID,
        academicLevelId: LEVEL_ID,
        name: "Cohort A",
      },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("CONFLICT");
    await app.close();
  });
});
