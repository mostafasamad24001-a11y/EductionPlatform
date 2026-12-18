import { describe, it, expect, vi, beforeEach } from "vitest";
import { calendarEventService, resolveTemporalColumns } from "./calendar-event.service.js";
import { calendarEventRepository, type CalendarEventRecord } from "./calendar-event.repository.js";
import { validateCalendarEventAssociations } from "./calendar-event.validation.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import {
  CalendarEventNotFoundError,
  CalendarEventTemporalInvalidError,
  CalendarEventLocalTimeInvalidError,
  CalendarEventLocalTimeAmbiguousError,
  CalendarEventRangeTooLargeError,
  CalendarEventYearClosedError,
} from "../../lib/errors/app-errors.js";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

/**
 * Calendar event service unit tests (Phase 4 Prompt 4).
 *
 * The repository, the audit append and the academic-association
 * validation are mocked; the timezone conversion is REAL so the
 * wall-clock -> canonical-UTC contract is asserted end to end.
 */

const actor = createTestActor({
  institutionId: "inst-001",
  actorMembershipId: "membership-001",
});

/** Queue of rows returned by successive tx.select(...).limit(1) calls. */
const limitQueue: unknown[][] = [];

function makeExecutor() {
  const exec: Record<string, unknown> = {};
  exec.select = vi.fn().mockReturnValue(exec);
  exec.from = vi.fn().mockReturnValue(exec);
  exec.where = vi.fn().mockReturnValue(exec);
  exec.limit = vi
    .fn()
    .mockImplementation(() => Promise.resolve(limitQueue.shift() ?? []));
  exec.insert = vi.fn().mockReturnValue({
    values: vi.fn().mockReturnValue({
      returning: vi.fn().mockResolvedValue([
        { id: "audit-00000000-0000-4000-8000-000000000001" },
      ]),
    }),
  });
  return exec;
}

vi.mock("../../lib/db/database.js", () => ({
  getDb: vi.fn(() => ({
    ...makeExecutor(),
    transaction: vi.fn(async (cb: (tx: unknown) => unknown) => cb(makeExecutor())),
  })),
  closeDb: vi.fn(async () => undefined),
}));

vi.mock("./calendar-event.repository.js", () => ({
  calendarEventRepository: {
    listInRange: vi.fn(),
    findByIdForInstitution: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
    findInstitutionTimezone: vi.fn(),
  },
}));

vi.mock("./calendar-event.validation.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./calendar-event.validation.js")>()),
  validateCalendarEventAssociations: vi.fn(),
}));

vi.mock("../audit-logs/audit-log.service.js", () => ({
  appendAuditEvent: vi.fn().mockResolvedValue("audit-001"),
}));

const mockRepo = vi.mocked(calendarEventRepository);
const mockValidate = vi.mocked(validateCalendarEventAssociations);
const mockAudit = vi.mocked(appendAuditEvent);

const now = new Date("2026-01-01T00:00:00.000Z");

const mockAllDayEvent: CalendarEventRecord = {
  id: "event-001",
  institutionId: "inst-001",
  title: "Founders Day",
  description: null,
  location: "Main Hall",
  eventType: "general",
  temporalMode: "all_day",
  allDayStartDate: "2026-03-10",
  allDayEndDate: "2026-03-10",
  startsAt: null,
  endsAt: null,
  academicYearId: null,
  termId: null,
  createdByMembershipId: "membership-001",
  createdAt: now,
  updatedAt: now,
};

const mockTimedEvent: CalendarEventRecord = {
  ...mockAllDayEvent,
  id: "event-002",
  title: "Staff Meeting",
  eventType: "meeting",
  temporalMode: "timed",
  allDayStartDate: null,
  allDayEndDate: null,
  startsAt: new Date("2026-03-10T06:00:00.000Z"),
  endsAt: new Date("2026-03-10T07:00:00.000Z"),
};

beforeEach(() => {
  vi.clearAllMocks();
  limitQueue.length = 0;
  mockValidate.mockResolvedValue(undefined);
  mockRepo.findInstitutionTimezone.mockResolvedValue("Asia/Baghdad");
});

// ─── resolveTemporalColumns (pure) ─────────────────────────────────

describe("resolveTemporalColumns", () => {
  it("all_day stores date-only values and never converts through UTC", () => {
    const columns = resolveTemporalColumns(
      {
        temporalMode: "all_day",
        allDayStartDate: "2026-03-10",
        allDayEndDate: "2026-03-12",
        startDate: null,
        startTime: null,
        endDate: null,
        endTime: null,
      },
      "Asia/Baghdad",
    );
    expect(columns).toEqual({
      temporal_mode: "all_day",
      all_day_start_date: "2026-03-10",
      all_day_end_date: "2026-03-12",
      starts_at: null,
      ends_at: null,
    });
  });

  it("timed converts institution-local wall clock to canonical UTC instants", () => {
    const columns = resolveTemporalColumns(
      {
        temporalMode: "timed",
        allDayStartDate: null,
        allDayEndDate: null,
        startDate: "2026-03-10",
        startTime: "09:00",
        endDate: "2026-03-10",
        endTime: "10:30",
      },
      "Asia/Baghdad",
    );
    expect(columns.starts_at?.toISOString()).toBe("2026-03-10T06:00:00.000Z");
    expect(columns.ends_at?.toISOString()).toBe("2026-03-10T07:30:00.000Z");
    expect(columns.all_day_start_date).toBeNull();
    expect(columns.all_day_end_date).toBeNull();
  });

  it("timed rejects end-before-start", () => {
    expect(() =>
      resolveTemporalColumns(
        {
          temporalMode: "timed",
          allDayStartDate: null,
          allDayEndDate: null,
          startDate: "2026-03-10",
          startTime: "10:00",
          endDate: "2026-03-10",
          endTime: "09:00",
        },
        "Asia/Baghdad",
      ),
    ).toThrow(CalendarEventTemporalInvalidError);
  });

  it("timed rejects a DST-gap wall clock deterministically", () => {
    expect(() =>
      resolveTemporalColumns(
        {
          temporalMode: "timed",
          allDayStartDate: null,
          allDayEndDate: null,
          startDate: "2026-03-08",
          startTime: "02:30",
          endDate: "2026-03-08",
          endTime: "03:30",
        },
        "America/New_York",
      ),
    ).toThrow(CalendarEventLocalTimeInvalidError);
  });

  it("timed rejects an ambiguous fall-back wall clock deterministically", () => {
    expect(() =>
      resolveTemporalColumns(
        {
          temporalMode: "timed",
          allDayStartDate: null,
          allDayEndDate: null,
          startDate: "2026-11-01",
          startTime: "01:30",
          endDate: "2026-11-01",
          endTime: "02:30",
        },
        "America/New_York",
      ),
    ).toThrow(CalendarEventLocalTimeAmbiguousError);
  });
});

// ─── LIST ──────────────────────────────────────────────────────────

describe("calendarEventService.listCalendarEvents", () => {
  it("resolves the institution timezone and delegates the bounded window", async () => {
    mockRepo.listInRange.mockResolvedValue([mockAllDayEvent]);

    const result = await calendarEventService.listCalendarEvents("inst-001", {
      from: "2026-03-01",
      to: "2026-04-01",
    });

    expect(mockRepo.findInstitutionTimezone).toHaveBeenCalled();
    expect(mockRepo.listInRange).toHaveBeenCalledWith(
      expect.anything(),
      "inst-001",
      {
        from: "2026-03-01",
        to: "2026-04-01",
        fromInstant: new Date("2026-02-28T21:00:00.000Z"),
        toInstant: new Date("2026-03-31T21:00:00.000Z"),
      },
      { eventType: undefined, academicYearId: undefined, termId: undefined },
    );
    expect(result.events).toEqual([mockAllDayEvent]);
    expect(result.institutionTimezone).toBe("Asia/Baghdad");
    expect(result.from).toBe("2026-03-01");
    expect(result.to).toBe("2026-04-01");
  });

  it("passes optional filters through to the repository", async () => {
    mockRepo.listInRange.mockResolvedValue([]);

    await calendarEventService.listCalendarEvents("inst-001", {
      from: "2026-03-01",
      to: "2026-03-08",
      eventType: "exam",
      academicYearId: "ay-001",
      termId: "term-001",
    });

    expect(mockRepo.listInRange).toHaveBeenCalledWith(
      expect.anything(),
      "inst-001",
      expect.anything(),
      { eventType: "exam", academicYearId: "ay-001", termId: "term-001" },
    );
  });

  it("rejects a window larger than 366 days before touching the repository", async () => {
    await expect(
      calendarEventService.listCalendarEvents("inst-001", {
        from: "2024-01-01",
        to: "2026-01-03",
      }),
    ).rejects.toThrow(CalendarEventRangeTooLargeError);
    expect(mockRepo.listInRange).not.toHaveBeenCalled();
  });
});

// ─── GET ───────────────────────────────────────────────────────────

describe("calendarEventService.getCalendarEvent", () => {
  it("returns the tenant-scoped record when found", async () => {
    mockRepo.findByIdForInstitution.mockResolvedValue(mockTimedEvent);

    const result = await calendarEventService.getCalendarEvent("event-002", "inst-001");

    expect(result).toEqual(mockTimedEvent);
    expect(mockRepo.findByIdForInstitution).toHaveBeenCalledWith(
      expect.anything(),
      "event-002",
      "inst-001",
    );
  });

  it("throws CalendarEventNotFoundError when not in the institution", async () => {
    mockRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      calendarEventService.getCalendarEvent("event-missing", "inst-001"),
    ).rejects.toThrow(CalendarEventNotFoundError);
  });
});

// ─── CREATE ────────────────────────────────────────────────────────

describe("calendarEventService.createCalendarEvent", () => {
  it("creates an all-day event with date-only columns and an audit row", async () => {
    mockRepo.create.mockResolvedValue(mockAllDayEvent);

    const result = await calendarEventService.createCalendarEvent(
      {
        title: "Founders Day",
        description: null,
        location: "Main Hall",
        eventType: "general",
        academicYearId: null,
        termId: null,
        temporal: {
          temporalMode: "all_day",
          allDayStartDate: "2026-03-10",
          allDayEndDate: "2026-03-10",
          startDate: null,
          startTime: null,
          endDate: null,
          endTime: null,
        },
      },
      "inst-001",
      actor,
    );

    expect(mockRepo.create).toHaveBeenCalledWith(expect.anything(), {
      institution_id: "inst-001",
      title: "Founders Day",
      description: null,
      location: "Main Hall",
      event_type: "general",
      temporal_mode: "all_day",
      all_day_start_date: "2026-03-10",
      all_day_end_date: "2026-03-10",
      starts_at: null,
      ends_at: null,
      academic_year_id: null,
      term_id: null,
      created_by_membership_id: "membership-001",
    });
    expect(result).toEqual(mockAllDayEvent);
    expect(mockAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ institutionId: "inst-001" }),
      expect.objectContaining({
        action: "calendar_event.create",
        targetEntity: "calendar_event",
        targetEntityId: "event-001",
      }),
    );
  });

  it("creates a timed event with canonical UTC instants", async () => {
    mockRepo.create.mockResolvedValue(mockTimedEvent);

    await calendarEventService.createCalendarEvent(
      {
        title: "Staff Meeting",
        description: null,
        location: null,
        eventType: "meeting",
        academicYearId: null,
        termId: null,
        temporal: {
          temporalMode: "timed",
          allDayStartDate: null,
          allDayEndDate: null,
          startDate: "2026-03-10",
          startTime: "09:00",
          endDate: "2026-03-10",
          endTime: "10:00",
        },
      },
      "inst-001",
      actor,
    );

    const inserted = mockRepo.create.mock.calls[0]![1];
    expect(inserted.starts_at?.toISOString()).toBe("2026-03-10T06:00:00.000Z");
    expect(inserted.ends_at?.toISOString()).toBe("2026-03-10T07:00:00.000Z");
    expect(inserted.temporal_mode).toBe("timed");
    expect(inserted.all_day_start_date).toBeNull();
  });

  it("validates academic associations with the effective temporal bounds", async () => {
    mockRepo.create.mockResolvedValue(mockAllDayEvent);

    await calendarEventService.createCalendarEvent(
      {
        title: "Exam Week",
        description: null,
        location: null,
        eventType: "exam",
        academicYearId: "ay-001",
        termId: "term-001",
        temporal: {
          temporalMode: "all_day",
          allDayStartDate: "2026-03-10",
          allDayEndDate: "2026-03-14",
          startDate: null,
          startTime: null,
          endDate: null,
          endTime: null,
        },
      },
      "inst-001",
      actor,
    );

    expect(mockValidate).toHaveBeenCalledWith(
      expect.anything(),
      { academicYearId: "ay-001", termId: "term-001" },
      "inst-001",
      { localStartDate: "2026-03-10", localEndDate: "2026-03-14" },
    );
  });

  it("propagates association validation failures without creating anything", async () => {
    mockValidate.mockRejectedValueOnce(new CalendarEventYearClosedError());

    await expect(
      calendarEventService.createCalendarEvent(
        {
          title: "Exam Week",
          description: null,
          location: null,
          eventType: "exam",
          academicYearId: "ay-closed",
          termId: null,
          temporal: {
            temporalMode: "all_day",
            allDayStartDate: "2026-03-10",
            allDayEndDate: "2026-03-10",
            startDate: null,
            startTime: null,
            endDate: null,
            endTime: null,
          },
        },
        "inst-001",
        actor,
      ),
    ).rejects.toThrow(CalendarEventYearClosedError);
    expect(mockRepo.create).not.toHaveBeenCalled();
    expect(mockAudit).not.toHaveBeenCalled();
  });
});

// ─── UPDATE ────────────────────────────────────────────────────────

describe("calendarEventService.updateCalendarEvent", () => {
  it("replaces temporal fields completely and audits the update", async () => {
    const converted = { ...mockTimedEvent, title: "Staff Sync" };
    mockRepo.findByIdForInstitution.mockResolvedValue(mockTimedEvent);
    mockRepo.update.mockResolvedValue(converted);

    const result = await calendarEventService.updateCalendarEvent(
      "event-002",
      "inst-001",
      {
        title: "Staff Sync",
        temporal: {
          temporalMode: "timed",
          allDayStartDate: null,
          allDayEndDate: null,
          startDate: "2026-03-11",
          startTime: "14:00",
          endDate: "2026-03-11",
          endTime: "15:00",
        },
      },
      actor,
    );

    expect(mockRepo.update).toHaveBeenCalledWith(expect.anything(), "event-002", "inst-001", {
      title: "Staff Sync",
      temporal_mode: "timed",
      all_day_start_date: null,
      all_day_end_date: null,
      starts_at: new Date("2026-03-11T11:00:00.000Z"),
      ends_at: new Date("2026-03-11T12:00:00.000Z"),
    });
    expect(result.title).toBe("Staff Sync");
    expect(mockAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ action: "calendar_event.update" }),
    );
  });

  it("keeps stored temporal columns when the update omits them", async () => {
    mockRepo.findByIdForInstitution.mockResolvedValue(mockTimedEvent);
    mockRepo.update.mockResolvedValue({ ...mockTimedEvent, title: "Renamed" });

    await calendarEventService.updateCalendarEvent(
      "event-002",
      "inst-001",
      { title: "Renamed" },
      actor,
    );

    expect(mockRepo.update).toHaveBeenCalledWith(expect.anything(), "event-002", "inst-001", {
      title: "Renamed",
    });
  });

  it("throws CalendarEventNotFoundError when the event is not in the institution", async () => {
    mockRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      calendarEventService.updateCalendarEvent(
        "event-missing",
        "inst-001",
        { title: "Nope" },
        actor,
      ),
    ).rejects.toThrow(CalendarEventNotFoundError);
    expect(mockRepo.update).not.toHaveBeenCalled();
  });

  it("refuses updates against a closed academic year (defense-in-depth)", async () => {
    mockRepo.findByIdForInstitution.mockResolvedValue({
      ...mockAllDayEvent,
      academicYearId: "ay-closed",
    });
    limitQueue.push([{ lifecycleStatus: "closed" }]);

    await expect(
      calendarEventService.updateCalendarEvent(
        "event-001",
        "inst-001",
        { title: "Rewrite history" },
        actor,
      ),
    ).rejects.toThrow(CalendarEventYearClosedError);
    expect(mockRepo.update).not.toHaveBeenCalled();
  });
});

// ─── DELETE ────────────────────────────────────────────────────────

describe("calendarEventService.deleteCalendarEvent", () => {
  it("deletes and appends a calendar_event.delete audit row", async () => {
    mockRepo.findByIdForInstitution.mockResolvedValue(mockAllDayEvent);
    mockRepo.delete.mockResolvedValue(true);

    await calendarEventService.deleteCalendarEvent("event-001", "inst-001", actor);

    expect(mockRepo.delete).toHaveBeenCalledWith(expect.anything(), "event-001", "inst-001");
    expect(mockAudit).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({
        action: "calendar_event.delete",
        targetEntityId: "event-001",
      }),
    );
  });

  it("throws CalendarEventNotFoundError when already gone", async () => {
    mockRepo.findByIdForInstitution.mockResolvedValue(null);

    await expect(
      calendarEventService.deleteCalendarEvent("event-missing", "inst-001", actor),
    ).rejects.toThrow(CalendarEventNotFoundError);
    expect(mockRepo.delete).not.toHaveBeenCalled();
  });

  it("refuses deleting events of a closed academic year", async () => {
    mockRepo.findByIdForInstitution.mockResolvedValue({
      ...mockAllDayEvent,
      academicYearId: "ay-closed",
    });
    limitQueue.push([{ lifecycleStatus: "closed" }]);

    await expect(
      calendarEventService.deleteCalendarEvent("event-001", "inst-001", actor),
    ).rejects.toThrow(CalendarEventYearClosedError);
    expect(mockRepo.delete).not.toHaveBeenCalled();
    expect(mockAudit).not.toHaveBeenCalled();
  });
});
