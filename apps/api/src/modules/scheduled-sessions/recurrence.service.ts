import type { CreateRecurrenceResponse, RecurrencePreviewResponse, RecurrenceRuleDetail, RecurrenceRuleSummary } from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";
import {
  AcademicArchivedParentError, AppError, BadRequestError, InstitutionMembershipNotFoundError,
  ScheduledSessionCohortConflictError, ScheduledSessionDuplicateError, ScheduledSessionOutsideTermError,
  ScheduledSessionRecurrenceIdempotencyKeyReusedError, ScheduledSessionRecurrenceOccurrenceLimitExceededError,
  ScheduledSessionRecurrenceRuleNotFoundError, ScheduledSessionTeacherConflictError,
  ScheduledSessionTimeRangeInvalidError, SubjectOfferingNotFoundError, TeachingAssignmentNotFoundError,
  ScheduledSessionRoomConflictError,
} from "../../lib/errors/app-errors.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import type { DbExecutor } from "./scheduled-session.repository.js";
import { scheduledSessionRepository } from "./scheduled-session.repository.js";
import { canonicalizeRecurrence, recurrenceDefinitionsEqual, type CanonicalRecurrenceDefinition } from "./recurrence-canonical.js";
import { expandRecurrence, RecurrenceLimitError } from "./recurrence-expansion.js";
import { recurrenceGenerationRepository, type ConflictSets } from "./recurrence-generation.repository.js";
import { recurrenceRepository, type RuleRow, type RuleSummaryRow } from "./recurrence.repository.js";
import { requireActiveRoom, requireActiveRoomLocked } from "../rooms/room.service.js";
import { requireActiveSessionType, requireActiveSessionTypeLocked } from "../session-types/session-type.service.js";
import { buildRecurrenceOccurrenceHistory } from "./recurrence-occurrence-history.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { recurrenceRuleMetadata } from "../audit-logs/audit-log.metadata.js";
import { publishScheduleChanged } from "../../realtime/realtime-publisher.js";

function toCanonical(row: RuleRow, weekdays: number[], teacherMembershipIds: string[]): CanonicalRecurrenceDefinition {
  return canonicalizeRecurrence({
    subjectOfferingId: row.subjectOfferingId, frequency: "weekly", intervalWeeks: row.intervalWeeks,
    weekdays, startsOn: row.startsOn,
    termination: row.endsOn ? { type: "endsOn", endsOn: row.endsOn } : { type: "occurrenceCount", occurrenceCount: row.occurrenceCount! },
    startTime: row.startTime.slice(0, 5), endTime: row.endTime.slice(0, 5), teacherMembershipIds,
    location: row.location, notes: row.notes,
    roomId: row.roomId,
    sessionTypeId: row.sessionTypeId,
  });
}

function toSummary(row: RuleSummaryRow, weekdays: number[]): RecurrenceRuleSummary {
  return {
    id: row.id, subjectOfferingId: row.subjectOfferingId, subject: row.subject, cohort: row.cohort,
    term: row.term, academicYear: row.academicYear, frequency: "weekly", intervalWeeks: row.intervalWeeks,
    weekdays, startsOn: row.startsOn,
    termination: row.endsOn ? { type: "endsOn", endsOn: row.endsOn } : { type: "occurrenceCount", occurrenceCount: row.occurrenceCount! },
    startTime: row.startTime.slice(0, 5), endTime: row.endTime.slice(0, 5), location: row.location,
    notes: row.notes, generatedOccurrenceCount: row.generatedOccurrenceCount,
    roomId: row.roomId, room: row.room,
    sessionTypeId: row.sessionTypeId, sessionType: row.sessionType,
    createdAt: row.createdAt.toISOString(), generatedAt: row.generatedAt.toISOString(),
  };
}

async function loadDetail(db: DbExecutor, institutionId: string, id: string): Promise<RecurrenceRuleDetail> {
  const row = await recurrenceRepository.detail(db, institutionId, id);
  if (!row) throw new ScheduledSessionRecurrenceRuleNotFoundError();
  const [weekdays, teachers] = await Promise.all([
    recurrenceRepository.getWeekdays(db, institutionId, [id]),
    recurrenceRepository.teacherSummaries(db, institutionId, id),
  ]);
  const ruleWeekdays = weekdays.get(id) ?? [];
  const occurrences = await buildRecurrenceOccurrenceHistory(db, row, ruleWeekdays);
  return { ...toSummary(row, ruleWeekdays), teachers, occurrences };
}

function expand(definition: CanonicalRecurrenceDefinition): string[] {
  try { return expandRecurrence(definition); }
  catch (error) {
    if (error instanceof RecurrenceLimitError) throw new ScheduledSessionRecurrenceOccurrenceLimitExceededError();
    throw error;
  }
}

async function validateNew(db: DbExecutor, institutionId: string, definition: CanonicalRecurrenceDefinition, lockRoom = false) {
  if (definition.startTime >= definition.endTime) throw new ScheduledSessionTimeRangeInvalidError();
  const context = await scheduledSessionRepository.getOfferingContext(db, institutionId, definition.subjectOfferingId);
  if (!context) throw new SubjectOfferingNotFoundError();
  for (const [label, status] of [["Subject offering", context.offering.status], ["Subject", context.subject.status], ["Academic term", context.term.status], ["Academic cohort", context.cohort.status], ["Academic year", context.year.status]] as const) {
    if (status !== "active") throw new AcademicArchivedParentError(label);
  }
  const dates = expand(definition);
  if (dates[0]! < context.term.startDate || dates[dates.length - 1]! > context.term.endDate) throw new ScheduledSessionOutsideTermError();
  const memberships = await scheduledSessionRepository.validateMemberships(db, institutionId, definition.teacherMembershipIds);
  for (const id of definition.teacherMembershipIds) {
    const member = memberships.get(id);
    if (!member) throw new InstitutionMembershipNotFoundError();
    if (member.status !== "active") throw new BadRequestError("Cannot assign inactive membership to session", "INSTITUTION_MEMBERSHIP_INACTIVE");
  }
  const assignments = await scheduledSessionRepository.validateTeachingAssignments(db, institutionId, definition.teacherMembershipIds, definition.subjectOfferingId);
  if (definition.teacherMembershipIds.some((id) => !assignments.has(id))) throw new TeachingAssignmentNotFoundError();
  if (definition.roomId) {
    if (lockRoom) await requireActiveRoomLocked(db, institutionId, definition.roomId);
    else await requireActiveRoom(db, institutionId, definition.roomId);
  }
  if (definition.sessionTypeId) {
    if (lockRoom) await requireActiveSessionTypeLocked(db, institutionId, definition.sessionTypeId);
    else await requireActiveSessionType(db, institutionId, definition.sessionTypeId);
  }
  return { context, dates };
}

function findConflicts(db: DbExecutor, institutionId: string, definition: CanonicalRecurrenceDefinition, cohortId: string, dates: string[]): Promise<ConflictSets> {
  return recurrenceGenerationRepository.findConflicts(db, {
    institutionId, subjectOfferingId: definition.subjectOfferingId, cohortId, dates,
    startTime: definition.startTime, endTime: definition.endTime, teacherIds: definition.teacherMembershipIds,
    roomId: definition.roomId,
  });
}

export const recurrenceService = {
  async preview(institutionId: string, definition: CanonicalRecurrenceDefinition): Promise<RecurrencePreviewResponse> {
    const db = getDb();
    const { context, dates } = await validateNew(db, institutionId, definition);
    const found = await findConflicts(db, institutionId, definition, context.cohort.id, dates);
    const occurrences = dates.map((date) => ({ date, conflicts: (["duplicate", "cohort", "teacher", "room"] as const).filter((kind) => found[kind].has(date)) }));
    return { occurrenceCount: occurrences.length, canGenerate: occurrences.every((item) => item.conflicts.length === 0), occurrences };
  },
  async create(institutionId: string, idempotencyKey: string, definition: CanonicalRecurrenceDefinition, actor: ActorContext): Promise<CreateRecurrenceResponse> {
    try {
      const result = await getDb().transaction(async (tx) => {
        await recurrenceRepository.acquireIdempotencyLock(tx, institutionId, idempotencyKey);
        const existing = await recurrenceRepository.findByIdempotencyKey(tx, institutionId, idempotencyKey);
        if (existing) {
          const [weekdayMap, teachers, scheduledSessionIds] = await Promise.all([
            recurrenceRepository.getWeekdays(tx, institutionId, [existing.id]),
            recurrenceRepository.teacherSummaries(tx, institutionId, existing.id),
            recurrenceRepository.getCurrentSessionIds(tx, institutionId, existing.id),
          ]);
          const weekdays = weekdayMap.get(existing.id) ?? [];
          if (!recurrenceDefinitionsEqual(definition, toCanonical(existing, weekdays, teachers.map((teacher) => teacher.membershipId)))) throw new ScheduledSessionRecurrenceIdempotencyKeyReusedError();
          const recurrenceRule = { ...toSummary(existing, weekdays), teachers, occurrences: [] };
          return { recurrenceRule, scheduledSessionIds, generatedOccurrenceCount: existing.generatedOccurrenceCount, idempotentReplay: true };
        }
        const { context, dates } = await validateNew(tx, institutionId, definition, true);
        const domains = dates.flatMap((date) => [`scheduled-session:cohort:${institutionId}:${date}:${context.cohort.id}`, ...definition.teacherMembershipIds.map((id) => `scheduled-session:teacher:${institutionId}:${date}:${id}`), ...(definition.roomId ? [`scheduled-session:room:${institutionId}:${date}:${definition.roomId}`] : [])]);
        await scheduledSessionRepository.acquireAdvisoryLocks(tx, [...new Set(domains)]);
        const found = await findConflicts(tx, institutionId, definition, context.cohort.id, dates);
        if (found.duplicate.size) throw new ScheduledSessionDuplicateError();
        if (found.cohort.size) throw new ScheduledSessionCohortConflictError();
        if (found.teacher.size) throw new ScheduledSessionTeacherConflictError();
        if (found.room.size) throw new ScheduledSessionRoomConflictError();
        const rule = await recurrenceRepository.createRule(tx, {
          institution_id: institutionId, subject_offering_id: definition.subjectOfferingId, idempotency_key: idempotencyKey,
          frequency: "weekly", interval_weeks: definition.intervalWeeks, starts_on: definition.startsOn,
          ends_on: definition.termination.type === "endsOn" ? definition.termination.endsOn : null,
          occurrence_count: definition.termination.type === "occurrenceCount" ? definition.termination.occurrenceCount : null,
          start_time: definition.startTime, end_time: definition.endTime, location: definition.location, notes: definition.notes,
          room_id: definition.roomId,
          session_type_id: definition.sessionTypeId,
          generated_occurrence_count: dates.length,
        });
        await recurrenceRepository.insertWeekdays(tx, institutionId, rule.id, definition.weekdays);
        await recurrenceRepository.insertTeachers(tx, institutionId, rule.id, definition.teacherMembershipIds);
        const sessions = await recurrenceGenerationRepository.insertSessions(tx, { institutionId, ruleId: rule.id, subjectOfferingId: definition.subjectOfferingId, dates, startTime: definition.startTime, endTime: definition.endTime, location: definition.location, notes: definition.notes, roomId: definition.roomId, sessionTypeId: definition.sessionTypeId });
        if (sessions.length !== dates.length) throw new Error("Generated session count mismatch");
        await recurrenceGenerationRepository.insertSessionTeachers(tx, institutionId, sessions, definition.teacherMembershipIds);
        const detail = await loadDetail(tx, institutionId, rule.id);
        if (actor) {
          await appendAuditEvent(tx, actor, {
            action: "recurrence_rule.create",
            targetEntity: "recurrence_rule",
            targetEntityId: rule.id,
            targetLabel: null,
            metadata: recurrenceRuleMetadata("weekly"),
          });
        }
        return { recurrenceRule: detail, scheduledSessionIds: sessions.map((item) => item.id), generatedOccurrenceCount: dates.length, idempotentReplay: false };
      });

      // One tenant-wide hint for the whole generated batch, published only
      // after the transaction resolved. A replayed idempotency key changed
      // nothing, so it emits nothing.
      if (!result.idempotentReplay) {
        publishScheduleChanged({ institutionId, resourceId: result.recurrenceRule.id });
      }
      return result;
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw mapPgError(error);
    }
  },
  async list(institutionId: string, limit: number, offset: number) {
    const db = getDb();
    const rows = await recurrenceRepository.list(db, institutionId, limit, offset);
    const visible = rows.slice(0, limit);
    const weekdays = await recurrenceRepository.getWeekdays(db, institutionId, visible.map((row) => row.id));
    return { recurrenceRules: visible.map((row) => toSummary(row, weekdays.get(row.id) ?? [])), hasMore: rows.length > limit };
  },
  async detail(institutionId: string, id: string) { return loadDetail(getDb(), institutionId, id); },
};
