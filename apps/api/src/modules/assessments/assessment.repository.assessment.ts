import { and, eq, sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { assessments, teaching_assignments } from "@education-template/database/schema";
import type { AssessmentAccessPolicy } from "./assessment-policy.js";
import { AssessmentNotFoundError } from "./assessment-errors.js";
import type { AssessmentRow } from "./assessment.repository.types.js";

export async function lockAssessmentForShare(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string,
): Promise<AssessmentRow | null> {
  const rows = await db.execute<AssessmentRow>(sql`
    SELECT a.* FROM ${assessments} a
    WHERE a.institution_id = ${institutionId} AND a.id = ${assessmentId}
    FOR SHARE OF a
  `);
  return rows[0] ?? null;
}

export async function lockAssessmentForUpdate(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string,
): Promise<AssessmentRow | null> {
  const rows = await db.execute<AssessmentRow>(sql`
    SELECT a.* FROM ${assessments} a
    WHERE a.institution_id = ${institutionId} AND a.id = ${assessmentId}
    FOR UPDATE OF a
  `);
  return rows[0] ?? null;
}

export async function getAssessmentRow(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string,
  policy: AssessmentAccessPolicy | null,
): Promise<AssessmentRow | null> {
  const policyClause = policy && !policy.broad
    ? sql`AND EXISTS (
        SELECT 1 FROM ${teaching_assignments} ta
        WHERE ta.institution_id = a.institution_id
          AND ta.subject_offering_id = a.subject_offering_id
          AND ta.institution_membership_id = ${policy.callerMembershipId}
      )`
    : sql``;
  const rows = await db.execute<AssessmentRow>(sql`
    SELECT a.* FROM ${assessments} a
    WHERE a.institution_id = ${institutionId} AND a.id = ${assessmentId}
    ${policyClause}
  `);
  return rows[0] ?? null;
}

export async function findAssessmentById(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string,
): Promise<typeof assessments.$inferSelect | null> {
  const rows = await db
    .select()
    .from(assessments)
    .where(and(eq(assessments.institution_id, institutionId), eq(assessments.id, assessmentId)))
    .limit(1);
  return rows[0] ?? null;
}

export async function assertAssessmentVisible(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string,
  policy: AssessmentAccessPolicy | null,
): Promise<AssessmentRow> {
  const row = await getAssessmentRow(db, institutionId, assessmentId, policy);
  if (!row) throw new AssessmentNotFoundError();
  return row;
}

