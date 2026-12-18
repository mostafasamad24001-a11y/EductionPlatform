import type { RecurrenceOccurrenceHistoryItem } from "@education-template/shared";
import type { DbExecutor } from "./scheduled-session.repository.js";
import { canonicalizeRecurrence } from "./recurrence-canonical.js";
import { expandRecurrence } from "./recurrence-expansion.js";
import { recurrenceExceptionRepository } from "./recurrence-exception.repository.js";
import { classifyRecurrenceState } from "./recurrence-exception-reconciliation.js";
import { recurrenceRepository, type RuleSummaryRow } from "./recurrence.repository.js";

export async function buildRecurrenceOccurrenceHistory(
  db: DbExecutor,
  rule: RuleSummaryRow,
  weekdays: number[],
): Promise<RecurrenceOccurrenceHistoryItem[]> {
  const intendedDates = expandRecurrence(canonicalizeRecurrence({
    subjectOfferingId: rule.subjectOfferingId,
    frequency: "weekly",
    intervalWeeks: rule.intervalWeeks,
    weekdays,
    startsOn: rule.startsOn,
    termination: rule.endsOn
      ? { type: "endsOn", endsOn: rule.endsOn }
      : { type: "occurrenceCount", occurrenceCount: rule.occurrenceCount! },
    startTime: rule.startTime.slice(0, 5),
    endTime: rule.endTime.slice(0, 5),
    teacherMembershipIds: [],
    roomId: rule.roomId,
    sessionTypeId: rule.sessionTypeId,
    location: rule.location,
    notes: rule.notes,
  }));
  const [sessions, exceptions, ruleTeachers] = await Promise.all([
    recurrenceExceptionRepository.sessionsForRule(db, rule.institutionId, rule.id),
    recurrenceExceptionRepository.listForRule(db, rule.institutionId, rule.id),
    recurrenceRepository.teacherSummaries(db, rule.institutionId, rule.id),
  ]);
  const teachers = await recurrenceExceptionRepository.teacherIdsForSessions(
    db,
    rule.institutionId,
    sessions.map((session) => session.id),
  );
  const sessionMap = new Map(sessions.filter((session) => session.occurrenceDate)
    .map((session) => [session.occurrenceDate!, session]));
  const exceptionMap = new Map(exceptions.map((item) => [item.occurrenceDate, item.kind]));

  const items: RecurrenceOccurrenceHistoryItem[] = [];
  for (const occurrenceDate of intendedDates) {
    const session = sessionMap.get(occurrenceDate);
    if (session) {
      const derived = classifyRecurrenceState({
        id: session.id,
        institutionId: rule.institutionId,
        subjectOfferingId: rule.subjectOfferingId,
        date: session.date,
        startTime: session.startTime.slice(0, 5),
        endTime: session.endTime.slice(0, 5),
        roomId: session.roomId,
        sessionTypeId: session.sessionTypeId,
        recurrenceRuleId: rule.id,
        recurrenceOccurrenceDate: occurrenceDate,
        location: session.location,
        notes: session.notes,
        status: session.status,
        createdAt: new Date(0),
        updatedAt: new Date(0),
      }, teachers.get(session.id) ?? [], rule, ruleTeachers.map((teacher) => teacher.membershipId));
      items.push({
        occurrenceDate,
        scheduledSessionId: session.id,
        currentDate: session.date,
        currentStartTime: session.startTime.slice(0, 5),
        currentEndTime: session.endTime.slice(0, 5),
        state: derived ?? "normal",
      });
      continue;
    }
    items.push({
      occurrenceDate,
      scheduledSessionId: null,
      currentDate: null,
      currentStartTime: null,
      currentEndTime: null,
      state: exceptionMap.get(occurrenceDate) === "deleted" ? "deleted" : "untracked_missing",
    });
  }
  return items;
}
