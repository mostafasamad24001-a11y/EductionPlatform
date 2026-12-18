import { getDb } from "../../lib/db/database.js";
import { subjectOfferingRepository, type DbExecutor } from "./subject-offering.repository.js";
import type { NewSubjectOffering } from "@education-template/database";
import {
  SubjectOfferingNotFoundError,
  SubjectNotFoundError,
  AcademicTermNotFoundError,
  AcademicCohortNotFoundError,
  ConflictError,
  SubjectOfferingHasAssignmentsError,
  SubjectOfferingHasAssessmentsError,
  SubjectOfferingHasGradeItemsError,
  SubjectOfferingHasContentError,
} from "../../lib/errors/app-errors.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import { assignmentRepository } from "../assignments/assignment.repository.js";
import { existsAssessmentsForOffering } from "../assessments/assessment.repository.js";
import { gradeItemRepository } from "../grades/grade-item.repository.js";
import { contentRepository } from "../content/content.repository.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { subjectOfferingMetadata } from "../audit-logs/audit-log.metadata.js";
import { loadAndValidateReferences } from "./subject-offering.validation.js";
import { and, eq } from "drizzle-orm";
import {
  attendance_records,
  offering_enrollments,
  scheduled_sessions,
  teaching_assignments,
} from "@education-template/database/schema";

async function hasDownstreamAcademicRecords(
  tx: DbExecutor,
  institutionId: string,
  offeringId: string,
): Promise<boolean> {
  const [
    hasAssignments,
    hasAssessments,
    hasGradeItems,
    hasContent,
    teachingRows,
    enrollmentRows,
    sessionRows,
    attendanceRows,
  ] = await Promise.all([
    assignmentRepository.existsForOffering(tx, institutionId, offeringId),
    existsAssessmentsForOffering(tx, institutionId, offeringId),
    gradeItemRepository.existsItemsForOffering(tx, institutionId, offeringId),
    contentRepository.hasItemsForOffering(tx, institutionId, offeringId),
    tx.select({ id: teaching_assignments.id })
      .from(teaching_assignments)
      .where(and(
        eq(teaching_assignments.institution_id, institutionId),
        eq(teaching_assignments.subject_offering_id, offeringId),
      ))
      .limit(1),
    tx.select({ id: offering_enrollments.id })
      .from(offering_enrollments)
      .where(and(
        eq(offering_enrollments.institution_id, institutionId),
        eq(offering_enrollments.subject_offering_id, offeringId),
      ))
      .limit(1),
    tx.select({ id: scheduled_sessions.id })
      .from(scheduled_sessions)
      .where(and(
        eq(scheduled_sessions.institution_id, institutionId),
        eq(scheduled_sessions.subject_offering_id, offeringId),
      ))
      .limit(1),
    tx.select({ id: attendance_records.id })
      .from(attendance_records)
      .where(and(
        eq(attendance_records.institution_id, institutionId),
        eq(attendance_records.subject_offering_id, offeringId),
      ))
      .limit(1),
  ]);
  return hasAssignments || hasAssessments || hasGradeItems || hasContent ||
    teachingRows.length > 0 || enrollmentRows.length > 0 ||
    sessionRows.length > 0 || attendanceRows.length > 0;
}

/**
 * Subject offering service — orchestration for subject offering management.
 *
 * Responsibilities ONLY:
 * - List/get/create/update/delete subject offerings
 * - Tenant-scoped through institutionId
 * - Transactional writes with same-transaction audit append
 * - Referenced-resource rules delegate to ./subject-offering.validation.js
 *
 * Does NOT:
 * - Handle HTTP concerns (use routes)
 * - Query database directly (use repository)
 */
export const subjectOfferingService = {
  /**
   * List subject offerings for an institution.
   * Optionally filter by academicTermId or academicCohortId.
   */
  async list(
    institutionId: string,
    filters?: { academicTermId?: string; academicCohortId?: string },
  ) {
    const db = getDb();
    if (filters?.academicTermId) {
      return subjectOfferingRepository.listByTerm(db, institutionId, filters.academicTermId);
    }

    if (filters?.academicCohortId) {
      return subjectOfferingRepository.listByCohort(db, institutionId, filters.academicCohortId);
    }

    return subjectOfferingRepository.listForInstitution(db, institutionId);
  },

  /**
   * Get a subject offering by ID, scoped to an institution.
   * Throws SubjectOfferingNotFoundError if not found.
   */
  async get(id: string, institutionId: string) {
    const db = getDb();
    const offering = await subjectOfferingRepository.findByIdForInstitution(db, id, institutionId);

    if (!offering) {
      throw new SubjectOfferingNotFoundError();
    }

    return offering;
  },

  /**
   * Create a new subject offering.
   * Validates: referenced resource existence, year consistency, archived-parent.
   */
  async create(
    data: NewSubjectOffering,
    actor: ActorContext,
  ) {
    const status = data.status ?? "active";
    const institutionId = data.institution_id;

    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      const { subject, term } = await loadAndValidateReferences(
        tx,
        {
          subjectId: data.subject_id,
          termId: data.academic_term_id,
          cohortId: data.academic_cohort_id,
        },
        institutionId,
        status,
      );

      try {
        const entity = await subjectOfferingRepository.create(tx, {
          ...data,
          status,
        });

        await appendAuditEvent(tx, actor, {
          action: "subject_offering.create",
          targetEntity: "subject_offering",
          targetEntityId: entity.id,
          targetLabel: null,
          metadata: subjectOfferingMetadata(subject.id, term.academicYearId),
        });

        return entity;
      } catch (error) {
        mapPgError(error);
      }
    });
  },

  /**
   * Update a subject offering.
   * Validates effective state = existing + patch.
   * Throws SubjectOfferingNotFoundError if not found.
   */
  async update(
    id: string,
    institutionId: string,
    data: Partial<Pick<NewSubjectOffering, "subject_id" | "academic_term_id" | "academic_cohort_id" | "status">>,
    actor: ActorContext,
  ) {
    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      // Load existing
      const existing = await subjectOfferingRepository.findByIdForInstitutionLocked(
        tx,
        id,
        institutionId,
      );
      if (!existing) {
        throw new SubjectOfferingNotFoundError();
      }

      // Build effective state
      const effectiveSubjectId = data.subject_id ?? existing.subjectId;
      const effectiveTermId = data.academic_term_id ?? existing.academicTermId;
      const effectiveCohortId = data.academic_cohort_id ?? existing.academicCohortId;
      const effectiveStatus = data.status ?? existing.status;

      const structureChanged =
        effectiveSubjectId !== existing.subjectId ||
        effectiveTermId !== existing.academicTermId ||
        effectiveCohortId !== existing.academicCohortId;
      if (
        structureChanged &&
        await hasDownstreamAcademicRecords(tx, institutionId, id)
      ) {
        throw new ConflictError(
          "An offering with linked academic work cannot change its subject, term, or cohort",
          "SUBJECT_OFFERING_HISTORY_IN_USE",
        );
      }

      const { subject, term } = await loadAndValidateReferences(
        tx,
        {
          subjectId: effectiveSubjectId,
          termId: effectiveTermId,
          cohortId: effectiveCohortId,
        },
        institutionId,
        effectiveStatus,
      );

      try {
        const updated = await subjectOfferingRepository.update(
          tx,
          id,
          institutionId,
          data,
        );

        if (!updated) {
          throw new SubjectOfferingNotFoundError();
        }

        await appendAuditEvent(tx, actor, {
          action: "subject_offering.update",
          targetEntity: "subject_offering",
          targetEntityId: id,
          targetLabel: null,
          metadata: subjectOfferingMetadata(subject.id, term.academicYearId),
        });

        return updated;
      } catch (error) {
        if (
          error instanceof ConflictError ||
          error instanceof SubjectOfferingNotFoundError ||
          error instanceof SubjectNotFoundError ||
          error instanceof AcademicTermNotFoundError ||
          error instanceof AcademicCohortNotFoundError
        ) {
          throw error;
        }
        mapPgError(error);
      }
    });
  },

  /**
   * Delete a subject offering.
   * Throws SubjectOfferingNotFoundError if not found.
   */
  async delete(id: string, institutionId: string, actor: ActorContext): Promise<void> {
    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      try {
        const existing = await subjectOfferingRepository.findByIdForInstitution(tx, id, institutionId);

        if (!await subjectOfferingRepository.findByIdForInstitutionLocked(tx, id, institutionId))
          throw new SubjectOfferingNotFoundError();
        if (await assignmentRepository.existsForOffering(tx, institutionId, id))
          throw new SubjectOfferingHasAssignmentsError();
        if (await existsAssessmentsForOffering(tx, institutionId, id))
          throw new SubjectOfferingHasAssessmentsError();
        if (await gradeItemRepository.existsItemsForOffering(tx, institutionId, id))
          throw new SubjectOfferingHasGradeItemsError();
        if (await contentRepository.hasItemsForOffering(tx, institutionId, id))
          throw new SubjectOfferingHasContentError();
        if (!await subjectOfferingRepository.deleteWithExecutor(tx, id, institutionId))
          throw new SubjectOfferingNotFoundError();

        if (actor) {
          await appendAuditEvent(tx, actor, {
            action: "subject_offering.delete",
            targetEntity: "subject_offering",
            targetEntityId: id,
            targetLabel: null,
            metadata: subjectOfferingMetadata(existing?.subjectId),
          });
        }
      } catch (error) {
        if (error instanceof SubjectOfferingNotFoundError || error instanceof SubjectOfferingHasAssignmentsError || error instanceof SubjectOfferingHasAssessmentsError || error instanceof SubjectOfferingHasGradeItemsError || error instanceof SubjectOfferingHasContentError) {
          throw error;
        }
        mapPgError(error);
      }
    });
  },
};
