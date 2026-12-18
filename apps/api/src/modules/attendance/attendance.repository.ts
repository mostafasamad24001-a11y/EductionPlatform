import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  academic_cohorts, academic_enrollments, application_users, attendance_records,
  institution_memberships, offering_enrollments, scheduled_session_teachers,
  scheduled_sessions, session_types, subject_offerings, subjects, teaching_assignments,
} from "@education-template/database";
import type { AttendanceStatus, ListMyAttendanceQuery } from "@education-template/shared";
import type { DbExecutor } from "../../lib/db/db-executor.js";

export interface AttendanceSessionContext extends Record<string, unknown> {
  id: string; subjectOfferingId: string; date: string; startTime: string; endTime: string;
  status: "scheduled" | "cancelled"; subjectId: string; subjectName: string;
  subjectCode: string | null; cohortId: string; cohortName: string;
  sessionTypeId: string | null; sessionTypeName: string | null;
  sessionTypeCode: string | null; sessionTypeStatus: "active" | "archived" | null;
}

export interface AttendanceRosterRow extends Record<string, unknown> {
  offeringEnrollmentId: string; membershipId: string; displayName: string | null;
  avatarUrl: string | null; eligibility: "current" | "historical";
  attendanceId: string | null; attendanceStatus: AttendanceStatus | null;
  recorderMembershipId: string | null; recorderDisplayName: string | null;
  recorderAvatarUrl: string | null; createdAt: Date | string | null; updatedAt: Date | string | null;
}

function time(value: string): string { return value.slice(0, 5); }

async function sessionContext(db: DbExecutor, institutionId: string, sessionId: string,
  callerMembershipId: string, broad: boolean, lock: boolean): Promise<AttendanceSessionContext | null> {
  const lockSql = lock ? sql.raw("FOR UPDATE OF ss") : sql.raw("");
  const rows = await db.execute<AttendanceSessionContext>(sql`
    SELECT ss.id, ss.subject_offering_id AS "subjectOfferingId", ss.date,
      ss.start_time AS "startTime", ss.end_time AS "endTime", ss.status,
      sub.id AS "subjectId", sub.name AS "subjectName", sub.code AS "subjectCode",
      cohort.id AS "cohortId", cohort.name AS "cohortName",
      st.id AS "sessionTypeId", st.name AS "sessionTypeName", st.code AS "sessionTypeCode",
      st.status AS "sessionTypeStatus"
    FROM ${scheduled_sessions} ss
    JOIN ${subject_offerings} so ON so.institution_id=ss.institution_id AND so.id=ss.subject_offering_id
    JOIN ${subjects} sub ON sub.institution_id=so.institution_id AND sub.id=so.subject_id
    JOIN ${academic_cohorts} cohort ON cohort.institution_id=so.institution_id AND cohort.id=so.academic_cohort_id
    LEFT JOIN ${session_types} st ON st.institution_id=ss.institution_id AND st.id=ss.session_type_id
    WHERE ss.institution_id=${institutionId} AND ss.id=${sessionId}
      AND (${broad} OR (
        EXISTS (SELECT 1 FROM ${scheduled_session_teachers} sst
          WHERE sst.institution_id=ss.institution_id AND sst.scheduled_session_id=ss.id
            AND sst.institution_membership_id=${callerMembershipId})
        AND EXISTS (SELECT 1 FROM ${teaching_assignments} ta
          WHERE ta.institution_id=ss.institution_id AND ta.subject_offering_id=ss.subject_offering_id
            AND ta.institution_membership_id=${callerMembershipId})
      ))
    ${lockSql}
  `);
  const row = rows[0];
  return row ? { ...row, startTime: time(row.startTime), endTime: time(row.endTime) } : null;
}

export const attendanceRepository = {
  findSession: (db: DbExecutor, institutionId: string, sessionId: string,
    callerMembershipId: string, broad: boolean) =>
    sessionContext(db, institutionId, sessionId, callerMembershipId, broad, false),

  lockSession: (db: DbExecutor, institutionId: string, sessionId: string,
    callerMembershipId: string, broad: boolean) =>
    sessionContext(db, institutionId, sessionId, callerMembershipId, broad, true),

  async listRoster(db: DbExecutor, institutionId: string, sessionId: string,
    subjectOfferingId: string, limit: number, offset: number): Promise<AttendanceRosterRow[]> {
    return db.execute<AttendanceRosterRow>(sql`
      WITH current_enrollment_ids AS (
        SELECT oe.id FROM ${offering_enrollments} oe
        JOIN ${academic_enrollments} ae ON ae.institution_id=oe.institution_id AND ae.id=oe.academic_enrollment_id
        JOIN ${institution_memberships} im ON im.institution_id=oe.institution_id AND im.id=oe.institution_membership_id
        WHERE oe.institution_id=${institutionId} AND oe.subject_offering_id=${subjectOfferingId}
          AND oe.status='active' AND ae.status='active' AND im.status='active'
      ), historical_marked_ids AS (
        SELECT ar.offering_enrollment_id AS id FROM ${attendance_records} ar
        JOIN ${offering_enrollments} oe ON oe.institution_id=ar.institution_id
          AND oe.id=ar.offering_enrollment_id AND oe.subject_offering_id=ar.subject_offering_id
        WHERE ar.institution_id=${institutionId} AND ar.scheduled_session_id=${sessionId}
          AND oe.subject_offering_id=${subjectOfferingId}
      ), candidate_ids AS (
        SELECT id FROM current_enrollment_ids UNION SELECT id FROM historical_marked_ids
      )
      SELECT oe.id AS "offeringEnrollmentId", student_membership.id AS "membershipId",
        student_user.display_name AS "displayName", student_user.avatar_url AS "avatarUrl",
        CASE WHEN current_entry.id IS NULL THEN 'historical' ELSE 'current' END AS eligibility,
        ar.id AS "attendanceId", ar.status AS "attendanceStatus",
        recorder_membership.id AS "recorderMembershipId",
        recorder_user.display_name AS "recorderDisplayName", recorder_user.avatar_url AS "recorderAvatarUrl",
        ar.created_at AS "createdAt", ar.updated_at AS "updatedAt"
      FROM candidate_ids candidate
      JOIN ${offering_enrollments} oe ON oe.institution_id=${institutionId} AND oe.id=candidate.id
      JOIN ${institution_memberships} student_membership ON student_membership.institution_id=oe.institution_id
        AND student_membership.id=oe.institution_membership_id
      JOIN ${application_users} student_user ON student_user.id=student_membership.user_id
      LEFT JOIN current_enrollment_ids current_entry ON current_entry.id=oe.id
      LEFT JOIN ${attendance_records} ar ON ar.institution_id=${institutionId}
        AND ar.scheduled_session_id=${sessionId} AND ar.offering_enrollment_id=oe.id
      LEFT JOIN ${institution_memberships} recorder_membership ON recorder_membership.institution_id=ar.institution_id
        AND recorder_membership.id=ar.recorded_by_membership_id
      LEFT JOIN ${application_users} recorder_user ON recorder_user.id=recorder_membership.user_id
      ORDER BY student_user.display_name ASC NULLS LAST, student_membership.id ASC
      LIMIT ${limit + 1} OFFSET ${offset}
    `);
  },

  async lockEligibleEnrollments(db: DbExecutor, institutionId: string,
    subjectOfferingId: string, ids: string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const rows = await db.select({ id: offering_enrollments.id }).from(offering_enrollments)
      .innerJoin(academic_enrollments, and(eq(academic_enrollments.institution_id, offering_enrollments.institution_id),
        eq(academic_enrollments.id, offering_enrollments.academic_enrollment_id)))
      .innerJoin(institution_memberships, and(eq(institution_memberships.institution_id, offering_enrollments.institution_id),
        eq(institution_memberships.id, offering_enrollments.institution_membership_id)))
      .where(and(eq(offering_enrollments.institution_id, institutionId),
        eq(offering_enrollments.subject_offering_id, subjectOfferingId), inArray(offering_enrollments.id, ids),
        eq(offering_enrollments.status, "active"), eq(academic_enrollments.status, "active"),
        eq(institution_memberships.status, "active")))
      .orderBy(offering_enrollments.id).for("update", { of: offering_enrollments });
    return rows.map((row) => row.id);
  },

  async existingForEntries(db: DbExecutor, institutionId: string, sessionId: string, ids: string[]) {
    if (ids.length === 0) return [];
    return db.select().from(attendance_records).where(and(eq(attendance_records.institution_id, institutionId),
      eq(attendance_records.scheduled_session_id, sessionId), inArray(attendance_records.offering_enrollment_id, ids)));
  },

  async insertMany(db: DbExecutor, values: Array<typeof attendance_records.$inferInsert>) {
    if (values.length) await db.insert(attendance_records).values(values);
  },
  async updateStatus(db: DbExecutor, institutionId: string, sessionId: string, ids: string[],
    status: AttendanceStatus, recorderId: string) {
    if (ids.length) await db.update(attendance_records).set({ status, recorded_by_membership_id: recorderId,
      updated_at: new Date() }).where(and(eq(attendance_records.institution_id, institutionId),
      eq(attendance_records.scheduled_session_id, sessionId), inArray(attendance_records.offering_enrollment_id, ids)));
  },
  async clear(db: DbExecutor, institutionId: string, sessionId: string, ids: string[]) {
    if (ids.length) await db.delete(attendance_records).where(and(eq(attendance_records.institution_id, institutionId),
      eq(attendance_records.scheduled_session_id, sessionId), inArray(attendance_records.offering_enrollment_id, ids)));
  },
  async existsForSession(db: DbExecutor, institutionId: string, sessionId: string) {
    const rows = await db.select({ id: attendance_records.id }).from(attendance_records).where(and(
      eq(attendance_records.institution_id, institutionId), eq(attendance_records.scheduled_session_id, sessionId))).limit(1);
    return rows.length > 0;
  },
  async existsForOfferingEnrollment(db: DbExecutor, institutionId: string, enrollmentId: string) {
    const rows = await db.select({ id: attendance_records.id }).from(attendance_records).where(and(
      eq(attendance_records.institution_id, institutionId), eq(attendance_records.offering_enrollment_id, enrollmentId))).limit(1);
    return rows.length > 0;
  },

  async listOwn(db: DbExecutor, institutionId: string, membershipId: string, query: ListMyAttendanceQuery) {
    const conditions = [eq(attendance_records.institution_id, institutionId),
      eq(offering_enrollments.institution_membership_id, membershipId)];
    if (query.status) conditions.push(eq(attendance_records.status, query.status));
    if (query.subjectOfferingId) conditions.push(eq(attendance_records.subject_offering_id, query.subjectOfferingId));
    if (query.dateFrom) conditions.push(sql`${scheduled_sessions.date} >= ${query.dateFrom}`);
    if (query.dateTo) conditions.push(sql`${scheduled_sessions.date} <= ${query.dateTo}`);
    return db.select({ id: attendance_records.id, attendanceStatus: attendance_records.status,
      createdAt: attendance_records.created_at, updatedAt: attendance_records.updated_at,
      sessionId: scheduled_sessions.id, date: scheduled_sessions.date, startTime: scheduled_sessions.start_time,
      endTime: scheduled_sessions.end_time, sessionStatus: scheduled_sessions.status,
      subjectId: subjects.id, subjectName: subjects.name, subjectCode: subjects.code,
      sessionTypeId: session_types.id, sessionTypeName: session_types.name,
      sessionTypeCode: session_types.code, sessionTypeStatus: session_types.status,
    }).from(attendance_records)
      .innerJoin(offering_enrollments, and(eq(offering_enrollments.institution_id, attendance_records.institution_id),
        eq(offering_enrollments.id, attendance_records.offering_enrollment_id)))
      .innerJoin(scheduled_sessions, and(eq(scheduled_sessions.institution_id, attendance_records.institution_id),
        eq(scheduled_sessions.id, attendance_records.scheduled_session_id)))
      .innerJoin(subject_offerings, and(eq(subject_offerings.institution_id, scheduled_sessions.institution_id),
        eq(subject_offerings.id, scheduled_sessions.subject_offering_id)))
      .innerJoin(subjects, and(eq(subjects.institution_id, subject_offerings.institution_id), eq(subjects.id, subject_offerings.subject_id)))
      .leftJoin(session_types, and(eq(session_types.institution_id, scheduled_sessions.institution_id), eq(session_types.id, scheduled_sessions.session_type_id)))
      .where(and(...conditions)).orderBy(desc(scheduled_sessions.date), desc(scheduled_sessions.start_time),
        desc(attendance_records.id)).limit(query.limit + 1).offset(query.offset);
  },
};

