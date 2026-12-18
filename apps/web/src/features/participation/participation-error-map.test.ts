import { describe, it, expect } from "vitest";
import { mapParticipationError, AcademicWriteUnavailableError } from "./participation-error-map";
import { ApiClientError } from "@/lib/api-client";

function makeError(status: number, code: string): ApiClientError {
  return new ApiClientError(status, { code, message: `${code} error` });
}

describe("participation-error-map", () => {
  describe("mapParticipationError", () => {
    it("maps AcademicWriteUnavailableError", () => {
      const error = new AcademicWriteUnavailableError();
      expect(mapParticipationError(error)).toBe(
        "You no longer have permission to make participation changes.",
      );
    });

    it("maps 400 status", () => {
      const error = makeError(400, "BAD_REQUEST");
      expect(mapParticipationError(error)).toBe("Invalid input. Please check your form fields.");
    });

    it("maps 403 status", () => {
      const error = makeError(403, "FORBIDDEN");
      expect(mapParticipationError(error)).toBe("You no longer have permission to make academic changes.");
    });

    it("maps 404 status", () => {
      const error = makeError(404, "NOT_FOUND");
      expect(mapParticipationError(error)).toBe("The referenced resource was not found. It may have been deleted.");
    });

    it("maps participation-specific conflict codes", () => {
      expect(mapParticipationError(
        makeError(409, "ACADEMIC_ENROLLMENT_ACTIVE_YEAR_CONFLICT"),
      )).toBe("An active enrollment already exists for this student in the academic year.");

      expect(mapParticipationError(
        makeError(409, "ACADEMIC_PARTICIPATION_MEMBERSHIP_INACTIVE"),
      )).toBe("Cannot modify participation for an inactive member.");

      expect(mapParticipationError(
        makeError(409, "OFFERING_ENROLLMENT_COHORT_MISMATCH"),
      )).toBe("The selected offering does not belong to the same cohort as the enrollment.");

      expect(mapParticipationError(
        makeError(409, "TEACHING_ASSIGNMENT_MEMBERSHIP_NOT_TEACHER"),
      )).toBe("The selected member does not have the teacher role.");
    });

    it("maps unknown conflict code to generic message", () => {
      expect(mapParticipationError(
        makeError(409, "UNKNOWN_CODE"),
      )).toBe("This operation conflicts with existing data. Please check your inputs.");
    });

    it("maps 500 status", () => {
      const error = makeError(500, "INTERNAL");
      expect(mapParticipationError(error)).toBe("Something went wrong on our end. Please try again.");
    });

    it("maps network error", () => {
      const error = new Error("Failed to fetch");
      expect(mapParticipationError(error)).toBe("Unable to reach the server. Please check your connection.");
    });

    it("maps unknown error", () => {
      expect(mapParticipationError(new Error("unknown"))).toBe("An unexpected error occurred. Please try again.");
    });

    it("maps arbitrary non-Error values", () => {
      expect(mapParticipationError("string error")).toBe("An unexpected error occurred. Please try again.");
      expect(mapParticipationError(null)).toBe("An unexpected error occurred. Please try again.");
      expect(mapParticipationError(42)).toBe("An unexpected error occurred. Please try again.");
    });
  });
});
