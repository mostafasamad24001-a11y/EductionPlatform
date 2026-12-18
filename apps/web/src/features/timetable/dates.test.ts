import { describe, it, expect } from "vitest";
import {
  isValidCivilDate,
  parseCivilDateParts,
  formatCivilDate,
  addDays,
  weekdayLabel,
  todayCivil,
  startOfWeek,
  endOfWeek,
} from "./dates";

describe("dates.ts civil-date helpers", () => {
  describe("isValidCivilDate", () => {
    it("accepts well-formed valid calendar dates", () => {
      expect(isValidCivilDate("2026-02-28")).toBe(true);
      expect(isValidCivilDate("2028-02-29")).toBe(true); // leap year
      expect(isValidCivilDate("2026-01-01")).toBe(true);
    });

    it("rejects invalid calendar dates", () => {
      expect(isValidCivilDate("2026-02-29")).toBe(false); // not a leap year
      expect(isValidCivilDate("2026-02-30")).toBe(false);
      expect(isValidCivilDate("2026-04-31")).toBe(false);
      expect(isValidCivilDate("2026-13-01")).toBe(false);
      expect(isValidCivilDate("2026-00-10")).toBe(false);
    });

    it("rejects malformed formats", () => {
      expect(isValidCivilDate("2026-2-01")).toBe(false);
      expect(isValidCivilDate("2026-02-1")).toBe(false);
      expect(isValidCivilDate("02-2026-01")).toBe(false);
      expect(isValidCivilDate("20260201")).toBe(false);
      expect(isValidCivilDate("")).toBe(false);
      expect(isValidCivilDate("not-a-date")).toBe(false);
    });
  });

  describe("parseCivilDateParts", () => {
    it("splits a valid date into numeric parts", () => {
      expect(parseCivilDateParts("2026-02-28")).toEqual({
        year: 2026,
        month: 2,
        day: 28,
      });
    });

    it("returns null for invalid dates", () => {
      expect(parseCivilDateParts("2026-02-30")).toBeNull();
      expect(parseCivilDateParts("bad")).toBeNull();
    });
  });

  describe("formatCivilDate", () => {
    it("zero pads month and day", () => {
      expect(formatCivilDate(2026, 2, 3)).toBe("2026-02-03");
      expect(formatCivilDate(2026, 12, 25)).toBe("2026-12-25");
    });
  });

  describe("addDays", () => {
    it("adds days across month boundaries", () => {
      expect(addDays("2026-01-31", 1)).toBe("2026-02-01");
      expect(addDays("2026-02-28", 1)).toBe("2026-03-01");
      expect(addDays("2028-02-28", 1)).toBe("2028-02-29"); // leap year
      expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    });

    it("subtracts days", () => {
      expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
      expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
    });

    it("shifts a 7-day agenda window", () => {
      expect(addDays("2026-02-02", 7)).toBe("2026-02-09");
      expect(addDays("2026-02-09", -7)).toBe("2026-02-02");
    });
  });

  describe("weekdayLabel", () => {
    it("returns deterministic short labels", () => {
      expect(weekdayLabel("2026-01-01")).toBe("Thu");
      expect(weekdayLabel("2026-01-01", "long")).toBe("Thursday");
    });
  });

  describe("todayCivil", () => {
    it("returns a YYYY-MM-DD string", () => {
      expect(todayCivil()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(isValidCivilDate(todayCivil())).toBe(true);
    });

    it("resolves the civil date for an institution timezone", () => {
      expect(todayCivil("UTC")).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(isValidCivilDate(todayCivil("Asia/Baghdad"))).toBe(true);
    });

    it("degrades to the browser-local date for an unusable zone", () => {
      expect(todayCivil("Not/AZone")).toBe(todayCivil());
    });
  });

  describe("startOfWeek / endOfWeek", () => {
    // 2026-02-02 is a Monday; 2026-02-04 is a Wednesday.
    it("anchors a Monday-first week (the institution default)", () => {
      expect(startOfWeek("2026-02-04", 1)).toBe("2026-02-02");
      expect(endOfWeek("2026-02-04", 1)).toBe("2026-02-08");
      // An anchor already on the week start does not move.
      expect(startOfWeek("2026-02-02", 1)).toBe("2026-02-02");
      expect(endOfWeek("2026-02-02", 1)).toBe("2026-02-08");
    });

    it("anchors a Sunday-first week", () => {
      expect(startOfWeek("2026-02-04", 0)).toBe("2026-02-01");
      expect(endOfWeek("2026-02-04", 0)).toBe("2026-02-07");
    });

    it("anchors a Saturday-first week across a month boundary", () => {
      expect(startOfWeek("2026-02-04", 6)).toBe("2026-01-31");
      expect(endOfWeek("2026-02-04", 6)).toBe("2026-02-06");
    });

    it("always produces a seven-day window that contains the anchor", () => {
      for (const weekStartDay of [0, 1, 3, 6]) {
        const start = startOfWeek("2026-02-04", weekStartDay);
        const end = endOfWeek("2026-02-04", weekStartDay);
        expect(start <= "2026-02-04").toBe(true);
        expect(end >= "2026-02-04").toBe(true);
        expect(addDays(start, 6)).toBe(end);
      }
    });

    it("normalizes out-of-range week start days", () => {
      expect(startOfWeek("2026-02-04", 7)).toBe(startOfWeek("2026-02-04", 0));
      expect(startOfWeek("2026-02-04", -6)).toBe(startOfWeek("2026-02-04", 1));
    });
  });
});
