import { describe, it, expect } from "vitest";
import {
  civilToInstant,
  startOfDayInstant,
  instantToCivilDate,
  assertTimedOrdering,
  assertRangeWithinBounds,
} from "./calendar-event.timezone.js";
import {
  CalendarEventLocalTimeInvalidError,
  CalendarEventLocalTimeAmbiguousError,
  CalendarEventRangeTooLargeError,
  CalendarEventTemporalInvalidError,
} from "../../lib/errors/app-errors.js";

/**
 * Timezone conversion unit tests (Phase 4 Prompt 4).
 *
 * Covers the institution-local wall clock <-> canonical UTC instant
 * contract using real IANA timezones (never a fixed offset):
 * - fixed-offset zones (Asia/Baghdad +03:00 year-round)
 * - DST zones (America/New_York): gap rejection, overlap rejection
 * - all-day day boundaries (startOfDayInstant), including midnight gaps
 * - range bounds ([from, to) max 366 days)
 */

describe("civilToInstant", () => {
  it("converts wall clock in a fixed-offset zone (+03:00)", () => {
    // Asia/Baghdad is UTC+03:00 year-round (no DST since 2022).
    const instant = civilToInstant("2026-03-10", "09:00", "Asia/Baghdad");
    expect(instant.toISOString()).toBe("2026-03-10T06:00:00.000Z");
  });

  it("converts wall clock in a DST zone (America/New_York, winter EST)", () => {
    const instant = civilToInstant("2026-01-15", "09:00", "America/New_York");
    expect(instant.toISOString()).toBe("2026-01-15T14:00:00.000Z");
  });

  it("converts wall clock in a DST zone (America/New_York, summer EDT)", () => {
    const instant = civilToInstant("2026-07-15", "09:00", "America/New_York");
    expect(instant.toISOString()).toBe("2026-07-15T13:00:00.000Z");
  });

  it("round-trips: instant maps back to the same wall clock", () => {
    const instant = civilToInstant("2026-05-20", "14:30", "Europe/Berlin");
    expect(instantToCivilDate(instant, "Europe/Berlin")).toBe("2026-05-20");
  });

  it("rejects wall clock in a DST spring-forward gap (deterministic, never shifted)", () => {
    // America/New_York 2026: 02:00 -> 03:00 on Sunday 2026-03-08.
    expect(() => civilToInstant("2026-03-08", "02:30", "America/New_York")).toThrow(
      CalendarEventLocalTimeInvalidError,
    );
  });

  it("rejects wall clock in a DST fall-back overlap (deterministic, never guessed)", () => {
    // America/New_York 2026: 02:00 -> 01:00 on Sunday 2026-11-01, so 01:30
    // occurs twice.
    expect(() => civilToInstant("2026-11-01", "01:30", "America/New_York")).toThrow(
      CalendarEventLocalTimeAmbiguousError,
    );
  });

  it("accepts the minute right before and right after a DST gap", () => {
    // 01:59 exists; 03:00 exists; only 02:xx does not.
    expect(
      civilToInstant("2026-03-08", "01:59", "America/New_York").toISOString(),
    ).toBe("2026-03-08T06:59:00.000Z");
    expect(
      civilToInstant("2026-03-08", "03:00", "America/New_York").toISOString(),
    ).toBe("2026-03-08T07:00:00.000Z");
  });

  it("throws CalendarEventTemporalInvalidError for malformed date input", () => {
    expect(() => civilToInstant("not-a-date", "09:00", "UTC")).toThrow(
      CalendarEventTemporalInvalidError,
    );
  });

  it("throws CalendarEventTemporalInvalidError for an invalid IANA timezone", () => {
    expect(() => civilToInstant("2026-03-10", "09:00", "Not/AZone")).toThrow(
      CalendarEventTemporalInvalidError,
    );
  });
});

describe("startOfDayInstant", () => {
  it("resolves local midnight in a fixed-offset zone", () => {
    expect(
      startOfDayInstant("2026-03-10", "Asia/Baghdad").toISOString(),
    ).toBe("2026-03-09T21:00:00.000Z");
  });

  it("resolves local midnight in a DST zone", () => {
    expect(
      startOfDayInstant("2026-07-15", "America/New_York").toISOString(),
    ).toBe("2026-07-15T04:00:00.000Z");
  });

  it("walks forward past a midnight DST gap instead of shifting the day", () => {
    // America/Santiago transitions at 00:00 on 2026-09-06 (spring forward),
    // so 00:00-00:59 does not exist on that local day.
    const instant = startOfDayInstant("2026-09-06", "America/Santiago");
    expect(instantToCivilDate(instant, "America/Santiago")).toBe("2026-09-06");
    expect(instant.toISOString()).toBe("2026-09-06T04:00:00.000Z");
  });
});

describe("instantToCivilDate", () => {
  it("projects an instant onto the institution-local civil date", () => {
    // 23:30 UTC on 2026-03-10 is already 2026-03-11 in Asia/Baghdad (+03:00).
    const instant = new Date("2026-03-10T23:30:00.000Z");
    expect(instantToCivilDate(instant, "Asia/Baghdad")).toBe("2026-03-11");
    expect(instantToCivilDate(instant, "UTC")).toBe("2026-03-10");
  });
});

describe("assertTimedOrdering", () => {
  it("accepts strictly ordered instants", () => {
    expect(() =>
      assertTimedOrdering(new Date("2026-03-10T09:00:00Z"), new Date("2026-03-10T10:00:00Z")),
    ).not.toThrow();
  });

  it("rejects equal instants", () => {
    const t = new Date("2026-03-10T09:00:00Z");
    expect(() => assertTimedOrdering(t, t)).toThrow(CalendarEventTemporalInvalidError);
  });

  it("rejects reversed instants", () => {
    expect(() =>
      assertTimedOrdering(new Date("2026-03-10T10:00:00Z"), new Date("2026-03-10T09:00:00Z")),
    ).toThrow(CalendarEventTemporalInvalidError);
  });
});

describe("assertRangeWithinBounds", () => {
  it("accepts a one-day window", () => {
    expect(() => assertRangeWithinBounds("2026-03-01", "2026-03-02")).not.toThrow();
  });

  it("accepts the maximum 366-day window", () => {
    expect(() => assertRangeWithinBounds("2025-09-01", "2026-09-02")).not.toThrow();
  });

  it("rejects a window larger than 366 days", () => {
    expect(() => assertRangeWithinBounds("2025-01-01", "2026-01-03")).toThrow(
      CalendarEventRangeTooLargeError,
    );
  });

  it("rejects an empty or inverted window", () => {
    expect(() => assertRangeWithinBounds("2026-03-01", "2026-03-01")).toThrow(
      CalendarEventTemporalInvalidError,
    );
    expect(() => assertRangeWithinBounds("2026-03-02", "2026-03-01")).toThrow(
      CalendarEventTemporalInvalidError,
    );
  });

  it("rejects malformed dates", () => {
    expect(() => assertRangeWithinBounds("nope", "2026-03-01")).toThrow(
      CalendarEventTemporalInvalidError,
    );
  });
});
