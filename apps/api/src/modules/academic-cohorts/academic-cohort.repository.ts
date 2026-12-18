import { eq, and, asc, type ExtractTablesWithRelations } from "drizzle-orm";
import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";
import { academic_cohorts } from "@education-template/database";
import type { NewAcademicCohort } from "@education-template/database";
import * as schema from "@education-template/database/schema";

type DatabaseSchema = typeof schema;

export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

export interface AcademicCohortRecord {
  id: string;
  institutionId: string;
  academicYearId: string;
  academicProgramId: string | null;
  academicLevelId: string | null;
  parentCohortId: string | null;
  name: string;
  capacity: number | null;
  status: "active" | "archived";
  createdAt: Date;
  updatedAt: Date;
}

const selectFields = {
  id: academic_cohorts.id,
  institutionId: academic_cohorts.institution_id,
  academicYearId: academic_cohorts.academic_year_id,
  academicProgramId: academic_cohorts.academic_program_id,
  academicLevelId: academic_cohorts.academic_level_id,
  parentCohortId: academic_cohorts.parent_cohort_id,
  name: academic_cohorts.name,
  capacity: academic_cohorts.capacity,
  status: academic_cohorts.status,
  createdAt: academic_cohorts.created_at,
  updatedAt: academic_cohorts.updated_at,
} as const;

function mapRow(row: {
  id: string;
  institutionId: string;
  academicYearId: string;
  academicProgramId: string | null;
  academicLevelId: string | null;
  parentCohortId: string | null;
  name: string;
  capacity: number | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}): AcademicCohortRecord {
  return {
    id: row.id,
    institutionId: row.institutionId,
    academicYearId: row.academicYearId,
    academicProgramId: row.academicProgramId,
    academicLevelId: row.academicLevelId,
    parentCohortId: row.parentCohortId,
    name: row.name,
    capacity: row.capacity,
    status: row.status as AcademicCohortRecord["status"],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export const academicCohortRepository = {
  async listForInstitution(
    db: DbExecutor,
    institutionId: string,
  ): Promise<AcademicCohortRecord[]> {
    const rows = await db
      .select(selectFields)
      .from(academic_cohorts)
      .where(eq(academic_cohorts.institution_id, institutionId))
      .orderBy(asc(academic_cohorts.name));

    return rows.map(mapRow);
  },

  async listByYear(
    db: DbExecutor,
    institutionId: string,
    academicYearId: string,
  ): Promise<AcademicCohortRecord[]> {
    const rows = await db
      .select(selectFields)
      .from(academic_cohorts)
      .where(
        and(
          eq(academic_cohorts.institution_id, institutionId),
          eq(academic_cohorts.academic_year_id, academicYearId),
        ),
      )
      .orderBy(asc(academic_cohorts.name));

    return rows.map(mapRow);
  },

  async findByIdForInstitution(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<AcademicCohortRecord | null> {
    const rows = await db
      .select(selectFields)
      .from(academic_cohorts)
      .where(
        and(
          eq(academic_cohorts.id, id),
          eq(academic_cohorts.institution_id, institutionId),
        ),
      )
      .limit(1);

    return rows[0] ? mapRow(rows[0]) : null;
  },

  async create(
    db: DbExecutor,
    data: NewAcademicCohort,
  ): Promise<AcademicCohortRecord> {
    const rows = await db
      .insert(academic_cohorts)
      .values(data)
      .returning(selectFields);

    const row = rows[0];
    if (!row) {
      throw new Error("Failed to create academic cohort");
    }

    return mapRow(row);
  },

  async update(
    db: DbExecutor,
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
  ): Promise<AcademicCohortRecord | null> {
    const rows = await db
      .update(academic_cohorts)
      .set({ ...data, updated_at: new Date() })
      .where(
        and(
          eq(academic_cohorts.id, id),
          eq(academic_cohorts.institution_id, institutionId),
        ),
      )
      .returning(selectFields);

    const row = rows[0];
    if (!row) return null;

    return mapRow(row);
  },

  async delete(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<boolean> {
    const result = await db
      .delete(academic_cohorts)
      .where(
        and(
          eq(academic_cohorts.id, id),
          eq(academic_cohorts.institution_id, institutionId),
        ),
      )
      .returning({ id: academic_cohorts.id });

    return result.length > 0;
  },

  /**
   * Walk the parent cohort chain iteratively, collecting ancestor IDs.
   *
   * Returns structured result with ancestorIds and cycleDetected flag.
   * Does NOT throw domain errors â€” service owns domain semantics.
   */
  async findAncestorsForInstitution(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<{ ancestorIds: string[]; cycleDetected: boolean }> {
    const ancestorIds: string[] = [];
    const visited = new Set<string>();
    let currentId: string | null = id;
    let cycleDetected = false;

    while (currentId !== null) {
      if (visited.has(currentId)) {
        cycleDetected = true;
        break;
      }

      visited.add(currentId);

      const rows: { parentCohortId: string | null }[] = await db
        .select({
          parentCohortId: academic_cohorts.parent_cohort_id,
        })
        .from(academic_cohorts)
        .where(
          and(
            eq(academic_cohorts.id, currentId),
            eq(academic_cohorts.institution_id, institutionId),
          ),
        )
        .limit(1);

      const row = rows[0];
      if (!row || row.parentCohortId === null) {
        break;
      }

      ancestorIds.push(row.parentCohortId);
      currentId = row.parentCohortId;
    }

    return { ancestorIds, cycleDetected };
  },
};
