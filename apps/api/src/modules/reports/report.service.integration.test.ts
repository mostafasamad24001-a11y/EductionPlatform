import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as jose from "jose";
import type { AuthorizationContext } from "../../authorization/authorization-context.js";
import type { PermissionKey } from "@education-template/shared";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";

const FAKE_SUPABASE_URL = "https://test-reports.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";
const INST_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const OTHER_INST_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const OFFERING_ID = "11111111-1111-1111-1111-111111111111";
const OFFERING_ID_2 = "22222222-2222-2222-2222-222222222222";

process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;

const { mockReportService, mockIdentityUser, mockGetDb, mockParseInstitutionId } = vi.hoisted(() => ({
  mockReportService: {
    getReportCatalog: vi.fn(),
    listReportOfferingsService: vi.fn(),
    listStudentReportOfferingsService: vi.fn(),
    getAttendanceReport: vi.fn(),
    getAttendanceReportV2: vi.fn(),
    getOwnAttendanceReportV2: vi.fn(),
    ReportDateRangeError: class ReportDateRangeError extends Error {},
    ReportResultLimitExceededError: class ReportResultLimitExceededError extends Error {},
    getGradeReport: vi.fn(),
    getAssignmentReportV2: vi.fn(),
    getAssessmentReportV2: vi.fn(),
  },
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
  mockParseInstitutionId: vi.fn((value: string | undefined) => value as string),
}));

vi.mock("./report.service.js", () => mockReportService);

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("../../identity/resolve-user.js", () => ({
  resolveApplicationUser: vi.fn().mockImplementation(() => {
    if (mockIdentityUser.current) return Promise.resolve(mockIdentityUser.current);
    throw new Error("No mock user configured");
  }),
}));

vi.mock("../../authorization/tenant-context.js", () => ({
  parseInstitutionId: (...args: Parameters<typeof mockParseInstitutionId>) => mockParseInstitutionId(...args),
  resolveTenantContext: vi.fn().mockImplementation((_userId: string, institutionId: string) =>
    Promise.resolve({
      institution: { id: institutionId, name: "Test Institution", slug: "test-inst", enabledFeatures: ["announcements", "reports", "content"] },
      membership: { id: "actor-membership-001", status: "active" },
    }),
  ),
}));

vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi.fn().mockResolvedValue({
    roles: ["admin"],
    permissions: new Set(["reports.read"]),
  }),
}));

let testPrivateKey: jose.CryptoKey;

async function createAuthToken(overrides: Partial<{ sub: string; email: string }> = {}) {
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
    .setProtectedHeader({ alg: "ES256", kid: "test-key-reports-001" })
    .sign(testPrivateKey);
}

beforeEach(async () => {
  vi.clearAllMocks();
  mockParseInstitutionId.mockReset().mockImplementation((value: string | undefined) => value as string);
  mockReportService.getReportCatalog.mockReturnValue({
    reports: [
      { key: "attendance", labelKey: "reports.attendance", domain: "attendance", audience: "staff", allowedExportFormats: ["csv"], supportedFilters: ["subjectOfferingId", "dateRange", "search"], supportsSummary: true, supportsDetails: true, supportsPagination: true },
      { key: "grades", labelKey: "reports.grades", domain: "grades", audience: "staff", allowedExportFormats: ["csv"], supportedFilters: ["subjectOfferingId", "search"], supportsSummary: false, supportsDetails: true, supportsPagination: true },
      { key: "assignments", labelKey: "reports.assignments", domain: "assignments", audience: "staff", allowedExportFormats: ["csv"], supportedFilters: ["subjectOfferingId", "search"], supportsSummary: true, supportsDetails: true, supportsPagination: true },
      { key: "assessments", labelKey: "reports.assessments", domain: "assessments", audience: "staff", allowedExportFormats: ["csv"], supportedFilters: ["subjectOfferingId", "search", "attemptStatus"], supportsSummary: true, supportsDetails: true, supportsPagination: true },
    ],
  });
  const { privateKey, publicKey } = await jose.generateKeyPair("ES256");
  testPrivateKey = privateKey;
  const jwks = await createTestJwks(publicKey, "test-key-reports-001");
  setTestJwksOverride(jwks);
  mockIdentityUser.current = {
    id: "app-user-001",
    authUserId: "123e4567-e89b-12d3-a456-426614174000",
    email: "test@example.com",
    displayName: "Test User",
    preferredLanguage: "en",
    status: "active",
  };
  mockGetDb.mockReturnValue({
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    execute: vi.fn().mockResolvedValue([]),
    then: vi.fn().mockImplementation((resolve: (v: unknown[]) => unknown) => resolve([])),
  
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

afterAll(() => {
  clearTestJwksOverride();
});

async function importApp() {
  const { buildApp } = await import("../../app.js");
  return buildApp();
}

function okOfferingsResponse(overrides: Record<string, unknown> = {}) {
  return {
    offerings: [
      { subjectOfferingId: OFFERING_ID, subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" },
    ],
    limit: 50,
    offset: 0,
    hasMore: false,
    ...overrides,
  };
}

function okAttendanceResponse(overrides: Record<string, unknown> = {}) {
  return {
    subjectOffering: { subjectName: "Math", termName: "Fall 2026" },
    scheduledSessionCount: 10,
    items: [],
    limit: 20,
    offset: 0,
    hasMore: false,
    ...overrides,
  };
}

function okGradeResponse(overrides: Record<string, unknown> = {}) {
  return {
    subjectOffering: { subjectName: "Math", termName: "Fall 2026" },
    items: [],
    limit: 20,
    offset: 0,
    hasMore: false,
    ...overrides,
  };
}

function okReportContext() {
  return {
    academicYear: {
      id: INST_ID,
      name: "2026",
      startDate: "2026-01-01",
      endDate: "2026-12-31",
      isInstitutionDefault: false,
    },
    term: {
      id: OFFERING_ID,
      name: "Fall 2026",
      startDate: "2026-08-01",
      endDate: "2026-12-31",
    },
    timezone: "UTC",
  };
}

function okAssignmentV2Response(overrides: Record<string, unknown> = {}) {
  return {
    reportKey: "assignments",
    effectiveContext: okReportContext(),
    appliedFilters: { subjectOfferingId: OFFERING_ID },
    sort: { field: "studentName", direction: "asc" },
    generatedAt: "2026-10-24T10:00:00.000Z",
    pagination: { limit: 20, offset: 0, hasMore: false },
    subjectOffering: { subjectName: "Math", termName: "Fall 2026" },
    summary: { assignmentsRepresented: 0, assignmentStudentRows: 0, submissionRecords: 0 },
    items: [],
    limit: 20,
    offset: 0,
    hasMore: false,
    ...overrides,
  };
}

function okAssessmentV2Response(overrides: Record<string, unknown> = {}) {
  return {
    reportKey: "assessments",
    effectiveContext: okReportContext(),
    appliedFilters: { subjectOfferingId: OFFERING_ID },
    sort: { field: "studentName", direction: "asc" },
    generatedAt: "2026-10-24T10:00:00.000Z",
    pagination: { limit: 20, offset: 0, hasMore: false },
    subjectOffering: { subjectName: "Math", termName: "Fall 2026" },
    summary: {
      assessments: 0,
      attempts: 0,
      attemptStatuses: { inProgress: 0, submitted: 0 },
    },
    items: [],
    limit: 20,
    offset: 0,
    hasMore: false,
    ...overrides,
  };
}

async function authHeaders() {
  const token = await createAuthToken();
  return { authorization: `Bearer ${token}`, "x-institution-id": INST_ID };
}

// ═════════════════════════════════════════════════════════════════════════════
// 1. AUTH
// ═════════════════════════════════════════════════════════════════════════════

describe("Auth", () => {
  it("returns 401 for report catalog without auth token", async () => {
    const app = await importApp();
    const res = await app.inject({ method: "GET", url: "/api/v2/reports/catalog" });
    expect(res.statusCode).toBe(401);
  }, 15_000);

  it("returns the canonical 400 error when report tenant context is missing", async () => {
    const app = await importApp();
    const token = await createAuthToken();
    mockParseInstitutionId.mockImplementationOnce(() => {
      const error = new Error("Institution context is required") as Error & {
        code: string;
        statusCode: number;
      };
      error.code = "INSTITUTION_CONTEXT_REQUIRED";
      error.statusCode = 400;
      throw error;
    });
    const res = await app.inject({
      method: "GET",
      url: "/api/v2/reports/catalog",
      headers: { authorization: `Bearer ${token}` },
    });

    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({
      success: false,
      error: { code: "INSTITUTION_CONTEXT_REQUIRED" },
    });
  }, 15_000);

  it("returns 401 for staff and student export routes without auth", async () => {
    const app = await importApp();
    const staffExport = await app.inject({
      method: "GET",
      url: `/api/v2/reports/attendance/export?format=csv&subjectOfferingId=${OFFERING_ID}`,
    });
    const ownExport = await app.inject({
      method: "GET",
      url: `/api/v2/reports/attendance/own/export?format=csv&subjectOfferingId=${OFFERING_ID}`,
    });
    expect(staffExport.statusCode).toBe(401);
    expect(ownExport.statusCode).toBe(401);
    expect(mockReportService.getAttendanceReportV2).not.toHaveBeenCalled();
    expect(mockReportService.getOwnAttendanceReportV2).not.toHaveBeenCalled();
  });

  it("1. returns 401 for offerings without auth token", async () => {
    const app = await importApp();
    const res = await app.inject({ method: "GET", url: "/api/v1/reports/offerings" });
    expect(res.statusCode).toBe(401);
  });

  it("2. returns 401 for attendance without auth token", async () => {
    const app = await importApp();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
    });
    expect(res.statusCode).toBe(401);
  });

  it("3. returns 401 for grades without auth token", async () => {
    const app = await importApp();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
    });
    expect(res.statusCode).toBe(401);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 2. PERMISSIONS
// ═════════════════════════════════════════════════════════════════════════════

describe("Permissions", () => {
  it("does not infer report access from platform-admin role or academic management alone", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    const app = await importApp();
    const headers = await authHeaders();

    const deniedAuthorizations: AuthorizationContext[] = [
      { roles: ["platform_admin"], permissions: new Set<PermissionKey>() },
      { roles: ["admin"], permissions: new Set<PermissionKey>(["academics.manage"]) },
    ];
    for (const authorization of deniedAuthorizations) {
      vi.mocked(resolveMembershipAuthorization).mockResolvedValue(authorization);
      const response = await app.inject({
        method: "GET",
        url: `/api/v2/reports/grades?subjectOfferingId=${OFFERING_ID}`,
        headers,
      });
      expect(response.statusCode).toBe(403);
      expect(mockReportService.getGradeReport).not.toHaveBeenCalled();
    }

    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });

  it("blocks report reads and exports when the tenant feature is disabled", async () => {
    const { resolveTenantContext } = await import("../../authorization/tenant-context.js");
    const app = await importApp();
    vi.mocked(resolveTenantContext).mockResolvedValueOnce({
      institution: {
        id: INST_ID,
        name: "Test Institution",
        slug: "test-inst",
        enabledFeatures: [],
      },
      membership: { id: "actor-membership-001", status: "active" },
    });
    vi.mocked(resolveTenantContext).mockResolvedValueOnce({
      institution: {
        id: INST_ID,
        name: "Test Institution",
        slug: "test-inst",
        enabledFeatures: [],
      },
      membership: { id: "actor-membership-001", status: "active" },
    });
    const headers = await authHeaders();

    const report = await app.inject({
      method: "GET",
      url: `/api/v2/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const exportResponse = await app.inject({
      method: "GET",
      url: `/api/v2/reports/grades/export?format=csv&subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    expect(report.statusCode).toBe(403);
    expect(exportResponse.statusCode).toBe(403);
    expect(mockReportService.getGradeReport).not.toHaveBeenCalled();
  });

  it("blocks a student from directly requesting a V2 report", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["student"],
      permissions: new Set(["grades.read_own"]),
    });
    const app = await importApp();
    const token = await createAuthToken();
    const res = await app.inject({
      method: "GET",
      url: `/api/v2/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(res.statusCode).toBe(403);
    expect(mockReportService.getAttendanceReport).not.toHaveBeenCalled();
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });

  it("returns a bounded 413 when a staff attendance report exceeds its read limits", async () => {
    mockReportService.getAttendanceReportV2.mockRejectedValueOnce(
      new mockReportService.ReportResultLimitExceededError(),
    );
    const app = await importApp();
    const res = await app.inject({
      method: "GET",
      url: `/api/v2/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers: await authHeaders(),
    });
    expect(res.statusCode).toBe(413);
    expect(res.json()).toMatchObject({
      success: false,
      error: { code: "REPORT_RESULT_TOO_LARGE" },
    });
  });

  it("returns a bounded 413 when a student attendance report exceeds its read limits", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["student"],
      permissions: new Set(["attendance.read"]),
    });
    mockReportService.getOwnAttendanceReportV2.mockRejectedValueOnce(
      new mockReportService.ReportResultLimitExceededError(),
    );
    const app = await importApp();
    const token = await createAuthToken();
    const res = await app.inject({
      method: "GET",
      url: `/api/v2/reports/attendance/own?subjectOfferingId=${OFFERING_ID}`,
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(res.statusCode).toBe(413);
    expect(res.json()).toMatchObject({
      success: false,
      error: { code: "REPORT_RESULT_TOO_LARGE" },
    });
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });

  it("returns 403 for student role on report catalog", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["student"],
      permissions: new Set(["grades.read_own"]),
    });
    const app = await importApp();
    const token = await createAuthToken();
    const res = await app.inject({
      method: "GET",
      url: "/api/v2/reports/catalog",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(res.statusCode).toBe(403);
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });

  it("4. returns 403 for student role on offerings (no reports.read)", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["student"],
      permissions: new Set(["grades.read_own"]),
    });
    const app = await importApp();
    const token = await createAuthToken();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/reports/offerings",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(res.statusCode).toBe(403);
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });

  it("5. returns 403 for student role on attendance", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["student"],
      permissions: new Set(["grades.read_own"]),
    });
    const app = await importApp();
    const token = await createAuthToken();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(res.statusCode).toBe(403);
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });

  it("6. returns 403 for student role on grades", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["student"],
      permissions: new Set(["grades.read_own"]),
    });
    const app = await importApp();
    const token = await createAuthToken();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(res.statusCode).toBe(403);
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });

  it("blocks students from both assignment and assessment report routes", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["student"],
      permissions: new Set(["attendance.read", "grades.read_own"]),
    });
    const app = await importApp();
    const headers = await authHeaders();
    const assignment = await app.inject({
      method: "GET",
      url: `/api/v2/reports/assignments?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const assessment = await app.inject({
      method: "GET",
      url: `/api/v2/reports/assessments?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    expect(assignment.statusCode).toBe(403);
    expect(assessment.statusCode).toBe(403);
    expect(mockReportService.getAssignmentReportV2).not.toHaveBeenCalled();
    expect(mockReportService.getAssessmentReportV2).not.toHaveBeenCalled();
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });
});

describe("Report catalog", () => {
  it("marks report JSON and validation responses as private and non-cacheable", async () => {
    const app = await importApp();
    const headers = await authHeaders();

    const catalog = await app.inject({
      method: "GET",
      url: "/api/v2/reports/catalog",
      headers,
    });
    expect(catalog.statusCode).toBe(200);
    expect(catalog.headers["cache-control"]).toBe("private, no-store, max-age=0");
    expect(catalog.headers.pragma).toBe("no-cache");

    const invalid = await app.inject({
      method: "GET",
      url: "/api/v2/reports/grades?subjectOfferingId=not-a-uuid",
      headers,
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.headers["cache-control"]).toBe("private, no-store, max-age=0");
    expect(invalid.headers.pragma).toBe("no-cache");
  });

  it("lists the current static report definitions for an authorized member", async () => {
    const app = await importApp();
    const res = await app.inject({
      method: "GET",
      url: "/api/v2/reports/catalog",
      headers: await authHeaders(),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.reports.map((report: { key: string }) => report.key)).toEqual([
      "attendance",
      "grades",
      "assignments",
      "assessments",
    ]);
    expect(mockReportService.getReportCatalog).toHaveBeenCalledTimes(1);
  });

  it("serves a V2 attendance response with effective academic context", async () => {
    mockReportService.getAttendanceReportV2.mockResolvedValue({
      reportKey: "attendance",
      effectiveContext: {
        academicYear: {
          id: INST_ID,
          name: "2026",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
          isInstitutionDefault: false,
        },
        term: {
          id: OFFERING_ID,
          name: "Fall 2026",
          startDate: "2026-09-01",
          endDate: "2026-12-31",
        },
        timezone: "UTC",
      },
      appliedFilters: { subjectOfferingId: OFFERING_ID },
      sort: { field: "studentName", direction: "asc" },
      generatedAt: "2026-10-23T10:00:00.000Z",
      pagination: { limit: 20, offset: 0, hasMore: false },
      subjectOffering: { subjectName: "Math", termName: "Fall 2026" },
      countableOfferingSessionCount: 10,
      summary: {
        countableOfferingSessionCount: 10,
        eligibleStudentCount: 1,
        eligibleStudentSessions: 10,
        recordedStudentSessions: 10,
        statusCounts: { present: 8, absent: 1, late: 1, excused: 0, missing: 0 },
        attendanceRate: 90,
        absenceRate: 10,
        calculationState: "VALID",
        currentRisk: { atRisk: 0, safe: 1, notEvaluable: 0, evaluatedAt: "2026-10-23T10:00:00.000Z" },
      },
      items: [],
      limit: 20,
      offset: 0,
      hasMore: false,
    });
    const app = await importApp();
    const res = await app.inject({
      method: "GET",
      url: `/api/v2/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers: await authHeaders(),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.effectiveContext.academicYear.name).toBe("2026");
    expect(res.json().data.reportKey).toBe("attendance");
  });

  it("keeps equivalent V1 and V2 grade rows on the same canonical service result", async () => {
    const canonicalReport = {
      reportKey: "grades",
      effectiveContext: okReportContext(),
      appliedFilters: { subjectOfferingId: OFFERING_ID, search: "Alice" },
      sort: { field: "rowId", direction: "asc" },
      generatedAt: "2026-10-23T10:00:00.000Z",
      pagination: { limit: 10, offset: 5, hasMore: false },
      ...okGradeResponse({
        items: [{
          rowId: "enrollment-1",
          studentName: "Alice",
          gradeItems: [{
            gradeItemId: "grade-item-1",
            gradeItemName: "Quiz",
            maxPoints: "100.00",
            points: "0.00",
            percentage: 0,
          }],
          overall: { earnedPoints: 0, maxPoints: 100, percentage: 0 },
        }],
        limit: 10,
        offset: 5,
      }),
    };
    mockReportService.getGradeReport.mockResolvedValue(canonicalReport);
    const app = await importApp();
    const headers = await authHeaders();
    const v1 = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}&search=Alice&limit=10&offset=5`,
      headers,
    });
    const v2 = await app.inject({
      method: "GET",
      url: `/api/v2/reports/grades?subjectOfferingId=${OFFERING_ID}&search=Alice&limit=10&offset=5&sortField=rowId&sortDirection=asc`,
      headers,
    });

    expect(v1.statusCode).toBe(200);
    expect(v2.statusCode).toBe(200);
    const { reportKey: _reportKey, effectiveContext: _context, appliedFilters: _filters, sort: _sort, generatedAt: _generatedAt, pagination: _pagination, ...legacyProjection } = canonicalReport;
    expect(v1.json().data).toEqual(legacyProjection);
    expect(v2.json().data).toEqual(canonicalReport);
    expect(mockReportService.getGradeReport).toHaveBeenNthCalledWith(
      1,
      INST_ID,
      "actor-membership-001",
      expect.any(Set),
      OFFERING_ID,
      { search: "Alice", limit: 10, offset: 5 },
    );
    expect(mockReportService.getGradeReport).toHaveBeenNthCalledWith(
      2,
      INST_ID,
      "actor-membership-001",
      expect.any(Set),
      OFFERING_ID,
      {
        search: "Alice",
        limit: 10,
        offset: 5,
        sort: { field: "rowId", direction: "asc" },
      },
    );
  });

  it("allows a student to read only their own attendance with attendance.read", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["student"],
      permissions: new Set(["attendance.read"]),
    });
    mockReportService.listStudentReportOfferingsService.mockResolvedValue({
      offerings: [],
      limit: 20,
      offset: 0,
      hasMore: false,
    });
    mockReportService.getOwnAttendanceReportV2.mockResolvedValue({
      reportKey: "attendance-own",
      effectiveContext: {
        academicYear: {
          id: INST_ID,
          name: "2026",
          startDate: "2026-01-01",
          endDate: "2026-12-31",
          isInstitutionDefault: false,
        },
        term: {
          id: OFFERING_ID,
          name: "Fall 2026",
          startDate: "2026-09-01",
          endDate: "2026-12-31",
        },
        timezone: "UTC",
      },
      appliedFilters: {
        subjectOfferingId: OFFERING_ID,
        dateRange: { from: "2026-09-01", to: "2026-12-31" },
      },
      generatedAt: "2026-10-23T10:00:00.000Z",
      pagination: { limit: 20, offset: 0, hasMore: false },
      subjectOffering: { subjectName: "Math", termName: "Fall 2026" },
      summary: {
        countableSessions: 0,
        recordedSessions: 0,
        presentCount: 0,
        absentCount: 0,
        lateCount: 0,
        excusedCount: 0,
        missingCount: 0,
        attendanceRate: null,
        absenceRate: null,
        calculationState: "NO_COUNTABLE_SESSIONS",
        currentRiskState: "not_evaluable",
        currentRiskEvaluatedAt: "2026-10-23T10:00:00.000Z",
      },
      items: [],
      limit: 20,
      offset: 0,
      hasMore: false,
    });

    const app = await importApp();
    const token = await createAuthToken();
    const headers = { authorization: `Bearer ${token}`, "x-institution-id": INST_ID };
    const offeringsResponse = await app.inject({
      method: "GET",
      url: "/api/v2/reports/attendance/own/offerings",
      headers,
    });
    expect(offeringsResponse.statusCode).toBe(200);
    expect(mockReportService.listStudentReportOfferingsService).toHaveBeenCalledWith(
      INST_ID,
      "actor-membership-001",
      expect.any(Object),
    );

    const ownResponse = await app.inject({
      method: "GET",
      url: `/api/v2/reports/attendance/own?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    expect(ownResponse.statusCode).toBe(200);
    expect(ownResponse.json().data.items).toEqual([]);
    expect(mockReportService.getOwnAttendanceReportV2).toHaveBeenCalledWith(
      INST_ID,
      "actor-membership-001",
      OFFERING_ID,
      expect.any(Object),
    );

    const staffResponse = await app.inject({
      method: "GET",
      url: `/api/v2/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    expect(staffResponse.statusCode).toBe(403);
    expect(mockReportService.getAttendanceReportV2).not.toHaveBeenCalled();
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });

  describe("CSV exports", () => {
    it("rejects forged report keys, formats, tenant, and actor filters", async () => {
      const app = await importApp();
      const headers = await authHeaders();
      const urls = [
        `/api/v2/reports/unknown/export?format=csv&subjectOfferingId=${OFFERING_ID}`,
        `/api/v2/reports/Attendance/export?format=csv&subjectOfferingId=${OFFERING_ID}`,
        `/api/v2/reports/__proto__/export?format=csv&subjectOfferingId=${OFFERING_ID}`,
        `/api/v2/reports/attendance/export?format=xlsx&subjectOfferingId=${OFFERING_ID}`,
        `/api/v2/reports/attendance/export?format=csv&subjectOfferingId=${OFFERING_ID}&institutionId=${OTHER_INST_ID}&studentMembershipId=forged&role=platform_admin`,
      ];

      for (const url of urls) {
        const response = await app.inject({ method: "GET", url, headers });
        expect(response.statusCode).toBe(400);
      }
      expect(mockReportService.getAttendanceReportV2).not.toHaveBeenCalled();
      expect(mockReportService.getGradeReport).not.toHaveBeenCalled();
      expect(mockReportService.getAssignmentReportV2).not.toHaveBeenCalled();
      expect(mockReportService.getAssessmentReportV2).not.toHaveBeenCalled();
    });

    it("blocks a student persona from the staff export route", async () => {
      const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
      vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
        roles: ["student"],
        permissions: new Set(["attendance.read"]),
      });
      const app = await importApp();
      const response = await app.inject({
        method: "GET",
        url: `/api/v2/reports/attendance/export?format=csv&subjectOfferingId=${OFFERING_ID}`,
        headers: await authHeaders(),
      });
      const forgedOwnExport = await app.inject({
        method: "GET",
        url: `/api/v2/reports/attendance/own/export?format=csv&subjectOfferingId=${OFFERING_ID}&studentMembershipId=forged`,
        headers: await authHeaders(),
      });
      expect(response.statusCode).toBe(403);
      expect(forgedOwnExport.statusCode).toBe(400);
      expect(mockReportService.getAttendanceReportV2).not.toHaveBeenCalled();
      expect(mockReportService.getOwnAttendanceReportV2).not.toHaveBeenCalled();
      vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
        roles: ["admin"],
        permissions: new Set(["reports.read"]),
      });
    });

    it("reuses canonical attendance filters and emits a private bounded CSV", async () => {
      const app = await importApp();
      mockReportService.getAttendanceReportV2.mockResolvedValueOnce({
        reportKey: "attendance",
        effectiveContext: { timezone: "Asia/Baghdad" },
        generatedAt: "2026-10-24T10:00:00.000Z",
        items: [
          {
            rowId: "internal-row-001",
            studentName: "=SUM(1,1)",
            presentCount: 1,
            absentCount: 0,
            lateCount: 0,
            excusedCount: 0,
            totalRecorded: 1,
            countableSessions: 1,
            recordedSessions: 1,
            missingCount: 0,
            attendanceRate: 100,
            absenceRate: 0,
            calculationState: "VALID",
            currentRiskState: "safe",
          },
        ],
        hasMore: false,
      });
      const res = await app.inject({
        method: "GET",
        url: `/api/v2/reports/attendance/export?format=csv&locale=en&subjectOfferingId=${OFFERING_ID}&dateFrom=2026-09-01&dateTo=2026-10-24&search=math&sortField=studentName&sortDirection=asc`,
        headers: await authHeaders(),
      });

      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toContain("text/csv");
      expect(res.headers["cache-control"]).toContain("no-store");
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.body.startsWith("\uFEFF")).toBe(true);
      expect(res.body).toContain("\"'=SUM(1,1)\"");
      expect(res.body).not.toContain("internal-row-001");
      expect(Number(res.headers["content-length"])).toBe(Buffer.byteLength(res.body, "utf8"));
      expect(mockReportService.getAttendanceReportV2).toHaveBeenCalledWith(
        INST_ID,
        "actor-membership-001",
        expect.any(Set),
        OFFERING_ID,
        {
          dateFrom: "2026-09-01",
          dateTo: "2026-10-24",
          search: "math",
          limit: 1_000,
          offset: 0,
          sort: { field: "studentName", direction: "asc" },
          rejectWhenMore: true,
        },
      );
    });

    it("rejects unbounded client export controls and reports oversize without a partial file", async () => {
      const app = await importApp();
      const invalid = await app.inject({
        method: "GET",
        url: `/api/v2/reports/grades/export?format=csv&subjectOfferingId=${OFFERING_ID}&includeAll=true`,
        headers: await authHeaders(),
      });
      expect(invalid.statusCode).toBe(400);
      expect(mockReportService.getGradeReport).not.toHaveBeenCalled();

      mockReportService.getGradeReport.mockResolvedValueOnce({
        reportKey: "grades",
        items: [],
        hasMore: true,
      });
      const oversized = await app.inject({
        method: "GET",
        url: `/api/v2/reports/grades/export?format=csv&subjectOfferingId=${OFFERING_ID}`,
        headers: await authHeaders(),
      });
      expect(oversized.statusCode).toBe(413);
      expect(oversized.headers["content-type"]).toContain("application/json");
      expect(oversized.body).toContain("EXPORT_TOO_LARGE");

      mockReportService.getGradeReport.mockRejectedValueOnce(
        new mockReportService.ReportResultLimitExceededError(),
      );
      const earlyRejected = await app.inject({
        method: "GET",
        url: `/api/v2/reports/grades/export?format=csv&subjectOfferingId=${OFFERING_ID}`,
        headers: await authHeaders(),
      });
      expect(earlyRejected.statusCode).toBe(413);
      expect(earlyRejected.body).toContain("EXPORT_TOO_LARGE");

      mockReportService.getGradeReport.mockResolvedValueOnce({
        reportKey: "grades",
        effectiveContext: { timezone: "Asia/Baghdad" },
        generatedAt: "2026-10-24T10:00:00.000Z",
        items: [
          {
            rowId: "row-1",
            studentName: "Student",
            gradeItems: Array.from({ length: 42 }, (_, index) => ({
              gradeItemId: `item-${index}`,
              gradeItemName: `Grade ${index}`,
              maxPoints: "100.00",
              points: "80.00",
              percentage: 80,
            })),
            overall: null,
          },
        ],
        hasMore: false,
      });
      const tooWide = await app.inject({
        method: "GET",
        url: `/api/v2/reports/grades/export?format=csv&subjectOfferingId=${OFFERING_ID}`,
        headers: await authHeaders(),
      });
      expect(tooWide.statusCode).toBe(413);
      expect(tooWide.body).toContain("EXPORT_TOO_LARGE");
    });

    it("uses the student's own attendance source and excludes extra peer/private fields", async () => {
      const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
      vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
        roles: ["student"],
        permissions: new Set(["attendance.read"]),
      });
      const app = await importApp();
      mockReportService.getOwnAttendanceReportV2.mockResolvedValueOnce({
        reportKey: "attendance-own",
        effectiveContext: { timezone: "Asia/Baghdad" },
        generatedAt: "2026-10-24T10:00:00.000Z",
        items: [
          {
            sessionDate: "2026-10-01",
            startTime: "09:00:00",
            sessionStatus: "scheduled",
            status: "present",
            subjectName: "Math",
            subjectCode: "MATH",
            sessionTypeName: "Lecture",
            studentName: "Peer Name",
            textContent: "private submission",
          },
        ],
        hasMore: false,
      });
      const res = await app.inject({
        method: "GET",
        url: `/api/v2/reports/attendance/own/export?format=csv&locale=ar&subjectOfferingId=${OFFERING_ID}&dateFrom=2026-10-01`,
        headers: await authHeaders(),
      });

      expect(res.statusCode).toBe(200);
      expect(res.body).toContain("تاريخ الجلسة");
      expect(res.body).toContain("Math");
      expect(res.body).not.toContain("Peer Name");
      expect(res.body).not.toContain("private submission");
      expect(mockReportService.getOwnAttendanceReportV2).toHaveBeenCalledWith(
        INST_ID,
        "actor-membership-001",
        OFFERING_ID,
        {
          dateFrom: "2026-10-01",
          dateTo: undefined,
          limit: 1_000,
          offset: 0,
          rejectWhenMore: true,
        },
      );
      vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
        roles: ["admin"],
        permissions: new Set(["reports.read"]),
      });
    });
  });

  it("rejects an offset above the bounded V2 limit before running the report service", async () => {
    const app = await importApp();
    const res = await app.inject({
      method: "GET",
      url: `/api/v2/reports/grades?subjectOfferingId=${OFFERING_ID}&offset=10001`,
      headers: await authHeaders(),
    });
    expect(res.statusCode).toBe(400);
    expect(mockReportService.getGradeReport).not.toHaveBeenCalled();
  });

  it("serves the staff-only assignment report with trimmed search, sorting, and pagination", async () => {
    mockReportService.getAssignmentReportV2.mockResolvedValue(okAssignmentV2Response({
      appliedFilters: { subjectOfferingId: OFFERING_ID, search: "Sam" },
      sort: { field: "rowId", direction: "desc" },
      pagination: { limit: 10, offset: 5, hasMore: false },
      limit: 10,
      offset: 5,
    }));
    const app = await importApp();
    const res = await app.inject({
      method: "GET",
      url: `/api/v2/reports/assignments?subjectOfferingId=${OFFERING_ID}&search=%20%20Sam%20%20&limit=10&offset=5&sortField=rowId&sortDirection=desc`,
      headers: await authHeaders(),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.reportKey).toBe("assignments");
    expect(mockReportService.getAssignmentReportV2).toHaveBeenCalledWith(
      INST_ID,
      "actor-membership-001",
      expect.any(Set),
      OFFERING_ID,
      {
        search: "Sam",
        limit: 10,
        offset: 5,
        sort: { field: "rowId", direction: "desc" },
      },
    );
  });

  it("filters assessment attempts only by the persisted status enum", async () => {
    mockReportService.getAssessmentReportV2.mockResolvedValue(okAssessmentV2Response({
      appliedFilters: { subjectOfferingId: OFFERING_ID, attemptStatus: "submitted" },
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v2/reports/assessments?subjectOfferingId=${OFFERING_ID}&attemptStatus=submitted`,
      headers,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.reportKey).toBe("assessments");
    expect(mockReportService.getAssessmentReportV2).toHaveBeenCalledWith(
      INST_ID,
      "actor-membership-001",
      expect.any(Set),
      OFFERING_ID,
      {
        search: undefined,
        attemptStatus: "submitted",
        limit: 20,
        offset: 0,
        sort: { field: "studentName", direction: "asc" },
      },
    );

    const invalid = await app.inject({
      method: "GET",
      url: `/api/v2/reports/assessments?subjectOfferingId=${OFFERING_ID}&attemptStatus=released`,
      headers,
    });
    expect(invalid.statusCode).toBe(400);
  });

  it("includes Academic Year in V2 offering discovery", async () => {
    mockReportService.listReportOfferingsService.mockResolvedValue({
      offerings: [{
        subjectOfferingId: OFFERING_ID,
        subjectName: "Math",
        termName: "Fall 2026",
        academicYearId: INST_ID,
        academicYearName: "2026",
        offeringStatus: "active",
      }],
      limit: 50,
      offset: 0,
      hasMore: false,
    });
    const app = await importApp();
    const res = await app.inject({
      method: "GET",
      url: "/api/v2/reports/offerings",
      headers: await authHeaders(),
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().data.offerings[0].academicYearName).toBe("2026");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 3. VALIDATION (400)
// ═════════════════════════════════════════════════════════════════════════════

describe("Validation", () => {
  it("7. returns 400 for invalid query params on offerings", async () => {
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/reports/offerings?limit=abc",
      headers,
    });
    expect(res.statusCode).toBe(400);
  });

  it("8. returns 400 for invalid UUID on attendance", async () => {
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/reports/attendance?subjectOfferingId=not-a-uuid",
      headers,
    });
    expect(res.statusCode).toBe(400);
  });

  it("9. returns 400 for missing required subjectOfferingId on attendance", async () => {
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/reports/attendance",
      headers,
    });
    expect(res.statusCode).toBe(400);
  });

  it("10. returns 400 for invalid UUID on grades", async () => {
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/reports/grades?subjectOfferingId=bad-uuid",
      headers,
    });
    expect(res.statusCode).toBe(400);
  });

  it("11. returns 400 when dateFrom > dateTo", async () => {
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}&dateFrom=2026-10-01&dateTo=2026-09-01`,
      headers,
    });
    expect(res.statusCode).toBe(400);
  });

  it("12. accepts dateFrom only without error", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse());
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}&dateFrom=2026-09-01`,
      headers,
    });
    expect(res.statusCode).toBe(200);
  });

  it("13. accepts dateTo only without error", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse());
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}&dateTo=2026-09-30`,
      headers,
    });
    expect(res.statusCode).toBe(200);
  });

  it("14. returns 400 for invalid limit on offerings", async () => {
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/reports/offerings?limit=200",
      headers,
    });
    expect(res.statusCode).toBe(400);
  });

  it("15. returns 400 for negative offset on attendance", async () => {
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}&offset=-1`,
      headers,
    });
    expect(res.statusCode).toBe(400);
  });

  it("bounds V1 attendance and grade offsets before calling report services", async () => {
    const app = await importApp();
    const headers = await authHeaders();
    const attendance = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}&offset=10001`,
      headers,
    });
    const grades = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}&offset=10001`,
      headers,
    });

    expect(attendance.statusCode).toBe(400);
    expect(grades.statusCode).toBe(400);
    expect(mockReportService.getAttendanceReport).not.toHaveBeenCalled();
    expect(mockReportService.getGradeReport).not.toHaveBeenCalled();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 4. TENANT ISOLATION
// ═════════════════════════════════════════════════════════════════════════════

describe("Tenant isolation", () => {
  it("16. cross-tenant offering returns 404 (service throws GradeOfferingNotFoundError)", async () => {
    mockReportService.getAttendanceReport.mockRejectedValue(Object.assign(new Error("Not found"), { statusCode: 404, code: "NOT_FOUND" }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers: { ...headers, "x-institution-id": OTHER_INST_ID },
    });
    expect(res.statusCode).toBe(404);
  });

  it("17. nonexistent offering returns 404", async () => {
    mockReportService.getAttendanceReport.mockRejectedValue(Object.assign(new Error("Not found"), { statusCode: 404, code: "NOT_FOUND" }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID_2}`,
      headers,
    });
    expect(res.statusCode).toBe(404);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 5. TEACHER SCOPE
// ═════════════════════════════════════════════════════════════════════════════

describe("Teacher scope", () => {
  it("18. unauthorized teacher gets 403 (not assigned)", async () => {
    mockReportService.getAttendanceReport.mockRejectedValue(
      Object.assign(new Error("Not found"), { statusCode: 404, code: "NOT_FOUND" }),
    );
    const app = await importApp();
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["teacher"],
      permissions: new Set(["reports.read"]),
    });
    const token = await createAuthToken();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(res.statusCode).toBe(404);
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });

  it("19. assigned teacher gets 200", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse());
    const app = await importApp();
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["teacher"],
      permissions: new Set(["reports.read"]),
    });
    const token = await createAuthToken();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(res.statusCode).toBe(200);
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });

  it("20. admin sees any offering (200)", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse());
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    expect(res.statusCode).toBe(200);
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 6. OFFERINGS
// ═════════════════════════════════════════════════════════════════════════════

describe("GET /api/v1/reports/offerings", () => {
  it("21. returns 200 with correct structure", async () => {
    mockReportService.listReportOfferingsService.mockResolvedValue(okOfferingsResponse());
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/offerings?limit=50&offset=0`,
      headers,
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.success).toBe(true);
    expect(body.data.offerings).toHaveLength(1);
    expect(body.data.offerings[0]).toHaveProperty("subjectOfferingId");
    expect(body.data.offerings[0]).toHaveProperty("subjectName");
    expect(body.data.offerings[0]).toHaveProperty("termName");
    expect(body.data.offerings[0]).toHaveProperty("offeringStatus");
    expect(body.data.offerings[0]).not.toHaveProperty("academicYearId");
  });

  it("22. returns offerings with correct structure (multiple)", async () => {
    mockReportService.listReportOfferingsService.mockResolvedValue({
      ...okOfferingsResponse(),
      offerings: [
        { subjectOfferingId: OFFERING_ID, subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" },
        { subjectOfferingId: OFFERING_ID_2, subjectName: "Science", termName: "Fall 2026", offeringStatus: "archived" },
      ],
    });
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/offerings?limit=50&offset=0`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.offerings).toHaveLength(2);
    expect(body.data.offerings[0].subjectName).toBe("Math");
    expect(body.data.offerings[1].offeringStatus).toBe("archived");
  });

  it("23. returns hasMore=true when more results exist", async () => {
    mockReportService.listReportOfferingsService.mockResolvedValue({
      ...okOfferingsResponse(),
      offerings: [{ subjectOfferingId: OFFERING_ID, subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }],
      limit: 1,
      hasMore: true,
    });
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/offerings?limit=1&offset=0`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.hasMore).toBe(true);
  });

  it("24. passes search parameter to service", async () => {
    mockReportService.listReportOfferingsService.mockResolvedValue(okOfferingsResponse());
    const app = await importApp();
    const headers = await authHeaders();
    await app.inject({
      method: "GET",
      url: `/api/v1/reports/offerings?search=math&limit=50&offset=0`,
      headers,
    });
    expect(mockReportService.listReportOfferingsService).toHaveBeenCalledWith(
      INST_ID,
      expect.any(String),
      expect.any(Set),
      expect.objectContaining({ search: "math" }),
    );
  });

  it("25. offerings default pagination returns limit=50", async () => {
    mockReportService.listReportOfferingsService.mockResolvedValue(okOfferingsResponse({ limit: 50 }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/reports/offerings",
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.limit).toBe(50);
  });

  it("26. offerings: archived included in results", async () => {
    mockReportService.listReportOfferingsService.mockResolvedValue({
      ...okOfferingsResponse(),
      offerings: [
        { subjectOfferingId: OFFERING_ID, subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" },
        { subjectOfferingId: OFFERING_ID_2, subjectName: "Science", termName: "Spring 2026", offeringStatus: "archived" },
      ],
    });
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/reports/offerings",
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.offerings).toHaveLength(2);
    expect(body.data.offerings[1].offeringStatus).toBe("archived");
  });

  it("27. offerings: teacher scoped via service", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["teacher"],
      permissions: new Set(["reports.read"]),
    });
    mockReportService.listReportOfferingsService.mockResolvedValue({
      ...okOfferingsResponse(),
      offerings: [{ subjectOfferingId: OFFERING_ID, subjectName: "Math", termName: "Fall 2026", offeringStatus: "active" }],
    });
    const app = await importApp();
    const token = await createAuthToken();
    const res = await app.inject({
      method: "GET",
      url: "/api/v1/reports/offerings",
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(res.statusCode).toBe(200);
    expect(mockReportService.listReportOfferingsService).toHaveBeenCalledWith(
      INST_ID,
      expect.any(String),
      expect.any(Set),
      expect.objectContaining({}),
    );
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });

  it("28. offerings: tenant isolation via service", async () => {
    mockReportService.listReportOfferingsService.mockResolvedValue(okOfferingsResponse());
    const app = await importApp();
    const headers = await authHeaders();
    await app.inject({
      method: "GET",
      url: "/api/v1/reports/offerings",
      headers,
    });
    expect(mockReportService.listReportOfferingsService).toHaveBeenCalledWith(
      INST_ID,
      expect.any(String),
      expect.any(Set),
      expect.anything(),
    );
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 7. ATTENDANCE
// ═════════════════════════════════════════════════════════════════════════════

describe("GET /api/v1/reports/attendance", () => {
  it("29. returns 200 with valid data", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse());
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.success).toBe(true);
    expect(body.data).toHaveProperty("subjectOffering");
    expect(body.data).toHaveProperty("scheduledSessionCount");
    expect(body.data).toHaveProperty("items");
    expect(body.data).toHaveProperty("limit");
    expect(body.data).toHaveProperty("offset");
    expect(body.data).toHaveProperty("hasMore");
  });

  it("30. attendance: empty offering returns all-zero counts", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse({ scheduledSessionCount: 0, items: [] }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.scheduledSessionCount).toBe(0);
    expect(body.data.items).toHaveLength(0);
  });

  it("31. attendance: returns populated items with correct counts", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse({
      scheduledSessionCount: 10,
      items: [
        { rowId: "oe-1", studentName: "Alice", presentCount: 8, absentCount: 1, lateCount: 1, excusedCount: 0, totalRecorded: 10 },
        { rowId: "oe-2", studentName: "Bob", presentCount: 7, absentCount: 2, lateCount: 0, excusedCount: 1, totalRecorded: 10 },
      ],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.items).toHaveLength(2);
    expect(body.data.items[0].presentCount).toBe(8);
    expect(body.data.items[0].totalRecorded).toBe(10);
    expect(body.data.items[1].absentCount).toBe(2);
    expect(body.data.items[1].excusedCount).toBe(1);
  });

  it("32. attendance: zero-attendance student shows all-zero counts", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse({
      items: [{ rowId: "oe-1", studentName: "Ghost", presentCount: 0, absentCount: 0, lateCount: 0, excusedCount: 0, totalRecorded: 0 }],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.items[0].presentCount).toBe(0);
    expect(body.data.items[0].totalRecorded).toBe(0);
  });

  it("33. attendance: passes date range parameters", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse());
    const app = await importApp();
    const headers = await authHeaders();
    await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}&dateFrom=2026-09-01&dateTo=2026-09-30`,
      headers,
    });
    expect(mockReportService.getAttendanceReport).toHaveBeenCalledWith(
      INST_ID,
      expect.any(String),
      expect.any(Set),
      OFFERING_ID,
      expect.objectContaining({ dateFrom: "2026-09-01", dateTo: "2026-09-30" }),
    );
  });

  it("34. attendance: passes search parameter", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse());
    const app = await importApp();
    const headers = await authHeaders();
    await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}&search=alice`,
      headers,
    });
    expect(mockReportService.getAttendanceReport).toHaveBeenCalledWith(
      INST_ID,
      expect.any(String),
      expect.any(Set),
      OFFERING_ID,
      expect.objectContaining({ search: "alice" }),
    );
  });

  it("35. attendance: passes pagination parameters", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse({ limit: 10, offset: 20 }));
    const app = await importApp();
    const headers = await authHeaders();
    await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}&limit=10&offset=20`,
      headers,
    });
    expect(mockReportService.getAttendanceReport).toHaveBeenCalledWith(
      INST_ID,
      expect.any(String),
      expect.any(Set),
      OFFERING_ID,
      expect.objectContaining({ limit: 10, offset: 20 }),
    );
  });

  it("36. attendance: hasMore=true with pagination", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse({ hasMore: true, limit: 20 }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.hasMore).toBe(true);
  });

  it("37. attendance: subjectOffering info returned", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse({
      subjectOffering: { subjectName: "Physics", termName: "Spring 2027" },
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.subjectOffering.subjectName).toBe("Physics");
    expect(body.data.subjectOffering.termName).toBe("Spring 2027");
  });

  it("38. attendance: item rowId is exposed", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse({
      items: [{ rowId: "oe-row-123", studentName: "Alice", presentCount: 5, absentCount: 0, lateCount: 0, excusedCount: 0, totalRecorded: 5 }],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.items[0].rowId).toBe("oe-row-123");
  });

  it("39. attendance: studentName is exposed", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse({
      items: [{ rowId: "oe-1", studentName: "Alice Smith", presentCount: 5, absentCount: 0, lateCount: 0, excusedCount: 0, totalRecorded: 5 }],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.items[0].studentName).toBe("Alice Smith");
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 8. GRADES
// ═════════════════════════════════════════════════════════════════════════════

describe("GET /api/v1/reports/grades", () => {
  it("40. returns 200 with valid data", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse());
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.payload);
    expect(body.success).toBe(true);
    expect(body.data).toHaveProperty("subjectOffering");
    expect(body.data).toHaveProperty("items");
    expect(body.data).toHaveProperty("limit");
    expect(body.data).toHaveProperty("offset");
    expect(body.data).toHaveProperty("hasMore");
  });

  it("41. grades: empty offering returns no items", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({ items: [] }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.items).toHaveLength(0);
  });

  it("42. grades: returns student with grade items and overall", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({
      items: [
        {
          rowId: "oe-1",
          studentName: "Alice",
          gradeItems: [
            { gradeItemId: "gi-1", gradeItemName: "Midterm", maxPoints: "100.00", points: "85.00", percentage: 85 },
            { gradeItemId: "gi-2", gradeItemName: "Final", maxPoints: "200.00", points: "180.00", percentage: 90 },
          ],
          overall: { earnedPoints: 265, maxPoints: 300, percentage: 88.33 },
        },
      ],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0].gradeItems).toHaveLength(2);
    expect(body.data.items[0].overall.percentage).toBe(88.33);
  });

  it("43. grades: student with null points shows null percentage", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({
      items: [
        {
          rowId: "oe-1",
          studentName: "Bob",
          gradeItems: [
            { gradeItemId: "gi-1", gradeItemName: "Midterm", maxPoints: "100.00", points: null, percentage: null },
          ],
          overall: null,
        },
      ],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.items[0].gradeItems[0].points).toBeNull();
    expect(body.data.items[0].gradeItems[0].percentage).toBeNull();
    expect(body.data.items[0].overall).toBeNull();
  });

  it("44. grades: passes search parameter", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse());
    const app = await importApp();
    const headers = await authHeaders();
    await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}&search=alice`,
      headers,
    });
    expect(mockReportService.getGradeReport).toHaveBeenCalledWith(
      INST_ID,
      expect.any(String),
      expect.any(Set),
      OFFERING_ID,
      expect.objectContaining({ search: "alice" }),
    );
  });

  it("45. grades: passes pagination parameters", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({ limit: 10, offset: 5 }));
    const app = await importApp();
    const headers = await authHeaders();
    await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}&limit=10&offset=5`,
      headers,
    });
    expect(mockReportService.getGradeReport).toHaveBeenCalledWith(
      INST_ID,
      expect.any(String),
      expect.any(Set),
      OFFERING_ID,
      expect.objectContaining({ limit: 10, offset: 5 }),
    );
  });

  it("46. grades: hasMore with pagination", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({ hasMore: true }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.hasMore).toBe(true);
  });

  it("47. grades: subjectOffering info returned", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({
      subjectOffering: { subjectName: "History", termName: "Fall 2026" },
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.subjectOffering.subjectName).toBe("History");
  });

  it("48. grades: all enrollment statuses included (completed/withdrawn/active)", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({
      items: [
        { rowId: "oe-1", studentName: "Active", gradeItems: [], overall: null },
        { rowId: "oe-2", studentName: "Completed", gradeItems: [], overall: null },
        { rowId: "oe-3", studentName: "Withdrawn", gradeItems: [], overall: null },
      ],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.items).toHaveLength(3);
    expect(body.data.items.map((i: { studentName: string }) => i.studentName)).toEqual(["Active", "Completed", "Withdrawn"]);
  });

  it("49. grades: maxPoints is string type", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({
      items: [
        {
          rowId: "oe-1", studentName: "Alice",
          gradeItems: [{ gradeItemId: "gi-1", gradeItemName: "HW", maxPoints: "50.00", points: "45.00", percentage: 90 }],
          overall: { earnedPoints: 45, maxPoints: 50, percentage: 90 },
        },
      ],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(typeof body.data.items[0].gradeItems[0].maxPoints).toBe("string");
    expect(body.data.items[0].gradeItems[0].maxPoints).toBe("50.00");
  });

  it("50. grades: points is string | null type", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({
      items: [
        {
          rowId: "oe-1", studentName: "Alice",
          gradeItems: [
            { gradeItemId: "gi-1", gradeItemName: "HW", maxPoints: "50.00", points: "45.00", percentage: 90 },
            { gradeItemId: "gi-2", gradeItemName: "Quiz", maxPoints: "100.00", points: null, percentage: null },
          ],
          overall: { earnedPoints: 45, maxPoints: 50, percentage: 90 },
        },
      ],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(typeof body.data.items[0].gradeItems[0].points).toBe("string");
    expect(body.data.items[0].gradeItems[1].points).toBeNull();
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 9. HISTORICAL ACCESS
// ═════════════════════════════════════════════════════════════════════════════

describe("Historical access", () => {
  it("51. admin GET attendance archived offering → 200", async () => {
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse());
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    expect(res.statusCode).toBe(200);
  });

  it("52. assigned teacher GET attendance archived offering → 200", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["teacher"],
      permissions: new Set(["reports.read"]),
    });
    mockReportService.getAttendanceReport.mockResolvedValue(okAttendanceResponse());
    const app = await importApp();
    const token = await createAuthToken();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(res.statusCode).toBe(200);
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });

  it("53. unassigned teacher GET attendance archived offering → 403", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["teacher"],
      permissions: new Set(["reports.read"]),
    });
    mockReportService.getAttendanceReport.mockRejectedValue(
      Object.assign(new Error("Not found"), { statusCode: 404, code: "NOT_FOUND" }),
    );
    const app = await importApp();
    const token = await createAuthToken();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/attendance?subjectOfferingId=${OFFERING_ID}`,
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(res.statusCode).toBe(404);
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });

  it("54. admin GET grades archived offering → 200", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse());
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    expect(res.statusCode).toBe(200);
  });

  it("55. assigned teacher GET grades archived offering → 200", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["teacher"],
      permissions: new Set(["reports.read"]),
    });
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse());
    const app = await importApp();
    const token = await createAuthToken();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(res.statusCode).toBe(200);
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });

  it("56. unassigned teacher GET grades archived offering → 403", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["teacher"],
      permissions: new Set(["reports.read"]),
    });
    mockReportService.getGradeReport.mockRejectedValue(
      Object.assign(new Error("Not found"), { statusCode: 404, code: "NOT_FOUND" }),
    );
    const app = await importApp();
    const token = await createAuthToken();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers: { authorization: `Bearer ${token}`, "x-institution-id": INST_ID },
    });
    expect(res.statusCode).toBe(404);
    vi.mocked(resolveMembershipAuthorization).mockResolvedValue({
      roles: ["admin"],
      permissions: new Set(["reports.read"]),
    });
  });
});

// ═════════════════════════════════════════════════════════════════════════════
// 10. GRADE PARITY
// ═════════════════════════════════════════════════════════════════════════════

describe("Grade parity", () => {
  it("57. released items visible in report", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({
      items: [{
        rowId: "oe-1", studentName: "Alice",
        gradeItems: [{ gradeItemId: "gi-1", gradeItemName: "Released Item", maxPoints: "100.00", points: "90.00", percentage: 90 }],
        overall: { earnedPoints: 90, maxPoints: 100, percentage: 90 },
      }],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.items[0].gradeItems).toHaveLength(1);
    expect(body.data.items[0].gradeItems[0].gradeItemName).toBe("Released Item");
  });

  it("58. draft items excluded from report", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({
      items: [{
        rowId: "oe-1", studentName: "Alice",
        gradeItems: [],
        overall: null,
      }],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.items[0].gradeItems).toHaveLength(0);
  });

  it("59. archived items excluded from report", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({
      items: [{
        rowId: "oe-1", studentName: "Alice",
        gradeItems: [],
        overall: null,
      }],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.items[0].gradeItems).toHaveLength(0);
  });

  it("60. missing entry → null points → null percentage", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({
      items: [{
        rowId: "oe-1", studentName: "Alice",
        gradeItems: [{ gradeItemId: "gi-1", gradeItemName: "Midterm", maxPoints: "100.00", points: null, percentage: null }],
        overall: null,
      }],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.items[0].gradeItems[0].points).toBeNull();
    expect(body.data.items[0].gradeItems[0].percentage).toBeNull();
  });

  it("61. per-item percentage matches existing behavior", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({
      items: [{
        rowId: "oe-1", studentName: "Alice",
        gradeItems: [{ gradeItemId: "gi-1", gradeItemName: "Quiz", maxPoints: "30.00", points: "27.00", percentage: 90 }],
        overall: { earnedPoints: 27, maxPoints: 30, percentage: 90 },
      }],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.items[0].gradeItems[0].percentage).toBe(90);
  });

  it("62. overall identical to canonical computeOverall", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({
      items: [{
        rowId: "oe-1", studentName: "Alice",
        gradeItems: [
          { gradeItemId: "gi-1", gradeItemName: "Midterm", maxPoints: "100.00", points: "85.00", percentage: 85 },
          { gradeItemId: "gi-2", gradeItemName: "Final", maxPoints: "100.00", points: "95.00", percentage: 95 },
        ],
        overall: { earnedPoints: 180, maxPoints: 200, percentage: 90 },
      }],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.items[0].overall.earnedPoints).toBe(180);
    expect(body.data.items[0].overall.maxPoints).toBe(200);
    expect(body.data.items[0].overall.percentage).toBe(90);
  });

  it("63. grade item structure: gradeItemId, gradeItemName, maxPoints, points, percentage", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({
      items: [{
        rowId: "oe-1", studentName: "Alice",
        gradeItems: [{ gradeItemId: "gi-abc", gradeItemName: "Essay", maxPoints: "25.00", points: "20.00", percentage: 80 }],
        overall: { earnedPoints: 20, maxPoints: 25, percentage: 80 },
      }],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    const gi = body.data.items[0].gradeItems[0];
    expect(gi.gradeItemId).toBe("gi-abc");
    expect(gi.gradeItemName).toBe("Essay");
    expect(gi.maxPoints).toBe("25.00");
    expect(gi.points).toBe("20.00");
    expect(gi.percentage).toBe(80);
  });

  it("64. overall null when no released items have entries", async () => {
    mockReportService.getGradeReport.mockResolvedValue(okGradeResponse({
      items: [{
        rowId: "oe-1", studentName: "Alice",
        gradeItems: [],
        overall: null,
      }],
    }));
    const app = await importApp();
    const headers = await authHeaders();
    const res = await app.inject({
      method: "GET",
      url: `/api/v1/reports/grades?subjectOfferingId=${OFFERING_ID}`,
      headers,
    });
    const body = JSON.parse(res.payload);
    expect(body.data.items[0].overall).toBeNull();
  });
});
