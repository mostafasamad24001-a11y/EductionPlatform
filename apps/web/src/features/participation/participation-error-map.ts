import { ApiClientError } from "@/lib/api-client";
import i18n from "@/features/localization/i18n";
import {
  AcademicWriteUnavailableError,
  mapAcademicError,
} from "../academics/academic-error-map";

export { AcademicWriteUnavailableError };

/**
 * Map any error from a participation mutation to a safe user-facing message.
 * Reuses base HTTP status mapping from mapAcademicError.
 * Adds participation-specific 409 conflict code mappings.
 * Never exposes SQL, constraint names, stack traces, or raw details.
 */
export function mapParticipationError(error: unknown): string {
  if (error instanceof AcademicWriteUnavailableError) {
    return i18n.t("errors.permission", { ns: "participation" });
  }

  if (error instanceof ApiClientError && error.status === 409) {
    return mapParticipationConflictCode(error.code);
  }

  return mapAcademicError(error);
}

function mapParticipationConflictCode(code: string): string {
  switch (code) {
    case "ACADEMIC_ENROLLMENT_ACTIVE_YEAR_CONFLICT":
      return i18n.t("errors.activeYearConflict", { ns: "participation" });
    case "ACADEMIC_PARTICIPATION_MEMBERSHIP_INACTIVE":
      return i18n.t("errors.inactiveMember", { ns: "participation" });
    case "ACADEMIC_ARCHIVED_PARENT":
      return i18n.t("errors.archivedParent", { ns: "participation" });
    case "OFFERING_ENROLLMENT_COHORT_MISMATCH":
      return i18n.t("errors.offeringCohortMismatch", { ns: "participation" });
    case "TEACHING_ASSIGNMENT_MEMBERSHIP_NOT_TEACHER":
      return i18n.t("errors.teacherRole", { ns: "participation" });
    default:
      return i18n.t("errors.conflict", { ns: "participation" });
  }
}
