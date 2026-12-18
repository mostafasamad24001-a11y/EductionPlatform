import { and, eq, sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { assessments, assessment_questions, assessment_attempts, grade_items } from "@education-template/database/schema";

export interface AssessmentSourceRow extends Record<string, unknown> {
  id: string;
  institution_id: string;
  subject_offering_id: string;
  title: string;
  status: "draft" | "published" | "archived";
}

/**
 * Lock the source assessment FOR UPDATE. In the assessment-linked create lock
 * order the SubjectOffering lock is acquired BEFORE this one, so the global
 * sequencing remains Offering → Assessment → TA (never TA → Assessment).
 */
export async function lockAssessmentForUpdate(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string,
): Promise<AssessmentSourceRow | null> {
  const rows = await db.execute<AssessmentSourceRow>(sql`
    SELECT * FROM ${assessments}
    WHERE institution_id = ${institutionId} AND id = ${assessmentId}
    FOR UPDATE
  `);
  return rows[0] ?? null;
}

/** Derived max points = SUM(assessment_questions.points) as a fixed-2 string. */
export async function sumQuestionPoints(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string,
): Promise<string | null> {
  const rows = await db.execute<{ s: string | null }>(sql`
    SELECT SUM(${assessment_questions.points})::numeric(10,2) AS s
    FROM ${assessment_questions}
    WHERE institution_id = ${institutionId} AND assessment_id = ${assessmentId}
  `);
  return rows[0]?.s ?? null;
}

/** ≥1 submitted attempt precondition for assessment-linked linking. */
export async function hasSubmittedAttempts(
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
        eq(assessment_attempts.status, "submitted"),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** Exists already-linked grade item for a source assessment (same offering). */
export async function existsLinkedItemForAssessment(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: grade_items.id })
    .from(grade_items)
    .where(
      and(
        eq(grade_items.institution_id, institutionId),
        eq(grade_items.source_assessment_id, assessmentId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/** Resolve a source assessment title for wire mapping. */
export async function findAssessmentTitle(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string | null,
): Promise<string | null> {
  if (!assessmentId) return null;
  const rows = await db
    .select({ title: assessments.title })
    .from(assessments)
    .where(and(eq(assessments.institution_id, institutionId), eq(assessments.id, assessmentId)))
    .limit(1);
  return rows[0]?.title ?? null;
}

/** Batch resolve assessment titles → Map<assessmentId, title>. */
export async function listAssessmentTitles(
  db: DbExecutor,
  institutionId: string,
  assessmentIds: string[],
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  const ids = [...new Set(assessmentIds)];
  if (ids.length === 0) return map;
  const rows = await db.execute<{ id: string; title: string }>(sql`
    SELECT id, title FROM ${assessments}
    WHERE institution_id = ${institutionId}
      AND id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})
  `);
  for (const row of rows) map.set(row.id, row.title);
  return map;
}
