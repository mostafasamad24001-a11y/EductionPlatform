import {
  ConflictError,
  BadRequestError,
  ScheduledSessionDuplicateError,
  PlatformAdminAlreadyActiveError,
  InstitutionSlugConflictError,
} from "./app-errors.js";
import { GradeSourceAlreadyLinkedError } from "../../modules/grades/grade-errors.js";
import {
  AssessmentAttemptInProgressError,
  AssessmentMaxAttemptsReachedError,
} from "../../modules/assessments/assessment-errors.js";
import { RolloverAlreadyCompletedError } from "./app-errors.js";

export function getPostgresError(error: unknown): {
  code: string;
  constraint_name?: unknown;
} | null {
  const seen = new Set<object>();
  let current = error;

  // Drizzle wraps driver errors in DrizzleQueryError.cause. Bound the walk and
  // guard cycles so arbitrary error objects cannot cause an unbounded loop.
  for (let depth = 0; depth < 8; depth += 1) {
    if (typeof current !== "object" || current === null || seen.has(current)) {
      return null;
    }
    seen.add(current);

    if (
      "code" in current &&
      typeof (current as { code?: unknown }).code === "string"
    ) {
      return current as { code: string; constraint_name?: unknown };
    }

    current =
      "cause" in current
        ? (current as { cause?: unknown }).cause
        : undefined;
  }
  return null;
}

/**
 * Maps PostgreSQL driver error codes to application-level errors.
 *
 * 23505 → unique_violation → ConflictError / 409
 *   - the scheduled-session offering+date+time unique constraint is mapped to
 *     the domain-specific ScheduledSessionDuplicateError (SCHEDULED_SESSION_DUPLICATE).
 *   - the grade-items partial unique (institution_id, source_assessment_id) is
 *     mapped to GradeSourceAlreadyLinkedError (GRADE_SOURCE_ALREADY_LINKED).
 *   - the platform-administrators unique index is mapped to
 *     PlatformAdminAlreadyActiveError (PLATFORM_ADMIN_ALREADY_ACTIVE) — the
 *     backstop for a concurrent duplicate grant (plan §17.3 step 2c).
 *   - the institutions slug unique index is mapped to
 *     InstitutionSlugConflictError (INSTITUTION_SLUG_CONFLICT) — the
 *     backstop for a concurrent duplicate slug on create (Phase 3 — Prompt 3).
 *     All other 23505 violations remain a generic ConflictError / CONFLICT / 409.
 * 23503 → foreign_key_violation → ConflictError / 409
 * 23514 → check_violation → BadRequestError / 400
 * Unknown → rethrow original
 *
 * NOTE: The Postgres.js driver (3.4.x) exposes the constraint name via the
 * `constraint_name` field (NOT a node-postgres-style `constraint` field). We
 * narrow by object + code first, then safely inspect `constraint_name`.
 *
 * Never exposes raw constraint names, SQL, or PG messages to callers.
 */
export function mapPgError(error: unknown): never {
  const postgresError = getPostgresError(error);
  if (postgresError) {
    const pgCode = postgresError.code;
    if (pgCode === "23505") {
      const constraintName = postgresError.constraint_name;
      if (
        typeof constraintName === "string" &&
        (constraintName === "scheduled_sessions_offering_date_time_unique" ||
          constraintName === "scheduled_sessions_recurrence_rule_occurrence_unique")
      ) {
        throw new ScheduledSessionDuplicateError();
      }
      if (
        typeof constraintName === "string" &&
        constraintName === "grade_items_source_assessment_unique"
      ) {
        throw new GradeSourceAlreadyLinkedError();
      }
      if (
        typeof constraintName === "string" &&
        constraintName === "platform_administrators_user_id_active_idx"
      ) {
        throw new PlatformAdminAlreadyActiveError();
      }
      if (
        typeof constraintName === "string" &&
        constraintName === "institutions_slug_idx"
      ) {
        throw new InstitutionSlugConflictError();
      }
      if (
        typeof constraintName === "string" &&
        constraintName === "assessment_attempts_in_progress_unique"
      ) {
        throw new AssessmentAttemptInProgressError();
      }
      if (
        typeof constraintName === "string" &&
        constraintName === "assessment_attempts_assessment_enrollment_attempt_number_unique"
      ) {
        throw new AssessmentMaxAttemptsReachedError();
      }
      if (
        typeof constraintName === "string" &&
        (constraintName === "academic_year_rollovers_unique_execution" ||
          constraintName === "academic_year_rollovers_institution_id_id_unique")
      ) {
        throw new RolloverAlreadyCompletedError();
      }
      if (
        typeof constraintName === "string" &&
        constraintName === "academic_enrollments_membership_cohort_unique"
      ) {
        throw new ConflictError("Academic enrollment already exists for this cohort", "ACADEMIC_ENROLLMENT_ALREADY_EXISTS");
      }
      if (
        typeof constraintName === "string" &&
        constraintName === "offering_enrollments_membership_offering_unique"
      ) {
        throw new ConflictError("Offering enrollment already exists for this subject offering", "OFFERING_ENROLLMENT_ALREADY_EXISTS");
      }
      if (
        typeof constraintName === "string" &&
        constraintName === "assignment_submissions_assignment_enrollment_unique"
      ) {
        throw new ConflictError("Assignment submission already exists", "ASSIGNMENT_SUBMISSION_CONFLICT");
      }
      throw new ConflictError("Resource already exists", "CONFLICT");
    }

    if (pgCode === "23503") {
      throw new ConflictError(
        "Referenced resource does not exist",
        "CONFLICT",
      );
    }

    if (pgCode === "23514") {
      throw new BadRequestError("Invalid data", "CHECK_VIOLATION");
    }
  }

  throw error;
}
