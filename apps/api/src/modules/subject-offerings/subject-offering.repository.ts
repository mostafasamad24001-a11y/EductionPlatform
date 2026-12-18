import { eq, and, desc, type ExtractTablesWithRelations } from "drizzle-orm";
import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";
import { subject_offerings } from "@education-template/database";
import type { NewSubjectOffering } from "@education-template/database";
import * as schema from "@education-template/database/schema";

type DatabaseSchema = typeof schema;

export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

/**
 * Subject offering record as returned by repository queries.
 */
export interface SubjectOfferingRecord {
  id: string;
  institutionId: string;
  subjectId: string;
  academicTermId: string;
  academicCohortId: string;
  status: "active" | "archived";
  createdAt: Date;
  updatedAt: Date;
}

const selectFields = {
  id: subject_offerings.id,
  institutionId: subject_offerings.institution_id,
  subjectId: subject_offerings.subject_id,
  academicTermId: subject_offerings.academic_term_id,
  academicCohortId: subject_offerings.academic_cohort_id,
  status: subject_offerings.status,
  createdAt: subject_offerings.created_at,
  updatedAt: subject_offerings.updated_at,
} as const;

function mapRow(row: {
  id: string;
  institutionId: string;
  subjectId: string;
  academicTermId: string;
  academicCohortId: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}): SubjectOfferingRecord {
  return {
    id: row.id,
    institutionId: row.institutionId,
    subjectId: row.subjectId,
    academicTermId: row.academicTermId,
    academicCohortId: row.academicCohortId,
    status: row.status as SubjectOfferingRecord["status"],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Subject offering repository â€” data access layer for subject offerings.
 *
 * Responsibilities ONLY:
 * - Query/insert/update/delete subject_offerings
 * - Enforce tenant scoping via institution_id
 *
 * Does NOT:
 * - Check permissions (use service layer)
 * - Handle HTTP concerns (use routes)
 */
export const subjectOfferingRepository = {
  async findByIdForInstitutionLocked(db: DbExecutor, id: string, institutionId: string) {
    const rows = await db
      .select(selectFields)
      .from(subject_offerings)
      .where(and(
        eq(subject_offerings.id, id),
        eq(subject_offerings.institution_id, institutionId),
      ))
      .limit(1)
      .for("update");
    return rows[0] ? mapRow(rows[0]) : null;
  },

  async deleteWithExecutor(db: DbExecutor, id: string, institutionId: string): Promise<boolean> {
    const rows = await db
      .delete(subject_offerings)
      .where(and(
        eq(subject_offerings.id, id),
        eq(subject_offerings.institution_id, institutionId),
      ))
      .returning({ id: subject_offerings.id });
    return rows.length > 0;
  },

  /**
   * List all subject offerings for an institution.
   * Ordered by created_at DESC.
   */
  async listForInstitution(
    db: DbExecutor,
    institutionId: string,
  ): Promise<SubjectOfferingRecord[]> {
    const rows = await db
      .select(selectFields)
      .from(subject_offerings)
      .where(eq(subject_offerings.institution_id, institutionId))
      .orderBy(desc(subject_offerings.created_at));

    return rows.map(mapRow);
  },

  /**
   * List subject offerings for an institution filtered by academic term.
   */
  async listByTerm(
    db: DbExecutor,
    institutionId: string,
    academicTermId: string,
  ): Promise<SubjectOfferingRecord[]> {
    const rows = await db
      .select(selectFields)
      .from(subject_offerings)
      .where(
        and(
          eq(subject_offerings.institution_id, institutionId),
          eq(subject_offerings.academic_term_id, academicTermId),
        ),
      )
      .orderBy(desc(subject_offerings.created_at));

    return rows.map(mapRow);
  },

  /**
   * List subject offerings for an institution filtered by academic cohort.
   */
  async listByCohort(
    db: DbExecutor,
    institutionId: string,
    academicCohortId: string,
  ): Promise<SubjectOfferingRecord[]> {
    const rows = await db
      .select(selectFields)
      .from(subject_offerings)
      .where(
        and(
          eq(subject_offerings.institution_id, institutionId),
          eq(subject_offerings.academic_cohort_id, academicCohortId),
        ),
      )
      .orderBy(desc(subject_offerings.created_at));

    return rows.map(mapRow);
  },

  /**
   * Find a subject offering by ID, scoped to an institution.
   */
  async findByIdForInstitution(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<SubjectOfferingRecord | null> {
    const rows = await db
      .select(selectFields)
      .from(subject_offerings)
      .where(
        and(
          eq(subject_offerings.id, id),
          eq(subject_offerings.institution_id, institutionId),
        ),
      )
      .limit(1);

    return rows[0] ? mapRow(rows[0]) : null;
  },

  /**
   * Create a new subject offering.
   * Returns the created record.
   */
  async create(
    db: DbExecutor,
    data: NewSubjectOffering,
  ): Promise<SubjectOfferingRecord> {
    const rows = await db
      .insert(subject_offerings)
      .values(data)
      .returning(selectFields);

    const row = rows[0];
    if (!row) {
      throw new Error("Failed to create subject offering");
    }

    return mapRow(row);
  },

  /**
   * Update a subject offering.
   * Sets updated_at automatically.
   * Returns the updated record or null if not found.
   */
  async update(
    db: DbExecutor,
    id: string,
    institutionId: string,
    data: Partial<Pick<NewSubjectOffering, "subject_id" | "academic_term_id" | "academic_cohort_id" | "status">>,
  ): Promise<SubjectOfferingRecord | null> {
    const rows = await db
      .update(subject_offerings)
      .set({ ...data, updated_at: new Date() })
      .where(
        and(
          eq(subject_offerings.id, id),
          eq(subject_offerings.institution_id, institutionId),
        ),
      )
      .returning(selectFields);

    const row = rows[0];
    if (!row) return null;

    return mapRow(row);
  },

  /**
   * Delete a subject offering.
   * Returns true if a row was deleted.
   */
  async delete(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<boolean> {
    const result = await db
      .delete(subject_offerings)
      .where(
        and(
          eq(subject_offerings.id, id),
          eq(subject_offerings.institution_id, institutionId),
        ),
      )
      .returning({ id: subject_offerings.id });

    return result.length > 0;
  },
};
