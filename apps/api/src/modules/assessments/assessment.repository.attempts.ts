import { and, eq, sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { assessment_attempts, offering_enrollments } from "@education-template/database/schema";
import type { AttemptRow } from "./assessment.repository.types.js";

export async function findInProgressAttempt(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string,
  offeringEnrollmentId: string,
) {
  const rows = await db
    .select()
    .from(assessment_attempts)
    .where(
      and(
        eq(assessment_attempts.institution_id, institutionId),
        eq(assessment_attempts.assessment_id, assessmentId),
        eq(assessment_attempts.offering_enrollment_id, offeringEnrollmentId),
        eq(assessment_attempts.status, "in_progress"),
      ),
    )
    .limit(1);
  return rows[0] ?? null;
}

export async function lockAttemptForOwner(
  db: DbExecutor,
  institutionId: string,
  attemptId: string,
  callerMembershipId: string,
): Promise<AttemptRow | null> {
  const rows = await db.execute<AttemptRow>(sql`
    SELECT a.* FROM ${assessment_attempts} a
    INNER JOIN ${offering_enrollments} oe
      ON oe.institution_id = a.institution_id
     AND oe.subject_offering_id = a.subject_offering_id
     AND oe.id = a.offering_enrollment_id
    WHERE a.institution_id = ${institutionId}
      AND a.id = ${attemptId}
      AND oe.institution_membership_id = ${callerMembershipId}
    FOR UPDATE OF a
  `);
  return rows[0] ?? null;
}

