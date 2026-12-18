import { getDb } from "../../lib/db/database.js";
import {
  academicCohortRepository,
  type AcademicCohortRecord,
  type DbExecutor,
} from "./academic-cohort.repository.js";
import type { NewAcademicCohort } from "@education-template/database";
import {
  AcademicCohortNotFoundError,
  AcademicYearNotFoundError,
  AcademicProgramNotFoundError,
  AcademicLevelNotFoundError,
  ConflictError,
} from "../../lib/errors/app-errors.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { academicEntityMetadata } from "../audit-logs/audit-log.metadata.js";
import { loadAndValidateCohortParents } from "./academic-cohort.validation.js";
import { academic_enrollments, subject_offerings } from "@education-template/database/schema";
import { and, eq } from "drizzle-orm";

/**
 * Academic cohort service — orchestration for cohort management.
 *
 * Responsibilities ONLY:
 * - List/get/create/update/delete cohorts, tenant-scoped by institutionId
 * - Transactional writes with same-transaction audit append
 * - Parent/scope/cycle/archived rules delegate to
 *   ./academic-cohort.validation.js
 *
 * Does NOT:
 * - Handle HTTP concerns (use routes)
 * - Query database directly (use repository)
 */
export const academicCohortService = {
  async listAcademicCohorts(
    institutionId: string,
    academicYearId?: string,
  ): Promise<AcademicCohortRecord[]> {
    const db = getDb();
    if (academicYearId) {
      return academicCohortRepository.listByYear(db, institutionId, academicYearId);
    }
    return academicCohortRepository.listForInstitution(db, institutionId);
  },

  async getAcademicCohort(
    id: string,
    institutionId: string,
  ): Promise<AcademicCohortRecord> {
    const db = getDb();
    const cohort = await academicCohortRepository.findByIdForInstitution(db, id, institutionId);
    if (!cohort) {
      throw new AcademicCohortNotFoundError();
    }
    return cohort;
  },

  async createAcademicCohort(
    data: Pick<
      NewAcademicCohort,
      | "academic_year_id"
      | "academic_program_id"
      | "academic_level_id"
      | "parent_cohort_id"
      | "name"
      | "capacity"
      | "status"
    >,
    institutionId: string,
    actor: ActorContext,
  ): Promise<AcademicCohortRecord> {
    const status = data.status ?? "active";

    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      await loadAndValidateCohortParents(
        tx,
        {
          yearId: data.academic_year_id,
          programId: data.academic_program_id,
          levelId: data.academic_level_id,
          parentId: data.parent_cohort_id,
        },
        institutionId,
        { status },
      );

      try {
        const entity = await academicCohortRepository.create(tx, {
          ...data,
          institution_id: institutionId,
          status,
        });

        await appendAuditEvent(tx, actor, {
          action: "academic_cohort.create",
          targetEntity: "academic_cohort",
          targetEntityId: entity.id,
          targetLabel: entity.name ?? null,
          metadata: academicEntityMetadata(entity.name ?? undefined),
        });

        return entity;
      } catch (error) {
        mapPgError(error);
      }
    });
  },

  async updateAcademicCohort(
    id: string,
    institutionId: string,
    data: Partial<
      Pick<
        NewAcademicCohort,
        | "academic_year_id"
        | "academic_program_id"
        | "academic_level_id"
        | "parent_cohort_id"
        | "name"
        | "capacity"
        | "status"
      >
    >,
    actor: ActorContext,
  ): Promise<AcademicCohortRecord> {
    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      // Load existing
      const existing = await academicCohortRepository.findByIdForInstitution(tx, id, institutionId);
      if (!existing) {
        throw new AcademicCohortNotFoundError();
      }

      // Build effective state
      const effectiveYearId = data.academic_year_id ?? existing.academicYearId;
      const effectiveProgramId =
        data.academic_program_id !== undefined
          ? data.academic_program_id
          : existing.academicProgramId;
      const effectiveLevelId =
        data.academic_level_id !== undefined
          ? data.academic_level_id
          : existing.academicLevelId;
      const effectiveParentId =
        data.parent_cohort_id !== undefined
          ? data.parent_cohort_id
          : existing.parentCohortId;
      const effectiveStatus = data.status ?? existing.status;

      await loadAndValidateCohortParents(
        tx,
        {
          yearId: effectiveYearId,
          programId: effectiveProgramId,
          levelId: effectiveLevelId,
          parentId: effectiveParentId,
        },
        institutionId,
        { status: effectiveStatus, currentCohortId: id },
      );

      const academicStructureChanged =
        effectiveYearId !== existing.academicYearId ||
        effectiveProgramId !== existing.academicProgramId ||
        effectiveLevelId !== existing.academicLevelId;
      if (academicStructureChanged) {
        const [enrollments, offerings] = await Promise.all([
          tx.select({ id: academic_enrollments.id })
            .from(academic_enrollments)
            .where(and(
              eq(academic_enrollments.institution_id, institutionId),
              eq(academic_enrollments.academic_cohort_id, id),
            ))
            .limit(1),
          tx.select({ id: subject_offerings.id })
            .from(subject_offerings)
            .where(and(
              eq(subject_offerings.institution_id, institutionId),
              eq(subject_offerings.academic_cohort_id, id),
            ))
            .limit(1),
        ]);
        if (enrollments.length > 0 || offerings.length > 0) {
          throw new ConflictError(
            "Cohort year, program, or level cannot change after academic records are linked",
            "ACADEMIC_COHORT_STRUCTURE_IN_USE",
          );
        }
      }

      try {
        const result = await academicCohortRepository.update(tx, id, institutionId, data);
        if (!result) {
          throw new AcademicCohortNotFoundError();
        }

        const name = data.name ?? null;
        await appendAuditEvent(tx, actor, {
          action: "academic_cohort.update",
          targetEntity: "academic_cohort",
          targetEntityId: id,
          targetLabel: name,
          metadata: academicEntityMetadata(name ?? undefined),
        });

        return result;
      } catch (error) {
        if (
          error instanceof ConflictError ||
          error instanceof AcademicCohortNotFoundError ||
          error instanceof AcademicYearNotFoundError ||
          error instanceof AcademicProgramNotFoundError ||
          error instanceof AcademicLevelNotFoundError
        ) {
          throw error;
        }
        mapPgError(error);
      }
    });
  },

  async deleteAcademicCohort(
    id: string,
    institutionId: string,
    actor: ActorContext,
  ): Promise<void> {
    const db = getDb();
    try {
      await db.transaction(async (tx: DbExecutor) => {
        const existing = await academicCohortRepository.findByIdForInstitution(tx, id, institutionId);
        const deleted = await academicCohortRepository.delete(tx, id, institutionId);
        if (!deleted) {
          throw new AcademicCohortNotFoundError();
        }

        await appendAuditEvent(tx, actor, {
          action: "academic_cohort.delete",
          targetEntity: "academic_cohort",
          targetEntityId: id,
          targetLabel: existing?.name ?? null,
          metadata: academicEntityMetadata(existing?.name ?? undefined),
        });
      });
    } catch (error) {
      if (error instanceof AcademicCohortNotFoundError) throw error;
      mapPgError(error);
    }
  },
};
