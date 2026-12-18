import { getDb } from "../../lib/db/database.js";
import { academicEnrollmentRepository, type DbExecutor } from "./academic-enrollment.repository.js";
import { academicCohortRepository } from "../academic-cohorts/academic-cohort.repository.js";
import { institutionMembershipRepository } from "../memberships/institution-membership.repository.js";
import {
  AcademicEnrollmentNotFoundError,
  InstitutionMembershipNotFoundError,
  AcademicCohortNotFoundError,
  ConflictError,
} from "../../lib/errors/app-errors.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { enrollmentMetadata } from "../audit-logs/audit-log.metadata.js";

export const academicEnrollmentService = {
  async listAcademicEnrollments(
    institutionId: string,
    filters?: {
      institutionMembershipId?: string;
      academicCohortId?: string;
      status?: string;
    },
  ) {
    const db = getDb();
    return academicEnrollmentRepository.listForInstitution(db, institutionId, filters);
  },

  async getAcademicEnrollment(id: string, institutionId: string) {
    const db = getDb();
    const enrollment = await academicEnrollmentRepository.findByIdForInstitution(db, id, institutionId);
    if (!enrollment) {
      throw new AcademicEnrollmentNotFoundError();
    }
    return enrollment;
  },

  async createAcademicEnrollment(
    data: {
      institutionMembershipId: string;
      academicCohortId: string;
      status?: string;
    },
    institutionId: string,
    actor: ActorContext,
  ) {
    const effectiveStatus = data.status ?? "active";

    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      // 1. Load membership tenant-scoped
      const membership = await institutionMembershipRepository.findByIdForInstitutionForUpdate(
        tx,
        data.institutionMembershipId,
        institutionId,
      );
      if (!membership) {
        throw new InstitutionMembershipNotFoundError();
      }

      // 2. Load cohort tenant-scoped
      const cohort = await academicCohortRepository.findByIdForInstitution(
        tx,
        data.academicCohortId,
        institutionId,
      );
      if (!cohort) {
        throw new AcademicCohortNotFoundError();
      }

      // 3-4. If active: validate parent statuses
      if (effectiveStatus === "active") {
        if (membership.status !== "active") {
          throw new ConflictError(
            "Cannot create active enrollment with inactive membership",
            "ACADEMIC_PARTICIPATION_MEMBERSHIP_INACTIVE",
          );
        }
        if (cohort.status !== "active") {
          throw new ConflictError(
            "Cannot create active enrollment with archived cohort",
            "ACADEMIC_ARCHIVED_PARENT",
          );
        }

        // 5-6. One active enrollment per membership per academic year
        const academicYearId = cohort.academicYearId;
        const conflict = await academicEnrollmentRepository.findActiveForMembershipAndAcademicYear(
          tx,
          institutionId,
          data.institutionMembershipId,
          academicYearId,
        );
        if (conflict) {
          throw new ConflictError(
            "Active enrollment already exists for this membership in the current academic year",
            "ACADEMIC_ENROLLMENT_ACTIVE_YEAR_CONFLICT",
          );
        }
      }

      // 7. Create
      try {
        const entity = await academicEnrollmentRepository.create(tx, {
          institution_id: institutionId,
          institution_membership_id: data.institutionMembershipId,
          academic_cohort_id: data.academicCohortId,
          status: effectiveStatus,
        });

        await appendAuditEvent(tx, actor, {
          action: "academic_enrollment.create",
          targetEntity: "academic_enrollment",
          targetEntityId: entity.id,
          targetLabel: null,
          metadata: enrollmentMetadata(effectiveStatus),
        });

        return entity;
      } catch (error) {
        mapPgError(error);
      }
    });
  },

  async updateAcademicEnrollment(
    id: string,
    institutionId: string,
    data: { status?: string },
    actor: ActorContext,
  ) {
    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      // Load existing enrollment
      const existing = await academicEnrollmentRepository.findByIdForInstitution(tx, id, institutionId);
      if (!existing) {
        throw new AcademicEnrollmentNotFoundError();
      }

      const effectiveStatus = data.status ?? existing.status;

      // If effective status is active, run full active-parent validation
      if (effectiveStatus === "active") {
        // Reload membership and cohort using immutable IDs from existing record
        const membership = await institutionMembershipRepository.findByIdForInstitutionForUpdate(
          tx,
          existing.institutionMembershipId,
          institutionId,
        );
        if (!membership) {
          throw new InstitutionMembershipNotFoundError();
        }

        const cohort = await academicCohortRepository.findByIdForInstitution(
          tx,
          existing.academicCohortId,
          institutionId,
        );
        if (!cohort) {
          throw new AcademicCohortNotFoundError();
        }

        if (membership.status !== "active") {
          throw new ConflictError(
            "Cannot set active status with inactive membership",
            "ACADEMIC_PARTICIPATION_MEMBERSHIP_INACTIVE",
          );
        }
        if (cohort.status !== "active") {
          throw new ConflictError(
            "Cannot set active status with archived cohort",
            "ACADEMIC_ARCHIVED_PARENT",
          );
        }

        // One active enrollment per membership per academic year (exclude self)
        const academicYearId = cohort.academicYearId;
        const conflict = await academicEnrollmentRepository.findActiveForMembershipAndAcademicYear(
          tx,
          institutionId,
          existing.institutionMembershipId,
          academicYearId,
          id,
        );
        if (conflict) {
          throw new ConflictError(
            "Active enrollment already exists for this membership in the current academic year",
            "ACADEMIC_ENROLLMENT_ACTIVE_YEAR_CONFLICT",
          );
        }
      }

      try {
        const updated = await academicEnrollmentRepository.updateStatus(tx, id, institutionId, effectiveStatus);
        if (!updated) {
          throw new AcademicEnrollmentNotFoundError();
        }

        await appendAuditEvent(tx, actor, {
          action: "academic_enrollment.update",
          targetEntity: "academic_enrollment",
          targetEntityId: id,
          targetLabel: null,
          metadata: enrollmentMetadata(effectiveStatus),
        });

        return updated;
      } catch (error) {
        if (
          error instanceof AcademicEnrollmentNotFoundError ||
          error instanceof InstitutionMembershipNotFoundError ||
          error instanceof AcademicCohortNotFoundError ||
          error instanceof ConflictError
        ) {
          throw error;
        }
        mapPgError(error);
      }
    });
  },

  async deleteAcademicEnrollment(id: string, institutionId: string, actor: ActorContext): Promise<void> {
    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      try {
        const existing = await academicEnrollmentRepository.findByIdForInstitution(tx, id, institutionId);
        const deleted = await academicEnrollmentRepository.deleteForInstitution(tx, id, institutionId);
        if (!deleted) {
          throw new AcademicEnrollmentNotFoundError();
        }

        await appendAuditEvent(tx, actor, {
          action: "academic_enrollment.delete",
          targetEntity: "academic_enrollment",
          targetEntityId: id,
          targetLabel: null,
          metadata: enrollmentMetadata(existing?.status),
        });
      } catch (error) {
        if (error instanceof AcademicEnrollmentNotFoundError) {
          throw error;
        }
        mapPgError(error);
      }
    });
  },
};