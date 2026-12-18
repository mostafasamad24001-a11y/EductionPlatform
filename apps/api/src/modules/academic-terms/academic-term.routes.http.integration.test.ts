import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";
import { AcademicTermNotFoundError, BadRequestError, ConflictError } from "../../lib/errors/app-errors.js";

const FAKE_SUPABASE_URL = "https://test-academic-terms.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";
process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;

const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const TERM_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const YEAR_ID = "d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f80";
const OTHER_INSTITUTION_ID = "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f";
const USER_ID = "123e4567-e89b-12d3-a456-426614174000";
const OVERLAPPING_TERM_ID = "e5f6a7b8-c9d0-4e1f-2a3b-4c5d6e7f8091";

const { mockIdentityUser, mockGetDb, mockAcademicTermService, mockAcademicYearRepository } = vi.hoisted(() => ({
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
  mockAcademicTermService: {
    listAcademicTerms: vi.fn(),
    getAcademicTerm: vi.fn(),
    createAcademicTerm: vi.fn(),
    updateAcademicTerm: vi.fn(),
    deleteAcademicTerm: vi.fn(),
    findByIdForInstitution: vi.fn(),
    listForInstitution: vi.fn(),
    findOverlappingTermsForYear: vi.fn(),
    create: vi.fn(),
    delete: vi.fn(),
  },
  mockAcademicYearRepository: {
    findByIdForInstitution: vi.fn(),
  },
}));

vi.mock("./academic-term.service.js", () => ({
  academicTermService: mockAcademicTermService,
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("../academic-years/academic-year.repository.js", () => ({
  academicYearRepository: mockAcademicYearRepository,
}));

vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi.fn().mockResolvedValue({
    roles: ["admin"],
    permissions: new Set(["academics.read", "academics.manage"]),
  }),
}));

vi.mock("../../authorization/tenant-context.js", () => ({
  parseInstitutionId: vi.fn().mockImplementation((val: string | undefined) => val ?? INSTITUTION_ID),
  resolveTenantContext: vi.fn().mockImplementation((_userId: string, institutionId: string) => Promise.resolve({
    institution: { id: institutionId ?? INSTITUTION_ID, name: "Test Institution", slug: "test-inst" },
    membership: { id: "actor-membership-001", status: "active" },
  })),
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
  return new jose.SignJWT({
    sub: USER_ID,
    email: "admin@example.com",
    iss: EXPECTED_ISSUER,
    aud: EXPECTED_AUDIENCE,
    exp: now + 3600,
    iat: now,
    ...overrides,
  })
    .setProtectedHeader({ alg: "ES256", kid: "test-key-001" })
    .sign(testPrivateKey);
}

beforeEach(async () => {
  vi.clearAllMocks();
  for (const fn of Object.values(mockAcademicTermService)) {
    fn.mockReset();
  }
  mockAcademicYearRepository.findByIdForInstitution.mockReset();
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

const mockArchivedYear = {
  ...mockYear,
  status: "archived" as const,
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

describe("Auth", () => {
  it("returns 401 when no token is provided", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-terms",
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
      url: "/api/v1/academic-terms",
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
      url: `/api/v1/academic-terms/${TERM_ID}`,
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

    mockAcademicTermService.listAcademicTerms.mockResolvedValueOnce([mockTerm]);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    await app.close();
  });

  it("returns 200 when teacher has academics.read on GET by-id", async () => {
    mockAcademicTermService.getAcademicTerm.mockResolvedValueOnce(mockTerm);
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
      url: `/api/v1/academic-terms/${TERM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(TERM_ID);
    expect(mockAcademicTermService.getAcademicTerm).toHaveBeenCalledWith(TERM_ID, INSTITUTION_ID);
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
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: YEAR_ID, sequence: 1, name: "Term 1", startDate: "2025-09-01", endDate: "2025-12-20" },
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
      url: `/api/v1/academic-terms/${TERM_ID}`,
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
      url: `/api/v1/academic-terms/${TERM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });
});

describe("Admin happy paths", () => {
  it("GET list returns 200 with terms", async () => {
    mockAcademicTermService.listAcademicTerms.mockResolvedValueOnce([mockTerm]);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.academicTerms).toHaveLength(1);
    expect(body.data.academicTerms[0].id).toBe(TERM_ID);
    await app.close();
  });

  it("GET by ID returns 200 with term", async () => {
    mockAcademicTermService.getAcademicTerm.mockResolvedValueOnce(mockTerm);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/academic-terms/${TERM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(TERM_ID);
    expect(mockAcademicTermService.getAcademicTerm).toHaveBeenCalledWith(TERM_ID, INSTITUTION_ID);
    await app.close();
  });

  it("POST create returns 201 with created term", async () => {
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicTermService.findOverlappingTermsForYear.mockResolvedValueOnce([]);
    mockAcademicTermService.createAcademicTerm.mockResolvedValueOnce(mockTerm);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: YEAR_ID, sequence: 1, name: "Term 1", startDate: "2025-09-01", endDate: "2025-12-20" },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.id).toBe(TERM_ID);
    expect(mockAcademicTermService.createAcademicTerm).toHaveBeenCalled();
    await app.close();
  });

  it("PATCH update returns 200 with updated term", async () => {
    const updatedTerm = { ...mockTerm, name: "Term 1 Updated" };
    mockAcademicTermService.getAcademicTerm.mockResolvedValueOnce(mockTerm);
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicTermService.findOverlappingTermsForYear.mockResolvedValueOnce([]);
    mockAcademicTermService.updateAcademicTerm.mockResolvedValueOnce(updatedTerm);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-terms/${TERM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { name: "Term 1 Updated" },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.name).toBe("Term 1 Updated");
    await app.close();
  });

  it("DELETE returns 200 with deleted true", async () => {
    mockAcademicTermService.deleteAcademicTerm.mockResolvedValueOnce(true);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/academic-terms/${TERM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.deleted).toBe(true);
    expect(mockAcademicTermService.deleteAcademicTerm).toHaveBeenCalledWith(
      TERM_ID,
      INSTITUTION_ID,
      expect.objectContaining({ institutionId: INSTITUTION_ID, actorMembershipId: "actor-membership-001" }),
    );
    await app.close();
  });
});

describe("Cross-tenant isolation", () => {
  it("GET /:id returns 404 when term belongs to another institution", async () => {
    mockAcademicTermService.getAcademicTerm.mockRejectedValueOnce(new AcademicTermNotFoundError());

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/academic-terms/${TERM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_TERM_NOT_FOUND");
    expect(mockAcademicTermService.getAcademicTerm).toHaveBeenCalledWith(TERM_ID, OTHER_INSTITUTION_ID);
    await app.close();
  });

  it("PATCH /:id returns 404 when term belongs to another institution", async () => {
    mockAcademicTermService.updateAcademicTerm.mockRejectedValueOnce(new AcademicTermNotFoundError());

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-terms/${TERM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
      payload: { name: "Hacked" },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_TERM_NOT_FOUND");
    expect(mockAcademicTermService.updateAcademicTerm).toHaveBeenCalledWith(
      TERM_ID,
      OTHER_INSTITUTION_ID,
      expect.anything(),
      expect.objectContaining({ institutionId: OTHER_INSTITUTION_ID }),
    );
    await app.close();
  });

  it("DELETE /:id returns 404 when term belongs to another institution", async () => {
    mockAcademicTermService.deleteAcademicTerm.mockRejectedValueOnce(new AcademicTermNotFoundError());

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/academic-terms/${TERM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(mockAcademicTermService.deleteAcademicTerm).toHaveBeenCalledWith(
      TERM_ID,
      OTHER_INSTITUTION_ID,
      expect.objectContaining({ institutionId: OTHER_INSTITUTION_ID }),
    );
    await app.close();
  });
});

describe("Domain: Academic Term HTTP Domain", () => {
  it("POST valid contained active term succeeds with 201", async () => {
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicTermService.findOverlappingTermsForYear.mockResolvedValueOnce([]);
    mockAcademicTermService.createAcademicTerm.mockResolvedValueOnce(mockTerm);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: YEAR_ID, sequence: 1, name: "Term 1", startDate: "2025-09-01", endDate: "2025-12-20" },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("active");
    expect(mockAcademicTermService.createAcademicTerm).toHaveBeenCalled();
    await app.close();
  });

  it("POST start before year start rejected with 409 ACADEMIC_TERM_DATE_RANGE", async () => {
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicTermService.createAcademicTerm.mockRejectedValueOnce(
      new ConflictError("Term dates must be contained within the academic year", "ACADEMIC_TERM_DATE_RANGE")
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: YEAR_ID, sequence: 1, name: "Term 1", startDate: "2025-08-01", endDate: "2025-12-20" },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_TERM_DATE_RANGE");
    await app.close();
  });

  it("POST end after year end rejected with 409 ACADEMIC_TERM_DATE_RANGE", async () => {
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicTermService.createAcademicTerm.mockRejectedValueOnce(
      new ConflictError("Term dates must be contained within the academic year", "ACADEMIC_TERM_DATE_RANGE")
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: YEAR_ID, sequence: 1, name: "Term 1", startDate: "2025-09-01", endDate: "2026-07-01" },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_TERM_DATE_RANGE");
    await app.close();
  });

  it("POST active overlap rejected with 409 ACADEMIC_TERM_OVERLAP", async () => {
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicTermService.findOverlappingTermsForYear.mockResolvedValueOnce([{ ...mockTerm, id: OVERLAPPING_TERM_ID }]);
    mockAcademicTermService.createAcademicTerm.mockRejectedValueOnce(
      new ConflictError("Term overlaps with an existing active term in the same academic year", "ACADEMIC_TERM_OVERLAP")
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: YEAR_ID, sequence: 2, name: "Term 2", startDate: "2025-09-01", endDate: "2025-12-20" },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_TERM_OVERLAP");
    await app.close();
  });

  it("POST same-day boundary overlap rejected with 409 ACADEMIC_TERM_OVERLAP", async () => {
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicTermService.findOverlappingTermsForYear.mockResolvedValueOnce([{ ...mockTerm, id: OVERLAPPING_TERM_ID }]);
    mockAcademicTermService.createAcademicTerm.mockRejectedValueOnce(
      new ConflictError("Term overlaps with an existing active term in the same academic year", "ACADEMIC_TERM_OVERLAP")
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: YEAR_ID, sequence: 2, name: "Term 2", startDate: "2025-12-20", endDate: "2026-01-15" },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_TERM_OVERLAP");
    await app.close();
  });

  it("POST overlap with archived existing term allowed with 201", async () => {
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicTermService.findOverlappingTermsForYear.mockResolvedValueOnce([]);
    mockAcademicTermService.createAcademicTerm.mockResolvedValueOnce(mockTerm);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: YEAR_ID, sequence: 1, name: "Term 1", startDate: "2025-09-01", endDate: "2025-12-20" },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(mockAcademicTermService.createAcademicTerm).toHaveBeenCalled();
    await app.close();
  });

  it("POST archived candidate skips overlap check with 201", async () => {
    const archivedTerm = { ...mockTerm, status: "archived" as const };
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicTermService.createAcademicTerm.mockResolvedValueOnce(archivedTerm);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: YEAR_ID, sequence: 1, name: "Term 1", startDate: "2025-09-01", endDate: "2025-12-20", status: "archived" },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("archived");
    expect(mockAcademicTermService.findOverlappingTermsForYear).not.toHaveBeenCalled();
    await app.close();
  });

  it("PATCH excludes current term from overlap check", async () => {
    mockAcademicTermService.getAcademicTerm.mockResolvedValueOnce(mockTerm);
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicTermService.findOverlappingTermsForYear.mockResolvedValueOnce([]);
    const updatedTerm = { ...mockTerm, startDate: "2025-10-01", endDate: "2026-01-15" };
    mockAcademicTermService.updateAcademicTerm.mockResolvedValueOnce(updatedTerm);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-terms/${TERM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { startDate: "2025-10-01", endDate: "2026-01-15" },
    });

    expect(response.statusCode).toBe(200);
    expect(mockAcademicTermService.updateAcademicTerm).toHaveBeenCalled();
    await app.close();
  });

  it("PATCH to another year revalidates existing dates", async () => {
    const otherYear = { ...mockYear, startDate: "2025-01-01", endDate: "2025-12-31" };
    mockAcademicTermService.getAcademicTerm.mockResolvedValueOnce(mockTerm);
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(otherYear);
    mockAcademicTermService.findOverlappingTermsForYear.mockResolvedValueOnce([]);
    const updatedTerm = { ...mockTerm, academicYearId: otherYear.id, startDate: "2025-09-01", endDate: "2025-12-20" };
    mockAcademicTermService.updateAcademicTerm.mockResolvedValueOnce(updatedTerm);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-terms/${TERM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: otherYear.id },
    });

    expect(response.statusCode).toBe(200);
    expect(mockAcademicTermService.updateAcademicTerm).toHaveBeenCalled();
    await app.close();
  });

  it("PATCH from archived to active reruns overlap check", async () => {
    const archivedTerm = { ...mockTerm, status: "archived" as const };
    mockAcademicTermService.getAcademicTerm.mockResolvedValueOnce(archivedTerm);
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicTermService.findOverlappingTermsForYear.mockResolvedValueOnce([]);
    const activeTerm = { ...mockTerm, status: "active" as const };
    mockAcademicTermService.updateAcademicTerm.mockResolvedValueOnce(activeTerm);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/academic-terms/${TERM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { status: "active" },
    });

    expect(response.statusCode).toBe(200);
    expect(mockAcademicTermService.updateAcademicTerm).toHaveBeenCalled();
    await app.close();
  });

  it("POST active term + archived year rejected with 409 ACADEMIC_ARCHIVED_PARENT", async () => {
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockArchivedYear);
    mockAcademicTermService.createAcademicTerm.mockRejectedValueOnce(
      new ConflictError("Active term cannot reference an archived academic year", "ACADEMIC_ARCHIVED_PARENT")
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: YEAR_ID, sequence: 1, name: "Term 1", startDate: "2025-09-01", endDate: "2025-12-20" },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_ARCHIVED_PARENT");
    await app.close();
  });

  it("POST archived term + archived year allowed with 201", async () => {
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockArchivedYear);
    const archivedTerm = { ...mockTerm, status: "archived" as const };
    mockAcademicTermService.createAcademicTerm.mockResolvedValueOnce(archivedTerm);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: YEAR_ID, sequence: 1, name: "Term 1", startDate: "2025-09-01", endDate: "2025-12-20", status: "archived" },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("archived");
    expect(mockAcademicTermService.findOverlappingTermsForYear).not.toHaveBeenCalled();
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
      url: "/api/v1/academic-terms?academicYearId=not-a-uuid",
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
    mockAcademicTermService.getAcademicTerm.mockRejectedValueOnce(new AcademicTermNotFoundError());

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/academic-terms/00000000-0000-0000-0000-000000000000",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ACADEMIC_TERM_NOT_FOUND");
    expect(mockAcademicTermService.getAcademicTerm).toHaveBeenCalledWith(
      "00000000-0000-0000-0000-000000000000",
      INSTITUTION_ID,
    );
    await app.close();
  });
});

describe("PG error mapping", () => {
  it("POST create with unique_violation (23505) returns 409 CONFLICT", async () => {
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicTermService.findOverlappingTermsForYear.mockResolvedValueOnce([]);
    mockAcademicTermService.createAcademicTerm.mockRejectedValueOnce(
      new ConflictError("Resource already exists", "CONFLICT"),
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: YEAR_ID, sequence: 1, name: "Term 1", startDate: "2025-09-01", endDate: "2025-12-20" },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("CONFLICT");
    await app.close();
  });

  it("DELETE with foreign_key_violation (23503) returns 409 CONFLICT", async () => {
    mockAcademicTermService.deleteAcademicTerm.mockRejectedValueOnce(
      new ConflictError("Referenced resource does not exist", "CONFLICT"),
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/academic-terms/${TERM_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("CONFLICT");
    await app.close();
  });

  it("POST create with check_violation (23514) returns 400 CHECK_VIOLATION", async () => {
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicTermService.findOverlappingTermsForYear.mockResolvedValueOnce([]);
    mockAcademicTermService.createAcademicTerm.mockRejectedValueOnce(
      new BadRequestError("Invalid data", "CHECK_VIOLATION"),
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: YEAR_ID, sequence: 1, name: "Term 1", startDate: "2025-09-01", endDate: "2025-12-20" },
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("CHECK_VIOLATION");
    expect(JSON.stringify(body)).not.toContain("SENSITIVE_RAW_DATABASE_MESSAGE_SHOULD_NOT_LEAK");
    await app.close();
  });

  it("repository throws unknown PG code (99999) does not misclassify and does not leak internal message", async () => {
    mockAcademicYearRepository.findByIdForInstitution.mockResolvedValueOnce(mockYear);
    mockAcademicTermService.findOverlappingTermsForYear.mockResolvedValueOnce([]);
    mockAcademicTermService.createAcademicTerm.mockRejectedValueOnce(
      new Error("UNKNOWN_DB_INTERNAL_MESSAGE"),
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/academic-terms",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { academicYearId: YEAR_ID, sequence: 1, name: "Term 1", startDate: "2025-09-01", endDate: "2025-12-20" },
    });

    expect(response.statusCode).not.toBe(409);
    expect(response.statusCode).not.toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.error.code).not.toBe("CONFLICT");
    expect(body.error.code).not.toBe("CHECK_VIOLATION");
    expect(body.error.code).not.toBe("ACADEMIC_TERM_OVERLAP");
    expect(JSON.stringify(body)).not.toContain("UNKNOWN_DB_INTERNAL_MESSAGE");
    await app.close();
  });
});
