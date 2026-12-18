import { beforeEach, describe, expect, it, vi } from "vitest";

const holidayDbMocks = vi.hoisted(() => ({
  execute: vi.fn(),
  transaction: vi.fn(),
  getDb: vi.fn(),
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: () => holidayDbMocks.getDb(),
}));

import {
  createHolidayRequestSchema,
  holidayRangeQuerySchema,
} from "./holiday.validation.js";
import { HolidayService } from "./holiday.service.js";

const institutionId = "b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e";
const membershipId = "f6a7b8c9-d0e1-4f2a-3b4c-5d6e7f809102";
const holidayId = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";
const requestContext = {
  tenant: {
    institution: { id: institutionId },
    membership: { id: membershipId },
  },
};
const responseRow = {
  id: holidayId,
  institution_id: institutionId,
  name: "Spring break",
  description: null,
  category: "academic_break",
  start_date: "2026-03-10",
  end_date: "2026-03-12",
  academic_year_id: null,
  term_id: null,
  created_by_membership_id: membershipId,
  created_at: new Date("2026-01-01T00:00:00.000Z"),
  updated_at: new Date("2026-01-01T00:00:00.000Z"),
};

describe("HolidayService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    holidayDbMocks.execute.mockResolvedValue([]);
    holidayDbMocks.transaction.mockImplementation(
      async (callback: (tx: unknown) => unknown) =>
        callback({ execute: holidayDbMocks.execute }),
    );
    holidayDbMocks.getDb.mockReturnValue({
      execute: holidayDbMocks.execute,
      transaction: holidayDbMocks.transaction,
    });
  });

  it("validates real dates, ordering, and bounded half-open list ranges", () => {
    expect(
      createHolidayRequestSchema.safeParse({
        name: "Invalid",
        start_date: "2026-02-30",
        end_date: "2026-03-01",
      }).success,
    ).toBe(false);
    expect(
      createHolidayRequestSchema.safeParse({
        name: "Invalid range",
        start_date: "2026-03-12",
        end_date: "2026-03-10",
      }).success,
    ).toBe(false);
    expect(
      holidayRangeQuerySchema.safeParse({
        from: "2025-01-01",
        to: "2026-02-01",
      }).success,
    ).toBe(false);
  });

  it("creates a date-only source record scoped to the active tenant and membership", async () => {
    holidayDbMocks.execute.mockResolvedValueOnce([responseRow]);

    const result = await HolidayService.createHoliday(
      {
        name: "Spring break",
        category: "academic_break",
        start_date: "2026-03-10",
        end_date: "2026-03-12",
      },
      requestContext,
    );

    expect(result).toEqual({
      id: holidayId,
      institution_id: institutionId,
      name: "Spring break",
      description: null,
      category: "academic_break",
      start_date: "2026-03-10",
      end_date: "2026-03-12",
      academic_year_id: null,
      term_id: null,
      created_by_membership_id: membershipId,
      created_at: "2026-01-01T00:00:00.000Z",
      updated_at: "2026-01-01T00:00:00.000Z",
    });
    expect(holidayDbMocks.transaction).toHaveBeenCalledOnce();
  });

  it("validates academic year and term containment before inserting", async () => {
    holidayDbMocks.execute.mockResolvedValueOnce([
      {
        id: "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
        start_date: "2026-08-01",
        end_date: "2027-06-30",
      },
    ]);

    await expect(
      HolidayService.createHoliday(
        {
          name: "Out of year",
          start_date: "2027-07-01",
          end_date: "2027-07-02",
          academic_year_id: "c1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
        },
        requestContext,
      ),
    ).rejects.toMatchObject({ code: "HOLIDAY_OUTSIDE_ACADEMIC_YEAR" });
    expect(holidayDbMocks.execute).toHaveBeenCalledOnce();
  });

  it("lists overlapping holidays using the tenant and half-open range", async () => {
    holidayDbMocks.execute.mockResolvedValueOnce([responseRow]);

    const result = await HolidayService.listHolidays(
      institutionId,
      "2026-03-01",
      "2026-04-01",
    );

    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe(holidayId);
    expect(holidayDbMocks.execute).toHaveBeenCalledOnce();
  });

  it("returns a non-leaking not-found result for an ID outside the institution", async () => {
    await expect(
      HolidayService.getHoliday(institutionId, holidayId),
    ).rejects.toMatchObject({ code: "HOLIDAY_NOT_FOUND", statusCode: 404 });
  });

  it("adds civil days without local timezone or DST shifts", () => {
    expect(HolidayService.addDays("2026-03-31", 1)).toBe("2026-04-01");
    expect(HolidayService.addDays("2024-02-28", 1)).toBe("2024-02-29");
  });
});
