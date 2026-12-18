import { subjectRepository } from "../subjects/subject.repository.js";
import { academicTermRepository } from "../academic-terms/academic-term.repository.js";
import { academicCohortRepository } from "../academic-cohorts/academic-cohort.repository.js";
import {
  SubjectNotFoundError,
  AcademicTermNotFoundError,
  AcademicCohortNotFoundError,
  ConflictError,
} from "../../lib/errors/app-errors.js";
import type { DbExecutor } from "./subject-offering.repository.js";

/**
 * Subject offering validation — referenced-resource existence,
 * year consistency, and archived-parent policy.
 *
 * Pure domain rules shared by create and update. No persistence,
 * no audit, no HTTP concerns.
 */

/**
 * Validate year consistency between term and cohort.
 */
export function validateYearConsistency(
  termYearId: string,
  cohortYearId: string,
): void {
  if (termYearId !== cohortYearId) {
    throw new ConflictError(
      "Subject offering term and cohort must belong to the same academic year",
      "SUBJECT_OFFERING_YEAR_MISMATCH",
    );
  }
}

/**
 * Archived-parent policy — only when effective status is active.
 */
export function validateArchivedParentPolicy(
  status: string,
  parents: { subjectStatus: string; termStatus: string; cohortStatus: string },
): void {
  if (status !== "active") {
    return;
  }
  if (parents.subjectStatus === "archived") {
    throw new ConflictError(
      "Active offering cannot reference an archived subject",
      "ACADEMIC_ARCHIVED_PARENT",
    );
  }
  if (parents.termStatus === "archived") {
    throw new ConflictError(
      "Active offering cannot reference an archived term",
      "ACADEMIC_ARCHIVED_PARENT",
    );
  }
  if (parents.cohortStatus === "archived") {
    throw new ConflictError(
      "Active offering cannot reference an archived cohort",
      "ACADEMIC_ARCHIVED_PARENT",
    );
  }
}

/**
 * Load subject, term, and cohort for an offering and run every
 * reference rule in contract order:
 * existence (subject -> term -> cohort), year consistency, then
 * archived-parent policy against the effective status.
 */
export async function loadAndValidateReferences(
  tx: DbExecutor,
  ids: { subjectId: string; termId: string; cohortId: string },
  institutionId: string,
  status: string,
): Promise<{
  subject: NonNullable<Awaited<ReturnType<typeof subjectRepository.findByIdForInstitution>>>;
  term: NonNullable<Awaited<ReturnType<typeof academicTermRepository.findByIdForInstitution>>>;
}> {
  const subject = await subjectRepository.findByIdForInstitution(
    tx,
    ids.subjectId,
    institutionId,
  );
  if (!subject) {
    throw new SubjectNotFoundError();
  }

  const term = await academicTermRepository.findByIdForInstitution(
    tx,
    ids.termId,
    institutionId,
  );
  if (!term) {
    throw new AcademicTermNotFoundError();
  }

  const cohort = await academicCohortRepository.findByIdForInstitution(
    tx,
    ids.cohortId,
    institutionId,
  );
  if (!cohort) {
    throw new AcademicCohortNotFoundError();
  }

  validateYearConsistency(term.academicYearId, cohort.academicYearId);
  validateArchivedParentPolicy(status, {
    subjectStatus: subject.status,
    termStatus: term.status,
    cohortStatus: cohort.status,
  });

  return { subject, term };
}
