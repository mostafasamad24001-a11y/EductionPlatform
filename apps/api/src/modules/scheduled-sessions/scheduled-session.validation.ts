import { scheduledSessionRepository, type DbExecutor } from "./scheduled-session.repository.js";
import {
  SubjectOfferingNotFoundError,
  AcademicArchivedParentError,
  ScheduledSessionOutsideTermError,
  InstitutionMembershipNotFoundError,
  BadRequestError,
} from "../../lib/errors/app-errors.js";

/**
 * Scheduled session write validation — offering context with
 * active-parent/date-bounds policy, and teacher membership/assignment
 * rules. Shared by create and the scheduling-affecting update path.
 */

type OfferingContext = NonNullable<
  Awaited<ReturnType<typeof scheduledSessionRepository.getOfferingContext>>
>;

/**
 * Load offering context (offering/subject/term/cohort/year) inside the
 * caller's transaction. When `enforce` is true (session will be in
 * `scheduled` state), also validates every parent is active and the
 * date falls within term bounds — in contract order.
 */
export async function validateOfferingContextForWrite(
  tx: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
  date: string,
  options: { enforce: boolean },
): Promise<OfferingContext> {
  const context = await scheduledSessionRepository.getOfferingContext(
    tx,
    institutionId,
    subjectOfferingId,
  );
  if (!context) {
    throw new SubjectOfferingNotFoundError();
  }

  if (options.enforce) {
    if (context.offering.status !== "active") {
      throw new AcademicArchivedParentError("Subject offering");
    }
    if (context.subject.status !== "active") {
      throw new AcademicArchivedParentError("Subject");
    }
    if (context.term.status !== "active") {
      throw new AcademicArchivedParentError("Academic term");
    }
    if (context.cohort.status !== "active") {
      throw new AcademicArchivedParentError("Academic cohort");
    }
    if (context.year.status !== "active") {
      throw new AcademicArchivedParentError("Academic year");
    }

    if (date < context.term.startDate || date > context.term.endDate) {
      throw new ScheduledSessionOutsideTermError();
    }
  }

  return context;
}

/**
 * Validate assigned teachers: every membership exists and is active,
 * and every teacher has a teaching assignment for the offering.
 * Empty lists are a no-op.
 */
export async function validateSessionTeachers(
  tx: DbExecutor,
  institutionId: string,
  teacherIds: string[],
  subjectOfferingId: string,
): Promise<void> {
  if (teacherIds.length === 0) return;

  const membershipMap = await scheduledSessionRepository.validateMemberships(
    tx,
    institutionId,
    teacherIds,
  );

  for (const id of teacherIds) {
    const membership = membershipMap.get(id);
    if (!membership) {
      throw new InstitutionMembershipNotFoundError();
    }
    if (membership.status !== "active") {
      throw new BadRequestError(
        "Cannot assign inactive membership to session",
        "INSTITUTION_MEMBERSHIP_INACTIVE",
      );
    }
  }

  const validAssignmentMembers = await scheduledSessionRepository.validateTeachingAssignments(
    tx,
    institutionId,
    teacherIds,
    subjectOfferingId,
  );

  for (const id of teacherIds) {
    if (!validAssignmentMembers.has(id)) {
      throw new BadRequestError(
        "Teacher does not have a valid teaching assignment for this offering",
        "TEACHING_ASSIGNMENT_NOT_FOUND",
      );
    }
  }
}
