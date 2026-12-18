import { getDb } from "../../lib/db/database.js";
import { academicTermRepository, type DbExecutor } from "./academic-term.repository.js";
import { academicYearRepository } from "../academic-years/academic-year.repository.js";
import {
  AcademicTermNotFoundError,
  AcademicYearNotFoundError,
  ConflictError,
} from "../../lib/errors/app-errors.js";
import type { NewAcademicTerm } from "@education-template/database";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { academicEntityMetadata } from "../audit-logs/audit-log.metadata.js";
import { subject_offerings } from "@education-template/database/schema";
import { and, eq, sql } from "drizzle-orm";

async function lockTermOverlapSchedule(
  tx: DbExecutor,
  institutionId: string,
  academicYearIds: string[],
): Promise<void> {
  for (const academicYearId of [...new Set(academicYearIds)].sort()) {
    await tx.execute(sql`
      SELECT pg_advisory_xact_lock(
        hashtextextended(${`academic-term-overlap:${institutionId}:${academicYearId}`}, 0)
      )
    `);
  }
}

/**
 * Academic term service — business logic for academic term lifecycle.
 *
 * Responsibilities ONLY:
 * - List/create/update/delete academic terms
 * - Validate existence before read/update/delete
 * - Domain validation: year containment, overlap, archived-parent
 *
 * Does NOT:
 * - Handle HTTP concerns (use routes)
 * - Query database directly (use academic-term.repository.ts)
 * - Check permissions (use authorization preHandlers)
 */
export const academicTermService = {
  /**
   * List academic terms for an institution.
   * If academicYearId is provided, filters by year.
   */
  async listAcademicTerms(institutionId: string, academicYearId?: string) {
    const db = getDb();
    if (academicYearId) {
      return academicTermRepository.listByYear(db, institutionId, academicYearId);
    }
    return academicTermRepository.listForInstitution(db, institutionId);
  },

  /**
   * Get a single academic term by ID, scoped to an institution.
   * Throws AcademicTermNotFoundError if not found.
   */
  async getAcademicTerm(id: string, institutionId: string) {
    const db = getDb();
    const term = await academicTermRepository.findByIdForInstitution(db, id, institutionId);
    if (!term) {
      throw new AcademicTermNotFoundError();
    }
    return term;
  },

  /**
   * Create a new academic term within an institution.
   * Validates: year existence, containment, archived-year, overlap.
   */
  async createAcademicTerm(
    data: {
      academicYearId: string;
      sequence: number;
      name: string;
      startDate: string;
      endDate: string;
      status?: "active" | "archived";
    },
    institutionId: string,
    actor: ActorContext,
  ) {
    const status = data.status ?? "active";

    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      // Load referenced academic year
      const year = await academicYearRepository.findByIdForInstitution(
        tx,
        data.academicYearId,
        institutionId,
      );
      if (!year) {
        throw new AcademicYearNotFoundError();
      }

      // Date containment — always enforced regardless of term status
      if (data.startDate < year.startDate || data.endDate > year.endDate) {
        throw new ConflictError(
          "Term dates must be contained within the academic year",
          "ACADEMIC_TERM_DATE_RANGE",
        );
      }

      // Archived year check — active term cannot reference archived year
      if (status === "active" && year.status === "archived") {
        throw new ConflictError(
          "Active term cannot reference an archived academic year",
          "ACADEMIC_ARCHIVED_PARENT",
        );
      }

      // Overlap check — only for active terms against active existing terms
      if (status === "active") {
        await lockTermOverlapSchedule(tx, institutionId, [data.academicYearId]);
        const overlaps = await academicTermRepository.findOverlappingTermsForYear(
          tx,
          institutionId,
          data.academicYearId,
          data.startDate,
          data.endDate,
          undefined,
          true,
        );
        if (overlaps.length > 0) {
          throw new ConflictError(
            "Term overlaps with an existing active term in the same academic year",
            "ACADEMIC_TERM_OVERLAP",
          );
        }
      }

      const insertData: NewAcademicTerm = {
        institution_id: institutionId,
        academic_year_id: data.academicYearId,
        sequence: data.sequence,
        name: data.name,
        start_date: data.startDate,
        end_date: data.endDate,
        status,
      };

      try {
        const entity = await academicTermRepository.create(tx, insertData);

        await appendAuditEvent(tx, actor, {
          action: "academic_term.create",
          targetEntity: "academic_term",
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

  /**
   * Update an academic term, scoped to an institution.
   * Validates effective state = existing + patch.
   * Throws AcademicTermNotFoundError if not found.
   */
  async updateAcademicTerm(
    id: string,
    institutionId: string,
    data: {
      academicYearId?: string;
      sequence?: number;
      name?: string;
      startDate?: string;
      endDate?: string;
      status?: "active" | "archived";
    },
    actor: ActorContext,
  ) {
    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      // Load existing term
      const existing = await academicTermRepository.findByIdForInstitutionForUpdate(tx, id, institutionId);
      if (!existing) {
        throw new AcademicTermNotFoundError();
      }

      // Build effective state
      const effectiveYearId = data.academicYearId ?? existing.academicYearId;
      const effectiveStartDate = data.startDate ?? existing.startDate;
      const effectiveEndDate = data.endDate ?? existing.endDate;
      const effectiveStatus = data.status ?? existing.status;

      // Load referenced academic year
      const year = await academicYearRepository.findByIdForInstitution(
        tx,
        effectiveYearId,
        institutionId,
      );
      if (!year) {
        throw new AcademicYearNotFoundError();
      }

      if (effectiveYearId !== existing.academicYearId) {
        const offerings = await tx
          .select({ id: subject_offerings.id })
          .from(subject_offerings)
          .where(and(
            eq(subject_offerings.institution_id, institutionId),
            eq(subject_offerings.academic_term_id, id),
          ))
          .limit(1);
        if (offerings.length > 0) {
          throw new ConflictError(
            "A term with linked academic records cannot be moved to another year",
            "ACADEMIC_TERM_YEAR_IN_USE",
          );
        }
      }

      // Date containment — always enforced regardless of term status
      if (effectiveStartDate < year.startDate || effectiveEndDate > year.endDate) {
        throw new ConflictError(
          "Term dates must be contained within the academic year",
          "ACADEMIC_TERM_DATE_RANGE",
        );
      }

      // Archived year check — active term cannot reference archived year
      if (effectiveStatus === "active" && year.status === "archived") {
        throw new ConflictError(
          "Active term cannot reference an archived academic year",
          "ACADEMIC_ARCHIVED_PARENT",
        );
      }

      // Overlap check — only for active terms against active existing terms
      if (effectiveStatus === "active") {
        await lockTermOverlapSchedule(
          tx,
          institutionId,
          [existing.academicYearId, effectiveYearId],
        );
        const overlaps = await academicTermRepository.findOverlappingTermsForYear(
          tx,
          institutionId,
          effectiveYearId,
          effectiveStartDate,
          effectiveEndDate,
          id, // exclude self
          true,
        );
        if (overlaps.length > 0) {
          throw new ConflictError(
            "Term overlaps with an existing active term in the same academic year",
            "ACADEMIC_TERM_OVERLAP",
          );
        }
      }

      const updateData: Record<string, unknown> = {};

      if (data.academicYearId !== undefined) {
        updateData.academic_year_id = data.academicYearId;
      }
      if (data.sequence !== undefined) {
        updateData.sequence = data.sequence;
      }
      if (data.name !== undefined) {
        updateData.name = data.name;
      }
      if (data.startDate !== undefined) {
        updateData.start_date = data.startDate;
      }
      if (data.endDate !== undefined) {
        updateData.end_date = data.endDate;
      }
      if (data.status !== undefined) {
        updateData.status = data.status;
      }

      try {
        const updated = await academicTermRepository.update(tx, id, institutionId, updateData);
        if (!updated) {
          throw new AcademicTermNotFoundError();
        }

        const name = data.name ?? null;
        await appendAuditEvent(tx, actor, {
          action: "academic_term.update",
          targetEntity: "academic_term",
          targetEntityId: id,
          targetLabel: name,
          metadata: academicEntityMetadata(name ?? undefined),
        });

        return updated;
      } catch (error) {
        if (error instanceof ConflictError || error instanceof AcademicTermNotFoundError) {
          throw error;
        }
        mapPgError(error);
      }
    });
  },

  /**
   * Delete an academic term, scoped to an institution.
   * Throws AcademicTermNotFoundError if not found.
   */
  async deleteAcademicTerm(id: string, institutionId: string, actor: ActorContext): Promise<void> {
    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      try {
        const existing = await academicTermRepository.findByIdForInstitution(tx, id, institutionId);
        const deleted = await academicTermRepository.delete(tx, id, institutionId);
        if (!deleted) {
          throw new AcademicTermNotFoundError();
        }

        await appendAuditEvent(tx, actor, {
          action: "academic_term.delete",
          targetEntity: "academic_term",
          targetEntityId: id,
          targetLabel: existing?.name ?? null,
          metadata: academicEntityMetadata(existing?.name ?? undefined),
        });
      } catch (error) {
        if (error instanceof AcademicTermNotFoundError) {
          throw error;
        }
        mapPgError(error);
      }
    });
  },
};