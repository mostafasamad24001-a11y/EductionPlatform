import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import {
  academic_cohorts, academic_terms, academic_years, application_users,
  institution_memberships, scheduled_session_recurrence_rule_teachers,
  scheduled_session_recurrence_rule_weekdays, scheduled_session_recurrence_rules,
  scheduled_sessions, subject_offerings, subjects,
  rooms,
  session_types,
} from "@education-template/database";
import type { DbExecutor } from "./scheduled-session.repository.js";
const roomTable = rooms ?? ({} as typeof rooms);
const sessionTypeTable = session_types ?? ({} as typeof session_types);

export interface RuleRow {
  id: string; institutionId: string; subjectOfferingId: string; idempotencyKey: string;
  frequency: "weekly"; intervalWeeks: number; startsOn: string; endsOn: string | null;
  occurrenceCount: number | null; startTime: string; endTime: string;
  location: string | null; notes: string | null; generatedOccurrenceCount: number;
  roomId: string | null;
  sessionTypeId: string | null;
  generatedAt: Date; createdAt: Date;
}

export interface RuleSummaryRow extends RuleRow {
  subject: { id: string; code: string | null; name: string };
  cohort: { id: string; name: string }; term: { id: string; name: string };
  academicYear: { id: string; name: string };
  room: { id: string; name: string; code: string | null; building: string | null; floor: string | null; status: "active" | "archived" } | null;
  sessionType: { id: string; name: string; code: string | null; status: "active" | "archived" } | null;
}

interface SummaryFlatRow extends RuleRow {
  subjectId: string; subjectCode: string | null; subjectName: string;
  cohortId: string; cohortName: string; termId: string; termName: string;
  yearId: string; yearName: string;
  roomName: string | null; roomCode: string | null; roomBuilding: string | null; roomFloor: string | null; roomStatus: "active" | "archived" | null;
  sessionTypeName: string | null; sessionTypeCode: string | null; sessionTypeStatus: "active" | "archived" | null;
}

const ruleSelection = {
  id: scheduled_session_recurrence_rules.id,
  institutionId: scheduled_session_recurrence_rules.institution_id,
  subjectOfferingId: scheduled_session_recurrence_rules.subject_offering_id,
  idempotencyKey: scheduled_session_recurrence_rules.idempotency_key,
  frequency: scheduled_session_recurrence_rules.frequency,
  intervalWeeks: scheduled_session_recurrence_rules.interval_weeks,
  startsOn: scheduled_session_recurrence_rules.starts_on,
  endsOn: scheduled_session_recurrence_rules.ends_on,
  occurrenceCount: scheduled_session_recurrence_rules.occurrence_count,
  startTime: scheduled_session_recurrence_rules.start_time,
  endTime: scheduled_session_recurrence_rules.end_time,
  location: scheduled_session_recurrence_rules.location,
  notes: scheduled_session_recurrence_rules.notes,
  roomId: scheduled_session_recurrence_rules.room_id,
  sessionTypeId: scheduled_session_recurrence_rules.session_type_id,
  generatedOccurrenceCount: scheduled_session_recurrence_rules.generated_occurrence_count,
  generatedAt: scheduled_session_recurrence_rules.generated_at,
  createdAt: scheduled_session_recurrence_rules.created_at,
};

const summarySelection = {
  ...ruleSelection,
  subjectId: subjects.id, subjectCode: subjects.code, subjectName: subjects.name,
  cohortId: academic_cohorts.id, cohortName: academic_cohorts.name,
  termId: academic_terms.id, termName: academic_terms.name,
  yearId: academic_years.id, yearName: academic_years.name,
  roomName: roomTable.name, roomCode: roomTable.code, roomBuilding: roomTable.building, roomFloor: roomTable.floor, roomStatus: roomTable.status,
  sessionTypeName: sessionTypeTable.name, sessionTypeCode: sessionTypeTable.code, sessionTypeStatus: sessionTypeTable.status,
};

function mapSummary(row: SummaryFlatRow): RuleSummaryRow {
  return { ...row, subject: { id: row.subjectId, code: row.subjectCode, name: row.subjectName },
    cohort: { id: row.cohortId, name: row.cohortName }, term: { id: row.termId, name: row.termName },
    academicYear: { id: row.yearId, name: row.yearName },
    room: row.roomId && row.roomName && row.roomStatus ? { id: row.roomId, name: row.roomName, code: row.roomCode,
      building: row.roomBuilding, floor: row.roomFloor, status: row.roomStatus } : null,
    sessionType: row.sessionTypeId && row.sessionTypeName && row.sessionTypeStatus
      ? { id: row.sessionTypeId, name: row.sessionTypeName, code: row.sessionTypeCode, status: row.sessionTypeStatus }
      : null };
}

function summaryQuery(db: DbExecutor) {
  return db.select(summarySelection).from(scheduled_session_recurrence_rules)
    .innerJoin(subject_offerings, and(eq(subject_offerings.institution_id, scheduled_session_recurrence_rules.institution_id), eq(subject_offerings.id, scheduled_session_recurrence_rules.subject_offering_id)))
    .innerJoin(subjects, and(eq(subjects.institution_id, subject_offerings.institution_id), eq(subjects.id, subject_offerings.subject_id)))
    .innerJoin(academic_terms, and(eq(academic_terms.institution_id, subject_offerings.institution_id), eq(academic_terms.id, subject_offerings.academic_term_id)))
    .innerJoin(academic_years, and(eq(academic_years.institution_id, academic_terms.institution_id), eq(academic_years.id, academic_terms.academic_year_id)))
    .innerJoin(academic_cohorts, and(eq(academic_cohorts.institution_id, subject_offerings.institution_id), eq(academic_cohorts.id, subject_offerings.academic_cohort_id)))
    .leftJoin(roomTable, and(eq(roomTable.institution_id, scheduled_session_recurrence_rules.institution_id), eq(roomTable.id, scheduled_session_recurrence_rules.room_id)))
    .leftJoin(sessionTypeTable, and(eq(sessionTypeTable.institution_id, scheduled_session_recurrence_rules.institution_id), eq(sessionTypeTable.id, scheduled_session_recurrence_rules.session_type_id)));
}

export const recurrenceRepository = {
  async acquireIdempotencyLock(db: DbExecutor, institutionId: string, key: string): Promise<void> {
    await db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`scheduled-session-recurrence:${institutionId}:${key}`}, 0))`);
  },
  async findByIdempotencyKey(db: DbExecutor, institutionId: string, key: string): Promise<RuleSummaryRow | null> {
    const rows = await summaryQuery(db)
      .where(and(eq(scheduled_session_recurrence_rules.institution_id, institutionId), eq(scheduled_session_recurrence_rules.idempotency_key, key))).limit(1);
    return rows[0] ? mapSummary(rows[0]) : null;
  },
  async getWeekdays(db: DbExecutor, institutionId: string, ruleIds: string[]): Promise<Map<string, number[]>> {
    const result = new Map<string, number[]>();
    if (ruleIds.length === 0) return result;
    const rows = await db.select({ ruleId: scheduled_session_recurrence_rule_weekdays.recurrence_rule_id, weekday: scheduled_session_recurrence_rule_weekdays.weekday })
      .from(scheduled_session_recurrence_rule_weekdays)
      .where(and(eq(scheduled_session_recurrence_rule_weekdays.institution_id, institutionId), inArray(scheduled_session_recurrence_rule_weekdays.recurrence_rule_id, ruleIds)))
      .orderBy(asc(scheduled_session_recurrence_rule_weekdays.weekday));
    for (const row of rows) result.set(row.ruleId, [...(result.get(row.ruleId) ?? []), row.weekday]);
    return result;
  },
  async getCurrentSessionIds(db: DbExecutor, institutionId: string, ruleId: string): Promise<string[]> {
    const rows = await db.select({ id: scheduled_sessions.id }).from(scheduled_sessions)
      .where(and(eq(scheduled_sessions.institution_id, institutionId), eq(scheduled_sessions.recurrence_rule_id, ruleId)))
      .orderBy(asc(scheduled_sessions.recurrence_occurrence_date), asc(scheduled_sessions.id));
    return rows.map((row) => row.id);
  },
  async createRule(db: DbExecutor, value: typeof scheduled_session_recurrence_rules.$inferInsert): Promise<RuleRow> {
    const rows = await db.insert(scheduled_session_recurrence_rules).values(value).returning(ruleSelection);
    if (!rows[0]) throw new Error("Recurrence rule insert returned no row");
    return rows[0];
  },
  async insertWeekdays(db: DbExecutor, institutionId: string, ruleId: string, weekdays: number[]): Promise<void> {
    await db.insert(scheduled_session_recurrence_rule_weekdays).values(weekdays.map((weekday) => ({ institution_id: institutionId, recurrence_rule_id: ruleId, weekday })));
  },
  async insertTeachers(db: DbExecutor, institutionId: string, ruleId: string, ids: string[]): Promise<void> {
    if (ids.length) await db.insert(scheduled_session_recurrence_rule_teachers).values(ids.map((institution_membership_id) => ({ institution_id: institutionId, recurrence_rule_id: ruleId, institution_membership_id })));
  },
  async list(db: DbExecutor, institutionId: string, limit: number, offset: number): Promise<RuleSummaryRow[]> {
    const rows = await summaryQuery(db).where(eq(scheduled_session_recurrence_rules.institution_id, institutionId))
      .orderBy(desc(scheduled_session_recurrence_rules.created_at), desc(scheduled_session_recurrence_rules.id)).limit(limit + 1).offset(offset);
    return rows.map(mapSummary);
  },
  async detail(db: DbExecutor, institutionId: string, id: string): Promise<RuleSummaryRow | null> {
    const rows = await summaryQuery(db).where(and(eq(scheduled_session_recurrence_rules.institution_id, institutionId), eq(scheduled_session_recurrence_rules.id, id))).limit(1);
    return rows[0] ? mapSummary(rows[0]) : null;
  },
  async teacherSummaries(db: DbExecutor, institutionId: string, ruleId: string) {
    return db.select({ membershipId: institution_memberships.id, displayName: application_users.display_name, avatarUrl: application_users.avatar_url })
      .from(scheduled_session_recurrence_rule_teachers)
      .innerJoin(institution_memberships, and(eq(institution_memberships.institution_id, scheduled_session_recurrence_rule_teachers.institution_id), eq(institution_memberships.id, scheduled_session_recurrence_rule_teachers.institution_membership_id)))
      .innerJoin(application_users, eq(application_users.id, institution_memberships.user_id))
      .where(and(eq(scheduled_session_recurrence_rule_teachers.institution_id, institutionId), eq(scheduled_session_recurrence_rule_teachers.recurrence_rule_id, ruleId)))
      .orderBy(asc(institution_memberships.id));
  },
};
