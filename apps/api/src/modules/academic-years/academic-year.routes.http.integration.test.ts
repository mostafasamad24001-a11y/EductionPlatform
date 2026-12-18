import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";
import { AcademicYearNotFoundError } from "../../lib/errors/app-errors.js";

const FAKE_SUPABASE_URL = "https://test-academic-years.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";
process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;

const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const YEAR_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const USER_ID = "123e4567-e89b-12d3-a456-426614174000";

const {
  mockYearService,
  mockIdentityUser,
  mockGetDb,
} = vi.hoisted(() => ({
  mockYearService: {
    listAcademicYears: vi.fn(),
    getAcademicYear: vi.fn(),
    createAcademicYear: vi.fn(),
    updateAcademicYear: vi.fn(),
    deleteAcademicYear: vi.fn(),
  },
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
}));

vi.mock("./academic-year.service.js", () => ({
  academicYearService: mockYearService,
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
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
  const payload = {
    sub: overrides.sub ?? USER_ID,
    email: overrides.email ?? "test-academic-years@example.com",
    iss: EXPECTED_ISSUER,
    aud: EXPECTED_AUDIENCE,
    exp: now + 3600,
    iat: now,
  };
  return new jose.SignJWT(payload)
    .setProtectedHeader({ alg: "ES256", kid: "test-key-academic-years-001" })
    .sign(testPrivateKey);
}

function createAuthHeaders(token: string) {
  return { authorization: `Bearer ${token}` };
}

let adminToken: string;
let adminHeaders: Record<string, string>;
let teacherToken: string;
let teacherHeaders: Record<string, string>;

const mockYearRecord = {
    id: YEAR_ID,
    institutionId: INSTITUTION_ID,
    name: "2025-2026",
    startDate: "2025-09-01",
    endDate: "2026-06-30",
    status: "active" as const,
    lifecycleStatus: "current" as const,
    createdAt: new Date("2025-01-01"),
    updatedAt: new Date("2025-01-01"),
  };

describe("Academic Year HTTP Integration", () => {
  let app: Awaited<ReturnType<typeof import("../../app.js").buildApp>>;

  beforeEach(async () => {
    vi.clearAllMocks();

    mockIdentityUser.current = {
      id: USER_ID,
      authUserId: USER_ID,
      email: "test-academic-years@example.com",
      displayName: "Test User",
      firstName: "Test",
      lastName: "User",
      preferredLanguage: "en",
      status: "active",
    };

    mockGetDb.mockReturnValue({
      select: vi.fn().mockReturnThis(),
      from: vi.fn().mockReturnThis(),
      innerJoin: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      offset: vi.fn().mockReturnThis(),
      execute: vi.fn().mockResolvedValue([]),
      then: vi.fn().mockImplementation((resolve: (value: unknown[]) => void) => resolve([])),
    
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

    const { buildApp } = await import("../../app.js");
    app = await buildApp();
    await app.ready();

    const { privateKey, publicKey } = await jose.generateKeyPair("ES256");
    testPrivateKey = privateKey;
    const jwks = await createTestJwks(publicKey, "test-key-academic-years-001");
    setTestJwksOverride(jwks);

    adminToken = await createTestJwt({ sub: USER_ID, email: "admin@test.com" });
    adminHeaders = createAuthHeaders(adminToken);
    teacherToken = await createTestJwt({ sub: USER_ID, email: "teacher@test.com" });
    teacherHeaders = createAuthHeaders(teacherToken);
  });

  afterAll(async () => {
    clearTestJwksOverride();
    await app.close();
  });

  describe("auth", () => {
    it("returns 401 when no token is provided", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/academic-years",
        headers: { "x-institution-id": INSTITUTION_ID },
      });

      expect(response.statusCode).toBe(401);
      expect(JSON.parse(response.payload).error.code).toBe("AUTH_MISSING_TOKEN");
    });
  });

  describe("permission: student GET denial", () => {
    it("returns 403 when user lacks academics.read on GET list", async () => {
      const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
      vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
        roles: ["student"],
        permissions: new Set(["memberships.read"]),
      });

      const response = await app.inject({
        method: "GET",
        url: "/api/v1/academic-years",
        headers: teacherHeaders,
      });

      expect(response.statusCode).toBe(403);
    });

    it("returns 403 when user lacks academics.read on GET by-id", async () => {
      const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
      vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
        roles: ["student"],
        permissions: new Set(["memberships.read"]),
      });

      const response = await app.inject({
        method: "GET",
        url: `/api/v1/academic-years/${YEAR_ID}`,
        headers: teacherHeaders,
      });

      expect(response.statusCode).toBe(403);
    });
  });

  describe("permission: teacher GET uses academics.read", () => {
    it("returns 200 when user has academics.read on GET list", async () => {
      mockYearService.listAcademicYears.mockResolvedValue([mockYearRecord]);

      const response = await app.inject({
        method: "GET",
        url: "/api/v1/academic-years",
        headers: teacherHeaders,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
      expect(body.data.academicYears).toHaveLength(1);
      expect(mockYearService.listAcademicYears).toHaveBeenCalledWith(INSTITUTION_ID);
    });

    it("returns 200 when user has academics.read on GET by-id", async () => {
      mockYearService.getAcademicYear.mockResolvedValue(mockYearRecord);

      const response = await app.inject({
        method: "GET",
        url: `/api/v1/academic-years/${YEAR_ID}`,
        headers: teacherHeaders,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
      expect(body.data.id).toBe(YEAR_ID);
      expect(mockYearService.getAcademicYear).toHaveBeenCalledWith(YEAR_ID, INSTITUTION_ID);
    });
  });

  describe("permission: teacher WRITE denial", () => {
    it("returns 403 when user lacks academics.manage on POST", async () => {
      const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
      vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
        roles: ["teacher"],
        permissions: new Set(["academics.read"]),
      });

      const response = await app.inject({
        method: "POST",
        url: "/api/v1/academic-years",
        headers: teacherHeaders,
        payload: {
          name: "2026-2027",
          startDate: "2026-09-01",
          endDate: "2027-06-30",
          status: "active",
        },
      });

      expect(response.statusCode).toBe(403);
    });

    it("returns 403 when user lacks academics.manage on PATCH", async () => {
      const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
      vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
        roles: ["teacher"],
        permissions: new Set(["academics.read"]),
      });

      const response = await app.inject({
        method: "PATCH",
        url: `/api/v1/academic-years/${YEAR_ID}`,
        headers: teacherHeaders,
        payload: { name: "Hacked" },
      });

      expect(response.statusCode).toBe(403);
    });

    it("returns 403 when user lacks academics.manage on DELETE", async () => {
      const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
      vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
        roles: ["teacher"],
        permissions: new Set(["academics.read"]),
      });

      const response = await app.inject({
        method: "DELETE",
        url: `/api/v1/academic-years/${YEAR_ID}`,
        headers: teacherHeaders,
      });

      expect(response.statusCode).toBe(403);
    });
  });

  describe("rollover administration permission", () => {
    it("denies teachers without academics.manage access to preview and execute", async () => {
      const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
      const { academicYearRolloverService } = await import("./academic-year-rollover.service.js");
      const previewSpy = vi.spyOn(academicYearRolloverService, "previewRollover");
      const executeSpy = vi.spyOn(academicYearRolloverService, "executeRollover");
      vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
        roles: ["teacher"],
        permissions: new Set(["academics.read"]),
      });
      vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
        roles: ["teacher"],
        permissions: new Set(["academics.read"]),
      });
      const payload = {
        sourceAcademicYearId: YEAR_ID,
        destinationAcademicYearId: "c3d4e5f6-a7b8-49c0-9d1e-2f3a4b5c6d7e",
      };

      const preview = await app.inject({
        method: "POST",
        url: "/api/v1/academic-years/rollover/preview",
        headers: teacherHeaders,
        payload,
      });
      const execute = await app.inject({
        method: "POST",
        url: "/api/v1/academic-years/rollover",
        headers: teacherHeaders,
        payload: { ...payload, previewHash: "a".repeat(64) },
      });

      expect(preview.statusCode).toBe(403);
      expect(execute.statusCode).toBe(403);
      expect(previewSpy).not.toHaveBeenCalled();
      expect(executeSpy).not.toHaveBeenCalled();
      previewSpy.mockRestore();
      executeSpy.mockRestore();
    });

    it("does not let a platform role bypass tenant academic permission", async () => {
      const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
      const { academicYearRolloverService } = await import("./academic-year-rollover.service.js");
      const executeSpy = vi.spyOn(academicYearRolloverService, "executeRollover");
      vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
        roles: ["platform_admin"],
        permissions: new Set(["institutions.manage"]),
      });

      const response = await app.inject({
        method: "POST",
        url: "/api/v1/academic-years/rollover",
        headers: adminHeaders,
        payload: {
          sourceAcademicYearId: YEAR_ID,
          destinationAcademicYearId: "c3d4e5f6-a7b8-49c0-9d1e-2f3a4b5c6d7e",
          previewHash: "b".repeat(64),
        },
      });

      expect(response.statusCode).toBe(403);
      expect(executeSpy).not.toHaveBeenCalled();
      executeSpy.mockRestore();
    });
  });

  describe("admin happy paths", () => {
    beforeEach(() => {
      mockYearService.createAcademicYear.mockResolvedValue(mockYearRecord);
      mockYearService.deleteAcademicYear.mockResolvedValue(undefined);
    });

    it("GET /api/v1/academic-years returns list", async () => {
      mockYearService.listAcademicYears.mockResolvedValue([mockYearRecord]);

      const response = await app.inject({
        method: "GET",
        url: "/api/v1/academic-years",
        headers: adminHeaders,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
      expect(body.data.academicYears).toHaveLength(1);
      expect(body.data.academicYears[0].id).toBe(YEAR_ID);
    });

    it("GET /api/v1/academic-years/:id returns single year", async () => {
      mockYearService.getAcademicYear.mockResolvedValue(mockYearRecord);

      const response = await app.inject({
        method: "GET",
        url: `/api/v1/academic-years/${YEAR_ID}`,
        headers: adminHeaders,
      });

      expect(response.statusCode).toBe(200);
      expect(JSON.parse(response.payload).data.id).toBe(YEAR_ID);
    });

    it("POST /api/v1/academic-years creates and returns 201", async () => {
      mockYearService.getAcademicYear.mockResolvedValue(mockYearRecord);
      const response = await app.inject({
        method: "POST",
        url: "/api/v1/academic-years",
        headers: adminHeaders,
        payload: {
          name: "2025-2026",
          startDate: "2025-09-01",
          endDate: "2026-06-30",
          status: "active",
        },
      });

      expect(response.statusCode).toBe(201);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
      expect(body.data.name).toBe("2025-2026");
      expect(mockYearService.createAcademicYear).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "2025-2026",
          start_date: "2025-09-01",
          end_date: "2026-06-30",
          status: "active",
        }),
        INSTITUTION_ID,
        expect.objectContaining({
          institutionId: INSTITUTION_ID,
          actorMembershipId: "actor-membership-001",
        }),
      );
    });

    it("PATCH /api/v1/academic-years/:id updates and returns 200", async () => {
      const updatedRecord = { ...mockYearRecord, name: "2026-2027" };
      mockYearService.updateAcademicYear.mockResolvedValue(updatedRecord);
      mockYearService.getAcademicYear.mockResolvedValue(updatedRecord);
      const response = await app.inject({
        method: "PATCH",
        url: `/api/v1/academic-years/${YEAR_ID}`,
        headers: adminHeaders,
        payload: {
          name: "2026-2027",
        },
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
      expect(body.data.name).toBe("2026-2027");
      expect(mockYearService.updateAcademicYear).toHaveBeenCalledWith(
        YEAR_ID,
        INSTITUTION_ID,
        expect.objectContaining({ name: "2026-2027" }),
        expect.objectContaining({
          institutionId: INSTITUTION_ID,
          actorMembershipId: "actor-membership-001",
        }),
      );
    });

    it("DELETE /api/v1/academic-years/:id deletes and returns 200", async () => {
      const response = await app.inject({
        method: "DELETE",
        url: `/api/v1/academic-years/${YEAR_ID}`,
        headers: adminHeaders,
      });

      expect(response.statusCode).toBe(200);
      const body = JSON.parse(response.payload);
      expect(body.success).toBe(true);
      expect(body.data.deleted).toBe(true);
      expect(mockYearService.deleteAcademicYear).toHaveBeenCalledWith(
        YEAR_ID,
        INSTITUTION_ID,
        expect.objectContaining({
          institutionId: INSTITUTION_ID,
          actorMembershipId: "actor-membership-001",
        }),
      );
    });
  });

  describe("cross-tenant isolation", () => {
    it("GET /:id returns 404 when year belongs to another institution", async () => {
      mockYearService.getAcademicYear.mockRejectedValueOnce(new AcademicYearNotFoundError());

      const response = await app.inject({
        method: "GET",
        url: `/api/v1/academic-years/${YEAR_ID}`,
        headers: adminHeaders,
      });

      expect(response.statusCode).toBe(404);
    });

    it("PATCH /:id returns 404 when year belongs to another institution", async () => {
      mockYearService.updateAcademicYear.mockRejectedValueOnce(new AcademicYearNotFoundError());

      const response = await app.inject({
        method: "PATCH",
        url: `/api/v1/academic-years/${YEAR_ID}`,
        headers: adminHeaders,
        payload: { name: "New Name" },
      });

      expect(response.statusCode).toBe(404);
    });

    it("DELETE /:id returns 404 when year belongs to another institution", async () => {
      mockYearService.deleteAcademicYear.mockRejectedValueOnce(new AcademicYearNotFoundError());

      const response = await app.inject({
        method: "DELETE",
        url: `/api/v1/academic-years/${YEAR_ID}`,
        headers: adminHeaders,
      });

      expect(response.statusCode).toBe(404);
    });
  });

  describe("request validation", () => {
    it("rejects malformed academic-year IDs before calling the service", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/academic-years/not-a-uuid",
        headers: adminHeaders,
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("VALIDATION_ERROR");
      expect(mockYearService.getAcademicYear).not.toHaveBeenCalled();
    });
  });

  describe("error: not found", () => {
    it("GET /:id returns 404 when year does not exist", async () => {
      mockYearService.getAcademicYear.mockRejectedValueOnce(new AcademicYearNotFoundError());

      const response = await app.inject({
        method: "GET",
        url: `/api/v1/academic-years/${YEAR_ID}`,
        headers: adminHeaders,
      });

      expect(response.statusCode).toBe(404);
      expect(JSON.parse(response.payload).error.code).toBe("ACADEMIC_YEAR_NOT_FOUND");
    });
  });
});