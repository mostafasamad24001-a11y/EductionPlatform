import { eq, and, asc, type ExtractTablesWithRelations } from "drizzle-orm";
import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";
import { offering_enrollments } from "@education-template/database";
import * as schema from "@education-template/database/schema";

type DatabaseSchema = typeof schema;

export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

export interface OfferingEnrollmentRecord {
  id: string;
  institutionId: string;
  academicEnrollmentId: string;
  institutionMembershipId: string;
  subjectOfferingId: string;
  status: "active" | "completed" | "withdrawn";
  createdAt: Date;
  updatedAt: Date;
}

export interface ListOfferingEnrollmentFilters {
  institutionMembershipId?: string;
  academicEnrollmentId?: string;
  subjectOfferingId?: string;
  status?: string;
}

const selectFields = {
  id: offering_enrollments.id,
  institutionId: offering_enrollments.institution_id,
  academicEnrollmentId: offering_enrollments.academic_enrollment_id,
  institutionMembershipId: offering_enrollments.institution_membership_id,
  subjectOfferingId: offering_enrollments.subject_offering_id,
  status: offering_enrollments.status,
  createdAt: offering_enrollments.created_at,
  updatedAt: offering_enrollments.updated_at,
} as const;

function mapRow(row: {
  id: string;
  institutionId: string;
  academicEnrollmentId: string;
  institutionMembershipId: string;
  subjectOfferingId: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
}): OfferingEnrollmentRecord {
  return {
    id: row.id,
    institutionId: row.institutionId,
    academicEnrollmentId: row.academicEnrollmentId,
    institutionMembershipId: row.institutionMembershipId,
    subjectOfferingId: row.subjectOfferingId,
    status: row.status as OfferingEnrollmentRecord["status"],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export const offeringEnrollmentRepository = {
  async listForInstitution(
    db: DbExecutor,
    institutionId: string,
    filters?: ListOfferingEnrollmentFilters,
  ): Promise<OfferingEnrollmentRecord[]> {
    const conditions = [eq(offering_enrollments.institution_id, institutionId)];

    if (filters?.institutionMembershipId) {
      conditions.push(eq(offering_enrollments.institution_membership_id, filters.institutionMembershipId));
    }
    if (filters?.academicEnrollmentId) {
      conditions.push(eq(offering_enrollments.academic_enrollment_id, filters.academicEnrollmentId));
    }
    if (filters?.subjectOfferingId) {
      conditions.push(eq(offering_enrollments.subject_offering_id, filters.subjectOfferingId));
    }
    if (filters?.status) {
      conditions.push(eq(offering_enrollments.status, filters.status as "active" | "completed" | "withdrawn"));
    }

    const rows = await db
      .select(selectFields)
      .from(offering_enrollments)
      .where(and(...conditions))
      .orderBy(asc(offering_enrollments.created_at));

    return rows.map(mapRow);
  },

  async findByIdForInstitution(
    db: DbExecutor,
    id: string,
    institutionId: string,
  ): Promise<OfferingEnrollmentRecord | null> {
    const rows = await db
      .select(selectFields)
      .from(offering_enrollments)
      .where(
        and(
          eq(offering_enrollments.id, id),
          eq(offering_enrollments.institution_id, institutionId),
        ),
      )
      .limit(1);

    return rows[0] ? mapRow(rows[0]) : null;
  },

  async create(
    db: DbExecutor,
    data: {
      institution_id: string;
      academic_enrollment_id: string;
      institution_membership_id: string;
      subject_offering_id: string;
      status?: string;
    },
  ): Promise<OfferingEnrollmentRecord> {
    const rows = await db
      .insert(offering_enrollments)
      .values({
        institution_id: data.institution_id,
        academic_enrollment_id: data.academic_enrollment_id,
        institution_membership_id: data.institution_membership_id,
        subject_offering_id: data.subject_offering_id,
        status: (data.status ?? "active") as "active" | "completed" | "withdrawn",
      })
      .returning(selectFields);

    const row = rows[0];
    if (!row) throw new Error("Failed to create offering enrollment");
    return mapRow(row);
  },

  async updateStatus(
    db: DbExecutor,
    id: string,
    institutionId: string,
    status: string,
  ): Promise<OfferingEnrollmentRecord | null> {
    const rows = await db
      .update(offering_enrollments)
      .set({ status: status as "active" | "completed" | "withdrawn", updated_at: new Date() })
      .where(
        and(
          eq(offering_enrollments.id, id),
          eq(offering_enrollments.institution_id, institutionId),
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
      .delete(offering_enrollments)
      .where(
        and(
          eq(offering_enrollments.id, id),
          eq(offering_enrollments.institution_id, institutionId),
        ),
      )
      .returning({ id: offering_enrollments.id });

    return result.length > 0;
  },

  async findByIdForInstitutionLocked(db: DbExecutor, id: string, institutionId: string) {
    const rows = await db
      .select({ id: offering_enrollments.id })
      .from(offering_enrollments)
      .where(and(
        eq(offering_enrollments.id, id),
        eq(offering_enrollments.institution_id, institutionId),
      ))
      .limit(1)
      .for("update");
    return rows[0] ?? null;
  },

  async deleteForInstitutionWithExecutor(db: DbExecutor, id: string, institutionId: string): Promise<boolean> {
    const rows = await db
      .delete(offering_enrollments)
      .where(and(
        eq(offering_enrollments.id, id),
        eq(offering_enrollments.institution_id, institutionId),
      ))
      .returning({ id: offering_enrollments.id });
    return rows.length > 0;
  },
};
