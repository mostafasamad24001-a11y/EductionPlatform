import type { DbExecutor, ScheduledSessionRecord } from "./scheduled-session.repository.js";
import { recurrenceExceptionRepository, type RecurrenceExceptionKind } from "./recurrence-exception.repository.js";
import { recurrenceRepository } from "./recurrence.repository.js";
import type { RuleRow } from "./recurrence.repository.js";

function normalizeText(value: string | null): string | null {
  const normalized = value?.trim() ?? "";
  return normalized ? normalized : null;
}

function sameSet(left: string[], right: string[]): boolean {
  const a = [...new Set(left)].sort();
  const b = [...new Set(right)].sort();
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

export function classifyRecurrenceState(
  session: ScheduledSessionRecord,
  teacherMembershipIds: string[],
  rule: RuleRow,
  ruleTeacherMembershipIds: string[],
): RecurrenceExceptionKind | null {
  if (session.status === "cancelled") return "cancelled";
  if (session.date !== session.recurrenceOccurrenceDate ||
      session.startTime !== rule.startTime.slice(0, 5) ||
      session.endTime !== rule.endTime.slice(0, 5)) return "rescheduled";
  if (!sameSet(teacherMembershipIds, ruleTeacherMembershipIds) ||
      session.roomId !== rule.roomId ||
      session.sessionTypeId !== rule.sessionTypeId ||
      normalizeText(session.location) !== normalizeText(rule.location) ||
      normalizeText(session.notes) !== normalizeText(rule.notes)) return "modified";
  return null;
}

export async function reconcileRecurrenceException(
  db: DbExecutor,
  session: ScheduledSessionRecord,
  teacherMembershipIds: string[],
) {
  if (!session.recurrenceRuleId || !session.recurrenceOccurrenceDate) return;
  const rule = await recurrenceRepository.detail(db, session.institutionId, session.recurrenceRuleId);
  if (!rule) return;
  const ruleTeachers = await recurrenceRepository.teacherSummaries(db, session.institutionId, rule.id);
  const kind = classifyRecurrenceState(
    session,
    teacherMembershipIds,
    rule,
    ruleTeachers.map((teacher) => teacher.membershipId),
  );
  if (kind) {
    await recurrenceExceptionRepository.upsert(db, {
      institutionId: session.institutionId,
      recurrenceRuleId: session.recurrenceRuleId,
      occurrenceDate: session.recurrenceOccurrenceDate,
      kind,
    });
  } else {
    await recurrenceExceptionRepository.remove(
      db,
      session.institutionId,
      session.recurrenceRuleId,
      session.recurrenceOccurrenceDate,
    );
  }
}
