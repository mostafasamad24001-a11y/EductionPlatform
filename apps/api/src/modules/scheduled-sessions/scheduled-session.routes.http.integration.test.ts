import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";

const FAKE_SUPABASE_URL = "https://test-scheduled-sessions.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const OTHER_INSTITUTION_ID = "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f";
const USER_ID = "123e4567-e89b-12d3-a456-426614174000";
const SESSION_ID = "d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f80";
const SO_ID = "e5f6a7b8-c9d0-4e1f-2a3b-4c5d6e7f8091";
const MEMBER_ID = "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f809102";

const {
  mockIdentityUser,
  mockGetDb,
  mockScheduledSessionService,
} = vi.hoisted(() => ({
  mockIdentityUser: { current: null as Record<string, unknown> | null },
  mockGetDb: vi.fn(),
  mockScheduledSessionService: {
    listScheduledSessions: vi.fn(),
    getScheduledSession: vi.fn(),
    createScheduledSession: vi.fn(),
    updateScheduledSession: vi.fn(),
    deleteScheduledSession: vi.fn(),
  },
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("./scheduled-session.service.js", () => ({
  scheduledSessionService: mockScheduledSessionService,
}));

vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi.fn().mockResolvedValue({
    roles: ["admin"],
    permissions: new Set(["timetable.read", "timetable.manage"]),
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

const SUBJECT_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const COHORT_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d61";
const TERM_ID = "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e72";
const YEAR_ID = "d4e5f6a7-b8c9-4d0e-1f2a-3b4c5d6e7f83";

const mockEnrichedSession = {
  id: SESSION_ID,
  institutionId: INSTITUTION_ID,
  subjectOfferingId: SO_ID,
  date: "2026-09-01",
  startTime: "09:00",
  endTime: "10:30",
  roomId: null,
  room: null,
  sessionTypeId: null,
  sessionType: null,
  recurrenceRuleId: null,
  recurrenceOccurrenceDate: null,
  recurrenceOrigin: null,
  location: "Room 101",
  notes: "First session",
  status: "scheduled" as const,
  subject: { id: SUBJECT_ID, code: "MATH101", name: "Mathematics" },
  cohort: { id: COHORT_ID, name: "Grade 10A" },
  term: { id: TERM_ID, name: "Fall 2026" },
  academicYear: { id: YEAR_ID, name: "2026-2027" },
  teachers: [
    {
      membershipId: MEMBER_ID,
      displayName: "John Doe",
      avatarUrl: null,
    },
  ],
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  updatedAt: new Date("2026-01-01T00:00:00.000Z"),
};

function setupAdminMocks() {
  mockScheduledSessionService.listScheduledSessions.mockResolvedValue({
    sessions: [mockEnrichedSession],
    hasMore: false,
  });
  mockScheduledSessionService.getScheduledSession.mockResolvedValue(mockEnrichedSession);
  mockScheduledSessionService.createScheduledSession.mockResolvedValue(mockEnrichedSession);
  mockScheduledSessionService.updateScheduledSession.mockResolvedValue(mockEnrichedSession);
  mockScheduledSessionService.deleteScheduledSession.mockResolvedValue(undefined);
}

const validCreatePayload = {
  subjectOfferingId: SO_ID,
  date: "2026-09-01",
  startTime: "09:00",
  endTime: "10:30",
  teacherMembershipIds: [MEMBER_ID],
};

// ─── PERMISSIONS ────────────────────────────────────────────────────

describe("Permission: scheduled sessions use timetable.read / timetable.manage", () => {
  it("teacher GET list dispatches (timetable.read)", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["timetable.read"]),
    });
    mockScheduledSessionService.listScheduledSessions.mockResolvedValueOnce({
      sessions: [mockEnrichedSession],
      hasMore: false,
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/scheduled-sessions?dateFrom=2026-09-01&dateTo=2026-09-30",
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
      url: "/api/v1/scheduled-sessions?dateFrom=2026-09-01&dateTo=2026-09-30",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("teacher POST → 403 (lacks timetable.manage)", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["timetable.read"]),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/scheduled-sessions",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: validCreatePayload,
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("teacher PATCH → 403", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["timetable.read"]),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/scheduled-sessions/${SESSION_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { location: "Room 202" },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("teacher DELETE → 403", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["teacher"],
      permissions: new Set(["timetable.read"]),
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/scheduled-sessions/${SESSION_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("admin GET by-id dispatches (timetable.read)", async () => {
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["admin"],
      permissions: new Set(["timetable.read"]),
    });
    mockScheduledSessionService.getScheduledSession.mockResolvedValueOnce(mockEnrichedSession);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/scheduled-sessions/${SESSION_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    await app.close();
  });

  it("admin POST dispatches (timetable.manage)", async () => {
    setupAdminMocks();
    const { resolveMembershipAuthorization } = await import("../../authorization/authorization-context.js");
    vi.mocked(resolveMembershipAuthorization).mockResolvedValueOnce({
      roles: ["admin"],
      permissions: new Set(["timetable.read", "timetable.manage"]),
    });
    mockScheduledSessionService.createScheduledSession.mockResolvedValueOnce(mockEnrichedSession);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/scheduled-sessions",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: validCreatePayload,
    });

    expect(response.statusCode).toBe(201);
    await app.close();
  });

  it("admin DELETE dispatches (timetable.manage)", async () => {
    setupAdminMocks();
    mockScheduledSessionService.deleteScheduledSession.mockResolvedValueOnce(undefined);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/scheduled-sessions/${SESSION_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(204);
    await app.close();
  });
});

// ─── AUTH ───────────────────────────────────────────────────────────

describe("Auth: scheduled sessions", () => {
  it("no token → 401", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/scheduled-sessions?dateFrom=2026-09-01&dateTo=2026-09-30",
      headers: { "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(401);
    await app.close();
  });

  it("invalid token → 401", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/scheduled-sessions?dateFrom=2026-09-01&dateTo=2026-09-30",
      headers: { authorization: "Bearer invalid-token", "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(401);
    await app.close();
  });
});

// ─── CROSS-TENANT ───────────────────────────────────────────────────

describe("Cross-tenant isolation", () => {
  it("GET /:id with other institution returns 404", async () => {
    mockScheduledSessionService.getScheduledSession.mockRejectedValueOnce(
      new (await import("../../lib/errors/app-errors.js")).ScheduledSessionNotFoundError(),
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/scheduled-sessions/${SESSION_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    await app.close();
  });

  it("DELETE /:id with other institution returns 404", async () => {
    mockScheduledSessionService.deleteScheduledSession.mockRejectedValueOnce(
      new (await import("../../lib/errors/app-errors.js")).ScheduledSessionNotFoundError(),
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/scheduled-sessions/${SESSION_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    await app.close();
  });
});

// ─── DOMAIN: SCHEDULED SESSION HTTP DOMAIN ──────────────────────────

describe("Domain: Scheduled Session HTTP Domain", () => {
  it("POST success → 201 with enriched data", async () => {
    setupAdminMocks();
    mockScheduledSessionService.createScheduledSession.mockResolvedValueOnce(mockEnrichedSession);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/scheduled-sessions",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: validCreatePayload,
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.data.id).toBe(SESSION_ID);
    expect(body.data.subject.name).toBe("Mathematics");
    expect(body.data.cohort.name).toBe("Grade 10A");
    expect(body.data.teachers).toHaveLength(1);
    await app.close();
  });

  it("GET list success → 200 with array", async () => {
    setupAdminMocks();
    mockScheduledSessionService.listScheduledSessions.mockResolvedValueOnce({
      sessions: [mockEnrichedSession],
      hasMore: false,
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/scheduled-sessions?dateFrom=2026-09-01&dateTo=2026-09-30",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.scheduledSessions).toHaveLength(1);
    expect(body.data.hasMore).toBe(false);
    await app.close();
  });

  it("GET /:id success → 200", async () => {
    setupAdminMocks();
    mockScheduledSessionService.getScheduledSession.mockResolvedValueOnce(mockEnrichedSession);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/scheduled-sessions/${SESSION_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.id).toBe(SESSION_ID);
    await app.close();
  });

  it("GET /:id not found → 404", async () => {
    mockScheduledSessionService.getScheduledSession.mockRejectedValueOnce(
      new (await import("../../lib/errors/app-errors.js")).ScheduledSessionNotFoundError(),
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/scheduled-sessions/00000000-0000-0000-0000-000000000000`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("SCHEDULED_SESSION_NOT_FOUND");
    await app.close();
  });

  it("POST invalid body → 400", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/scheduled-sessions",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { invalidField: true },
    });

    expect(response.statusCode).toBe(400);
    await app.close();
  });

  it("POST time conflict → 409", async () => {
    const { ScheduledSessionCohortConflictError } = await import("../../lib/errors/app-errors.js");
    mockScheduledSessionService.createScheduledSession.mockRejectedValueOnce(
      new ScheduledSessionCohortConflictError(),
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/scheduled-sessions",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: validCreatePayload,
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("SCHEDULED_SESSION_COHORT_CONFLICT");
    await app.close();
  });

  it("POST duplicate session → 409", async () => {
    const { ScheduledSessionDuplicateError } = await import("../../lib/errors/app-errors.js");
    mockScheduledSessionService.createScheduledSession.mockRejectedValueOnce(
      new ScheduledSessionDuplicateError(),
    );

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/scheduled-sessions",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: validCreatePayload,
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("SCHEDULED_SESSION_DUPLICATE");
    await app.close();
  });

  it("PATCH success → 200", async () => {
    setupAdminMocks();
    mockScheduledSessionService.updateScheduledSession.mockResolvedValueOnce({
      ...mockEnrichedSession,
      location: "Room 202",
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/scheduled-sessions/${SESSION_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { location: "Room 202" },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.location).toBe("Room 202");
    await app.close();
  });

  it("DELETE success → 204", async () => {
    setupAdminMocks();
    mockScheduledSessionService.deleteScheduledSession.mockResolvedValueOnce(undefined);

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/scheduled-sessions/${SESSION_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(204);
    await app.close();
  });

  it("GET list with date range passes query to service", async () => {
    setupAdminMocks();
    mockScheduledSessionService.listScheduledSessions.mockResolvedValueOnce({
      sessions: [],
      hasMore: false,
    });

    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/scheduled-sessions?dateFrom=2026-09-01&dateTo=2026-09-30&status=scheduled",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(mockScheduledSessionService.listScheduledSessions).toHaveBeenCalledWith(
      INSTITUTION_ID,
      expect.objectContaining({ dateFrom: "2026-09-01", dateTo: "2026-09-30", status: "scheduled" }),
      expect.any(String),
      expect.any(Boolean),
    );
    await app.close();
  });

  it("POST with missing required fields → 400", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/scheduled-sessions",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { subjectOfferingId: SO_ID },
    });

    expect(response.statusCode).toBe(400);
    await app.close();
  });

  it("rejects malformed scheduled-session IDs before authorization", async () => {
    const { buildApp } = await import("../../app.js");
    const app = await buildApp();
    await app.ready();

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/scheduled-sessions/not-a-uuid",
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("VALIDATION_ERROR");
    expect(mockScheduledSessionService.getScheduledSession).not.toHaveBeenCalled();

    await app.close();
  });
});
