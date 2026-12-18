import { sql } from "drizzle-orm";
import type { AttendanceStatus } from "@education-template/shared";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import type { StudentAttendanceSummary } from "./attendance-intelligence-schemas.js";
import { computeStudentSummary } from "./attendance-intelligence.service.js";

export interface AttendanceStudent {
  studentMembershipId: string;
  displayName: string | null;
}

/**
 * The shared countable-session rule for Phase 8 attendance metrics and
 * Attendance Reports V2. Keep this identical to the operational read paths.
 */
export function countableSessionPredicate(institutionId: string, from: string, to: string) {
  return sql`
    AND ss.status = 'scheduled'
    AND ss.institution_id = ${institutionId}
    AND ss.date >= ${from}::date
    AND ss.date <= LEAST(${to}::date, CURRENT_DATE)
    AND NOT EXISTS (
      SELECT 1 FROM holidays h
      WHERE h.institution_id = ss.institution_id
        AND h.category IN ('institution_closure', 'academic_break')
        AND ss.date >= h.start_date::date
        AND ss.date <= h.end_date::date
    )
  `;
}

export interface OfferingAttendanceSummaryReadModel {
  students: AttendanceStudent[];
  summaries: StudentAttendanceSummary[];
  allRecords: Array<{ status: AttendanceStatus }>;
  totalStudentSessions: number;
  countableOfferingSessionCount: number;
}

export class AttendanceSourceLimitExceededError extends Error {
  constructor() {
    super("The attendance source exceeds the supported report limit.");
    this.name = "AttendanceSourceLimitExceededError";
  }
}

/**
 * Batch read model shared by the operational attendance summaries and reports.
 * It reads one offering at a time and delegates every rate/no-data calculation
 * to the canonical Phase 8 computeStudentSummary() function.
 */
export async function buildOfferingAttendanceSummary(
  db: DbExecutor,
  institutionId: string,
  offeringId: string,
  range: { from: string; to: string },
  scope: StudentAttendanceSummary["scope"],
  absenceIncludesLate: boolean,
  students: AttendanceStudent[],
  maxSourceRecords?: number,
): Promise<OfferingAttendanceSummaryReadModel> {
  const countableOfferingRows = await db.execute<{ countableSessions: number }>(sql`
    SELECT count(*)::int AS "countableSessions"
    FROM scheduled_sessions ss
    WHERE ss.institution_id = ${institutionId}
      AND ss.subject_offering_id = ${offeringId}
      ${countableSessionPredicate(institutionId, range.from, range.to)}
  `);
  const countableOfferingSessionCount = countableOfferingRows[0]?.countableSessions ?? 0;

  if (students.length === 0) {
    return {
      students,
      summaries: [],
      allRecords: [],
      totalStudentSessions: 0,
      countableOfferingSessionCount,
    };
  }

  const studentMembershipIds = students.map((student) => student.studentMembershipId);
  const membershipIdList = sql.join(
    studentMembershipIds.map((id) => sql`${id}`),
    sql`, `,
  );
  const countRows = await db.execute<{
    studentMembershipId: string;
    countableSessions: number;
  }>(sql`
    SELECT oe.institution_membership_id AS "studentMembershipId",
           count(*)::int AS "countableSessions"
    FROM scheduled_sessions ss
    JOIN offering_enrollments oe
      ON oe.institution_id = ss.institution_id
     AND oe.subject_offering_id = ss.subject_offering_id
     AND oe.status = 'active'
    WHERE ss.institution_id = ${institutionId}
      AND ss.subject_offering_id = ${offeringId}
      AND oe.institution_membership_id IN (${membershipIdList})
      ${countableSessionPredicate(institutionId, range.from, range.to)}
    GROUP BY oe.institution_membership_id
  `);
  const countableByStudent = new Map(
    countRows.map((row) => [row.studentMembershipId, row.countableSessions]),
  );

  const recordRows = await db.execute<{
    studentMembershipId: string;
    status: AttendanceStatus;
  }>(sql`
    SELECT oe.institution_membership_id AS "studentMembershipId", ar.status
    FROM attendance_records ar
    JOIN scheduled_sessions ss
      ON ss.institution_id = ar.institution_id
     AND ss.id = ar.scheduled_session_id
    JOIN offering_enrollments oe
      ON oe.institution_id = ar.institution_id
     AND oe.id = ar.offering_enrollment_id
    WHERE ar.institution_id = ${institutionId}
      AND ar.subject_offering_id = ${offeringId}
      AND oe.institution_membership_id IN (${membershipIdList})
      ${countableSessionPredicate(institutionId, range.from, range.to)}
       ${maxSourceRecords === undefined ? sql`` : sql`LIMIT ${maxSourceRecords + 1}`}
  `);
  if (maxSourceRecords !== undefined && recordRows.length > maxSourceRecords) {
    throw new AttendanceSourceLimitExceededError();
  }
  const recordsByStudent = new Map<string, Array<{ status: AttendanceStatus }>>();
  for (const row of recordRows) {
    const bucket = recordsByStudent.get(row.studentMembershipId);
    if (bucket) bucket.push({ status: row.status });
    else recordsByStudent.set(row.studentMembershipId, [{ status: row.status }]);
  }

  const summaries: StudentAttendanceSummary[] = [];
  const allRecords: Array<{ status: AttendanceStatus }> = [];
  let totalStudentSessions = 0;

  for (const student of students) {
    const countable = countableByStudent.get(student.studentMembershipId) ?? 0;
    const records = recordsByStudent.get(student.studentMembershipId) ?? [];
    summaries.push({
      ...computeStudentSummary(
        student.studentMembershipId,
        records,
        countable,
        range,
        absenceIncludesLate,
      ),
      scope,
    });
    for (const record of records) allRecords.push(record);
    totalStudentSessions += countable;
  }

  return {
    students,
    summaries,
    allRecords,
    totalStudentSessions,
    countableOfferingSessionCount,
  };
}

/** Private one-student offering projection used by the student report route. */
export async function buildOwnOfferingAttendanceSummary(
  db: DbExecutor,
  institutionId: string,
  offeringId: string,
  studentMembershipId: string,
  range: { from: string; to: string },
  maxSourceRecords?: number,
): Promise<StudentAttendanceSummary> {
  const countRows = await db.execute<{ countableSessions: number }>(sql`
    SELECT count(*)::int AS "countableSessions"
    FROM scheduled_sessions ss
    JOIN offering_enrollments oe
      ON oe.institution_id = ss.institution_id
     AND oe.subject_offering_id = ss.subject_offering_id
     AND oe.institution_membership_id = ${studentMembershipId}
     AND oe.status = 'active'
    WHERE ss.institution_id = ${institutionId}
      AND ss.subject_offering_id = ${offeringId}
      ${countableSessionPredicate(institutionId, range.from, range.to)}
  `);
  const countableSessions = countRows[0]?.countableSessions ?? 0;

  const recordRows = countableSessions > 0
    ? await db.execute<{ status: AttendanceStatus }>(sql`
        SELECT ar.status
        FROM attendance_records ar
        JOIN scheduled_sessions ss
          ON ss.institution_id = ar.institution_id
         AND ss.id = ar.scheduled_session_id
        JOIN offering_enrollments oe
          ON oe.institution_id = ar.institution_id
         AND oe.id = ar.offering_enrollment_id
         AND oe.institution_membership_id = ${studentMembershipId}
         AND oe.subject_offering_id = ${offeringId}
         AND oe.status = 'active'
        WHERE ar.institution_id = ${institutionId}
          AND ar.subject_offering_id = ${offeringId}
          ${countableSessionPredicate(institutionId, range.from, range.to)}
           ${maxSourceRecords === undefined ? sql`` : sql`LIMIT ${maxSourceRecords + 1}`}
      `)
    : [];
  if (maxSourceRecords !== undefined && recordRows.length > maxSourceRecords) {
    throw new AttendanceSourceLimitExceededError();
  }

  return {
    ...computeStudentSummary(
      studentMembershipId,
      recordRows.map((row) => ({ status: row.status })),
      countableSessions,
      range,
      false,
    ),
    scope: "custom_range",
  };
}
