import { ApiClientError } from "@/lib/api-client";
import i18n from "../localization/i18n";
import type academicResources from "../localization/resources/en/academics.json";

type AcademicMessageKey = keyof typeof academicResources;

function message(key: AcademicMessageKey): string {
  return i18n.t(key, { ns: "academics" });
}

/**
 * Local error thrown when mutationFn detects the user no longer has
 * academics.manage permission. Prevents HTTP call entirely.
 */
export class AcademicWriteUnavailableError extends Error {
  constructor(message?: string) {
    super(message ?? "You no longer have permission to make academic changes.");
    this.name = "AcademicWriteUnavailableError";
  }
}

/**
 * Map any error from an academic mutation to a safe user-facing message.
 * Never exposes SQL, constraint names, stack traces, or raw details.
 */
export function mapAcademicError(error: unknown): string {
  if (error instanceof AcademicWriteUnavailableError) {
    return message("errors.permission");
  }

  if (error instanceof ApiClientError) {
    switch (error.status) {
      case 400:
        return message("errors.invalidInput");
      case 403:
        return message("errors.permission");
      case 404:
        return message("errors.referenceNotFound");
      case 409:
        return message(mapConflictCode(error.code));
      case 500:
        return message("errors.server");
      default:
        return message("errors.unexpected");
    }
  }

  if (
    error instanceof Error &&
    error.message.includes("Failed to fetch")
  ) {
    return message("errors.connection");
  }

  return message("errors.unexpected");
}

function mapConflictCode(code: string): AcademicMessageKey {
  switch (code) {
    case "ACADEMIC_TERM_DATE_RANGE":
      return "errors.termDateRange";
    case "ACADEMIC_TERM_OVERLAP":
      return "errors.termOverlap";
    case "ACADEMIC_ARCHIVED_PARENT":
      return "errors.archivedParent";
    case "ACADEMIC_COHORT_PARENT_MISMATCH":
      return "errors.cohortParentMismatch";
    case "ACADEMIC_COHORT_CYCLE_DETECTED":
      return "errors.cohortCycle";
    case "SUBJECT_OFFERING_YEAR_MISMATCH":
      return "errors.offeringYearMismatch";
    default:
      return "errors.conflict";
  }
}
