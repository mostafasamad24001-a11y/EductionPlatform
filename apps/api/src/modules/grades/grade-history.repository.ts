import { sql, type SQL } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { grade_entry_history } from "@education-template/database/schema";

export interface GradeHistoryRowRecord extends Record<string, unknown> {
  id: string;
  institution_id: string;
  subject_offering_id: string;
  grade_item_id: string;
  offering_enrollment_id: string;
  grade_entry_id: string;
  action: "created" | "updated" | "cleared";
  change_origin: "manual" | "assessment_sync";
  points_before: string | null;
  points_after: string | null;
  source_attempt_id_before: string | null;
  source_attempt_id_after: string | null;
  actor_membership_id: string;
  occurred_at: Date;
}

/** Paginated history rows (limit+1 probe for hasMore semantics). */
export async function listHistoryForItem(
  db: DbExecutor,
  institutionId: string,
  itemId: string,
  offeringEnrollmentId: string | undefined,
  limit: number,
  offset: number,
): Promise<GradeHistoryRowRecord[]> {
  const enrollmentFilter: SQL =
    offeringEnrollmentId !== undefined
      ? sql`AND h.offering_enrollment_id = ${offeringEnrollmentId}`
      : sql``;
  const rows = await db.execute<GradeHistoryRowRecord>(sql`
    SELECT h.* FROM ${grade_entry_history} h
    WHERE h.institution_id = ${institutionId}
      AND h.grade_item_id = ${itemId}
      ${enrollmentFilter}
    ORDER BY h.occurred_at DESC, h.id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
  return rows;
}

/** Append exactly one immutable audit row per material grade-entry change. */
export async function insertHistoryRow(
  db: DbExecutor,
  values: {
    institution_id: string;
    subject_offering_id: string;
    grade_item_id: string;
    offering_enrollment_id: string;
    grade_entry_id: string;
    action: "created" | "updated" | "cleared";
    change_origin: "manual" | "assessment_sync";
    points_before: string | null;
    points_after: string | null;
    source_attempt_id_before: string | null;
    source_attempt_id_after: string | null;
    actor_membership_id: string;
  },
): Promise<GradeHistoryRowRecord> {
  const rows = await db.insert(grade_entry_history).values(values).returning();
  return rows[0] as unknown as GradeHistoryRowRecord;
}
