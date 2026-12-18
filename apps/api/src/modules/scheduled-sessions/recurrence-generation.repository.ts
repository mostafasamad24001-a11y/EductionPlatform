import { and, eq, inArray, sql } from "drizzle-orm";
import { scheduled_sessions, scheduled_session_teachers, subject_offerings } from "@education-template/database";
import type { DbExecutor } from "./scheduled-session.repository.js";
import { roomConflictRepository } from "./room-conflict.repository.js";

export interface ConflictSets { duplicate: Set<string>; cohort: Set<string>; teacher: Set<string>; room: Set<string> }

export const recurrenceGenerationRepository = {
  async findConflicts(db: DbExecutor, input: {
    institutionId: string; subjectOfferingId: string; cohortId: string; dates: string[];
    startTime: string; endTime: string; teacherIds: string[];
    roomId: string | null;
  }): Promise<ConflictSets> {
    const duplicate = await db.select({ date: scheduled_sessions.date }).from(scheduled_sessions)
      .where(and(eq(scheduled_sessions.institution_id, input.institutionId), eq(scheduled_sessions.subject_offering_id, input.subjectOfferingId), inArray(scheduled_sessions.date, input.dates), eq(scheduled_sessions.start_time, input.startTime)));
    const cohort = await db.select({ date: scheduled_sessions.date }).from(scheduled_sessions)
      .innerJoin(subject_offerings, and(eq(subject_offerings.institution_id, scheduled_sessions.institution_id), eq(subject_offerings.id, scheduled_sessions.subject_offering_id)))
      .where(and(eq(scheduled_sessions.institution_id, input.institutionId), eq(subject_offerings.academic_cohort_id, input.cohortId), inArray(scheduled_sessions.date, input.dates), eq(scheduled_sessions.status, "scheduled"), sql`${scheduled_sessions.start_time} < ${input.endTime}`, sql`${scheduled_sessions.end_time} > ${input.startTime}`));
    const teacher = input.teacherIds.length === 0 ? [] : await db.select({ date: scheduled_sessions.date }).from(scheduled_session_teachers)
      .innerJoin(scheduled_sessions, and(eq(scheduled_sessions.institution_id, scheduled_session_teachers.institution_id), eq(scheduled_sessions.id, scheduled_session_teachers.scheduled_session_id)))
      .where(and(eq(scheduled_session_teachers.institution_id, input.institutionId), inArray(scheduled_session_teachers.institution_membership_id, input.teacherIds), inArray(scheduled_sessions.date, input.dates), eq(scheduled_sessions.status, "scheduled"), sql`${scheduled_sessions.start_time} < ${input.endTime}`, sql`${scheduled_sessions.end_time} > ${input.startTime}`));
    const room = input.roomId ? await roomConflictRepository.conflictDates(db, { institutionId: input.institutionId,
      roomId: input.roomId, dates: input.dates, startTime: input.startTime, endTime: input.endTime }) : new Set<string>();
    return { duplicate: new Set(duplicate.map((row) => row.date)), cohort: new Set(cohort.map((row) => row.date)), teacher: new Set(teacher.map((row) => row.date)), room };
  },
  async insertSessions(db: DbExecutor, input: {
    institutionId: string; ruleId: string; subjectOfferingId: string; dates: string[];
    startTime: string; endTime: string; location: string | null; notes: string | null;
    roomId: string | null; sessionTypeId: string | null;
  }) {
    return db.insert(scheduled_sessions).values(input.dates.map((date) => ({
      institution_id: input.institutionId, recurrence_rule_id: input.ruleId,
      recurrence_occurrence_date: date, subject_offering_id: input.subjectOfferingId,
      date, start_time: input.startTime, end_time: input.endTime,
      room_id: input.roomId,
      session_type_id: input.sessionTypeId,
      location: input.location, notes: input.notes,
    }))).returning({ id: scheduled_sessions.id, occurrenceDate: scheduled_sessions.recurrence_occurrence_date });
  },
  async insertSessionTeachers(db: DbExecutor, institutionId: string, sessions: Array<{ id: string }>, teacherIds: string[]): Promise<void> {
    if (!sessions.length || !teacherIds.length) return;
    await db.insert(scheduled_session_teachers).values(sessions.flatMap((session) => teacherIds.map((institution_membership_id) => ({ institution_id: institutionId, scheduled_session_id: session.id, institution_membership_id }))));
  },
};
