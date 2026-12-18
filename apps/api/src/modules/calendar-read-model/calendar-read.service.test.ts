import { beforeEach, describe, expect, it, vi } from "vitest";

const calendarMocks = vi.hoisted(() => ({
  listCalendarEvents: vi.fn(),
  listHolidays: vi.fn(),
  listSessions: vi.fn(),
}));

vi.mock("../calendar-events/calendar-event.service.js", () => ({
  calendarEventService: {
    listCalendarEvents: calendarMocks.listCalendarEvents,
  },
}));

vi.mock("../holidays/holiday.service.js", () => ({
  HolidayService: {
    listHolidays: calendarMocks.listHolidays,
  },
}));

vi.mock("../scheduled-sessions/scheduled-session.repository.js", () => ({
  scheduledSessionRepository: {
    listForInstitution: calendarMocks.listSessions,
  },
}));

import { CalendarReadModel, type CalendarReadScope } from "./calendar-read.service.js";

const scope: CalendarReadScope = {
  membershipId: "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f809102",
  canReadAcademicCalendar: true,
  canReadTimetable: true,
  canManageTimetable: false,
};

const event = {
  id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
  title: "Founders Day",
  description: null,
  location: null,
  temporalMode: "all_day" as const,
  allDayStartDate: "2026-03-10",
  allDayEndDate: "2026-03-10",
  startsAt: null,
  endsAt: null,
};

const holiday = {
  id: "b1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
  institution_id: "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
  name: "Spring break",
  description: null,
  category: "academic_break" as const,
  start_date: "2026-03-11",
  end_date: "2026-03-13",
  academic_year_id: null,
  term_id: null,
  created_by_membership_id: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
};

const session = {
  id: "d1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
  date: "2026-03-10",
  startTime: "09:30",
  endTime: "10:15",
  notes: "Bring the workbook",
  location: "Room 12",
  room: null,
  subject: { name: "Mathematics" },
};

describe("CalendarReadModel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    calendarMocks.listCalendarEvents.mockResolvedValue({
      events: [event],
      from: "2026-03-01",
      to: "2026-04-01",
      institutionTimezone: "Asia/Baghdad",
    });
    calendarMocks.listHolidays.mockResolvedValue([holiday]);
    calendarMocks.listSessions.mockResolvedValue([session]);
  });

  it("projects calendar events, scoped scheduled sessions, and holidays once", async () => {
    await expect(
      CalendarReadModel.getUnifiedEvents(
        "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
        "2026-03-01",
        "2026-04-01",
        scope,
      ),
    ).resolves.toEqual([
      {
        id: event.id,
        title: "Founders Day",
        description: null,
        location: null,
        start: "2026-03-10",
        end: "2026-03-10",
        mode: "all_day",
        source: "calendar",
      },
      {
        id: session.id,
        title: "Mathematics",
        description: "Bring the workbook",
        location: "Room 12",
        start: "2026-03-10T09:30",
        end: "2026-03-10T10:15",
        mode: "timed",
        source: "timetable",
      },
      {
        id: holiday.id,
        title: "Spring break",
        description: null,
        start: "2026-03-11",
        end: "2026-03-13",
        mode: "all_day",
        source: "holiday",
      },
    ]);

    expect(calendarMocks.listCalendarEvents).toHaveBeenCalledWith(
      "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      { from: "2026-03-01", to: "2026-04-01" },
    );
    expect(calendarMocks.listSessions).toHaveBeenCalledWith(
      "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      {
        dateFrom: "2026-03-01",
        dateTo: "2026-03-31",
        status: "scheduled",
        limit: 5_000,
        offset: 0,
      },
      scope.membershipId,
      false,
    );
    expect(calendarMocks.listHolidays).toHaveBeenCalledWith(
      "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      "2026-03-01",
      "2026-04-01",
    );
  });

  it("keeps canonical UTC instants for timed generic calendar events", async () => {
    calendarMocks.listCalendarEvents.mockResolvedValue({
      events: [
        {
          ...event,
          temporalMode: "timed",
          allDayStartDate: null,
          allDayEndDate: null,
          startsAt: new Date("2026-03-10T20:15:00.000Z"),
          endsAt: new Date("2026-03-10T21:00:00.000Z"),
        },
      ],
      from: "2026-03-01",
      to: "2026-04-01",
      institutionTimezone: "Asia/Baghdad",
    });
    calendarMocks.listSessions.mockResolvedValue([]);
    calendarMocks.listHolidays.mockResolvedValue([]);

    const result = await CalendarReadModel.getUnifiedEvents(
      "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      "2026-03-01",
      "2026-04-01",
      scope,
    );

    expect(result[0]).toMatchObject({
      mode: "timed",
      source: "calendar",
      start: "2026-03-10T20:15:00.000Z",
      end: "2026-03-10T21:00:00.000Z",
    });
  });

  it("does not expose academic calendar events to a timetable-only member", async () => {
    const timetableOnly: CalendarReadScope = {
      ...scope,
      canReadAcademicCalendar: false,
    };

    const result = await CalendarReadModel.getUnifiedEvents(
      "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      "2026-03-01",
      "2026-04-01",
      timetableOnly,
    );

    expect(result.map((item) => item.source)).toEqual(["timetable", "holiday"]);
    expect(calendarMocks.listCalendarEvents).not.toHaveBeenCalled();
  });

  it("does not query timetable sessions when the caller lacks timetable.read", async () => {
    const academicOnly: CalendarReadScope = {
      ...scope,
      canReadTimetable: false,
    };

    const result = await CalendarReadModel.getUnifiedEvents(
      "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      "2026-03-01",
      "2026-04-01",
      academicOnly,
    );

    expect(result.map((item) => item.source)).toEqual(["calendar", "holiday"]);
    expect(calendarMocks.listSessions).not.toHaveBeenCalled();
  });

  it("returns one day's scheduled events and source-backed holidays", async () => {
    calendarMocks.listCalendarEvents.mockResolvedValue({
      events: [event],
      from: "2026-03-10",
      to: "2026-03-11",
      institutionTimezone: "Asia/Baghdad",
    });
    calendarMocks.listHolidays.mockResolvedValue([
      { ...holiday, start_date: "2026-03-10", end_date: "2026-03-12" },
    ]);

    await expect(
      CalendarReadModel.getUnifiedDay(
        "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
        "2026-03-10",
        scope,
      ),
    ).resolves.toMatchObject({
      date: "2026-03-10",
      events: [
        expect.objectContaining({ id: event.id, source: "calendar" }),
        expect.objectContaining({ id: session.id, source: "timetable" }),
      ],
      holidays: [expect.objectContaining({ id: holiday.id })],
      isNonInstructional: true,
    });
  });

  it("rejects invalid and oversized ranges before querying sources", async () => {
    await expect(
      CalendarReadModel.getUnifiedEvents(
        "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
        "2026-02-30",
        "2026-03-01",
        scope,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    await expect(
      CalendarReadModel.getUnifiedEvents(
        "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
        "2025-01-01",
        "2026-02-01",
        scope,
      ),
    ).rejects.toMatchObject({ statusCode: 400 });
    expect(calendarMocks.listCalendarEvents).not.toHaveBeenCalled();
  });

  it("fails explicitly rather than silently truncating a dense timetable range", async () => {
    calendarMocks.listSessions.mockResolvedValue(
      Array.from({ length: 5_001 }, (_, index) => ({
        ...session,
        id: `${index}`.padStart(36, "0"),
      })),
    );
    await expect(
      CalendarReadModel.getUnifiedEvents(
        "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
        "2026-03-01",
        "2026-04-01",
        scope,
      ),
    ).rejects.toMatchObject({ code: "CALENDAR_RESULT_TOO_LARGE" });
  });

  it("uses persisted recurrence occurrences and queries only the requested dates", async () => {
    const recurringSession = {
      ...session,
      id: "e1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      recurrenceRuleId: "f1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      recurrenceOccurrenceDate: "2026-03-10",
    };
    calendarMocks.listSessions.mockResolvedValue([recurringSession]);

    const result = await CalendarReadModel.getUnifiedEvents(
      "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      "2026-03-10",
      "2026-03-11",
      scope,
    );

    expect(result.filter((item) => item.source === "timetable")).toHaveLength(1);
    expect(calendarMocks.listSessions).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        dateFrom: "2026-03-10",
        dateTo: "2026-03-10",
      }),
      scope.membershipId,
      false,
    );
  });

  it("builds a month from one bounded source query instead of per-day holiday reads", async () => {
    await CalendarReadModel.getUnifiedMonth(
      "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      "2026-03",
      scope,
    );

    expect(calendarMocks.listCalendarEvents).toHaveBeenCalledOnce();
    expect(calendarMocks.listHolidays).toHaveBeenCalledOnce();
    expect(calendarMocks.listHolidays).toHaveBeenCalledWith(
      "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
      "2026-03-01",
      "2026-04-01",
    );
    expect(calendarMocks.listSessions).toHaveBeenCalledOnce();
  });
});
