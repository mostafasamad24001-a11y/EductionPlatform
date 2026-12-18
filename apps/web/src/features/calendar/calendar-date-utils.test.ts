import { describe, expect, it } from "vitest";
import {
  buildCalendarMonthGrid,
  calendarEventStartDate,
  calendarEventPosition,
  formatCalendarWeekday,
  getCalendarUpcomingEvents,
  shiftCalendarMonth,
} from "./calendar-date-utils";

describe("calendar civil-date layout", () => {
  it("keeps the month grid chronological and aligned to Sunday starts", () => {
    const days = buildCalendarMonthGrid("2026-11-18", 0);
    expect(days[0]).toBe("2026-11-01");
    expect(days).toHaveLength(35);
    expect(days).toEqual([...days].sort());
    expect(days.at(-1)).toBe("2026-12-05");
  });

  it("aligns months with a Monday week start without reordering dates", () => {
    const days = buildCalendarMonthGrid("2026-11-18", 1);
    expect(days[0]).toBe("2026-10-26");
    expect(days).toHaveLength(42);
    expect(days).toEqual([...days].sort());
    expect(days.at(-1)).toBe("2026-12-06");
  });

  it("moves to the adjacent month while preserving or clamping the day", () => {
    expect(shiftCalendarMonth("2026-11-18", 1)).toBe("2026-12-18");
    expect(shiftCalendarMonth("2026-11-18", -1)).toBe("2026-10-18");
    expect(shiftCalendarMonth("2025-01-31", 1)).toBe("2025-02-28");
    expect(shiftCalendarMonth("2024-01-31", 1)).toBe("2024-02-29");
  });

  it("positions timed events on a 24-hour minute scale in the institution timezone", () => {
    expect(
      calendarEventPosition(
        "2026-11-18T06:30:00.000Z",
        "2026-11-18T07:30:00.000Z",
        "Asia/Baghdad",
      ),
    ).toEqual({ top: 9 * 60 + 30, height: 60 });
    expect(
      calendarEventPosition(
        "2026-11-18T21:00:00.000Z",
        "2026-11-18T21:10:00.000Z",
        "UTC",
      ),
    ).toEqual({ top: 21 * 60, height: 30 });
  });

  it("localizes weekday names while preserving the civil date", () => {
    expect(formatCalendarWeekday("2026-11-18", "en")).toBe("Wed");
    expect(formatCalendarWeekday("2026-11-18", "ar")).not.toBe("Wed");
  });

  it("presents timed event dates in the institution timezone and leaves all-day dates civil", () => {
    expect(calendarEventStartDate({
      temporalMode: "timed",
      startsAt: "2026-11-18T22:30:00.000Z",
    }, "Asia/Baghdad")).toBe("2026-11-19");
    expect(calendarEventStartDate({
      temporalMode: "all_day",
      allDayStartDate: "2026-11-18",
    }, "Asia/Baghdad")).toBe("2026-11-18");
  });

  it("builds upcoming events only from the supplied bounded window and sorts by local date", () => {
    const loaded = [
      { id: "later", temporalMode: "all_day" as const, allDayStartDate: "2026-11-22" },
      { id: "past", temporalMode: "all_day" as const, allDayStartDate: "2026-11-16" },
      { id: "soon", temporalMode: "timed" as const, startsAt: "2026-11-18T22:30:00.000Z" },
    ];
    expect(getCalendarUpcomingEvents(loaded, "2026-11-18", "Asia/Baghdad").map((event) => event.id))
      .toEqual(["soon", "later"]);
  });
});
