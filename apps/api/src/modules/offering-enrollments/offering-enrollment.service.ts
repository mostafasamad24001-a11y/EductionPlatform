import { offeringEnrollmentRepository } from "./offering-enrollment.repository.js";
import { academicEnrollmentRepository } from "../academic-enrollments/academic-enrollment.repository.js";
import { institutionMembershipRepository } from "../memberships/institution-membership.repository.js";
import { subjectOfferingRepository } from "../subject-offerings/subject-offering.repository.js";
import {
  OfferingEnrollmentNotFoundError,
  AcademicEnrollmentNotFoundError,
  SubjectOfferingNotFoundError,
  InstitutionMembershipNotFoundError,
  ConflictError,
  OfferingEnrollmentHasAttendanceError,
  OfferingEnrollmentHasSubmissionsError,
  OfferingEnrollmentHasAssessmentAttemptsError,
  OfferingEnrollmentHasGradeEntriesError,
} from "../../lib/errors/app-errors.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import { getDb } from "../../lib/db/database.js";
import { attendanceRepository } from "../attendance/attendance.repository.js";
import { assignmentSubmissionRepository } from "../assignments/assignment-submission.repository.js";
import { existsAttemptsForOfferingEnrollment } from "../assessments/assessment.repository.js";
import { existsEntriesForOfferingEnrollment } from "../grades/grade-entry.repository.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { offeringEnrollmentMetadata } from "../audit-logs/audit-log.metadata.js";

export const offeringEnrollmentService = {
  async listOfferingEnrollments(
    institutionId: string,
    filters?: {
      institutionMembershipId?: string;
      academicEnrollmentId?: string;
      subjectOfferingId?: string;
      status?: string;
    },
  ) {
    return offeringEnrollmentRepository.listForInstitution(getDb(), institutionId, filters);
  },

  async getOfferingEnrollment(id: string, institutionId: string) {
    const enrollment = await offeringEnrollmentRepository.findByIdForInstitution(getDb(), id, institutionId);
    if (!enrollment) {
      throw new OfferingEnrollmentNotFoundError();
    }
    return enrollment;
  },

  async createOfferingEnrollment(
    data: {
      academicEnrollmentId: string;
      subjectOfferingId: string;
      status?: string;
    },
    institutionId: string,
    actor: ActorContext,
  ) {
    const effectiveStatus = data.status ?? "active";

    // 1. Load academic enrollment tenant-scoped
    const academicEnrollment = await academicEnrollmentRepository.findByIdForInstitution(
      getDb(),
      data.academicEnrollmentId,
      institutionId,
    );
    if (!academicEnrollment) {
      throw new AcademicEnrollmentNotFoundError();
    }

    // 2. Load subject offering tenant-scoped
    const subjectOffering = await subjectOfferingRepository.findByIdForInstitution(
      getDb(),
      data.subjectOfferingId,
      institutionId,
    );
    if (!subjectOffering) {
      throw new SubjectOfferingNotFoundError();
    }

    // 3. Derive membership ID from academic enrollment
    const institutionMembershipId = academicEnrollment.institutionMembershipId;

    // 4. Load membership tenant-scoped
    const membership = await institutionMembershipRepository.findByIdForInstitution(
      institutionMembershipId,
      institutionId,
    );
    if (!membership) {
      throw new InstitutionMembershipNotFoundError();
    }

    // 5. ALWAYS validate cohort consistency
    if (subjectOffering.academicCohortId !== academicEnrollment.academicCohortId) {
      throw new ConflictError(
        "Subject offering cohort does not match academic enrollment cohort",
        "OFFERING_ENROLLMENT_COHORT_MISMATCH",
      );
    }

    // 6. If active: validate lifecycle parent statuses
    if (effectiveStatus === "active") {
      if (academicEnrollment.status !== "active") {
        throw new ConflictError(
          "Cannot create active offering enrollment with inactive academic enrollment",
          "ACADEMIC_ARCHIVED_PARENT",
        );
      }
      if (membership.status !== "active") {
        throw new ConflictError(
          "Cannot create active offering enrollment with inactive membership",
          "ACADEMIC_PARTICIPATION_MEMBERSHIP_INACTIVE",
        );
      }
      if (subjectOffering.status !== "active") {
        throw new ConflictError(
          "Cannot create active offering enrollment with archived subject offering",
          "ACADEMIC_ARCHIVED_PARENT",
        );
      }
    }

    // 7. Create â€” server-derived membership ID
    try {
      const db = getDb();
      return await db.transaction(async (tx) => {
        const entity = await offeringEnrollmentRepository.create(tx, {
          institution_id: institutionId,
          academic_enrollment_id: data.academicEnrollmentId,
          institution_membership_id: institutionMembershipId,
          subject_offering_id: data.subjectOfferingId,
          status: effectiveStatus,
        });

        if (actor) {
          await appendAuditEvent(tx, actor, {
            action: "offering_enrollment.create",
            targetEntity: "offering_enrollment",
            targetEntityId: entity.id,
            targetLabel: null,
            metadata: offeringEnrollmentMetadata(entity.subjectOfferingId),
          });
        }

        return entity;
      });
    } catch (error) {
      mapPgError(error);
    }
  },

  async updateOfferingEnrollment(
    id: string,
    institutionId: string,
    data: { status?: string },
    actor: ActorContext,
  ) {
    // Load existing offering enrollment
    const existing = await offeringEnrollmentRepository.findByIdForInstitution(getDb(), id, institutionId);
    if (!existing) {
      throw new OfferingEnrollmentNotFoundError();
    }

    const effectiveStatus = data.status ?? existing.status;

    // Reload immutable references
    const academicEnrollment = await academicEnrollmentRepository.findByIdForInstitution(
      getDb(),
      existing.academicEnrollmentId,
      institutionId,
    );
    if (!academicEnrollment) {
      throw new AcademicEnrollmentNotFoundError();
    }

    const subjectOffering = await subjectOfferingRepository.findByIdForInstitution(
      getDb(),
      existing.subjectOfferingId,
      institutionId,
    );
    if (!subjectOffering) {
      throw new SubjectOfferingNotFoundError();
    }

    const institutionMembershipId = academicEnrollment.institutionMembershipId;

    const membership = await institutionMembershipRepository.findByIdForInstitution(
      institutionMembershipId,
      institutionId,
    );
    if (!membership) {
      throw new InstitutionMembershipNotFoundError();
    }

    // STRUCTURAL invariant: cohort consistency ALWAYS enforced
    if (subjectOffering.academicCohortId !== academicEnrollment.academicCohortId) {
      throw new ConflictError(
        "Subject offering cohort does not match academic enrollment cohort",
        "OFFERING_ENROLLMENT_COHORT_MISMATCH",
      );
    }

    // If effective status is active, also validate lifecycle parent statuses
    if (effectiveStatus === "active") {
      if (academicEnrollment.status !== "active") {
        throw new ConflictError(
          "Cannot set active status with inactive academic enrollment",
          "ACADEMIC_ARCHIVED_PARENT",
        );
      }
      if (membership.status !== "active") {
        throw new ConflictError(
          "Cannot set active status with inactive membership",
          "ACADEMIC_PARTICIPATION_MEMBERSHIP_INACTIVE",
        );
      }
      if (subjectOffering.status !== "active") {
        throw new ConflictError(
          "Cannot set active status with archived subject offering",
          "ACADEMIC_ARCHIVED_PARENT",
        );
      }
    }

    try {
      const db = getDb();
      return await db.transaction(async (tx) => {
        const updated = await offeringEnrollmentRepository.updateStatus(tx, id, institutionId, effectiveStatus);
        if (!updated) {
          throw new OfferingEnrollmentNotFoundError();
        }

        if (actor) {
          await appendAuditEvent(tx, actor, {
            action: "offering_enrollment.update",
            targetEntity: "offering_enrollment",
            targetEntityId: id,
            targetLabel: null,
            metadata: offeringEnrollmentMetadata(updated.subjectOfferingId),
          });
        }

        return updated;
      });
    } catch (error) {
      if (
        error instanceof OfferingEnrollmentNotFoundError ||
        error instanceof AcademicEnrollmentNotFoundError ||
        error instanceof SubjectOfferingNotFoundError ||
        error instanceof InstitutionMembershipNotFoundError ||
        error instanceof ConflictError
      ) {
        throw error;
      }
      mapPgError(error);
    }
  },

  async deleteOfferingEnrollment(id: string, institutionId: string, actor: ActorContext): Promise<void> {
    try {
      const existing = await offeringEnrollmentRepository.findByIdForInstitution(getDb(), id, institutionId);

      await getDb().transaction(async (tx) => {
        const current = await offeringEnrollmentRepository.findByIdForInstitutionLocked(tx, id, institutionId);
        if (!current) throw new OfferingEnrollmentNotFoundError();
        if (await attendanceRepository.existsForOfferingEnrollment(tx, institutionId, id)) {
          throw new OfferingEnrollmentHasAttendanceError();
        }
        if (await assignmentSubmissionRepository.existsForOfferingEnrollment(tx, institutionId, id)) {
          throw new OfferingEnrollmentHasSubmissionsError();
        }
        if (await existsAttemptsForOfferingEnrollment(tx, institutionId, id)) {
          throw new OfferingEnrollmentHasAssessmentAttemptsError();
        }
        if (await existsEntriesForOfferingEnrollment(tx, institutionId, id)) {
          throw new OfferingEnrollmentHasGradeEntriesError();
        }
        const deleted = await offeringEnrollmentRepository.deleteForInstitutionWithExecutor(tx, id, institutionId);
        if (!deleted) throw new OfferingEnrollmentNotFoundError();

        if (actor) {
          await appendAuditEvent(tx, actor, {
            action: "offering_enrollment.delete",
            targetEntity: "offering_enrollment",
            targetEntityId: id,
            targetLabel: null,
            metadata: offeringEnrollmentMetadata(existing?.subjectOfferingId),
          });
        }
      });
    } catch (error) {
      if (error instanceof OfferingEnrollmentNotFoundError || error instanceof OfferingEnrollmentHasAttendanceError ||
        error instanceof OfferingEnrollmentHasSubmissionsError || error instanceof OfferingEnrollmentHasAssessmentAttemptsError ||
        error instanceof OfferingEnrollmentHasGradeEntriesError) {
        throw error;
      }
      mapPgError(error);
    }
  },
};
