import { sql } from "drizzle-orm";
import type { ListAssignmentsQuery, ListMyAssignmentsQuery } from "@education-template/shared";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import type { AssignmentAccessPolicy } from "./assignment-policy.js";

export interface AssignmentListRow extends Record<string, unknown> {
  id: string; subjectOfferingId: string; subjectId: string; subjectName: string; subjectCode: string | null;
  cohortId: string; cohortName: string; termId: string; termName: string; yearId: string; yearName: string;
  title: string; status: "draft" | "published" | "archived"; opensAt: Date | null; dueAt: Date | null;
  closesAt: Date | null; createdAt: Date; updatedAt: Date; timezone: string;
  submissionId: string | null; submittedAt: Date | null; submissionUpdatedAt: Date | null; textContent?: string | null;
  currentEligible?: boolean;
}
const date = (value: Date | string | null): Date | null => value === null ? null : value instanceof Date ? value : new Date(value);
function normalize(rows: AssignmentListRow[]): AssignmentListRow[] { return rows.map((row) => ({ ...row,
  opensAt: date(row.opensAt), dueAt: date(row.dueAt), closesAt: date(row.closesAt),
  createdAt: date(row.createdAt)!, updatedAt: date(row.updatedAt)!, submittedAt: date(row.submittedAt),
  submissionUpdatedAt: date(row.submissionUpdatedAt) })); }

const selection = sql`a.id, so.id AS "subjectOfferingId", sub.id AS "subjectId", sub.name AS "subjectName",
  sub.code AS "subjectCode", c.id AS "cohortId", c.name AS "cohortName", t.id AS "termId",
  t.name AS "termName", y.id AS "yearId", y.name AS "yearName", a.title, a.status,
  a.opens_at AS "opensAt", a.due_at AS "dueAt", a.closes_at AS "closesAt",
  a.created_at AS "createdAt", a.updated_at AS "updatedAt", i.timezone`;
const joins = sql`JOIN subject_offerings so ON so.institution_id=a.institution_id AND so.id=a.subject_offering_id
  JOIN subjects sub ON sub.institution_id=so.institution_id AND sub.id=so.subject_id
  JOIN academic_terms t ON t.institution_id=so.institution_id AND t.id=so.academic_term_id
  JOIN academic_years y ON y.institution_id=t.institution_id AND y.id=t.academic_year_id
  JOIN academic_cohorts c ON c.institution_id=so.institution_id AND c.id=so.academic_cohort_id
  JOIN institutions i ON i.id=a.institution_id`;

export const assignmentListRepository = {
  async managerList(db: DbExecutor, institutionId: string, policy: AssignmentAccessPolicy, query: ListAssignmentsQuery) {
    const q = query.q ? `%${query.q}%` : null;
    const rows = await db.execute<AssignmentListRow>(sql`SELECT ${selection} FROM assignments a ${joins}
      WHERE a.institution_id=${institutionId}
        AND (${policy.broad} OR EXISTS (SELECT 1 FROM teaching_assignments ta WHERE ta.institution_id=a.institution_id
          AND ta.subject_offering_id=a.subject_offering_id AND ta.institution_membership_id=${policy.callerMembershipId}))
        AND (${query.subjectOfferingId ?? null}::uuid IS NULL OR a.subject_offering_id=${query.subjectOfferingId ?? null})
        AND (${query.status ?? null}::text IS NULL OR a.status=${query.status ?? null})
        AND (${q}::text IS NULL OR a.title ILIKE ${q})
      ORDER BY a.created_at DESC, a.id DESC LIMIT ${query.limit + 1} OFFSET ${query.offset}`);
    return normalize(rows);
  },
  async studentList(db: DbExecutor, institutionId: string, membershipId: string, query: ListMyAssignmentsQuery) {
    const rows = await db.execute<AssignmentListRow>(sql`WITH visible AS (
      SELECT DISTINCT a.id, oe.id AS oe_id,
        (oe.status='active' AND ae.status='active' AND im.status='active' AND so.status='active'
          AND sub.status='active' AND t.status='active' AND y.status='active' AND c.status='active') AS current_eligible
      FROM assignments a
      JOIN offering_enrollments oe ON oe.institution_id=a.institution_id AND oe.subject_offering_id=a.subject_offering_id
      JOIN academic_enrollments ae ON ae.institution_id=oe.institution_id AND ae.id=oe.academic_enrollment_id
      JOIN institution_memberships im ON im.institution_id=oe.institution_id AND im.id=oe.institution_membership_id
      JOIN subject_offerings so ON so.institution_id=a.institution_id AND so.id=a.subject_offering_id
      JOIN subjects sub ON sub.institution_id=so.institution_id AND sub.id=so.subject_id
      JOIN academic_terms t ON t.institution_id=so.institution_id AND t.id=so.academic_term_id
      JOIN academic_years y ON y.institution_id=t.institution_id AND y.id=t.academic_year_id
      JOIN academic_cohorts c ON c.institution_id=so.institution_id AND c.id=so.academic_cohort_id
      LEFT JOIN assignment_submissions s ON s.institution_id=a.institution_id AND s.assignment_id=a.id
        AND s.offering_enrollment_id=oe.id
      WHERE a.institution_id=${institutionId} AND oe.institution_membership_id=${membershipId}
        AND a.status=${query.status}
        AND (${query.subjectOfferingId ?? null}::uuid IS NULL OR a.subject_offering_id=${query.subjectOfferingId ?? null})
        AND (oe.status IN ('active','completed') OR (oe.status='withdrawn' AND s.id IS NOT NULL))
        AND (ae.status IN ('active','completed') OR s.id IS NOT NULL)
    )
    SELECT ${selection}, s.id AS "submissionId", s.submitted_at AS "submittedAt",
      s.updated_at AS "submissionUpdatedAt", v.current_eligible AS "currentEligible"
    FROM visible v JOIN assignments a ON a.institution_id=${institutionId} AND a.id=v.id ${joins}
    LEFT JOIN assignment_submissions s ON s.institution_id=a.institution_id AND s.assignment_id=a.id
      AND s.offering_enrollment_id=v.oe_id
    ORDER BY a.due_at ASC NULLS LAST, a.created_at DESC, a.id DESC
    LIMIT ${query.limit + 1} OFFSET ${query.offset}`);
    return normalize(rows);
  },
};

