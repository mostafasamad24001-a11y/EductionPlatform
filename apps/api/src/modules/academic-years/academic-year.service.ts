import { getDb } from "../../lib/db/database.js";
import { academicYearRepository, type AcademicYearRecord } from "./academic-year.repository.js";
import type { NewAcademicYear } from "@education-template/database";
import {
  AcademicYearNotFoundError,
  BadRequestError,
  ConflictError,
} from "../../lib/errors/app-errors.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { academicEntityMetadata } from "../audit-logs/audit-log.metadata.js";
import { academic_years, academic_terms } from "@education-template/database/schema";
import { and, eq, sql } from "drizzle-orm";
import { mapPgError } from "../../lib/errors/map-pg-error.js";

export const academicYearService = {
  async getCurrentAcademicYear(institutionId: string) {
    const db = getDb();
    const [year] = await db
      .select()
      .from(academic_years)
      .where(
        sql`institution_id = ${institutionId} AND lifecycle_status = 'current' AND status = 'active'`,
      )
      .limit(1);
    return year ?? null;
  },

  async getCurrentAcademicTerm(institutionId: string) {
    const db = getDb();
    const currentYear = await this.getCurrentAcademicYear(institutionId);
    if (!currentYear) return null;

    const now = new Date();
    const [term] = await db
      .select()
      .from(academic_terms)
      .where(
        sql`institution_id = ${institutionId} AND academic_year_id = ${currentYear.id} AND start_date <= ${now} AND end_date >= ${now} AND status = 'active'`,
      )
      .orderBy(sql`${academic_terms.start_date} DESC`)
      .limit(1);
    return term ?? null;
  },

  async listAcademicYears(institutionId: string): Promise<AcademicYearRecord[]> {
    const db = getDb();
    return academicYearRepository.listForInstitution(db, institutionId);
  },

  async getAcademicYear(
    id: string,
    institutionId: string,
  ): Promise<AcademicYearRecord> {
    const db = getDb();
    const year = await academicYearRepository.findByIdForInstitution(db, id, institutionId);
    if (!year) {
      throw new AcademicYearNotFoundError();
    }
    return year;
  },

  async createAcademicYear(
    data: Pick<NewAcademicYear, "name" | "start_date" | "end_date" | "status">,
    institutionId: string,
    actor: ActorContext,
  ): Promise<AcademicYearRecord> {
    const db = getDb();
    try {
      return await db.transaction(async (tx) => {
        if (data.start_date >= data.end_date) {
          throw new BadRequestError(
            "Academic year end date must be after its start date",
            "ACADEMIC_YEAR_DATE_RANGE",
          );
        }
        const entity = await academicYearRepository.create(tx, {
          ...data,
          institution_id: institutionId,
        });

        await appendAuditEvent(tx, actor, {
          action: "academic_year.create",
          targetEntity: "academic_year",
          targetEntityId: entity.id,
          targetLabel: entity.name ?? null,
          metadata: academicEntityMetadata(entity.name ?? undefined),
        });

        return entity;
      });
    } catch (error) {
      mapPgError(error);
    }
  },

  async updateAcademicYear(
    id: string,
    institutionId: string,
    data: Partial<Pick<NewAcademicYear, "name" | "start_date" | "end_date" | "status">>,
    actor: ActorContext,
  ): Promise<AcademicYearRecord> {
    const db = getDb();
    try {
      return await db.transaction(async (tx) => {
        const existing = await academicYearRepository.findByIdForInstitutionForUpdate(
          tx,
          id,
          institutionId,
        );
        if (!existing) throw new AcademicYearNotFoundError();

        const startDate = data.start_date ?? existing.startDate;
        const endDate = data.end_date ?? existing.endDate;
        if (startDate >= endDate) {
          throw new BadRequestError(
            "Academic year end date must be after its start date",
            "ACADEMIC_YEAR_DATE_RANGE",
          );
        }
        if (data.status === "archived" && existing.lifecycleStatus === "current") {
          throw new ConflictError(
            "The current academic year cannot be archived before rollover",
            "ACADEMIC_YEAR_CURRENT_CANNOT_ARCHIVE",
          );
        }

        const terms = await tx
          .select({
            id: academic_terms.id,
            startDate: academic_terms.start_date,
            endDate: academic_terms.end_date,
          })
          .from(academic_terms)
          .where(and(
            eq(academic_terms.institution_id, institutionId),
            eq(academic_terms.academic_year_id, id),
          ))
          .orderBy(academic_terms.id)
          .for("update");
        if (terms.some((term) => term.startDate < startDate || term.endDate > endDate)) {
          throw new ConflictError(
            "Academic year dates cannot exclude an existing term",
            "ACADEMIC_YEAR_TERM_DATE_CONFLICT",
          );
        }

        const result = await academicYearRepository.update(tx, id, institutionId, data);
        if (!result) throw new AcademicYearNotFoundError();

        const name = data.name ?? null;
        await appendAuditEvent(tx, actor, {
          action: "academic_year.update",
          targetEntity: "academic_year",
          targetEntityId: id,
          targetLabel: name,
          metadata: academicEntityMetadata(name ?? undefined),
        });

        const year = await academicYearRepository.findByIdForInstitution(tx, id, institutionId);
        if (!year) throw new AcademicYearNotFoundError();
        return year;
      });
    } catch (error) {
      mapPgError(error);
    }
  },

  async deleteAcademicYear(
    id: string,
    institutionId: string,
    actor: ActorContext,
  ): Promise<void> {
    const db = getDb();
    try {
      await db.transaction(async (tx) => {
        const existing = await academicYearRepository.findByIdForInstitutionForUpdate(
          tx,
          id,
          institutionId,
        );
        if (!existing) throw new AcademicYearNotFoundError();
        if (existing.lifecycleStatus === "current") {
          throw new ConflictError(
            "The current academic year cannot be deleted",
            "ACADEMIC_YEAR_CURRENT_CANNOT_DELETE",
          );
        }

        const deleted = await academicYearRepository.delete(tx, id, institutionId);
        if (!deleted) throw new AcademicYearNotFoundError();

        await appendAuditEvent(tx, actor, {
          action: "academic_year.delete",
          targetEntity: "academic_year",
          targetEntityId: id,
          targetLabel: existing.name ?? null,
          metadata: academicEntityMetadata(existing.name ?? undefined),
        });
      });
    } catch (error) {
      mapPgError(error);
    }
  },
};