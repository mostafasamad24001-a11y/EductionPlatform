import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import * as jose from "jose";
import { setTestJwksOverride, clearTestJwksOverride, createTestJwks } from "../../auth/jwt-verify.js";

/**
 * Calendar event HTTP integration tests (Phase 4 Prompt 4).
 *
 * Full-stack through buildApp(): JWT auth -> tenant -> authorization ->
 * routes -> REAL service (timezone conversion included). Only the
 * repository, the association validation and the DB are mocked.
 */

const FAKE_SUPABASE_URL = "https://test-calendar-events.supabase.co";
const EXPECTED_ISSUER = `${FAKE_SUPABASE_URL}/auth/v1`;
const EXPECTED_AUDIENCE = "authenticated";

const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const OTHER_INSTITUTION_ID = "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f";
const EVENT_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const USER_ID = "123e4567-e89b-12d3-a456-426614174000";

const {
  mockIdentityUser,
  mockAuthz,
  mockGetDb,
  mockCalendarEventRepository,
  mockValidateAssociations,
} = vi.hoisted(() => {
  const state = {
    identityUser: null as Record<string, unknown> | null,
    authz: {
      roles: ["admin"] as string[],
      permissions: new Set(["academics.read", "academics.manage"]),
    },
  };
  return {
    mockIdentityUser: {
      get current() {
        return state.identityUser;
      },
      set current(value: Record<string, unknown> | null) {
        state.identityUser = value;
      },
    },
    mockAuthz: state,
    mockGetDb: vi.fn(),
    mockCalendarEventRepository: {
      listInRange: vi.fn(),
      findByIdForInstitution: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
      findInstitutionTimezone: vi.fn(),
    },
    mockValidateAssociations: vi.fn(),
  };
});

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("./calendar-event.repository.js", () => ({
  calendarEventRepository: mockCalendarEventRepository,
}));

vi.mock("./calendar-event.validation.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./calendar-event.validation.js")>()),
  validateCalendarEventAssociations: (...args: unknown[]) =>
    mockValidateAssociations(...args),
}));

vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi.fn().mockImplementation(() =>
    Promise.resolve({
      roles: [...mockAuthz.authz.roles],
      permissions: new Set(mockAuthz.authz.permissions),
    }),
  ),
}));

vi.mock("../../authorization/tenant-context.js", () => ({
  parseInstitutionId: vi.fn().mockImplementation((val: string) => val),
  resolveTenantContext: vi.fn().mockImplementation((_userId: string, institutionId: string) =>
    Promise.resolve({
      institution: { id: institutionId, name: "Test Institution", slug: "test-inst" },
      membership: { id: "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f809102", status: "active" },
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

async function createTestJwt(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new jose.SignJWT({
    sub: USER_ID,
    email: "admin@example.com",
    iss: EXPECTED_ISSUER,
    aud: EXPECTED_AUDIENCE,
    exp: now + 3600,
    iat: now,
  })
    .setProtectedHeader({ alg: "ES256", kid: "test-key-001" })
    .sign(testPrivateKey);
}

beforeEach(async () => {
  vi.clearAllMocks();
  process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;
  mockAuthz.authz.roles = ["admin"];
  mockAuthz.authz.permissions = new Set(["academics.read", "academics.manage"]);
  const { privateKey, publicKey } = await jose.generateKeyPair("ES256");
  testPrivateKey = privateKey;
  setTestJwksOverride(await createTestJwks(publicKey, "test-key-001"));
  mockIdentityUser.current = {
    id: "app-user-001",
    authUserId: USER_ID,
    email: "admin@example.com",
    displayName: "Admin User",
    preferredLanguage: "en",
    status: "active",
  };
  mockValidateAssociations.mockResolvedValue(undefined);
  mockCalendarEventRepository.findInstitutionTimezone.mockResolvedValue("Asia/Baghdad");
  mockGetDb.mockReturnValue({
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockImplementation(() =>
      Promise.resolve(mockIdentityUser.current ? [mockIdentityUser.current] : []),
    ),
    innerJoin: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    transaction: vi.fn(async (cb: (tx: unknown) => unknown) =>
      cb({
        insert: vi.fn().mockReturnValue({
          values: vi.fn().mockReturnValue({
            returning: vi.fn().mockResolvedValue([
              { id: "audit-00000000-0000-4000-8000-000000000001" },
            ]),
          }),
        }),
        select: vi.fn().mockReturnThis(),
        from: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        limit: vi.fn().mockResolvedValue([]),
        orderBy: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        set: vi.fn().mockReturnThis(),
        delete: vi.fn().mockReturnThis(),
      }),
    ),
    insert: vi.fn().mockReturnValue({
      values: vi.fn().mockReturnValue({
        returning: vi.fn().mockResolvedValue([
          { id: "audit-00000000-0000-4000-8000-000000000001" },
        ]),
      }),
    }),
  });
});

afterEach(() => {
  clearTestJwksOverride();
});

const now = new Date("2026-01-01T00:00:00.000Z");

const mockAllDayEvent = {
  id: EVENT_ID,
  institutionId: INSTITUTION_ID,
  title: "Founders Day",
  description: null,
  location: null,
  eventType: "general" as const,
  temporalMode: "all_day" as const,
  allDayStartDate: "2026-03-10",
  allDayEndDate: "2026-03-10",
  startsAt: null,
  endsAt: null,
  academicYearId: null,
  termId: null,
  createdByMembershipId: "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f809102",
  createdAt: now,
  updatedAt: now,
};

const mockTimedEvent = {
  ...mockAllDayEvent,
  id: "b1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
  title: "Staff Meeting",
  eventType: "meeting" as const,
  temporalMode: "timed" as const,
  allDayStartDate: null,
  allDayEndDate: null,
  startsAt: new Date("2026-03-10T06:00:00.000Z"),
  endsAt: new Date("2026-03-10T07:00:00.000Z"),
};

async function buildReadyApp() {
  const { buildApp } = await import("../../app.js");
  const app = await buildApp();
  await app.ready();
  return app;
}

// ─── Auth / permissions ────────────────────────────────────────────

describe("Auth", () => {
  it("returns 401 when no token is provided", async () => {
    const app = await buildReadyApp();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/calendar-events?from=2026-03-01&to=2026-04-01",
      headers: { "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(401);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(false);
    expect(body.error.code).toBe("AUTH_MISSING_TOKEN");
    await app.close();
  });

  it("returns 403 on GET when the actor lacks academics.read", async () => {
    mockAuthz.authz.roles = ["student"];
    mockAuthz.authz.permissions = new Set(["memberships.read"]);

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/calendar-events?from=2026-03-01&to=2026-04-01",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(403);
    await app.close();
  });

  it("returns 403 on POST/PATCH/DELETE when the actor lacks academics.manage", async () => {
    mockAuthz.authz.roles = ["teacher"];
    mockAuthz.authz.permissions = new Set(["academics.read"]);

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const headers = { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID };

    const post = await app.inject({
      method: "POST",
      url: "/api/v1/calendar-events",
      headers,
      payload: {
        temporalMode: "all_day",
        title: "Nope",
        allDayStartDate: "2026-03-10",
        allDayEndDate: "2026-03-10",
      },
    });
    expect(post.statusCode).toBe(403);

    const patch = await app.inject({
      method: "PATCH",
      url: `/api/v1/calendar-events/${EVENT_ID}`,
      headers,
      payload: { title: "Nope" },
    });
    expect(patch.statusCode).toBe(403);

    const del = await app.inject({
      method: "DELETE",
      url: `/api/v1/calendar-events/${EVENT_ID}`,
      headers,
    });
    expect(del.statusCode).toBe(403);
    await app.close();
  });
});

// ─── GET list ──────────────────────────────────────────────────────

describe("GET /api/v1/calendar-events", () => {
  it("returns the bounded window echo, institution timezone and events", async () => {
    mockCalendarEventRepository.listInRange.mockResolvedValueOnce([mockAllDayEvent]);

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/calendar-events?from=2026-03-01&to=2026-04-01",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.from).toBe("2026-03-01");
    expect(body.data.to).toBe("2026-04-01");
    expect(body.data.institutionTimezone).toBe("Asia/Baghdad");
    expect(body.data.calendarEvents).toHaveLength(1);
    expect(body.data.calendarEvents[0].id).toBe(EVENT_ID);
    // Canonical values pass through untouched: date-only stays date-only.
    expect(body.data.calendarEvents[0].allDayStartDate).toBe("2026-03-10");
    expect(body.data.calendarEvents[0].startsAt).toBeNull();
    await app.close();
  });

  it("passes optional filters through to the bounded query", async () => {
    mockCalendarEventRepository.listInRange.mockResolvedValueOnce([]);

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/calendar-events?from=2026-03-01&to=2026-03-08&eventType=exam",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    expect(mockCalendarEventRepository.listInRange).toHaveBeenCalledWith(
      expect.anything(),
      INSTITUTION_ID,
      expect.anything(),
      expect.objectContaining({ eventType: "exam" }),
    );
    await app.close();
  });

  it("returns 400 without the required [from, to) window (no fetch-all)", async () => {
    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/calendar-events",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(400);
    expect(mockCalendarEventRepository.listInRange).not.toHaveBeenCalled();
    await app.close();
  });

  it("returns 400 when the window exceeds 366 days", async () => {
    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/calendar-events?from=2024-01-01&to=2026-01-03",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(400);
    expect(mockCalendarEventRepository.listInRange).not.toHaveBeenCalled();
    await app.close();
  });

  it("returns 400 when from is not before to", async () => {
    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/calendar-events?from=2026-04-01&to=2026-03-01",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(400);
    await app.close();
  });
});

// ─── GET by id ─────────────────────────────────────────────────────

describe("GET /api/v1/calendar-events/:id", () => {
  it("returns the event", async () => {
    mockCalendarEventRepository.findByIdForInstitution.mockResolvedValueOnce(mockTimedEvent);

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/calendar-events/${EVENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.id).toBe(mockTimedEvent.id);
    // Timed instants serialize as canonical ISO UTC.
    expect(body.data.startsAt).toBe("2026-03-10T06:00:00.000Z");
    expect(body.data.endsAt).toBe("2026-03-10T07:00:00.000Z");
    expect(body.data.allDayStartDate).toBeNull();
    await app.close();
  });

  it("returns 404 for an event outside the institution (non-leaking)", async () => {
    mockCalendarEventRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/calendar-events/${EVENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("CALENDAR_EVENT_NOT_FOUND");
    await app.close();
  });
});

// ─── POST ──────────────────────────────────────────────────────────

describe("POST /api/v1/calendar-events", () => {
  it("creates an all-day event with date-only columns", async () => {
    mockCalendarEventRepository.create.mockResolvedValueOnce(mockAllDayEvent);

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/calendar-events",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        temporalMode: "all_day",
        title: "Founders Day",
        allDayStartDate: "2026-03-10",
        allDayEndDate: "2026-03-10",
      },
    });

    expect(response.statusCode).toBe(201);
    const body = JSON.parse(response.payload);
    expect(body.success).toBe(true);
    expect(body.data.allDayStartDate).toBe("2026-03-10");
    expect(body.data.startsAt).toBeNull();
    const inserted = mockCalendarEventRepository.create.mock.calls[0]![1];
    expect(inserted.temporal_mode).toBe("all_day");
    expect(inserted.all_day_start_date).toBe("2026-03-10");
    expect(inserted.starts_at).toBeNull();
    await app.close();
  });

  it("creates a timed event converted from institution-local wall clock", async () => {
    mockCalendarEventRepository.create.mockResolvedValueOnce(mockTimedEvent);

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/calendar-events",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        temporalMode: "timed",
        title: "Staff Meeting",
        startDate: "2026-03-10",
        startTime: "09:00",
        endDate: "2026-03-10",
        endTime: "10:00",
      },
    });

    expect(response.statusCode).toBe(201);
    const inserted = mockCalendarEventRepository.create.mock.calls[0]![1];
    // Asia/Baghdad is UTC+03:00 — 09:00 local is 06:00Z.
    expect(inserted.starts_at.toISOString()).toBe("2026-03-10T06:00:00.000Z");
    expect(inserted.ends_at.toISOString()).toBe("2026-03-10T07:00:00.000Z");
    expect(inserted.temporal_mode).toBe("timed");
    expect(inserted.all_day_start_date).toBeNull();
    await app.close();
  });

  it("rejects a hybrid payload carrying both all-day and timed fields", async () => {
    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/calendar-events",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        temporalMode: "all_day",
        title: "Hybrid",
        allDayStartDate: "2026-03-10",
        allDayEndDate: "2026-03-10",
        startDate: "2026-03-10",
        startTime: "09:00",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(mockCalendarEventRepository.create).not.toHaveBeenCalled();
    await app.close();
  });

  it("rejects an all-day payload whose end is before its start", async () => {
    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/calendar-events",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        temporalMode: "all_day",
        title: "Backwards",
        allDayStartDate: "2026-03-12",
        allDayEndDate: "2026-03-10",
      },
    });

    expect(response.statusCode).toBe(400);
    expect(mockCalendarEventRepository.create).not.toHaveBeenCalled();
    await app.close();
  });

  it("rejects a DST-gap wall clock with CALENDAR_EVENT_LOCAL_TIME_INVALID", async () => {
    mockCalendarEventRepository.findInstitutionTimezone.mockResolvedValue("America/New_York");

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/calendar-events",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        temporalMode: "timed",
        title: "Nonexistent",
        startDate: "2026-03-08",
        startTime: "02:30",
        endDate: "2026-03-08",
        endTime: "03:30",
      },
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("CALENDAR_EVENT_LOCAL_TIME_INVALID");
    expect(mockCalendarEventRepository.create).not.toHaveBeenCalled();
    await app.close();
  });

  it("rejects an ambiguous fall-back wall clock with CALENDAR_EVENT_LOCAL_TIME_AMBIGUOUS", async () => {
    mockCalendarEventRepository.findInstitutionTimezone.mockResolvedValue("America/New_York");

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/calendar-events",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        temporalMode: "timed",
        title: "Ambiguous",
        startDate: "2026-11-01",
        startTime: "01:30",
        endDate: "2026-11-01",
        endTime: "02:30",
      },
    });

    expect(response.statusCode).toBe(400);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("CALENDAR_EVENT_LOCAL_TIME_AMBIGUOUS");
    await app.close();
  });

  it("propagates a closed-year rejection as 409 CALENDAR_EVENT_YEAR_CLOSED", async () => {
    const { CalendarEventYearClosedError } = await import("../../lib/errors/app-errors.js");
    mockValidateAssociations.mockRejectedValueOnce(new CalendarEventYearClosedError());

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/calendar-events",
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        temporalMode: "all_day",
        title: "Historical",
        academicYearId: "8d4e5f6a-7b8c-4d0e-9f2a-3b4c5d6e7f80",
        allDayStartDate: "2026-03-10",
        allDayEndDate: "2026-03-10",
      },
    });

    expect(response.statusCode).toBe(409);
    const body = JSON.parse(response.payload);
    expect(body.error.code).toBe("CALENDAR_EVENT_YEAR_CLOSED");
    await app.close();
  });
});

// ─── PATCH ─────────────────────────────────────────────────────────

describe("PATCH /api/v1/calendar-events/:id", () => {
  it("updates fields and returns the mapped record", async () => {
    mockCalendarEventRepository.findByIdForInstitution.mockResolvedValueOnce(mockAllDayEvent);
    mockCalendarEventRepository.update.mockResolvedValueOnce({
      ...mockAllDayEvent,
      title: "Founders Day 2026",
    });

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/calendar-events/${EVENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: { title: "Founders Day 2026" },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.title).toBe("Founders Day 2026");
    await app.close();
  });

  it("supports a complete temporal replacement from all_day to timed", async () => {
    mockCalendarEventRepository.findByIdForInstitution.mockResolvedValueOnce(mockAllDayEvent);
    mockCalendarEventRepository.update.mockResolvedValueOnce(mockTimedEvent);

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/calendar-events/${EVENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {
        temporal: {
          temporalMode: "timed",
          startDate: "2026-03-10",
          startTime: "09:00",
          endDate: "2026-03-10",
          endTime: "10:00",
        },
      },
    });

    expect(response.statusCode).toBe(200);
    const updateArg = mockCalendarEventRepository.update.mock.calls[0]![3];
    expect(updateArg.temporal_mode).toBe("timed");
    expect(updateArg.starts_at.toISOString()).toBe("2026-03-10T06:00:00.000Z");
    expect(updateArg.all_day_start_date).toBeNull();
    await app.close();
  });

  it("returns 404 for an event outside the institution", async () => {
    mockCalendarEventRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/calendar-events/${EVENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
      payload: { title: "Hacked" },
    });

    expect(response.statusCode).toBe(404);
    await app.close();
  });

  it("returns 400 for an empty update body", async () => {
    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "PATCH",
      url: `/api/v1/calendar-events/${EVENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
      payload: {},
    });

    expect(response.statusCode).toBe(400);
    await app.close();
  });
});

// ─── DELETE ────────────────────────────────────────────────────────

describe("DELETE /api/v1/calendar-events/:id", () => {
  it("deletes and returns deleted: true", async () => {
    mockCalendarEventRepository.findByIdForInstitution.mockResolvedValueOnce(mockAllDayEvent);
    mockCalendarEventRepository.delete.mockResolvedValueOnce(true);

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/calendar-events/${EVENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(200);
    const body = JSON.parse(response.payload);
    expect(body.data.deleted).toBe(true);
    expect(mockCalendarEventRepository.delete).toHaveBeenCalledWith(
      expect.anything(),
      EVENT_ID,
      INSTITUTION_ID,
    );
    await app.close();
  });

  it("returns 404 when the event is not in the institution", async () => {
    mockCalendarEventRepository.findByIdForInstitution.mockResolvedValueOnce(null);

    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "DELETE",
      url: `/api/v1/calendar-events/${EVENT_ID}`,
      headers: { authorization: `Bearer ${jwt}`, "x-institution-id": OTHER_INSTITUTION_ID },
    });

    expect(response.statusCode).toBe(404);
    expect(mockCalendarEventRepository.delete).not.toHaveBeenCalled();
    await app.close();
  });
});
