import { eq, and, asc, lte, gte, ne, type ExtractTablesWithRelations } from "drizzle-orm";
import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";
import { academic_terms } from "@education-template/database";
import type { NewAcademicTerm } from "@education-template/database";
import * as schema from "@education-template/database/schema";

type DatabaseSchema = typeof schema;

export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

/**
 * Academic term record returned from repository queries.
 */
export interface AcademicTermRecord {
  id: string;
  institutionId: string;
  academicYearId: string;
  sequence: number;
  name: string;
  startDate: string;
  endDate: string;
  status: "active" | "archived";
  createdAt: Date;
  updatedAt: Date;
}

const selectFields = {
  id: academic_terms.id,
  institutionId: academic_terms.institution_id,
  academicYearId: academic_terms.academic_year_id,
  sequence: academic_terms.sequence,
  name: academic_terms.name,
  startDate: academic_terms.start_date,
  endDate: academic_terms.end_date,
  status: academic_terms.status,
  createdAt: academic_terms.created_at,
  updatedAt: academic_terms.updated_at,
} as const;

function mapRow(row: {
  id: string;
  institutionId: string;
  academicYearId: string;
  sequence: number;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}): AcademicTermRecord {
  return {
    id: row.id,
    institutionId: row.institutionId,
    academicYearId: row.academicYearId,
    sequence: row.sequence,
    name: row.name,
    startDate: row.startDate,
    endDate: row.endDate,
    status: row.status as AcademicTermRecord["status"],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Academic term repository â€” data access layer for academic_terms.
 *
 * Responsibilities ONLY:
 * - Query/insert/update/delete academic terms
 * - Enforce tenant scoping via institution_id
 *
 * Does NOT:
 * - Check permissions (use service layer)
 * - Handle HTTP concerns (use routes)
 */
export const academicTermRepository = {
  /**
   * List all academic terms for an institution, ordered by sequence.
   */
  async listForInstitution(
    db: DbExecutor,
    institutionId: string,
  ): Promise<AcademicTermRecord[]> {
    const rows = await db
      .select(selectFields)
      .from(academic_terms)
      .where(eq(academic_terms.institution_id, institutionId))
      .orderBy(asc(academic_terms.sequence));

    return rows.map(mapRow);
  },

  /**
   * List academic terms for a specific academic year within an institution.
   */
  async listByYear(
    db: DbExecutor,
    institutionId: string,
    academicYearId: string,
  ): Promise<AcademicTermRecord[]> {
    const rows = await db
      .select(selectFields)
      .from(academic_terms)
      .where(
        and(
          eq(academic_terms.institution_id, institutionId),
          eq(academic_terms.academic_year_id, academicYearId),
        ),
      )
      .orderBy(asc(academic_terms.sequence));

    return rows.map(mapRow);
  },

  /**
   * Find an academic term by ID, scoped to an institution.
   */
  async findByIdForInstitution(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<AcademicTermRecord | null> {
    const rows = await db
      .select(selectFields)
      .from(academic_terms)
      .where(
        and(
          eq(academic_terms.id, id),
          eq(academic_terms.institution_id, institutionId),
        ),
      )
      .limit(1);

    return rows[0] ? mapRow(rows[0]) : null;
  },

  async findByIdForInstitutionForUpdate(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<AcademicTermRecord | null> {
    const rows = await db
      .select(selectFields)
      .from(academic_terms)
      .where(and(
        eq(academic_terms.id, id),
        eq(academic_terms.institution_id, institutionId),
      ))
      .for("update")
      .limit(1);
    return rows[0] ? mapRow(rows[0]) : null;
  },

  /**
   * Create a new academic term.
   */
  async create(
    db: DbExecutor,
    data: NewAcademicTerm,
  ): Promise<AcademicTermRecord> {
    const rows = await db
      .insert(academic_terms)
      .values(data)
      .returning(selectFields);

    const row = rows[0];
    if (!row) {
      throw new Error("Failed to create academic term");
    }

    return mapRow(row);
  },

  /**
   * Update an academic term scoped to an institution.
   * Sets updated_at automatically.
   */
  async update(
    db: DbExecutor,
    id: string,
    institutionId: string,
    data: Partial<Omit<NewAcademicTerm, "id" | "institution_id" | "created_at">>,
  ): Promise<AcademicTermRecord | null> {
    const rows = await db
      .update(academic_terms)
      .set({ ...data, updated_at: new Date() })
      .where(
        and(
          eq(academic_terms.id, id),
          eq(academic_terms.institution_id, institutionId),
        ),
      )
      .returning(selectFields);

    const row = rows[0];
    if (!row) return null;

    return mapRow(row);
  },

  /**
   * Delete an academic term scoped to an institution.
   * Returns true if a row was deleted.
   */
  async delete(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<boolean> {
    const result = await db
      .delete(academic_terms)
      .where(
        and(
          eq(academic_terms.id, id),
          eq(academic_terms.institution_id, institutionId),
        ),
      )
      .returning({ id: academic_terms.id });

    return result.length > 0;
  },

  /**
   * Find overlapping active terms within the same academic year.
   *
   * Overlap exists when: candidate.startDate <= existing.endDate
   *                  AND candidate.endDate >= existing.startDate
   *
   * When activeOnly is true, only active existing terms are compared.
   * When excludeId is provided, that term is excluded from the check.
   */
  async findOverlappingTermsForYear(
    db: DbExecutor,
    institutionId: string,
    academicYearId: string,
    startDate: string,
    endDate: string,
    excludeId?: string,
    activeOnly = true,
  ): Promise<AcademicTermRecord[]> {
    const conditions = [
      eq(academic_terms.institution_id, institutionId),
      eq(academic_terms.academic_year_id, academicYearId),
      lte(academic_terms.start_date, endDate),
      gte(academic_terms.end_date, startDate),
    ];

    if (activeOnly) {
      conditions.push(eq(academic_terms.status, "active"));
    }

    if (excludeId) {
      conditions.push(ne(academic_terms.id, excludeId));
    }

    const rows = await db
      .select(selectFields)
      .from(academic_terms)
      .where(and(...conditions));

    return rows.map(mapRow);
  },
};
