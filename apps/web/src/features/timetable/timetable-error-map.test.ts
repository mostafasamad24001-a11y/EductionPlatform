import { describe, it, expect } from "vitest";
import {
  mapTimetableError,
  timetableDetailNotFound,
} from "./timetable-error-map";
import { ApiClientError } from "@/lib/api-client";

function makeError(status: number, code: string): ApiClientError {
  return new ApiClientError(status, { code, message: `${code} error` });
}

describe("timetable-error-map", () => {
  describe("mapTimetableError", () => {
    it("maps 400", () => {
      expect(mapTimetableError(makeError(400, "BAD_REQUEST"))).toBe(
        "Unable to load the timetable. Please try again.",
      );
    });

    it("maps 403", () => {
      expect(mapTimetableError(makeError(403, "FORBIDDEN"))).toBe(
        "You no longer have permission to view the timetable.",
      );
    });

    it("maps 404", () => {
      expect(mapTimetableError(makeError(404, "NOT_FOUND"))).toBe(
        "Unable to load the timetable. Please try again.",
      );
    });

    it("maps 500", () => {
      expect(mapTimetableError(makeError(500, "INTERNAL"))).toBe(
        "Unable to load the timetable. Please try again.",
      );
    });

    it("maps network error", () => {
      expect(mapTimetableError(new Error("Failed to fetch"))).toBe(
        "Unable to load the timetable. Please try again.",
      );
    });

    it("maps unknown error", () => {
      expect(mapTimetableError(new Error("boom"))).toBe(
        "An unexpected error occurred. Please try again.",
      );
      expect(mapTimetableError(null)).toBe(
        "An unexpected error occurred. Please try again.",
      );
      expect(mapTimetableError("str")).toBe(
        "An unexpected error occurred. Please try again.",
      );
    });

    it("never leaks raw messages or codes", () => {
      const msg = mapTimetableError(
        new ApiClientError(500, {
          code: "SQL_VIOLATION",
          message: "duplicate key value violates unique constraint",
        }),
      );
      expect(msg.toLowerCase()).not.toContain("sql");
      expect(msg.toLowerCase()).not.toContain("constraint");
      expect(msg).not.toContain("SQL_VIOLATION");
    });
  });

  it("timetableDetailNotFound returns safe anti-enumeration copy", () => {
    expect(timetableDetailNotFound()).toBe(
      "Session not found or no longer accessible.",
    );
  });
});
