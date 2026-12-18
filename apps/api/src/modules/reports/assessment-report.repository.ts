import { sql } from "drizzle-orm";
import type {
  AssessmentAttemptStatus,
  ReportSort,
} from "@education-template/shared";
import type { DbExecutor } from "../../lib/db/db-executor.js";

export interface AssessmentReportRow extends Record<string, unknown> {
  row_id: string;
  assessment_id: string;
  assessment_title: string;
  assessment_status: "draft" | "published" | "archived";
  offering_enrollment_id: string;
  student_name: string | null;
  attempt_number: number;
  status: AssessmentAttemptStatus;
  started_at: Date | string;
  expires_at: Date | string | null;
  submitted_at: Date | string | null;
  score: string | number | null;
  max_score: string | number | null;
}

export interface AssessmentReportSummaryRow extends Record<string, unknown> {
  assessment_count: number;
  attempt_count: number;
  in_progress_count: number;
  submitted_count: number;
}

function reportRowsSql(
  institutionId: string,
  subjectOfferingId: string,
  callerMembershipId: string,
  broad: boolean,
  search?: string,
  attemptStatus?: AssessmentAttemptStatus,
) {
  const trimmed = search?.trim();
  const pattern = trimmed
    ? `%${trimmed.replace(/[!%_]/g, "!$&")}%`
    : undefined;
  return sql`
    SELECT
      a.id AS row_id,
      a.assessment_id,
      ass.title AS assessment_title,
      ass.status AS assessment_status,
      a.offering_enrollment_id,
      au.display_name AS student_name,
      a.attempt_number,
      a.status,
      a.started_at,
      a.expires_at,
      a.submitted_at,
      a.score,
      a.max_score
    FROM assessment_attempts a
    JOIN assessments ass
      ON ass.institution_id = a.institution_id
     AND ass.subject_offering_id = a.subject_offering_id
     AND ass.id = a.assessment_id
    JOIN offering_enrollments oe
      ON oe.institution_id = a.institution_id
     AND oe.subject_offering_id = a.subject_offering_id
     AND oe.id = a.offering_enrollment_id
    JOIN institution_memberships im
      ON im.institution_id = oe.institution_id AND im.id = oe.institution_membership_id
    LEFT JOIN application_users au ON au.id = im.user_id
    WHERE a.institution_id = ${institutionId}
      AND a.subject_offering_id = ${subjectOfferingId}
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
      AND (${attemptStatus ?? null}::text IS NULL OR a.status = ${attemptStatus ?? null})
      AND (
        ${pattern ?? null}::text IS NULL
        OR ass.title ILIKE ${pattern ?? null} ESCAPE '!'
        OR au.display_name ILIKE ${pattern ?? null} ESCAPE '!'
      )
  `;
}

export async function listAssessmentReportRows(
  db: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
  callerMembershipId: string,
  broad: boolean,
  search: string | undefined,
  attemptStatus: AssessmentAttemptStatus | undefined,
  limit: number,
  offset: number,
  sort: ReportSort,
): Promise<AssessmentReportRow[]> {
  const rowsSql = reportRowsSql(
    institutionId,
    subjectOfferingId,
    callerMembershipId,
    broad,
    search,
    attemptStatus,
  );
  const orderBy =
    sort.field === "studentName"
      ? sort.direction === "desc"
        ? sql`student_name DESC NULLS LAST, row_id ASC`
        : sql`student_name ASC NULLS LAST, row_id ASC`
      : sort.direction === "desc"
        ? sql`row_id DESC`
        : sql`row_id ASC`;
  return db.execute<AssessmentReportRow>(sql`
    SELECT * FROM (${rowsSql}) report_rows
    ORDER BY ${orderBy}
    LIMIT ${limit + 1} OFFSET ${offset}
  `);
}

export async function summarizeAssessmentReport(
  db: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
  callerMembershipId: string,
  broad: boolean,
  search?: string,
  attemptStatus?: AssessmentAttemptStatus,
): Promise<AssessmentReportSummaryRow> {
  const rowsSql = reportRowsSql(
    institutionId,
    subjectOfferingId,
    callerMembershipId,
    broad,
    search,
    attemptStatus,
  );
  const rows = await db.execute<AssessmentReportSummaryRow>(sql`
    SELECT
      COUNT(DISTINCT assessment_id)::int AS assessment_count,
      COUNT(*)::int AS attempt_count,
      COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress_count,
      COUNT(*) FILTER (WHERE status = 'submitted')::int AS submitted_count
    FROM (${rowsSql}) report_rows
  `);
  return rows[0] ?? {
    assessment_count: 0,
    attempt_count: 0,
    in_progress_count: 0,
    submitted_count: 0,
  };
}
