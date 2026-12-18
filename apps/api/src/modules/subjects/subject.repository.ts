import { eq, and, asc, type ExtractTablesWithRelations } from "drizzle-orm";
import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";
import { subjects } from "@education-template/database";
import type { NewSubject } from "@education-template/database";
import * as schema from "@education-template/database/schema";

type DatabaseSchema = typeof schema;

export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

export interface SubjectRecord {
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
  id: subjects.id,
  institutionId: subjects.institution_id,
  code: subjects.code,
  name: subjects.name,
  description: subjects.description,
  status: subjects.status,
  createdAt: subjects.created_at,
  updatedAt: subjects.updated_at,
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
}): SubjectRecord {
  return {
    id: row.id,
    institutionId: row.institutionId,
    code: row.code,
    name: row.name,
    description: row.description,
    status: row.status as SubjectRecord["status"],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export const subjectRepository = {
  async listForInstitution(
    db: DbExecutor,
    institutionId: string,
  ): Promise<SubjectRecord[]> {
    const rows = await db
      .select(selectFields)
      .from(subjects)
      .where(eq(subjects.institution_id, institutionId))
      .orderBy(asc(subjects.name));

    return rows.map(mapRow);
  },

  async findByIdForInstitution(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<SubjectRecord | null> {
    const rows = await db
      .select(selectFields)
      .from(subjects)
      .where(
        and(
          eq(subjects.id, id),
          eq(subjects.institution_id, institutionId),
        ),
      )
      .limit(1);

    return rows[0] ? mapRow(rows[0]) : null;
  },

  async create(
    db: DbExecutor,
    data: NewSubject,
  ): Promise<SubjectRecord> {
    const rows = await db
      .insert(subjects)
      .values(data)
      .returning(selectFields);

    const row = rows[0];
    if (!row) {
      throw new Error("Failed to create subject");
    }

    return mapRow(row);
  },

  async update(
    db: DbExecutor,
    id: string,
    institutionId: string,
    data: Partial<Pick<NewSubject, "code" | "name" | "description" | "status">>,
  ): Promise<SubjectRecord | null> {
    const rows = await db
      .update(subjects)
      .set({ ...data, updated_at: new Date() })
      .where(
        and(
          eq(subjects.id, id),
          eq(subjects.institution_id, institutionId),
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
      .delete(subjects)
      .where(
        and(
          eq(subjects.id, id),
          eq(subjects.institution_id, institutionId),
        ),
      )
      .returning({ id: subjects.id });

    return result.length > 0;
  },
};
