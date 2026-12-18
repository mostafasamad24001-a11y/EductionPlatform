import { sql } from "drizzle-orm";
import type { ReportSort } from "@education-template/shared";
import type { DbExecutor } from "../../lib/db/db-executor.js";

export interface AttendanceReportRow extends Record<string, unknown> {
  row_id: string;
  student_name: string;
  present_count: number;
  absent_count: number;
  late_count: number;
  excused_count: number;
  total_recorded: number;
}

export interface OfferingMetaRow extends Record<string, unknown> {
  subject_name: string;
  term_name: string;
  scheduled_session_count: number;
}

export interface OwnAttendanceReportRow extends Record<string, unknown> {
  session_date: string;
  start_time: string;
  session_status: "scheduled" | "cancelled";
  status: "present" | "absent" | "late" | "excused";
  subject_name: string;
  subject_code: string | null;
  session_type_name: string | null;
}

/** Own-only session detail projection; no student identifier or peer data. */
export async function listOwnAttendanceReportRows(
  db: DbExecutor,
  institutionId: string,
  studentMembershipId: string,
  subjectOfferingId: string,
  dateFrom: string,
  dateTo: string,
  limit: number,
  offset: number,
): Promise<OwnAttendanceReportRow[]> {
  return db.execute<OwnAttendanceReportRow>(sql`
    SELECT ss.date::text AS session_date,
           ss.start_time::text AS start_time,
           ss.status AS session_status,
           ar.status,
           s.name AS subject_name,
           s.code AS subject_code,
           st.name AS session_type_name
    FROM attendance_records ar
    JOIN offering_enrollments oe
      ON oe.institution_id = ar.institution_id
     AND oe.id = ar.offering_enrollment_id
     AND oe.institution_membership_id = ${studentMembershipId}
     AND oe.subject_offering_id = ${subjectOfferingId}
     AND oe.status = 'active'
    JOIN scheduled_sessions ss
      ON ss.institution_id = ar.institution_id
     AND ss.id = ar.scheduled_session_id
    JOIN subject_offerings o
      ON o.institution_id = ss.institution_id
     AND o.id = ss.subject_offering_id
    JOIN subjects s
      ON s.institution_id = o.institution_id
     AND s.id = o.subject_id
    LEFT JOIN session_types st
      ON st.institution_id = ss.institution_id
     AND st.id = ss.session_type_id
    WHERE ar.institution_id = ${institutionId}
      AND ar.subject_offering_id = ${subjectOfferingId}
      AND ss.date >= ${dateFrom}::date
      AND ss.date <= ${dateTo}::date
    ORDER BY ss.date DESC, ss.start_time DESC, ar.id DESC
    LIMIT ${limit} OFFSET ${offset}
  `);
}

export async function findAttendanceOfferingMeta(
  db: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
  dateFrom?: string,
  dateTo?: string,
): Promise<OfferingMetaRow | null> {
  const rows = await db.execute<OfferingMetaRow>(sql`
    SELECT s.name AS subject_name,
           t.name AS term_name,
           (SELECT COUNT(*)::int FROM scheduled_sessions ss
            WHERE ss.institution_id = ${institutionId}
              AND ss.subject_offering_id = ${subjectOfferingId}
              AND ss.status = 'scheduled'
              ${dateFrom !== undefined ? sql`AND ss.date >= ${dateFrom}` : sql``}
              ${dateTo !== undefined ? sql`AND ss.date <= ${dateTo}` : sql``}) AS scheduled_session_count
    FROM subject_offerings o
    JOIN subjects s ON s.id = o.subject_id AND s.institution_id = o.institution_id
    JOIN academic_terms t ON t.id = o.academic_term_id AND t.institution_id = o.institution_id
    WHERE o.institution_id = ${institutionId} AND o.id = ${subjectOfferingId}
    LIMIT 1
  `);
  return rows[0] ?? null;
}

export async function listAttendanceReport(
  db: DbExecutor,
  institutionId: string,
  subjectOfferingId: string,
  limit: number,
  offset: number,
  dateFrom?: string,
  dateTo?: string,
  search?: string,
  sort?: ReportSort,
): Promise<AttendanceReportRow[]> {
  const trimmedSearch = search?.trim();
  const hasSearch = trimmedSearch !== undefined && trimmedSearch.length > 0;
  const searchPattern = hasSearch
    ? `%${trimmedSearch.replace(/[!%_]/g, "!$&")}%`
    : undefined;
  const sortField = sort?.field ?? "studentName";
  const sortDirection = sort?.direction ?? "asc";
  const orderBy =
    sortField === "rowId"
      ? sortDirection === "desc"
        ? sql`ee.offering_enrollment_id DESC`
        : sql`ee.offering_enrollment_id ASC`
      : sortDirection === "desc"
        ? sql`ee.display_name DESC NULLS LAST, ee.offering_enrollment_id ASC`
        : sql`ee.display_name ASC NULLS LAST, ee.offering_enrollment_id ASC`;

  return db.execute<AttendanceReportRow>(sql`
    WITH eligible_enrollments AS (
      SELECT oe.id AS offering_enrollment_id,
             au.display_name
      FROM offering_enrollments oe
      JOIN academic_enrollments ae
        ON ae.institution_id = oe.institution_id AND ae.id = oe.academic_enrollment_id
      JOIN institution_memberships im
        ON im.institution_id = oe.institution_id AND im.id = oe.institution_membership_id
      JOIN application_users au
        ON au.id = im.user_id
      WHERE oe.institution_id = ${institutionId}
        AND oe.subject_offering_id = ${subjectOfferingId}
        AND oe.status = 'active'
        AND ae.status = 'active'
        AND im.status = 'active'
        ${hasSearch ? sql`AND au.display_name ILIKE ${searchPattern} ESCAPE '!'` : sql``}
    ),
    session_window AS (
      SELECT ss.id AS session_id
      FROM scheduled_sessions ss
      WHERE ss.institution_id = ${institutionId}
        AND ss.subject_offering_id = ${subjectOfferingId}
        AND ss.status = 'scheduled'
        ${dateFrom !== undefined ? sql`AND ss.date >= ${dateFrom}` : sql``}
        ${dateTo !== undefined ? sql`AND ss.date <= ${dateTo}` : sql``}
    )
    SELECT
      ee.offering_enrollment_id AS row_id,
      ee.display_name AS student_name,
      COUNT(ar.id) FILTER (
        WHERE sw.session_id IS NOT NULL
          AND ar.status = 'present'
      )::int AS present_count,
      COUNT(ar.id) FILTER (
        WHERE sw.session_id IS NOT NULL
          AND ar.status = 'absent'
      )::int AS absent_count,
      COUNT(ar.id) FILTER (
        WHERE sw.session_id IS NOT NULL
          AND ar.status = 'late'
      )::int AS late_count,
      COUNT(ar.id) FILTER (
        WHERE sw.session_id IS NOT NULL
          AND ar.status = 'excused'
      )::int AS excused_count,
      COUNT(ar.id) FILTER (
        WHERE sw.session_id IS NOT NULL
      )::int AS total_recorded
    FROM eligible_enrollments ee
    LEFT JOIN attendance_records ar
      ON ar.institution_id = ${institutionId}
      AND ar.subject_offering_id = ${subjectOfferingId}
      AND ar.offering_enrollment_id = ee.offering_enrollment_id
    LEFT JOIN session_window sw
      ON sw.session_id = ar.scheduled_session_id
    GROUP BY ee.offering_enrollment_id, ee.display_name
    ORDER BY ${orderBy}
    LIMIT ${limit} OFFSET ${offset}
  `);
}

