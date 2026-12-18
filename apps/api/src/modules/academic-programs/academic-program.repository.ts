import { eq, and, asc, type ExtractTablesWithRelations } from "drizzle-orm";
import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";
import { academic_programs } from "@education-template/database";
import type { NewAcademicProgram } from "@education-template/database";
import * as schema from "@education-template/database/schema";

type DatabaseSchema = typeof schema;

export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

export interface AcademicProgramRecord {
  id: string;
  institutionId: string;
  code: string | null;
  name: string;
  description: string | null;
  status: "active" | "archived";
  createdAt: Date;
  updatedAt: Date;
}

const selectFields = {
  id: academic_programs.id,
  institutionId: academic_programs.institution_id,
  code: academic_programs.code,
  name: academic_programs.name,
  description: academic_programs.description,
  status: academic_programs.status,
  createdAt: academic_programs.created_at,
  updatedAt: academic_programs.updated_at,
} as const;

function mapRow(row: {
  id: string;
  institutionId: string;
  code: string | null;
  name: string;
  description: string | null;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}): AcademicProgramRecord {
  return {
    id: row.id,
    institutionId: row.institutionId,
    code: row.code,
    name: row.name,
    description: row.description,
    status: row.status as AcademicProgramRecord["status"],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export const academicProgramRepository = {
  async listForInstitution(
    db: DbExecutor,
    institutionId: string,
  ): Promise<AcademicProgramRecord[]> {
    const rows = await db
      .select(selectFields)
      .from(academic_programs)
      .where(eq(academic_programs.institution_id, institutionId))
      .orderBy(asc(academic_programs.name));

    return rows.map(mapRow);
  },

  async findByIdForInstitution(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<AcademicProgramRecord | null> {
    const rows = await db
      .select(selectFields)
      .from(academic_programs)
      .where(
        and(
          eq(academic_programs.id, id),
          eq(academic_programs.institution_id, institutionId),
        ),
      )
      .limit(1);

    return rows[0] ? mapRow(rows[0]) : null;
  },

  async create(
    db: DbExecutor,
    data: NewAcademicProgram,
  ): Promise<AcademicProgramRecord> {
    const rows = await db
      .insert(academic_programs)
      .values(data)
      .returning(selectFields);

    const row = rows[0];
    if (!row) {
      throw new Error("Failed to create academic program");
    }

    return mapRow(row);
  },

  async update(
    db: DbExecutor,
    id: string,
    institutionId: string,
    data: Partial<Pick<NewAcademicProgram, "code" | "name" | "description" | "status">>,
  ): Promise<AcademicProgramRecord | null> {
    const rows = await db
      .update(academic_programs)
      .set({ ...data, updated_at: new Date() })
      .where(
        and(
          eq(academic_programs.id, id),
          eq(academic_programs.institution_id, institutionId),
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
      .delete(academic_programs)
      .where(
        and(
          eq(academic_programs.id, id),
          eq(academic_programs.institution_id, institutionId),
        ),
      )
      .returning({ id: academic_programs.id });

    return result.length > 0;
  },
};
