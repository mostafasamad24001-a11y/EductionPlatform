import { eq, and, ne, asc, type ExtractTablesWithRelations } from "drizzle-orm";
import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";
import { academic_enrollments, academic_cohorts } from "@education-template/database";
import * as schema from "@education-template/database/schema";

type DatabaseSchema = typeof schema;

export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

export interface AcademicEnrollmentRecord {
  id: string;
  institutionId: string;
  institutionMembershipId: string;
  academicCohortId: string;
  status: "active" | "completed" | "withdrawn";
  createdAt: Date;
  updatedAt: Date;
}

export interface ListAcademicEnrollmentFilters {
  institutionMembershipId?: string;
  academicCohortId?: string;
  status?: string;
}

const selectFields = {
  id: academic_enrollments.id,
  institutionId: academic_enrollments.institution_id,
  institutionMembershipId: academic_enrollments.institution_membership_id,
  academicCohortId: academic_enrollments.academic_cohort_id,
  status: academic_enrollments.status,
  createdAt: academic_enrollments.created_at,
  updatedAt: academic_enrollments.updated_at,
} as const;

function mapRow(row: {
  id: string;
  institutionId: string;
  institutionMembershipId: string;
  academicCohortId: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}): AcademicEnrollmentRecord {
  return {
    id: row.id,
    institutionId: row.institutionId,
    institutionMembershipId: row.institutionMembershipId,
    academicCohortId: row.academicCohortId,
    status: row.status as AcademicEnrollmentRecord["status"],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export const academicEnrollmentRepository = {
  async listForInstitution(
    db: DbExecutor,
    institutionId: string,
    filters?: ListAcademicEnrollmentFilters,
  ): Promise<AcademicEnrollmentRecord[]> {
    const conditions = [eq(academic_enrollments.institution_id, institutionId)];

    if (filters?.institutionMembershipId) {
      conditions.push(eq(academic_enrollments.institution_membership_id, filters.institutionMembershipId));
    }
    if (filters?.academicCohortId) {
      conditions.push(eq(academic_enrollments.academic_cohort_id, filters.academicCohortId));
    }
    if (filters?.status) {
      conditions.push(eq(academic_enrollments.status, filters.status as "active" | "completed" | "withdrawn"));
    }

    const rows = await db
      .select(selectFields)
      .from(academic_enrollments)
      .where(and(...conditions))
      .orderBy(asc(academic_enrollments.created_at));

    return rows.map(mapRow);
  },

  async findByIdForInstitution(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<AcademicEnrollmentRecord | null> {
    const rows = await db
      .select(selectFields)
      .from(academic_enrollments)
      .where(
        and(
          eq(academic_enrollments.id, id),
          eq(academic_enrollments.institution_id, institutionId),
        ),
      )
      .limit(1);

    return rows[0] ? mapRow(rows[0]) : null;
  },

  async findActiveForMembershipAndAcademicYear(
    db: DbExecutor,
    institutionId: string,
    institutionMembershipId: string,
    academicYearId: string,
    excludeId?: string,
  ): Promise<AcademicEnrollmentRecord | null> {
    const conditions = [
      eq(academic_enrollments.institution_id, institutionId),
      eq(academic_enrollments.institution_membership_id, institutionMembershipId),
      eq(academic_enrollments.status, "active"),
      eq(academic_cohorts.academic_year_id, academicYearId),
    ];

    if (excludeId) {
      conditions.push(ne(academic_enrollments.id, excludeId));
    }

    const rows = await db
      .select(selectFields)
      .from(academic_enrollments)
      .innerJoin(
        academic_cohorts,
        and(
          eq(academic_enrollments.institution_id, academic_cohorts.institution_id),
          eq(academic_enrollments.academic_cohort_id, academic_cohorts.id),
        ),
      )
      .where(and(...conditions))
      .limit(1);

    return rows[0] ? mapRow(rows[0]) : null;
  },

  async create(
    db: DbExecutor,
    data: {
      institution_id: string;
      institution_membership_id: string;
      academic_cohort_id: string;
      status?: string;
    },
  ): Promise<AcademicEnrollmentRecord> {
    const rows = await db
      .insert(academic_enrollments)
      .values({
        institution_id: data.institution_id,
        institution_membership_id: data.institution_membership_id,
        academic_cohort_id: data.academic_cohort_id,
        status: (data.status ?? "active") as "active" | "completed" | "withdrawn",
      })
      .returning(selectFields);

    const row = rows[0];
    if (!row) throw new Error("Failed to create academic enrollment");
    return mapRow(row);
  },

  async updateStatus(
    db: DbExecutor,
    id: string,
    institutionId: string,
    status: string,
  ): Promise<AcademicEnrollmentRecord | null> {
    const rows = await db
      .update(academic_enrollments)
      .set({ status: status as "active" | "completed" | "withdrawn", updated_at: new Date() })
      .where(
        and(
          eq(academic_enrollments.id, id),
          eq(academic_enrollments.institution_id, institutionId),
        ),
      )
      .returning(selectFields);

    const row = rows[0];
    if (!row) return null;
    return mapRow(row);
  },

  async deleteForInstitution(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<boolean> {
    const result = await db
      .delete(academic_enrollments)
      .where(
        and(
          eq(academic_enrollments.id, id),
          eq(academic_enrollments.institution_id, institutionId),
        ),
      )
      .returning({ id: academic_enrollments.id });

    return result.length > 0;
  },
};
