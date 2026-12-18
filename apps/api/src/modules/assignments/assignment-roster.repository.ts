import { sql } from "drizzle-orm";
import type { DbExecutor } from "../../lib/db/db-executor.js";

export interface RosterRow extends Record<string, unknown> {
  offeringEnrollmentId: string; membershipId: string; displayName: string | null; avatarUrl: string | null;
  eligibility: "current" | "historical"; submissionId: string | null; textContent: string | null;
  submittedAt: Date | null; createdAt: Date | null; updatedAt: Date | null;
}
const date = (value: Date | string | null): Date | null => value === null ? null : value instanceof Date ? value : new Date(value);
export const assignmentRosterRepository = {
  async list(db: DbExecutor, institutionId: string, assignmentId: string, offeringId: string,
    limit: number, offset: number): Promise<RosterRow[]> {
    const rows = await db.execute<RosterRow>(sql`WITH current_ids AS (
      SELECT oe.id FROM offering_enrollments oe
      JOIN academic_enrollments ae ON ae.institution_id=oe.institution_id AND ae.id=oe.academic_enrollment_id
      JOIN institution_memberships im ON im.institution_id=oe.institution_id AND im.id=oe.institution_membership_id
      WHERE oe.institution_id=${institutionId} AND oe.subject_offering_id=${offeringId}
        AND oe.status='active' AND ae.status='active' AND im.status='active'
    ), submitted_ids AS (
      SELECT s.offering_enrollment_id AS id FROM assignment_submissions s
      WHERE s.institution_id=${institutionId} AND s.assignment_id=${assignmentId}
    ), candidates AS (SELECT id FROM current_ids UNION SELECT id FROM submitted_ids)
    SELECT oe.id AS "offeringEnrollmentId", im.id AS "membershipId", u.display_name AS "displayName",
      u.avatar_url AS "avatarUrl", CASE WHEN ci.id IS NULL THEN 'historical' ELSE 'current' END AS eligibility,
      s.id AS "submissionId", s.text_content AS "textContent", s.submitted_at AS "submittedAt",
      s.created_at AS "createdAt", s.updated_at AS "updatedAt"
    FROM candidates candidate JOIN offering_enrollments oe ON oe.institution_id=${institutionId} AND oe.id=candidate.id
    JOIN institution_memberships im ON im.institution_id=oe.institution_id AND im.id=oe.institution_membership_id
    JOIN application_users u ON u.id=im.user_id LEFT JOIN current_ids ci ON ci.id=oe.id
    LEFT JOIN assignment_submissions s ON s.institution_id=${institutionId} AND s.assignment_id=${assignmentId}
      AND s.offering_enrollment_id=oe.id
    ORDER BY u.display_name ASC NULLS LAST, im.id ASC LIMIT ${limit + 1} OFFSET ${offset}`);
    return rows.map((row) => ({ ...row, submittedAt: date(row.submittedAt), createdAt: date(row.createdAt),
      updatedAt: date(row.updatedAt) }));
  },
};

