import { eq, and, asc, type ExtractTablesWithRelations } from "drizzle-orm";
import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";
import { academic_levels } from "@education-template/database";
import type { NewAcademicLevel } from "@education-template/database";
import * as schema from "@education-template/database/schema";

type DatabaseSchema = typeof schema;

export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

/**
 * Academic level record as returned from the database.
 * Maps snake_case DB columns to camelCase for the service layer.
 */
export interface AcademicLevelRecord {
  id: string;
  institutionId: string;
  academicProgramId: string;
  sequence: number;
  name: string;
  description: string | null;
  status: "active" | "archived";
  createdAt: Date;
  updatedAt: Date;
}

const selectFields = {
  id: academic_levels.id,
  institutionId: academic_levels.institution_id,
  academicProgramId: academic_levels.academic_program_id,
  sequence: academic_levels.sequence,
  name: academic_levels.name,
  description: academic_levels.description,
  status: academic_levels.status,
  createdAt: academic_levels.created_at,
  updatedAt: academic_levels.updated_at,
} as const;

function mapRow(row: {
  id: string;
  institutionId: string;
  academicProgramId: string;
  sequence: number;
  name: string;
  description: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}): AcademicLevelRecord {
  return {
    id: row.id,
    institutionId: row.institutionId,
    academicProgramId: row.academicProgramId,
    sequence: row.sequence,
    name: row.name,
    description: row.description,
    status: row.status as "active" | "archived",
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Academic level repository â€” data access layer for academic_levels table.
 *
 * Responsibilities ONLY:
 * - Query/insert/update/delete academic levels
 * - Tenant-scoped via institution_id
 *
 * Does NOT:
 * - Check permissions (use service layer)
 * - Handle HTTP concerns (use routes)
 */
export const academicLevelRepository = {
  /**
   * List all academic levels for an institution, ordered by sequence.
   */
  async listForInstitution(
    db: DbExecutor,
    institutionId: string,
  ): Promise<AcademicLevelRecord[]> {
    const rows = await db
      .select(selectFields)
      .from(academic_levels)
      .where(eq(academic_levels.institution_id, institutionId))
      .orderBy(asc(academic_levels.sequence));

    return rows.map(mapRow);
  },

  /**
   * List academic levels for an institution filtered by academic program.
   */
  async listByProgram(
    db: DbExecutor,
    institutionId: string,
    academicProgramId: string,
  ): Promise<AcademicLevelRecord[]> {
    const rows = await db
      .select(selectFields)
      .from(academic_levels)
      .where(
        and(
          eq(academic_levels.institution_id, institutionId),
          eq(academic_levels.academic_program_id, academicProgramId),
        ),
      )
      .orderBy(asc(academic_levels.sequence));

    return rows.map(mapRow);
  },

  /**
   * Find an academic level by ID, scoped to an institution.
   */
  async findByIdForInstitution(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<AcademicLevelRecord | null> {
    const rows = await db
      .select(selectFields)
      .from(academic_levels)
      .where(
        and(
          eq(academic_levels.id, id),
          eq(academic_levels.institution_id, institutionId),
        ),
      )
      .limit(1);

    return rows[0] ? mapRow(rows[0]) : null;
  },

  /**
   * Create a new academic level.
   */
  async create(
    db: DbExecutor,
    data: NewAcademicLevel,
  ): Promise<AcademicLevelRecord> {
    const rows = await db
      .insert(academic_levels)
      .values(data)
      .returning(selectFields);

    const row = rows[0];
    if (!row) {
      throw new Error("Failed to create academic level");
    }

    return mapRow(row);
  },

  /**
   * Update an academic level, scoped to an institution.
   * Sets updated_at to current time.
   */
  async update(
    db: DbExecutor,
    id: string,
    institutionId: string,
    data: Partial<Omit<NewAcademicLevel, "id" | "institution_id" | "created_at">>,
  ): Promise<AcademicLevelRecord | null> {
    const rows = await db
      .update(academic_levels)
      .set({ ...data, updated_at: new Date() })
      .where(
        and(
          eq(academic_levels.id, id),
          eq(academic_levels.institution_id, institutionId),
        ),
      )
      .returning(selectFields);

    const row = rows[0];
    if (!row) return null;

    return mapRow(row);
  },

  /**
   * Delete an academic level, scoped to an institution.
   * Returns true if a row was deleted.
   */
  async delete(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<boolean> {
    const result = await db
      .delete(academic_levels)
      .where(
        and(
          eq(academic_levels.id, id),
          eq(academic_levels.institution_id, institutionId),
        ),
      )
      .returning({ id: academic_levels.id });

    return result.length > 0;
  },
};
