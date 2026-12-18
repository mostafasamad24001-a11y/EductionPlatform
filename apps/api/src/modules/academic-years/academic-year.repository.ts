import { eq, and, desc, type ExtractTablesWithRelations } from "drizzle-orm";
import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";
import { academic_years, type NewAcademicYear } from "@education-template/database";
import * as schema from "@education-template/database/schema";

type DatabaseSchema = typeof schema;

export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

export interface AcademicYearRecord {
  id: string;
  institutionId: string;
  name: string;
  startDate: string;
  endDate: string;
  status: "active" | "archived";
  lifecycleStatus: "upcoming" | "current" | "closed";
  createdAt: Date;
  updatedAt: Date;
}

const selectFields = {
  id: academic_years.id,
  institutionId: academic_years.institution_id,
  name: academic_years.name,
  startDate: academic_years.start_date,
  endDate: academic_years.end_date,
  status: academic_years.status,
  lifecycleStatus: academic_years.lifecycle_status,
  createdAt: academic_years.created_at,
  updatedAt: academic_years.updated_at,
} as const;

function mapRow(row: {
  id: string;
  institutionId: string;
  name: string;
  startDate: string;
  endDate: string;
  status: string;
  lifecycleStatus: string;
  createdAt: Date;
  updatedAt: Date;
}): AcademicYearRecord {
  return {
    id: row.id,
    institutionId: row.institutionId,
    name: row.name,
    startDate: row.startDate,
    endDate: row.endDate,
    status: row.status as AcademicYearRecord["status"],
    lifecycleStatus: row.lifecycleStatus as AcademicYearRecord["lifecycleStatus"],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export const academicYearRepository = {
  async listForInstitution(
    db: DbExecutor,
    institutionId: string,
  ): Promise<AcademicYearRecord[]> {
    const rows = await db
      .select(selectFields)
      .from(academic_years)
      .where(eq(academic_years.institution_id, institutionId))
      .orderBy(desc(academic_years.start_date));

    return rows.map(mapRow);
  },

  async findByIdForInstitution(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<AcademicYearRecord | null> {
    const rows = await db
      .select(selectFields)
      .from(academic_years)
      .where(
        and(
          eq(academic_years.id, id),
          eq(academic_years.institution_id, institutionId),
        ),
      )
      .limit(1);

    return rows[0] ? mapRow(rows[0]) : null;
  },

  async findByIdForInstitutionForUpdate(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<AcademicYearRecord | null> {
    const rows = await db
      .select(selectFields)
      .from(academic_years)
      .where(and(
        eq(academic_years.id, id),
        eq(academic_years.institution_id, institutionId),
      ))
      .for("update")
      .limit(1);
    return rows[0] ? mapRow(rows[0]) : null;
  },

  async create(
    db: DbExecutor,
    data: NewAcademicYear,
  ): Promise<AcademicYearRecord> {
    const rows = await db
      .insert(academic_years)
      .values(data)
      .returning(selectFields);

    const row = rows[0];
    if (!row) {
      throw new Error("Failed to create academic year");
    }

    return mapRow(row);
  },

  async update(
    db: DbExecutor,
    id: string,
    institutionId: string,
    data: Partial<Pick<NewAcademicYear, "name" | "start_date" | "end_date" | "status">>,
  ): Promise<string | null> {
    const result = await db
      .update(academic_years)
      .set({ ...data, updated_at: new Date() })
      .where(
        and(
          eq(academic_years.id, id),
          eq(academic_years.institution_id, institutionId),
        ),
      )
      .returning({ id: academic_years.id });

    const row = result[0];
    return row ? row.id : null;
  },

  async delete(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<boolean> {
    const result = await db
      .delete(academic_years)
      .where(
        and(
          eq(academic_years.id, id),
          eq(academic_years.institution_id, institutionId),
        ),
      )
      .returning({ id: academic_years.id });

    return result.length > 0;
  },
};
