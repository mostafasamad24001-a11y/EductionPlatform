import { sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { assessment_attempts } from "@education-template/database/schema";

export interface SyncAttemptRow extends Record<string, unknown> {
  id: string;
  offering_enrollment_id: string;
  score: string;
  max_score: string;
  submitted_at: Date;
  attempt_number: number;
}

/**
 * Snapshot of the single winning submitted attempt per offering enrollment for
 * an assessment-linked grade item.
 *
 * Winner rule (frozen): highest score → earliest submitted_at → lowest
 * attempt_number. Only `submitted` attempts are candidates.
 */
export async function listWinningSubmittedAttempts(
  db: DbExecutor,
  institutionId: string,
  assessmentId: string,
): Promise<SyncAttemptRow[]> {
  const rows = await db.execute<SyncAttemptRow>(sql`
    SELECT ranked.id, ranked.offering_enrollment_id, ranked.score, ranked.max_score,
           ranked.submitted_at, ranked.attempt_number
    FROM (
      SELECT a.id, a.offering_enrollment_id, a.score, a.max_score, a.submitted_at, a.attempt_number,
             ROW_NUMBER() OVER (
               PARTITION BY a.offering_enrollment_id
               ORDER BY a.score DESC, a.submitted_at ASC, a.attempt_number ASC
             ) AS rn
      FROM ${assessment_attempts} a
      WHERE a.institution_id = ${institutionId}
        AND a.assessment_id = ${assessmentId}
        AND a.status = 'submitted'
    ) ranked
    WHERE ranked.rn = 1
    ORDER BY ranked.offering_enrollment_id ASC
  `);
  return rows;
}
