import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as jose from "jose";
import {
  clearTestJwksOverride,
  createTestJwks,
  setTestJwksOverride,
} from "../../auth/jwt-verify.js";

const FAKE_SUPABASE_URL = "https://test-calendar-read.supabase.co";
const USER_ID = "123e4567-e89b-12d3-a456-426614174000";
const INSTITUTION_ID = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const OTHER_INSTITUTION_ID = "c3d4e5f6-a7b8-4c9d-0e1f-2a3b4c5d6e7f";
const MEMBERSHIP_ID = "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f809102";
const HOLIDAY_ID = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";

const routeMocks = vi.hoisted(() => ({
  identityUser: null as Record<string, unknown> | null,
  authz: {
    roles: ["admin"] as string[],
    permissions: new Set(["academics.read", "academics.manage", "timetable.read", "timetable.manage"]),
  },
  allowedInstitutionId: "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e" as string | null,
  tenantMembershipAvailable: true,
  getDb: vi.fn(),
  calendarReadModel: {
    getUnifiedEvents: vi.fn(),
    getUnifiedDay: vi.fn(),
  },
  holidayService: {
    listHolidays: vi.fn(),
    getHoliday: vi.fn(),
    createHoliday: vi.fn(),
  },
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => routeMocks.getDb(...args),
  closeDb: vi.fn(),
}));

vi.mock("../../authorization/authorization-context.js", () => ({
  resolveMembershipAuthorization: vi.fn().mockImplementation(() =>
    Promise.resolve({
      roles: [...routeMocks.authz.roles],
      permissions: new Set(routeMocks.authz.permissions),
    }),
  ),
}));

vi.mock("../../authorization/tenant-context.js", async () => {
  const errors =
    await vi.importActual<typeof import("../../lib/errors/app-errors.js")>(
      "../../lib/errors/app-errors.js",
    );
  return {
    parseInstitutionId: vi.fn((value: string) => value),
    resolveTenantContext: vi.fn(async (_userId: string, institutionId: string) => {
      if (
        !routeMocks.tenantMembershipAvailable ||
        (routeMocks.allowedInstitutionId &&
          institutionId !== routeMocks.allowedInstitutionId)
      ) {
        throw new errors.InstitutionAccessDeniedError();
      }
      return {
        institution: {
          id: institutionId,
          name: "Test Institution",
          slug: "test-inst",
        },
        membership: {
          id: "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f809102",
          status: "active",
        },
      };
    }),
  };
});

vi.mock("../../identity/resolve-user.js", () => ({
  resolveApplicationUser: vi.fn().mockImplementation(() => {
    if (routeMocks.identityUser) return Promise.resolve(routeMocks.identityUser);
    throw new Error("No mock user configured");
  }),
}));

vi.mock("./calendar-read.service.js", () => ({
  CalendarReadModel: routeMocks.calendarReadModel,
}));

vi.mock("../holidays/holiday.service.js", () => ({
  HolidayService: routeMocks.holidayService,
}));

let testPrivateKey: jose.CryptoKey;

async function createTestJwt(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return new jose.SignJWT({
    sub: USER_ID,
    email: "calendar-reader@example.com",
    iss: `${FAKE_SUPABASE_URL}/auth/v1`,
    aud: "authenticated",
    exp: now + 3600,
    iat: now,
  })
    .setProtectedHeader({ alg: "ES256", kid: "calendar-read-key" })
    .sign(testPrivateKey);
}

async function buildReadyApp() {
  const { buildApp } = await import("../../app.js");
  const app = await buildApp();
  await app.ready();
  return app;
}

beforeEach(async () => {
  vi.clearAllMocks();
  process.env["SUPABASE_URL"] = FAKE_SUPABASE_URL;
  routeMocks.authz.roles = ["admin"];
  routeMocks.authz.permissions = new Set([
    "academics.read",
    "academics.manage",
    "timetable.read",
    "timetable.manage",
  ]);
  routeMocks.allowedInstitutionId = INSTITUTION_ID;
  routeMocks.tenantMembershipAvailable = true;
  routeMocks.identityUser = {
    id: "app-user-001",
    authUserId: USER_ID,
    email: "calendar-reader@example.com",
    displayName: "Calendar Reader",
    preferredLanguage: "en",
    status: "active",
  };
  routeMocks.getDb.mockReturnValue({});
  routeMocks.calendarReadModel.getUnifiedEvents.mockResolvedValue([]);
  routeMocks.calendarReadModel.getUnifiedDay.mockResolvedValue({
    date: "2026-03-10",
    events: [],
    holidays: [],
    isNonInstructional: false,
  });
  routeMocks.holidayService.listHolidays.mockResolvedValue([]);
  routeMocks.holidayService.getHoliday.mockResolvedValue({
    id: HOLIDAY_ID,
    institution_id: INSTITUTION_ID,
    name: "Spring break",
    description: null,
    category: "academic_break",
    start_date: "2026-03-10",
    end_date: "2026-03-12",
    academic_year_id: null,
    term_id: null,
    created_by_membership_id: MEMBERSHIP_ID,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  });
  routeMocks.holidayService.createHoliday.mockImplementation(
    async (body: Record<string, unknown>, context: { tenant: { institution: { id: string }; membership: { id: string } } }) => ({
      id: HOLIDAY_ID,
      institution_id: context.tenant.institution.id,
      name: body.name,
      description: body.description ?? null,
      category: body.category ?? "institution_closure",
      start_date: body.start_date,
      end_date: body.end_date,
      academic_year_id: body.academic_year_id ?? null,
      term_id: body.term_id ?? null,
      created_by_membership_id: context.tenant.membership.id,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    }),
  );

  const { privateKey, publicKey } = await jose.generateKeyPair("ES256");
  testPrivateKey = privateKey;
  setTestJwksOverride(await createTestJwks(publicKey, "calendar-read-key"));
});

afterEach(() => {
  clearTestJwksOverride();
});

describe("calendar and holiday routes through the active app", () => {
  it("registers the unified calendar route and rejects unauthenticated reads", async () => {
    const app = await buildReadyApp();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/calendar/read/model?from=2026-03-01&to=2026-04-01",
      headers: { "x-institution-id": INSTITUTION_ID },
    });
    expect(response.statusCode).toBe(401);
    expect(JSON.parse(response.payload).error.code).toBe("AUTH_MISSING_TOKEN");
    await app.close();
  });

  it("returns a timetable-only member's scoped projection without academic events", async () => {
    routeMocks.authz.roles = ["student"];
    routeMocks.authz.permissions = new Set(["timetable.read"]);
    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/calendar/read/model?from=2026-03-01&to=2026-04-01",
      headers: {
        authorization: `Bearer ${jwt}`,
        "x-institution-id": INSTITUTION_ID,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(routeMocks.calendarReadModel.getUnifiedEvents).toHaveBeenCalledWith(
      INSTITUTION_ID,
      "2026-03-01",
      "2026-04-01",
      {
        membershipId: MEMBERSHIP_ID,
        canReadAcademicCalendar: false,
        canReadTimetable: true,
        canManageTimetable: false,
      },
    );
    await app.close();
  });

  it("keeps teacher timetable reads scoped while preserving their academic-read capability", async () => {
    routeMocks.authz.roles = ["teacher"];
    routeMocks.authz.permissions = new Set(["academics.read", "timetable.read"]);
    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/calendar/read/model?from=2026-03-01&to=2026-04-01",
      headers: {
        authorization: `Bearer ${jwt}`,
        "x-institution-id": INSTITUTION_ID,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(routeMocks.calendarReadModel.getUnifiedEvents).toHaveBeenCalledWith(
      INSTITUTION_ID,
      "2026-03-01",
      "2026-04-01",
      {
        membershipId: MEMBERSHIP_ID,
        canReadAcademicCalendar: true,
        canReadTimetable: true,
        canManageTimetable: false,
      },
    );
    await app.close();
  });

  it("gives a tenant admin broad timetable projection through tenant permissions", async () => {
    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/calendar/read/model?from=2026-03-01&to=2026-04-01",
      headers: {
        authorization: `Bearer ${jwt}`,
        "x-institution-id": INSTITUTION_ID,
      },
    });

    expect(response.statusCode).toBe(200);
    expect(routeMocks.calendarReadModel.getUnifiedEvents).toHaveBeenCalledWith(
      INSTITUTION_ID,
      "2026-03-01",
      "2026-04-01",
      {
        membershipId: MEMBERSHIP_ID,
        canReadAcademicCalendar: true,
        canReadTimetable: true,
        canManageTimetable: true,
      },
    );
    await app.close();
  });

  it("does not allow a tenant member to select another institution", async () => {
    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/calendar/read/day?date=2026-03-10",
      headers: {
        authorization: `Bearer ${jwt}`,
        "x-institution-id": OTHER_INSTITUTION_ID,
      },
    });
    expect(response.statusCode).toBe(403);
    expect(routeMocks.calendarReadModel.getUnifiedDay).not.toHaveBeenCalled();
    await app.close();
  });

  it("does not let platform status replace a tenant membership", async () => {
    routeMocks.authz.roles = [];
    routeMocks.authz.permissions = new Set();
    routeMocks.tenantMembershipAvailable = false;
    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/calendar/read/model?from=2026-03-01&to=2026-04-01",
      headers: {
        authorization: `Bearer ${jwt}`,
        "x-institution-id": INSTITUTION_ID,
      },
    });
    expect(response.statusCode).toBe(403);
    expect(routeMocks.calendarReadModel.getUnifiedEvents).not.toHaveBeenCalled();
    await app.close();
  });

  it("allows institution holiday reads and restricts creation to academic managers", async () => {
    routeMocks.authz.roles = ["student"];
    routeMocks.authz.permissions = new Set(["timetable.read"]);
    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const headers = {
      authorization: `Bearer ${jwt}`,
      "x-institution-id": INSTITUTION_ID,
    };

    const list = await app.inject({
      method: "GET",
      url: "/api/v1/holidays?from=2026-03-01&to=2026-04-01",
      headers,
    });
    expect(list.statusCode).toBe(200);
    expect(routeMocks.holidayService.listHolidays).toHaveBeenCalledWith(
      INSTITUTION_ID,
      "2026-03-01",
      "2026-04-01",
    );

    const detail = await app.inject({
      method: "GET",
      url: `/api/v1/holidays/${HOLIDAY_ID}`,
      headers,
    });
    expect(detail.statusCode).toBe(200);
    expect(routeMocks.holidayService.getHoliday).toHaveBeenCalledWith(
      INSTITUTION_ID,
      HOLIDAY_ID,
    );

    const deniedCreate = await app.inject({
      method: "POST",
      url: "/api/v1/holidays",
      headers,
      payload: {
        name: "Spring break",
        start_date: "2026-03-10",
        end_date: "2026-03-12",
      },
    });
    expect(deniedCreate.statusCode).toBe(403);
    await app.close();
  });

  it("creates a holiday through the registered route for an academic manager", async () => {
    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/holidays",
      headers: {
        authorization: `Bearer ${jwt}`,
        "x-institution-id": INSTITUTION_ID,
      },
      payload: {
        name: "Spring break",
        category: "academic_break",
        start_date: "2026-03-10",
        end_date: "2026-03-12",
      },
    });
    expect(response.statusCode).toBe(201);
    expect(JSON.parse(response.payload).data).toMatchObject({
      id: HOLIDAY_ID,
      institution_id: INSTITUTION_ID,
      name: "Spring break",
    });
    expect(routeMocks.holidayService.createHoliday).toHaveBeenCalled();
    await app.close();
  });

  it("rejects invalid and overlong calendar ranges before reading", async () => {
    const app = await buildReadyApp();
    const jwt = await createTestJwt();
    const headers = {
      authorization: `Bearer ${jwt}`,
      "x-institution-id": INSTITUTION_ID,
    };
    const invalid = await app.inject({
      method: "GET",
      url: "/api/v1/calendar/read/model?from=2026-02-30&to=2026-03-01",
      headers,
    });
    const tooLong = await app.inject({
      method: "GET",
      url: "/api/v1/calendar/read/model?from=2025-01-01&to=2026-02-01",
      headers,
    });
    expect(invalid.statusCode).toBe(400);
    expect(tooLong.statusCode).toBe(400);
    expect(routeMocks.calendarReadModel.getUnifiedEvents).not.toHaveBeenCalled();
    await app.close();
  });
});
