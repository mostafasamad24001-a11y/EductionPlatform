import { describe, it, expect } from "vitest";
import {
  validateCalendarEventAssociations,
  temporalBoundsFromRecord,
  type CalendarEventTemporalBounds,
} from "./calendar-event.validation.js";
import {
  AcademicYearNotFoundError,
  AcademicTermNotFoundError,
  CalendarEventAcademicAssociationError,
  CalendarEventYearClosedError,
  CalendarEventOutsideAcademicYearError,
  CalendarEventOutsideTermError,
} from "../../lib/errors/app-errors.js";
import type { DbExecutor } from "./calendar-event.repository.js";

/**
 * Academic-association validation unit tests (Phase 4 Prompt 4).
 *
 * A tiny scripted executor stands in for the transaction: each
 * select().from().where().limit(1) pops the next row set, so year and
 * term lookups can be driven per test.
 */

function fakeTx(rowQueue: unknown[][]): DbExecutor {
  const queue = [...rowQueue];
  const tx: Record<string, unknown> = {};
  tx.select = viSelect(tx);
  tx.from = viFrom(tx);
  tx.where = viWhere(tx);
  tx.limit = () => Promise.resolve(queue.shift() ?? []);
  return tx as unknown as DbExecutor;
}

// Small chainable stubs (kept local so no drizzle typing is needed).
function viSelect(tx: Record<string, unknown>) {
  return () => tx;
}
function viFrom(tx: Record<string, unknown>) {
  return () => tx;
}
function viWhere(tx: Record<string, unknown>) {
  return () => tx;
}

const yearRow = {
  id: "ay-001",
  startDate: "2025-09-01",
  endDate: "2026-06-30",
  status: "active",
  lifecycleStatus: "active",
};

const termRow = {
  id: "term-001",
  academicYearId: "ay-001",
  startDate: "2026-01-05",
  endDate: "2026-03-27",
};

const boundsInTerm: CalendarEventTemporalBounds = {
  localStartDate: "2026-02-01",
  localEndDate: "2026-02-05",
};

describe("validateCalendarEventAssociations", () => {
  it("accepts a generic event with no academic association", async () => {
    await expect(
      validateCalendarEventAssociations(fakeTx([]), {}, "inst-001", boundsInTerm),
    ).resolves.toBeUndefined();
  });

  it("rejects a term association without a year association", async () => {
    await expect(
      validateCalendarEventAssociations(
        fakeTx([]),
        { termId: "term-001" },
        "inst-001",
        boundsInTerm,
      ),
    ).rejects.toThrow(CalendarEventAcademicAssociationError);
  });

  it("rejects a year that does not exist in the institution (non-leaking)", async () => {
    await expect(
      validateCalendarEventAssociations(
        fakeTx([[]]),
        { academicYearId: "ay-missing" },
        "inst-001",
        boundsInTerm,
      ),
    ).rejects.toThrow(AcademicYearNotFoundError);
  });

  it("rejects writes against a closed academic year", async () => {
    await expect(
      validateCalendarEventAssociations(
        fakeTx([[{ ...yearRow, lifecycleStatus: "closed" }]]),
        { academicYearId: "ay-001" },
        "inst-001",
        boundsInTerm,
      ),
    ).rejects.toThrow(CalendarEventYearClosedError);
  });

  it("rejects a term that does not exist in the institution", async () => {
    await expect(
      validateCalendarEventAssociations(
        fakeTx([[yearRow], []]),
        { academicYearId: "ay-001", termId: "term-missing" },
        "inst-001",
        boundsInTerm,
      ),
    ).rejects.toThrow(AcademicTermNotFoundError);
  });

  it("rejects a term that belongs to a different year", async () => {
    await expect(
      validateCalendarEventAssociations(
        fakeTx([[yearRow], [{ ...termRow, academicYearId: "ay-other" }]]),
        { academicYearId: "ay-001", termId: "term-001" },
        "inst-001",
        boundsInTerm,
      ),
    ).rejects.toThrow(CalendarEventAcademicAssociationError);
  });

  it("rejects an event starting before the associated year", async () => {
    await expect(
      validateCalendarEventAssociations(
        fakeTx([[yearRow]]),
        { academicYearId: "ay-001" },
        "inst-001",
        { localStartDate: "2025-08-31", localEndDate: "2025-09-01" },
      ),
    ).rejects.toThrow(CalendarEventOutsideAcademicYearError);
  });

  it("rejects an event ending after the associated year", async () => {
    await expect(
      validateCalendarEventAssociations(
        fakeTx([[yearRow]]),
        { academicYearId: "ay-001" },
        "inst-001",
        { localStartDate: "2026-06-30", localEndDate: "2026-07-01" },
      ),
    ).rejects.toThrow(CalendarEventOutsideAcademicYearError);
  });

  it("accepts an event touching the inclusive year boundaries", async () => {
    await expect(
      validateCalendarEventAssociations(
        fakeTx([[yearRow]]),
        { academicYearId: "ay-001" },
        "inst-001",
        { localStartDate: "2025-09-01", localEndDate: "2026-06-30" },
      ),
    ).resolves.toBeUndefined();
  });

  it("rejects an event outside the associated term", async () => {
    await expect(
      validateCalendarEventAssociations(
        fakeTx([[yearRow], [termRow]]),
        { academicYearId: "ay-001", termId: "term-001" },
        "inst-001",
        { localStartDate: "2026-03-30", localEndDate: "2026-04-03" },
      ),
    ).rejects.toThrow(CalendarEventOutsideTermError);
  });

  it("accepts an event inside year and term", async () => {
    await expect(
      validateCalendarEventAssociations(
        fakeTx([[yearRow], [termRow]]),
        { academicYearId: "ay-001", termId: "term-001" },
        "inst-001",
        boundsInTerm,
      ),
    ).resolves.toBeUndefined();
  });
});

describe("temporalBoundsFromRecord", () => {
  it("uses stored civil dates directly for all-day events", () => {
    expect(
      temporalBoundsFromRecord(
        {
          temporalMode: "all_day",
          allDayStartDate: "2026-03-10",
          allDayEndDate: "2026-03-12",
          startsAt: null,
          endsAt: null,
        },
        "Asia/Baghdad",
      ),
    ).toEqual({ localStartDate: "2026-03-10", localEndDate: "2026-03-12" });
  });

  it("projects timed instants onto institution-local civil dates", () => {
    // 23:30Z on 2026-03-10 is already 2026-03-11 in Asia/Baghdad (+03:00).
    expect(
      temporalBoundsFromRecord(
        {
          temporalMode: "timed",
          allDayStartDate: null,
          allDayEndDate: null,
          startsAt: new Date("2026-03-10T23:30:00.000Z"),
          endsAt: new Date("2026-03-11T01:00:00.000Z"),
        },
        "Asia/Baghdad",
      ),
    ).toEqual({ localStartDate: "2026-03-11", localEndDate: "2026-03-11" });
  });

  it("rejects an all-day record missing its civil dates", () => {
    expect(() =>
      temporalBoundsFromRecord(
        {
          temporalMode: "all_day",
          allDayStartDate: null,
          allDayEndDate: null,
          startsAt: null,
          endsAt: null,
        },
        "UTC",
      ),
    ).toThrow(CalendarEventAcademicAssociationError);
  });

  it("rejects a timed record missing its instants", () => {
    expect(() =>
      temporalBoundsFromRecord(
        {
          temporalMode: "timed",
          allDayStartDate: null,
          allDayEndDate: null,
          startsAt: null,
          endsAt: null,
        },
        "UTC",
      ),
    ).toThrow(CalendarEventAcademicAssociationError);
  });
});
