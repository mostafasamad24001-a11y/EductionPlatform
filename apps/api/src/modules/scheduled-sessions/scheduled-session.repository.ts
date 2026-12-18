import { eq, and, asc, sql, inArray } from "drizzle-orm";
import {
  scheduled_sessions,
  scheduled_session_teachers,
  subject_offerings,
  subjects,
  academic_terms,
  academic_years,
  academic_cohorts,
  institution_memberships,
  application_users,
  offering_enrollments,
  teaching_assignments,
  rooms,
  session_types,
  scheduled_session_recurrence_rules,
} from "@education-template/database";
import { getDb } from "../../lib/db/database.js";
import type { DbExecutor } from "../../lib/db/db-executor.js";

/**
 * Executor for database operations. Either the global database handle (outside
 * a transaction) or the transaction handle provided by `db.transaction(...)`.
 *
 * Repository methods participating in a create/update/delete transaction receive
 * `tx` as their first argument so every statement (advisory locks, conflict
 * checks, SELECT FOR UPDATE, writes) executes on the SAME PostgreSQL connection
 * and remains visible/holdable for the full transaction lifetime.
 * 
 * @deprecated Import from `../../lib/db/db-executor.js` instead.
 */
export type { DbExecutor };

function selectExecutor(db?: DbExecutor): DbExecutor {
  return db ?? getDb();
}

// ---------------------------------------------------------------------------
// Record types
// ---------------------------------------------------------------------------

export interface ScheduledSessionRecord {
  id: string;
  institutionId: string;
  subjectOfferingId: string;
  date: string;
  startTime: string;
  endTime: string;
  roomId: string | null;
  sessionTypeId: string | null;
  recurrenceRuleId: string | null;
  recurrenceOccurrenceDate: string | null;
  location: string | null;
  notes: string | null;
  status: "scheduled" | "cancelled";
  createdAt: Date;
  updatedAt: Date;
}

export interface ScheduledSessionTeacherRecord {
  id: string;
  institutionId: string;
  scheduledSessionId: string;
  institutionMembershipId: string;
  createdAt: Date;
}

export interface EnrichedScheduledSession extends ScheduledSessionRecord {
  room: { id: string; name: string; code: string | null; building: string | null; floor: string | null; status: "active" | "archived" } | null;
  sessionType: { id: string; name: string; code: string | null; status: "active" | "archived" } | null;
  recurrenceOrigin: { recurrenceRuleId: string; occurrenceDate: string; originalStartTime: string; originalEndTime: string } | null;
  subject: { id: string; code: string | null; name: string };
  cohort: { id: string; name: string };
  term: { id: string; name: string };
  academicYear: { id: string; name: string };
  teachers: Array<{
    membershipId: string;
    displayName: string | null;
    avatarUrl: string | null;
  }>;
}

export interface ListScheduledSessionFilters {
  date?: string;
  dateFrom?: string;
  dateTo?: string;
  subjectOfferingId?: string;
  academicCohortId?: string;
  teacherMembershipId?: string;
  status?: "scheduled" | "cancelled";
  limit: number;
  offset: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalizeTime(raw: string): string {
  if (raw.length === 8 && raw.charAt(2) === ":" && raw.charAt(5) === ":") {
    return raw.slice(0, 5);
  }
  return raw;
}

// ---------------------------------------------------------------------------
// Repository
// ---------------------------------------------------------------------------

export const scheduledSessionRepository = {
  // -----------------------------------------------------------------------
  // List — enriched, with optional caller-scope predicate
  // -----------------------------------------------------------------------
  async listForInstitution(
    institutionId: string,
    filters: ListScheduledSessionFilters,
    callerMembershipId?: string,
    hasManagePermission?: boolean,
  ): Promise<EnrichedScheduledSession[]> {
    const db = getDb();
    const conditions: ReturnType<typeof eq>[] = [
      eq(scheduled_sessions.institution_id, institutionId),
    ];

    // Date window
    if (filters.date) {
      conditions.push(eq(scheduled_sessions.date, filters.date));
    } else if (filters.dateFrom && filters.dateTo) {
      conditions.push(
        sql`${scheduled_sessions.date} >= ${filters.dateFrom}`,
        sql`${scheduled_sessions.date} <= ${filters.dateTo}`,
      );
    }

    // Optional entity filters
    if (filters.subjectOfferingId) {
      conditions.push(eq(scheduled_sessions.subject_offering_id, filters.subjectOfferingId));
    }
    if (filters.status) {
      conditions.push(eq(scheduled_sessions.status, filters.status));
    }

    // Caller scope for read-only users (timetable.read without timetable.manage)
    const needsScopeFilter = callerMembershipId && !hasManagePermission;
    const scopeCondition = needsScopeFilter
      ? sql`(
          EXISTS (
            SELECT 1 FROM ${offering_enrollments} oe
            WHERE oe.institution_id = ${institutionId}
              AND oe.institution_membership_id = ${callerMembershipId}
              AND oe.subject_offering_id = ${scheduled_sessions.subject_offering_id}
              AND oe.status = 'active'
          )
          OR EXISTS (
            SELECT 1 FROM ${scheduled_session_teachers} sst_self
            WHERE sst_self.institution_id = ${institutionId}
              AND sst_self.scheduled_session_id = ${scheduled_sessions.id}
              AND sst_self.institution_membership_id = ${callerMembershipId}
          )
        )`
      : undefined;

    // Build the main query
    const allConditions = [...conditions];
    if (scopeCondition) {
      allConditions.push(scopeCondition);
    }

    // Additional filters that need joins
    if (filters.academicCohortId) {
      allConditions.push(eq(academic_cohorts.id, filters.academicCohortId));
    }
    if (filters.teacherMembershipId) {
      // Use a subquery for teacher filter
      const sessionIdsWithTeacher = db
        .select({ scheduledSessionId: scheduled_session_teachers.scheduled_session_id })
        .from(scheduled_session_teachers)
        .where(
          and(
            eq(scheduled_session_teachers.institution_id, institutionId),
            eq(scheduled_session_teachers.institution_membership_id, filters.teacherMembershipId),
          ),
        );

      allConditions.push(inArray(scheduled_sessions.id, sessionIdsWithTeacher));
    }

    const baseQuery = db
      .select({
        // Session columns
        id: scheduled_sessions.id,
        institutionId: scheduled_sessions.institution_id,
        subjectOfferingId: scheduled_sessions.subject_offering_id,
        date: scheduled_sessions.date,
        startTime: scheduled_sessions.start_time,
        endTime: scheduled_sessions.end_time,
        roomId: scheduled_sessions.room_id,
        sessionTypeId: scheduled_sessions.session_type_id,
        recurrenceRuleId: scheduled_sessions.recurrence_rule_id,
        recurrenceOccurrenceDate: scheduled_sessions.recurrence_occurrence_date,
        location: scheduled_sessions.location,
        notes: scheduled_sessions.notes,
        status: scheduled_sessions.status,
        createdAt: scheduled_sessions.created_at,
        updatedAt: scheduled_sessions.updated_at,
        // Subject
        subjectId: subjects.id,
        subjectCode: subjects.code,
        subjectName: subjects.name,
        // Cohort
        cohortId: academic_cohorts.id,
        cohortName: academic_cohorts.name,
        // Term
        termId: academic_terms.id,
        termName: academic_terms.name,
        // Academic Year
        yearId: academic_years.id,
        yearName: academic_years.name,
      })
      .from(scheduled_sessions)
      .innerJoin(
        subject_offerings,
        and(
          eq(subject_offerings.institution_id, scheduled_sessions.institution_id),
          eq(subject_offerings.id, scheduled_sessions.subject_offering_id),
        ),
      )
      .innerJoin(
        subjects,
        and(
          eq(subjects.institution_id, subject_offerings.institution_id),
          eq(subjects.id, subject_offerings.subject_id),
        ),
      )
      .innerJoin(
        academic_terms,
        and(
          eq(academic_terms.institution_id, subject_offerings.institution_id),
          eq(academic_terms.id, subject_offerings.academic_term_id),
        ),
      )
      .innerJoin(
        academic_years,
        and(
          eq(academic_years.institution_id, academic_terms.institution_id),
          eq(academic_years.id, academic_terms.academic_year_id),
        ),
      )
      .innerJoin(
        academic_cohorts,
        and(
          eq(academic_cohorts.institution_id, subject_offerings.institution_id),
          eq(academic_cohorts.id, subject_offerings.academic_cohort_id),
        ),
      )
      .where(and(...allConditions));

    // Enrich with teacher data

    interface SessionQueryRow {
      id: string;
      institutionId: string;
      subjectOfferingId: string;
      date: string;
      startTime: string;
      endTime: string;
      roomId: string | null;
      sessionTypeId: string | null;
      recurrenceRuleId: string | null;
      recurrenceOccurrenceDate: string | null;
      location: string | null;
      notes: string | null;
      status: string;
      createdAt: Date;
      updatedAt: Date;
      subjectId: string;
      subjectCode: string | null;
      subjectName: string;
      cohortId: string;
      cohortName: string;
      termId: string;
      termName: string;
      yearId: string;
      yearName: string;
    }

    const rows = (await baseQuery
      .orderBy(
        asc(scheduled_sessions.date),
        asc(scheduled_sessions.start_time),
        asc(scheduled_sessions.id),
      )
      .limit(filters.limit + 1)
      .offset(filters.offset)) as SessionQueryRow[];

    if (rows.length === 0) return [];

    const sessionIds = rows.map((r) => r.id);
    const teacherMap = await this.getTeachersForSessions(undefined, institutionId, sessionIds);
    const roomMap = await this.getRoomsByIds(undefined, institutionId, rows.map((row) => row.roomId));
    const sessionTypeMap = await this.getSessionTypesByIds(undefined, institutionId, rows.map((row) => row.sessionTypeId));
    const originMap = await this.getRecurrenceOriginsByRuleIds(undefined, institutionId, rows.map((row) => row.recurrenceRuleId));

    return rows.map((row) => ({
      id: row.id,
      institutionId: row.institutionId,
      subjectOfferingId: row.subjectOfferingId,
      date: row.date,
      startTime: normalizeTime(row.startTime),
      endTime: normalizeTime(row.endTime),
      roomId: row.roomId,
      room: row.roomId ? roomMap.get(row.roomId) ?? null : null,
      sessionTypeId: row.sessionTypeId,
      sessionType: row.sessionTypeId ? sessionTypeMap.get(row.sessionTypeId) ?? null : null,
      recurrenceRuleId: row.recurrenceRuleId,
      recurrenceOccurrenceDate: row.recurrenceOccurrenceDate,
      recurrenceOrigin: row.recurrenceRuleId && row.recurrenceOccurrenceDate
        ? { recurrenceRuleId: row.recurrenceRuleId, occurrenceDate: row.recurrenceOccurrenceDate,
          originalStartTime: originMap.get(row.recurrenceRuleId)?.startTime ?? row.startTime,
          originalEndTime: originMap.get(row.recurrenceRuleId)?.endTime ?? row.endTime }
        : null,
      location: row.location,
      notes: row.notes,
      status: row.status as "scheduled" | "cancelled",
      subject: { id: row.subjectId, code: row.subjectCode, name: row.subjectName },
      cohort: { id: row.cohortId, name: row.cohortName },
      term: { id: row.termId, name: row.termName },
      academicYear: { id: row.yearId, name: row.yearName },
      teachers: teacherMap.get(row.id) ?? [],
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));
  },

  // -----------------------------------------------------------------------
  // Detail — enriched, single session
  // -----------------------------------------------------------------------
  async findByIdForInstitution(
    db: DbExecutor | undefined,
    id: string,
    institutionId: string,
  ): Promise<EnrichedScheduledSession | null> {
    const client = selectExecutor(db);

    const rows = await client
      .select({
        id: scheduled_sessions.id,
        institutionId: scheduled_sessions.institution_id,
        subjectOfferingId: scheduled_sessions.subject_offering_id,
        date: scheduled_sessions.date,
        startTime: scheduled_sessions.start_time,
        endTime: scheduled_sessions.end_time,
        roomId: scheduled_sessions.room_id,
        sessionTypeId: scheduled_sessions.session_type_id,
        recurrenceRuleId: scheduled_sessions.recurrence_rule_id,
        recurrenceOccurrenceDate: scheduled_sessions.recurrence_occurrence_date,
        location: scheduled_sessions.location,
        notes: scheduled_sessions.notes,
        status: scheduled_sessions.status,
        createdAt: scheduled_sessions.created_at,
        updatedAt: scheduled_sessions.updated_at,
        subjectId: subjects.id,
        subjectCode: subjects.code,
        subjectName: subjects.name,
        cohortId: academic_cohorts.id,
        cohortName: academic_cohorts.name,
        termId: academic_terms.id,
        termName: academic_terms.name,
        yearId: academic_years.id,
        yearName: academic_years.name,
      })
      .from(scheduled_sessions)
      .innerJoin(
        subject_offerings,
        and(
          eq(subject_offerings.institution_id, scheduled_sessions.institution_id),
          eq(subject_offerings.id, scheduled_sessions.subject_offering_id),
        ),
      )
      .innerJoin(
        subjects,
        and(
          eq(subjects.institution_id, subject_offerings.institution_id),
          eq(subjects.id, subject_offerings.subject_id),
        ),
      )
      .innerJoin(
        academic_terms,
        and(
          eq(academic_terms.institution_id, subject_offerings.institution_id),
          eq(academic_terms.id, subject_offerings.academic_term_id),
        ),
      )
      .innerJoin(
        academic_years,
        and(
          eq(academic_years.institution_id, academic_terms.institution_id),
          eq(academic_years.id, academic_terms.academic_year_id),
        ),
      )
      .innerJoin(
        academic_cohorts,
        and(
          eq(academic_cohorts.institution_id, subject_offerings.institution_id),
          eq(academic_cohorts.id, subject_offerings.academic_cohort_id),
        ),
      )
      .where(
        and(
          eq(scheduled_sessions.id, id),
          eq(scheduled_sessions.institution_id, institutionId),
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    const teacherMap = await this.getTeachersForSessions(client, institutionId, [row.id]);
    const roomMap = await this.getRoomsByIds(client, institutionId, [row.roomId]);
    const sessionTypeMap = await this.getSessionTypesByIds(client, institutionId, [row.sessionTypeId]);
    const originMap = await this.getRecurrenceOriginsByRuleIds(client, institutionId, [row.recurrenceRuleId]);

    return {
      id: row.id,
      institutionId: row.institutionId,
      subjectOfferingId: row.subjectOfferingId,
      date: row.date,
      startTime: normalizeTime(row.startTime),
      endTime: normalizeTime(row.endTime),
      roomId: row.roomId,
      room: row.roomId ? roomMap.get(row.roomId) ?? null : null,
      sessionTypeId: row.sessionTypeId,
      sessionType: row.sessionTypeId ? sessionTypeMap.get(row.sessionTypeId) ?? null : null,
      recurrenceRuleId: row.recurrenceRuleId,
      recurrenceOccurrenceDate: row.recurrenceOccurrenceDate,
      recurrenceOrigin: row.recurrenceRuleId && row.recurrenceOccurrenceDate
        ? { recurrenceRuleId: row.recurrenceRuleId, occurrenceDate: row.recurrenceOccurrenceDate,
          originalStartTime: originMap.get(row.recurrenceRuleId)?.startTime ?? normalizeTime(row.startTime),
          originalEndTime: originMap.get(row.recurrenceRuleId)?.endTime ?? normalizeTime(row.endTime) }
        : null,
      location: row.location,
      notes: row.notes,
      status: row.status as "scheduled" | "cancelled",
      subject: { id: row.subjectId, code: row.subjectCode, name: row.subjectName },
      cohort: { id: row.cohortId, name: row.cohortName },
      term: { id: row.termId, name: row.termName },
      academicYear: { id: row.yearId, name: row.yearName },
      teachers: teacherMap.get(row.id) ?? [],
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  },

  // -----------------------------------------------------------------------
  // Detail — with caller scope (for read-only users)
  // -----------------------------------------------------------------------
  async findByIdForInstitutionScoped(
    id: string,
    institutionId: string,
    callerMembershipId: string,
  ): Promise<EnrichedScheduledSession | null> {
    const db = getDb();

    const rows = await db
      .select({
        id: scheduled_sessions.id,
        institutionId: scheduled_sessions.institution_id,
        subjectOfferingId: scheduled_sessions.subject_offering_id,
        date: scheduled_sessions.date,
        startTime: scheduled_sessions.start_time,
        endTime: scheduled_sessions.end_time,
        roomId: scheduled_sessions.room_id,
        sessionTypeId: scheduled_sessions.session_type_id,
        recurrenceRuleId: scheduled_sessions.recurrence_rule_id,
        recurrenceOccurrenceDate: scheduled_sessions.recurrence_occurrence_date,
        location: scheduled_sessions.location,
        notes: scheduled_sessions.notes,
        status: scheduled_sessions.status,
        createdAt: scheduled_sessions.created_at,
        updatedAt: scheduled_sessions.updated_at,
        subjectId: subjects.id,
        subjectCode: subjects.code,
        subjectName: subjects.name,
        cohortId: academic_cohorts.id,
        cohortName: academic_cohorts.name,
        termId: academic_terms.id,
        termName: academic_terms.name,
        yearId: academic_years.id,
        yearName: academic_years.name,
      })
      .from(scheduled_sessions)
      .innerJoin(
        subject_offerings,
        and(
          eq(subject_offerings.institution_id, scheduled_sessions.institution_id),
          eq(subject_offerings.id, scheduled_sessions.subject_offering_id),
        ),
      )
      .innerJoin(
        subjects,
        and(
          eq(subjects.institution_id, subject_offerings.institution_id),
          eq(subjects.id, subject_offerings.subject_id),
        ),
      )
      .innerJoin(
        academic_terms,
        and(
          eq(academic_terms.institution_id, subject_offerings.institution_id),
          eq(academic_terms.id, subject_offerings.academic_term_id),
        ),
      )
      .innerJoin(
        academic_years,
        and(
          eq(academic_years.institution_id, academic_terms.institution_id),
          eq(academic_years.id, academic_terms.academic_year_id),
        ),
      )
      .innerJoin(
        academic_cohorts,
        and(
          eq(academic_cohorts.institution_id, subject_offerings.institution_id),
          eq(academic_cohorts.id, subject_offerings.academic_cohort_id),
        ),
      )
      .where(
        and(
          eq(scheduled_sessions.id, id),
          eq(scheduled_sessions.institution_id, institutionId),
          sql`(
            EXISTS (
              SELECT 1 FROM ${offering_enrollments} oe
              WHERE oe.institution_id = ${institutionId}
                AND oe.institution_membership_id = ${callerMembershipId}
                AND oe.subject_offering_id = ${scheduled_sessions.subject_offering_id}
                AND oe.status = 'active'
            )
            OR EXISTS (
              SELECT 1 FROM ${scheduled_session_teachers} sst_self
              WHERE sst_self.institution_id = ${institutionId}
                AND sst_self.scheduled_session_id = ${scheduled_sessions.id}
                AND sst_self.institution_membership_id = ${callerMembershipId}
            )
          )`,
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    const teacherMap = await this.getTeachersForSessions(undefined, institutionId, [row.id]);
    const roomMap = await this.getRoomsByIds(undefined, institutionId, [row.roomId]);
    const sessionTypeMap = await this.getSessionTypesByIds(undefined, institutionId, [row.sessionTypeId]);
    const originMap = await this.getRecurrenceOriginsByRuleIds(undefined, institutionId, [row.recurrenceRuleId]);

    return {
      id: row.id,
      institutionId: row.institutionId,
      subjectOfferingId: row.subjectOfferingId,
      date: row.date,
      startTime: normalizeTime(row.startTime),
      endTime: normalizeTime(row.endTime),
      roomId: row.roomId,
      room: row.roomId ? roomMap.get(row.roomId) ?? null : null,
      sessionTypeId: row.sessionTypeId,
      sessionType: row.sessionTypeId ? sessionTypeMap.get(row.sessionTypeId) ?? null : null,
      recurrenceRuleId: row.recurrenceRuleId,
      recurrenceOccurrenceDate: row.recurrenceOccurrenceDate,
      recurrenceOrigin: row.recurrenceRuleId && row.recurrenceOccurrenceDate
        ? { recurrenceRuleId: row.recurrenceRuleId, occurrenceDate: row.recurrenceOccurrenceDate,
          originalStartTime: originMap.get(row.recurrenceRuleId)?.startTime ?? normalizeTime(row.startTime),
          originalEndTime: originMap.get(row.recurrenceRuleId)?.endTime ?? normalizeTime(row.endTime) }
        : null,
      location: row.location,
      notes: row.notes,
      status: row.status as "scheduled" | "cancelled",
      subject: { id: row.subjectId, code: row.subjectCode, name: row.subjectName },
      cohort: { id: row.cohortId, name: row.cohortName },
      term: { id: row.termId, name: row.termName },
      academicYear: { id: row.yearId, name: row.yearName },
      teachers: teacherMap.get(row.id) ?? [],
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  },

  // -----------------------------------------------------------------------
  // Raw session read (for service layer, no enrichment)
  // -----------------------------------------------------------------------
  async findRawByIdForInstitution(
    id: string,
    institutionId: string,
  ): Promise<ScheduledSessionRecord | null> {
    const db = getDb();

    const rows = await db
      .select({
        id: scheduled_sessions.id,
        institutionId: scheduled_sessions.institution_id,
        subjectOfferingId: scheduled_sessions.subject_offering_id,
        date: scheduled_sessions.date,
        startTime: scheduled_sessions.start_time,
        endTime: scheduled_sessions.end_time,
        roomId: scheduled_sessions.room_id,
        sessionTypeId: scheduled_sessions.session_type_id,
        recurrenceRuleId: scheduled_sessions.recurrence_rule_id,
        recurrenceOccurrenceDate: scheduled_sessions.recurrence_occurrence_date,
        location: scheduled_sessions.location,
        notes: scheduled_sessions.notes,
        status: scheduled_sessions.status,
        createdAt: scheduled_sessions.created_at,
        updatedAt: scheduled_sessions.updated_at,
      })
      .from(scheduled_sessions)
      .where(
        and(
          eq(scheduled_sessions.id, id),
          eq(scheduled_sessions.institution_id, institutionId),
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return {
      id: row.id,
      institutionId: row.institutionId,
      subjectOfferingId: row.subjectOfferingId,
      date: row.date,
      startTime: normalizeTime(row.startTime),
      endTime: normalizeTime(row.endTime),
      roomId: row.roomId,
      sessionTypeId: row.sessionTypeId,
      recurrenceRuleId: row.recurrenceRuleId,
      recurrenceOccurrenceDate: row.recurrenceOccurrenceDate,
      location: row.location,
      notes: row.notes,
      status: row.status as "scheduled" | "cancelled",
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  },

  // -----------------------------------------------------------------------
  // Row lock (SELECT FOR UPDATE)
  // -----------------------------------------------------------------------
  async findRawByIdForInstitutionLocked(
    db: DbExecutor | undefined,
    id: string,
    institutionId: string,
  ): Promise<ScheduledSessionRecord | null> {
    const client = selectExecutor(db);

    const rows = await client
      .select({
        id: scheduled_sessions.id,
        institutionId: scheduled_sessions.institution_id,
        subjectOfferingId: scheduled_sessions.subject_offering_id,
        date: scheduled_sessions.date,
        startTime: scheduled_sessions.start_time,
        endTime: scheduled_sessions.end_time,
        roomId: scheduled_sessions.room_id,
        sessionTypeId: scheduled_sessions.session_type_id,
        recurrenceRuleId: scheduled_sessions.recurrence_rule_id,
        recurrenceOccurrenceDate: scheduled_sessions.recurrence_occurrence_date,
        location: scheduled_sessions.location,
        notes: scheduled_sessions.notes,
        status: scheduled_sessions.status,
        createdAt: scheduled_sessions.created_at,
        updatedAt: scheduled_sessions.updated_at,
      })
      .from(scheduled_sessions)
      .where(
        and(
          eq(scheduled_sessions.id, id),
          eq(scheduled_sessions.institution_id, institutionId),
        ),
      )
      .for("update")
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return {
      id: row.id,
      institutionId: row.institutionId,
      subjectOfferingId: row.subjectOfferingId,
      date: row.date,
      startTime: normalizeTime(row.startTime),
      endTime: normalizeTime(row.endTime),
      roomId: row.roomId,
      sessionTypeId: row.sessionTypeId,
      recurrenceRuleId: row.recurrenceRuleId,
      recurrenceOccurrenceDate: row.recurrenceOccurrenceDate,
      location: row.location,
      notes: row.notes,
      status: row.status as "scheduled" | "cancelled",
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  },

  // -----------------------------------------------------------------------
  // Teacher bulk read
  // -----------------------------------------------------------------------
  async getTeachersForSessions(
    db: DbExecutor | undefined,
    institutionId: string,
    sessionIds: string[],
  ): Promise<Map<string, Array<{ membershipId: string; displayName: string | null; avatarUrl: string | null }>>> {
    if (sessionIds.length === 0) return new Map();

    const client = selectExecutor(db);

    const rows = await client
      .select({
        scheduledSessionId: scheduled_session_teachers.scheduled_session_id,
        membershipId: scheduled_session_teachers.institution_membership_id,
        displayName: application_users.display_name,
        avatarUrl: application_users.avatar_url,
      })
      .from(scheduled_session_teachers)
      .innerJoin(
        institution_memberships,
        and(
          eq(institution_memberships.institution_id, scheduled_session_teachers.institution_id),
          eq(institution_memberships.id, scheduled_session_teachers.institution_membership_id),
        ),
      )
      .innerJoin(
        application_users,
        eq(application_users.id, institution_memberships.user_id),
      )
      .where(
        and(
          eq(scheduled_session_teachers.institution_id, institutionId),
          inArray(scheduled_session_teachers.scheduled_session_id, sessionIds),
        ),
      );

    const map = new Map<string, Array<{ membershipId: string; displayName: string | null; avatarUrl: string | null }>>();
    for (const row of rows) {
      const existing = map.get(row.scheduledSessionId) ?? [];
      existing.push({
        membershipId: row.membershipId,
        displayName: row.displayName,
        avatarUrl: row.avatarUrl,
      });
      map.set(row.scheduledSessionId, existing);
    }

    return map;
  },

  async getRoomsByIds(db: DbExecutor | undefined, institutionId: string, roomIds: Array<string | null>) {
    const ids = [...new Set(roomIds.filter((id): id is string => id !== null))];
    const result = new Map<string, { id: string; name: string; code: string | null; building: string | null; floor: string | null; status: "active" | "archived" }>();
    if (!ids.length) return result;
    const rows = await selectExecutor(db).select({ id: rooms.id, name: rooms.name, code: rooms.code,
      building: rooms.building, floor: rooms.floor, status: rooms.status }).from(rooms)
      .where(and(eq(rooms.institution_id, institutionId), inArray(rooms.id, ids)));
    for (const row of rows) result.set(row.id, row);
    return result;
  },

  async getSessionTypesByIds(
    db: DbExecutor | undefined,
    institutionId: string,
    sessionTypeIds: Array<string | null>,
  ) {
    const ids = [...new Set(sessionTypeIds.filter((id): id is string => id !== null))];
    const result = new Map<string, { id: string; name: string; code: string | null; status: "active" | "archived" }>();
    if (!ids.length) return result;
    const rows = await selectExecutor(db).select({
      id: session_types.id,
      name: session_types.name,
      code: session_types.code,
      status: session_types.status,
    }).from(session_types).where(and(
      eq(session_types.institution_id, institutionId),
      inArray(session_types.id, ids),
    ));
    for (const row of rows) result.set(row.id, row);
    return result;
  },

  async getRecurrenceOriginsByRuleIds(
    db: DbExecutor | undefined,
    institutionId: string,
    ruleIds: Array<string | null>,
  ) {
    const ids = [...new Set(ruleIds.filter((id): id is string => id !== null))];
    const result = new Map<string, { startTime: string; endTime: string }>();
    if (!ids.length) return result;
    const rows = await selectExecutor(db).select({
      id: scheduled_session_recurrence_rules.id,
      startTime: scheduled_session_recurrence_rules.start_time,
      endTime: scheduled_session_recurrence_rules.end_time,
    }).from(scheduled_session_recurrence_rules).where(and(
      eq(scheduled_session_recurrence_rules.institution_id, institutionId),
      inArray(scheduled_session_recurrence_rules.id, ids),
    ));
    for (const row of rows) result.set(row.id, {
      startTime: normalizeTime(row.startTime),
      endTime: normalizeTime(row.endTime),
    });
    return result;
  },

  // -----------------------------------------------------------------------
  // Teacher link operations
  // -----------------------------------------------------------------------
  async getTeacherLinksForSession(
    institutionId: string,
    sessionId: string,
  ): Promise<ScheduledSessionTeacherRecord[]> {
    const db = getDb();

    return db
      .select({
        id: scheduled_session_teachers.id,
        institutionId: scheduled_session_teachers.institution_id,
        scheduledSessionId: scheduled_session_teachers.scheduled_session_id,
        institutionMembershipId: scheduled_session_teachers.institution_membership_id,
        createdAt: scheduled_session_teachers.created_at,
      })
      .from(scheduled_session_teachers)
      .where(
        and(
          eq(scheduled_session_teachers.institution_id, institutionId),
          eq(scheduled_session_teachers.scheduled_session_id, sessionId),
        ),
      );
  },

  async deleteTeacherLinksForSession(
    db: DbExecutor | undefined,
    institutionId: string,
    sessionId: string,
  ): Promise<void> {
    const client = selectExecutor(db);

    await client
      .delete(scheduled_session_teachers)
      .where(
        and(
          eq(scheduled_session_teachers.institution_id, institutionId),
          eq(scheduled_session_teachers.scheduled_session_id, sessionId),
        ),
      );
  },

  async createTeacherLinks(
    db: DbExecutor | undefined,
    institutionId: string,
    sessionId: string,
    membershipIds: string[],
  ): Promise<ScheduledSessionTeacherRecord[]> {
    if (membershipIds.length === 0) return [];

    const client = selectExecutor(db);

    const values = membershipIds.map((membershipId) => ({
      institution_id: institutionId,
      scheduled_session_id: sessionId,
      institution_membership_id: membershipId,
    }));

    return client
      .insert(scheduled_session_teachers)
      .values(values)
      .returning({
        id: scheduled_session_teachers.id,
        institutionId: scheduled_session_teachers.institution_id,
        scheduledSessionId: scheduled_session_teachers.scheduled_session_id,
        institutionMembershipId: scheduled_session_teachers.institution_membership_id,
        createdAt: scheduled_session_teachers.created_at,
      });
  },

  // -----------------------------------------------------------------------
  // Conflict queries
  // -----------------------------------------------------------------------
  async checkDuplicate(db: DbExecutor | undefined, institutionId: string, subjectOfferingId: string,
    date: string, startTime: string, excludeSessionId?: string): Promise<boolean> {
    const conditions = [eq(scheduled_sessions.institution_id, institutionId),
      eq(scheduled_sessions.subject_offering_id, subjectOfferingId), eq(scheduled_sessions.date, date),
      eq(scheduled_sessions.start_time, startTime)];
    if (excludeSessionId) conditions.push(sql`${scheduled_sessions.id} != ${excludeSessionId}`);
    const rows = await selectExecutor(db).select({ id: scheduled_sessions.id }).from(scheduled_sessions)
      .where(and(...conditions)).limit(1);
    return rows.length > 0;
  },

  async checkCohortConflict(
    db: DbExecutor | undefined,
    institutionId: string,
    subjectOfferingId: string,
    date: string,
    startTime: string,
    endTime: string,
    excludeSessionId: string,
  ): Promise<boolean> {
    const client = selectExecutor(db);

    // Get cohort from offering
    const offeringRows = await client
      .select({ academicCohortId: subject_offerings.academic_cohort_id })
      .from(subject_offerings)
      .where(
        and(
          eq(subject_offerings.institution_id, institutionId),
          eq(subject_offerings.id, subjectOfferingId),
        ),
      )
      .limit(1);

    if (offeringRows.length === 0 || !offeringRows[0]) return false;
    const cohortId = offeringRows[0].academicCohortId;

    // Find overlapping sessions for same cohort
    const result = await client
      .select({ id: scheduled_sessions.id })
      .from(scheduled_sessions)
      .innerJoin(
        subject_offerings,
        and(
          eq(subject_offerings.institution_id, scheduled_sessions.institution_id),
          eq(subject_offerings.id, scheduled_sessions.subject_offering_id),
        ),
      )
      .where(
        and(
          eq(scheduled_sessions.institution_id, institutionId),
          eq(subject_offerings.academic_cohort_id, cohortId),
          eq(scheduled_sessions.date, date),
          eq(scheduled_sessions.status, "scheduled"),
          sql`${scheduled_sessions.id} != ${excludeSessionId}`,
          sql`${scheduled_sessions.start_time} < ${endTime}`,
          sql`${scheduled_sessions.end_time} > ${startTime}`,
        ),
      )
      .limit(1);

    return result.length > 0;
  },

  async checkTeacherConflict(
    db: DbExecutor | undefined,
    institutionId: string,
    membershipIds: string[],
    date: string,
    startTime: string,
    endTime: string,
    excludeSessionId: string,
  ): Promise<string[]> {
    if (membershipIds.length === 0) return [];

    const client = selectExecutor(db);

    const result = await client
      .select({ membershipId: scheduled_session_teachers.institution_membership_id })
      .from(scheduled_session_teachers)
      .innerJoin(
        scheduled_sessions,
        and(
          eq(scheduled_sessions.institution_id, scheduled_session_teachers.institution_id),
          eq(scheduled_sessions.id, scheduled_session_teachers.scheduled_session_id),
        ),
      )
      .where(
        and(
          eq(scheduled_session_teachers.institution_id, institutionId),
          inArray(scheduled_session_teachers.institution_membership_id, membershipIds),
          eq(scheduled_sessions.date, date),
          eq(scheduled_sessions.status, "scheduled"),
          sql`${scheduled_sessions.id} != ${excludeSessionId}`,
          sql`${scheduled_sessions.start_time} < ${endTime}`,
          sql`${scheduled_sessions.end_time} > ${startTime}`,
        ),
      );

    return [...new Set(result.map((r) => r.membershipId))];
  },

  // -----------------------------------------------------------------------
  // Advisory locks
  // -----------------------------------------------------------------------
  async acquireAdvisoryLocks(db: DbExecutor | undefined, lockDomains: string[]): Promise<void> {
    if (lockDomains.length === 0) return;

    const client = selectExecutor(db);

    // Sort deterministically by domain text to prevent deadlocks
    const sorted = [...lockDomains].sort();

    // PostgreSQL computes the lock key via hashtextextended(domain, 0)
    const domainValues = sorted.map((d) => `('${d.replace(/'/g, "''")}')`).join(", ");
    await client.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(domain_text, 0)) FROM (VALUES ${sql.raw(domainValues)}) AS t(domain_text)`);
  },

  // -----------------------------------------------------------------------
  // Bulk validation queries
  // -----------------------------------------------------------------------
  async validateMemberships(
    db: DbExecutor | undefined,
    institutionId: string,
    membershipIds: string[],
  ): Promise<Map<string, { id: string; status: string }>> {
    if (membershipIds.length === 0) return new Map();

    const client = selectExecutor(db);

    const rows = await client
      .select({
        id: institution_memberships.id,
        status: institution_memberships.status,
      })
      .from(institution_memberships)
      .where(
        and(
          eq(institution_memberships.institution_id, institutionId),
          inArray(institution_memberships.id, membershipIds),
        ),
      );

    const map = new Map<string, { id: string; status: string }>();
    for (const row of rows) {
      map.set(row.id, { id: row.id, status: row.status });
    }
    return map;
  },

  async validateTeachingAssignments(
    db: DbExecutor | undefined,
    institutionId: string,
    membershipIds: string[],
    subjectOfferingId: string,
  ): Promise<Set<string>> {
    if (membershipIds.length === 0) return new Set();

    const client = selectExecutor(db);

    const rows = await client
      .select({ membershipId: teaching_assignments.institution_membership_id })
      .from(teaching_assignments)
      .where(
        and(
          eq(teaching_assignments.institution_id, institutionId),
          inArray(teaching_assignments.institution_membership_id, membershipIds),
          eq(teaching_assignments.subject_offering_id, subjectOfferingId),
        ),
      );

    return new Set(rows.map((r) => r.membershipId));
  },

  // -----------------------------------------------------------------------
  // Insert / Update / Delete
  // -----------------------------------------------------------------------
  async create(
    db: DbExecutor | undefined,
    data: {
    institution_id: string;
    subject_offering_id: string;
    date: string;
    start_time: string;
    end_time: string;
    room_id?: string | null;
    session_type_id?: string | null;
    location?: string | null;
    notes?: string | null;
  }): Promise<ScheduledSessionRecord> {
    const client = selectExecutor(db);

    const rows = await client
      .insert(scheduled_sessions)
      .values({
        institution_id: data.institution_id,
        subject_offering_id: data.subject_offering_id,
        date: data.date,
        start_time: data.start_time,
        end_time: data.end_time,
        room_id: data.room_id,
        session_type_id: data.session_type_id,
        location: data.location,
        notes: data.notes,
      })
      .returning({
        id: scheduled_sessions.id,
        institutionId: scheduled_sessions.institution_id,
        subjectOfferingId: scheduled_sessions.subject_offering_id,
        date: scheduled_sessions.date,
        startTime: scheduled_sessions.start_time,
        endTime: scheduled_sessions.end_time,
        roomId: scheduled_sessions.room_id,
        sessionTypeId: scheduled_sessions.session_type_id,
        recurrenceRuleId: scheduled_sessions.recurrence_rule_id,
        recurrenceOccurrenceDate: scheduled_sessions.recurrence_occurrence_date,
        location: scheduled_sessions.location,
        notes: scheduled_sessions.notes,
        status: scheduled_sessions.status,
        createdAt: scheduled_sessions.created_at,
        updatedAt: scheduled_sessions.updated_at,
      });

    const row = rows[0];
    if (!row) throw new Error("Failed to create scheduled session");

    return {
      id: row.id,
      institutionId: row.institutionId,
      subjectOfferingId: row.subjectOfferingId,
      date: row.date,
      startTime: normalizeTime(row.startTime),
      endTime: normalizeTime(row.endTime),
      roomId: row.roomId,
      sessionTypeId: row.sessionTypeId,
      recurrenceRuleId: row.recurrenceRuleId,
      recurrenceOccurrenceDate: row.recurrenceOccurrenceDate,
      location: row.location,
      notes: row.notes,
      status: row.status as "scheduled" | "cancelled",
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  },

  async update(
    db: DbExecutor | undefined,
    id: string,
    institutionId: string,
    data: {
      date?: string;
      start_time?: string;
      end_time?: string;
      room_id?: string | null;
      session_type_id?: string | null;
      location?: string | null;
      notes?: string | null;
      status?: "scheduled" | "cancelled";
    },
  ): Promise<ScheduledSessionRecord | null> {
    const client = selectExecutor(db);

    const rows = await client
      .update(scheduled_sessions)
      .set(data)
      .where(
        and(
          eq(scheduled_sessions.id, id),
          eq(scheduled_sessions.institution_id, institutionId),
        ),
      )
      .returning({
        id: scheduled_sessions.id,
        institutionId: scheduled_sessions.institution_id,
        subjectOfferingId: scheduled_sessions.subject_offering_id,
        date: scheduled_sessions.date,
        startTime: scheduled_sessions.start_time,
        endTime: scheduled_sessions.end_time,
        roomId: scheduled_sessions.room_id,
        sessionTypeId: scheduled_sessions.session_type_id,
        recurrenceRuleId: scheduled_sessions.recurrence_rule_id,
        recurrenceOccurrenceDate: scheduled_sessions.recurrence_occurrence_date,
        location: scheduled_sessions.location,
        notes: scheduled_sessions.notes,
        status: scheduled_sessions.status,
        createdAt: scheduled_sessions.created_at,
        updatedAt: scheduled_sessions.updated_at,
      });

    const row = rows[0];
    if (!row) return null;

    return {
      id: row.id,
      institutionId: row.institutionId,
      subjectOfferingId: row.subjectOfferingId,
      date: row.date,
      startTime: normalizeTime(row.startTime),
      endTime: normalizeTime(row.endTime),
      roomId: row.roomId,
      sessionTypeId: row.sessionTypeId,
      recurrenceRuleId: row.recurrenceRuleId,
      recurrenceOccurrenceDate: row.recurrenceOccurrenceDate,
      location: row.location,
      notes: row.notes,
      status: row.status as "scheduled" | "cancelled",
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  },

  async delete(db: DbExecutor | undefined, id: string, institutionId: string): Promise<boolean> {
    const client = selectExecutor(db);

    // Delete teacher links first
    await client
      .delete(scheduled_session_teachers)
      .where(
        and(
          eq(scheduled_session_teachers.institution_id, institutionId),
          eq(scheduled_session_teachers.scheduled_session_id, id),
        ),
      );

    // Delete session
    const result = await client
      .delete(scheduled_sessions)
      .where(
        and(
          eq(scheduled_sessions.id, id),
          eq(scheduled_sessions.institution_id, institutionId),
        ),
      )
      .returning({ id: scheduled_sessions.id });

    return result.length > 0;
  },

  // -----------------------------------------------------------------------
  // Offering / subject / term / year / cohort lookups
  // -----------------------------------------------------------------------
  async getOfferingContext(
    db: DbExecutor | undefined,
    institutionId: string,
    subjectOfferingId: string,
  ): Promise<{
    offering: { id: string; status: string };
    subject: { id: string; status: string };
    term: { id: string; name: string; startDate: string; endDate: string; status: string };
    year: { id: string; name: string; status: string };
    cohort: { id: string; name: string; status: string };
  } | null> {
    const client = selectExecutor(db);

    const rows = await client
      .select({
        offeringId: subject_offerings.id,
        offeringStatus: subject_offerings.status,
        subjectId: subjects.id,
        subjectStatus: subjects.status,
        termId: academic_terms.id,
        termName: academic_terms.name,
        termStartDate: academic_terms.start_date,
        termEndDate: academic_terms.end_date,
        termStatus: academic_terms.status,
        yearId: academic_years.id,
        yearName: academic_years.name,
        yearStatus: academic_years.status,
        cohortId: academic_cohorts.id,
        cohortName: academic_cohorts.name,
        cohortStatus: academic_cohorts.status,
      })
      .from(subject_offerings)
      .innerJoin(
        subjects,
        and(
          eq(subjects.institution_id, subject_offerings.institution_id),
          eq(subjects.id, subject_offerings.subject_id),
        ),
      )
      .innerJoin(
        academic_terms,
        and(
          eq(academic_terms.institution_id, subject_offerings.institution_id),
          eq(academic_terms.id, subject_offerings.academic_term_id),
        ),
      )
      .innerJoin(
        academic_years,
        and(
          eq(academic_years.institution_id, academic_terms.institution_id),
          eq(academic_years.id, academic_terms.academic_year_id),
        ),
      )
      .innerJoin(
        academic_cohorts,
        and(
          eq(academic_cohorts.institution_id, subject_offerings.institution_id),
          eq(academic_cohorts.id, subject_offerings.academic_cohort_id),
        ),
      )
      .where(
        and(
          eq(subject_offerings.institution_id, institutionId),
          eq(subject_offerings.id, subjectOfferingId),
        ),
      )
      .limit(1);

    const row = rows[0];
    if (!row) return null;

    return {
      offering: { id: row.offeringId, status: row.offeringStatus },
      subject: { id: row.subjectId, status: row.subjectStatus },
      term: {
        id: row.termId,
        name: row.termName,
        startDate: row.termStartDate,
        endDate: row.termEndDate,
        status: row.termStatus,
      },
      year: { id: row.yearId, name: row.yearName, status: row.yearStatus },
      cohort: { id: row.cohortId, name: row.cohortName, status: row.cohortStatus },
    };
  },
};
