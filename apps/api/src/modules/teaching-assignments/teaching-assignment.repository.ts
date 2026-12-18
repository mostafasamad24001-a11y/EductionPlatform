import { eq, and, asc, type ExtractTablesWithRelations } from "drizzle-orm";
import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";
import { teaching_assignments } from "@education-template/database";
import * as schema from "@education-template/database/schema";
import { getDb } from "../../lib/db/database.js";

type DatabaseSchema = typeof schema;

export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

export interface TeachingAssignmentRecord {
  id: string;
  institutionId: string;
  institutionMembershipId: string;
  subjectOfferingId: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ListTeachingAssignmentFilters {
  institutionMembershipId?: string;
  subjectOfferingId?: string;
}

function mapRow(row: {
  id: string;
  institutionId: string;
  institutionMembershipId: string;
  subjectOfferingId: string;
  createdAt: Date;
  updatedAt: Date;
}): TeachingAssignmentRecord {
  return {
    id: row.id,
    institutionId: row.institutionId,
    institutionMembershipId: row.institutionMembershipId,
    subjectOfferingId: row.subjectOfferingId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export const teachingAssignmentRepository = {
  async listForInstitution(
    institutionId: string,
    filters?: ListTeachingAssignmentFilters,
  ): Promise<TeachingAssignmentRecord[]> {
    const db = getDb();
    const conditions = [eq(teaching_assignments.institution_id, institutionId)];

    if (filters?.institutionMembershipId) {
      conditions.push(eq(teaching_assignments.institution_membership_id, filters.institutionMembershipId));
    }
    if (filters?.subjectOfferingId) {
      conditions.push(eq(teaching_assignments.subject_offering_id, filters.subjectOfferingId));
    }

    const rows = await db
      .select({
        id: teaching_assignments.id,
        institutionId: teaching_assignments.institution_id,
        institutionMembershipId: teaching_assignments.institution_membership_id,
        subjectOfferingId: teaching_assignments.subject_offering_id,
        createdAt: teaching_assignments.created_at,
        updatedAt: teaching_assignments.updated_at,
      })
      .from(teaching_assignments)
      .where(and(...conditions))
      .orderBy(asc(teaching_assignments.created_at));

    return rows.map(mapRow);
  },

  async findByIdForInstitution(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<TeachingAssignmentRecord | null> {
    const rows = await db
      .select({
        id: teaching_assignments.id,
        institutionId: teaching_assignments.institution_id,
        institutionMembershipId: teaching_assignments.institution_membership_id,
        subjectOfferingId: teaching_assignments.subject_offering_id,
        createdAt: teaching_assignments.created_at,
        updatedAt: teaching_assignments.updated_at,
      })
      .from(teaching_assignments)
      .where(
        and(
          eq(teaching_assignments.id, id),
          eq(teaching_assignments.institution_id, institutionId),
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row) return null;
    return mapRow(row);
  },

  async create(
    db: DbExecutor,
    data: {
      institution_id: string;
      institution_membership_id: string;
      subject_offering_id: string;
    },
  ): Promise<TeachingAssignmentRecord> {
    const rows = await db
      .insert(teaching_assignments)
      .values({
        institution_id: data.institution_id,
        institution_membership_id: data.institution_membership_id,
        subject_offering_id: data.subject_offering_id,
      })
      .returning({
        id: teaching_assignments.id,
        institutionId: teaching_assignments.institution_id,
        institutionMembershipId: teaching_assignments.institution_membership_id,
        subjectOfferingId: teaching_assignments.subject_offering_id,
        createdAt: teaching_assignments.created_at,
        updatedAt: teaching_assignments.updated_at,
      });

    const row = rows[0];
    if (!row) throw new Error("Failed to create teaching assignment");
    return mapRow(row);
  },

  async deleteForInstitution(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<boolean> {
    const result = await db
      .delete(teaching_assignments)
      .where(
        and(
          eq(teaching_assignments.id, id),
          eq(teaching_assignments.institution_id, institutionId),
        ),
      )
      .returning({ id: teaching_assignments.id });

    return result.length > 0;
  },
};
