import { sql } from "drizzle-orm";
import type { ReportSort } from "@education-template/shared";
import type { DbExecutor } from "../../lib/db/db-executor.js";

export interface AssignmentReportRow extends Record<string, unknown> {
  row_id: string;
  assignment_id: string;
  assignment_title: string;
  assignment_status: "published" | "archived";
  due_at: Date | string | null;
  offering_enrollment_id: string;
  student_name: string | null;
  submission_id: string | null;
  submitted_at: Date | string | null;
}

export interface AssignmentReportSummaryRow extends Record<string, unknown> {
  assignment_count: number;
  assignment_student_rows: number;
  submission_records: number;
}

function reportRowsSql(
  institutionId: string,
  subjectOfferingId: string,
  callerMembershipId: string,
  broad: boolean,
  search?: string,
) {
  const trimmed = search?.trim();
  const pattern = trimmed
    ? `%${trimmed.replace(/[!%_]/g, "!$&")}%`
    : undefined;
  return sql`
    WITH current_ids AS (
      SELECT oe.id
      FROM offering_enrollments oe
      JOIN academic_enrollments ae
        ON ae.institution_id = oe.institution_id AND ae.id = oe.academic_enrollment_id
      JOIN institution_memberships im
        ON im.institution_id = oe.institution_id AND im.id = oe.institution_membership_id
      WHERE oe.institution_id = ${institutionId}
        AND oe.subject_offering_id = ${subjectOfferingId}
        AND oe.status = 'active'
        AND ae.status = 'active'
        AND im.status = 'active'
    ),
    report_assignments AS (
      SELECT a.id, a.title, a.status, a.due_at
      FROM assignments a
      WHERE a.institution_id = ${institutionId}
        AND a.subject_offering_id = ${subjectOfferingId}
        AND a.status IN ('published', 'archived')
        AND (
          ${broad}
          OR EXISTS (
            SELECT 1
            FROM teaching_assignments ta
            WHERE ta.institution_id = a.institution_id
              AND ta.subject_offering_id = a.subject_offering_id
              AND ta.institution_membership_id = ${callerMembershipId}
          )
        )
    ),
    candidates AS (
      SELECT a.id AS assignment_id, current_ids.id AS offering_enrollment_id
      FROM report_assignments a
      CROSS JOIN current_ids
      UNION
      SELECT a.id AS assignment_id, s.offering_enrollment_id
      FROM report_assignments a
      JOIN assignment_submissions s
        ON s.institution_id = ${institutionId}
       AND s.assignment_id = a.id
      WHERE NOT EXISTS (
        SELECT 1 FROM current_ids WHERE current_ids.id = s.offering_enrollment_id
      )
    )
    SELECT
      a.id::text || ':' || oe.id::text AS row_id,
      a.id AS assignment_id,
      a.title AS assignment_title,
      a.status AS assignment_status,
      a.due_at AS due_at,
      oe.id AS offering_enrollment_id,
      au.display_name AS student_name,
      s.id AS submission_id,
      s.submitted_at AS submitted_at
    FROM candidates c
    JOIN report_assignments a ON a.id = c.assignment_id
    JOIN offering_enrollments oe
      ON oe.institution_id = ${institutionId}
     AND oe.subject_offering_id = ${subjectOfferingId}
     AND oe.id = c.offering_enrollment_id
    JOIN institution_memberships im
      ON im.institution_id = oe.institution_id AND im.id = oe.institution_membership_id
    LEFT JOIN application_users au ON au.id = im.user_id
    LEFT JOIN current_ids ON current_ids.id = oe.id
    LEFT JOIN assignment_submissions s
      ON s.institution_id = ${institutionId}
     AND s.assignment_id = a.id
     AND s.offering_enrollment_id = oe.id
    WHERE (
      ${pattern ?? null}::text IS NULL
      OR a.title ILIKE ${pattern ?? null} ESCAPE '!'
      OR au.display_name ILIKE ${pattern ?? null} ESCAPE '!'
    )
  `;
}

export async function listAssignmentReportRows(
  db: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
  callerMembershipId: string,
  broad: boolean,
  search: string | undefined,
  limit: number,
  offset: number,
  sort: ReportSort,
): Promise<AssignmentReportRow[]> {
  const rowsSql = reportRowsSql(
    institutionId,
    subjectOfferingId,
    callerMembershipId,
    broad,
    search,
  );
  const orderBy =
    sort.field === "studentName"
      ? sort.direction === "desc"
        ? sql`student_name DESC NULLS LAST, assignment_id ASC, offering_enrollment_id ASC`
        : sql`student_name ASC NULLS LAST, assignment_id ASC, offering_enrollment_id ASC`
      : sort.direction === "desc"
        ? sql`row_id DESC`
        : sql`row_id ASC`;
  return db.execute<AssignmentReportRow>(sql`
    SELECT * FROM (${rowsSql}) report_rows
    ORDER BY ${orderBy}
    LIMIT ${limit + 1} OFFSET ${offset}
  `);
}

export async function summarizeAssignmentReport(
  db: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
  callerMembershipId: string,
  broad: boolean,
  search?: string,
): Promise<AssignmentReportSummaryRow> {
  const rowsSql = reportRowsSql(
    institutionId,
    subjectOfferingId,
    callerMembershipId,
    broad,
    search,
  );
  const rows = await db.execute<AssignmentReportSummaryRow>(sql`
    SELECT
      COUNT(DISTINCT assignment_id)::int AS assignment_count,
      COUNT(*)::int AS assignment_student_rows,
      COUNT(submission_id)::int AS submission_records
    FROM (${rowsSql}) report_rows
  `);
  return rows[0] ?? {
    assignment_count: 0,
    assignment_student_rows: 0,
    submission_records: 0,
  };
}
