import { and, asc, eq, inArray } from "drizzle-orm";
import {
  scheduled_session_recurrence_exceptions,
  scheduled_session_teachers,
  scheduled_sessions,
} from "@education-template/database";
import type { DbExecutor } from "./scheduled-session.repository.js";

export type RecurrenceExceptionKind = "cancelled" | "rescheduled" | "modified" | "deleted";

export const recurrenceExceptionRepository = {
  async upsert(db: DbExecutor, input: {
    institutionId: string;
    recurrenceRuleId: string;
    occurrenceDate: string;
    kind: RecurrenceExceptionKind;
  }) {
    await db.insert(scheduled_session_recurrence_exceptions).values({
      institution_id: input.institutionId,
      recurrence_rule_id: input.recurrenceRuleId,
      recurrence_occurrence_date: input.occurrenceDate,
      kind: input.kind,
    }).onConflictDoUpdate({
      target: [
        scheduled_session_recurrence_exceptions.institution_id,
        scheduled_session_recurrence_exceptions.recurrence_rule_id,
        scheduled_session_recurrence_exceptions.recurrence_occurrence_date,
      ],
      set: { kind: input.kind, updated_at: new Date() },
    });
  },

  async remove(db: DbExecutor, institutionId: string, ruleId: string, occurrenceDate: string) {
    await db.delete(scheduled_session_recurrence_exceptions).where(and(
      eq(scheduled_session_recurrence_exceptions.institution_id, institutionId),
      eq(scheduled_session_recurrence_exceptions.recurrence_rule_id, ruleId),
      eq(scheduled_session_recurrence_exceptions.recurrence_occurrence_date, occurrenceDate),
    ));
  },

  async listForRule(db: DbExecutor, institutionId: string, ruleId: string) {
    return db.select({
      occurrenceDate: scheduled_session_recurrence_exceptions.recurrence_occurrence_date,
      kind: scheduled_session_recurrence_exceptions.kind,
    }).from(scheduled_session_recurrence_exceptions).where(and(
      eq(scheduled_session_recurrence_exceptions.institution_id, institutionId),
      eq(scheduled_session_recurrence_exceptions.recurrence_rule_id, ruleId),
    )).orderBy(asc(scheduled_session_recurrence_exceptions.recurrence_occurrence_date));
  },

  async sessionsForRule(db: DbExecutor, institutionId: string, ruleId: string) {
    return db.select({
      id: scheduled_sessions.id,
      occurrenceDate: scheduled_sessions.recurrence_occurrence_date,
      date: scheduled_sessions.date,
      startTime: scheduled_sessions.start_time,
      endTime: scheduled_sessions.end_time,
      roomId: scheduled_sessions.room_id,
      sessionTypeId: scheduled_sessions.session_type_id,
      location: scheduled_sessions.location,
      notes: scheduled_sessions.notes,
      status: scheduled_sessions.status,
    }).from(scheduled_sessions).where(and(
      eq(scheduled_sessions.institution_id, institutionId),
      eq(scheduled_sessions.recurrence_rule_id, ruleId),
    )).orderBy(asc(scheduled_sessions.recurrence_occurrence_date), asc(scheduled_sessions.id));
  },

  async teacherIdsForSessions(db: DbExecutor, institutionId: string, sessionIds: string[]) {
    const result = new Map<string, string[]>();
    if (!sessionIds.length) return result;
    const rows = await db.select({
      sessionId: scheduled_session_teachers.scheduled_session_id,
      membershipId: scheduled_session_teachers.institution_membership_id,
    }).from(scheduled_session_teachers).where(and(
      eq(scheduled_session_teachers.institution_id, institutionId),
      inArray(scheduled_session_teachers.scheduled_session_id, sessionIds),
    )).orderBy(
      asc(scheduled_session_teachers.scheduled_session_id),
      asc(scheduled_session_teachers.institution_membership_id),
    );
    for (const row of rows) result.set(row.sessionId, [...(result.get(row.sessionId) ?? []), row.membershipId]);
    return result;
  },
};
