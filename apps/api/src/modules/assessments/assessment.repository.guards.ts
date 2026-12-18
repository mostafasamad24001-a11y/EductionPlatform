import { and, eq, sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { assessments, assessment_attempts } from "@education-template/database/schema";

export async function existsAssessmentsForOffering(
  db: DbExecutor,
  institutionId: string,
  offeringId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: assessments.id })
    .from(assessments)
    .where(
      and(
        eq(assessments.institution_id, institutionId),
        eq(assessments.subject_offering_id, offeringId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function existsAttemptsForOfferingEnrollment(
  db: DbExecutor,
  institutionId: string,
  offeringEnrollmentId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: assessment_attempts.id })
    .from(assessment_attempts)
    .where(
      and(
        eq(assessment_attempts.institution_id, institutionId),
        eq(assessment_attempts.offering_enrollment_id, offeringEnrollmentId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function hasAttempts(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: assessment_attempts.id })
    .from(assessment_attempts)
    .where(
      and(
        eq(assessment_attempts.institution_id, institutionId),
        eq(assessment_attempts.assessment_id, assessmentId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export async function countAttemptsForEnrollment(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string,
  offeringEnrollmentId: string,
): Promise<number> {
  const rows = await db.execute<{ c: number }>(sql`
    SELECT COUNT(*)::int as c FROM ${assessment_attempts}
    WHERE institution_id = ${institutionId}
      AND assessment_id = ${assessmentId}
      AND offering_enrollment_id = ${offeringEnrollmentId}
  `);
  return rows[0]?.c ?? 0;
}

export async function countAttemptsForAssessment(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string,
): Promise<number> {
  const rows = await db.execute<{ c: number }>(sql`
    SELECT COUNT(*)::int as c FROM ${assessment_attempts}
    WHERE institution_id = ${institutionId} AND assessment_id = ${assessmentId}
  `);
  return rows[0]?.c ?? 0;
}

