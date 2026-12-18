import type { RecurrenceDefinition } from "@education-template/shared";

export interface CanonicalRecurrenceDefinition {
  subjectOfferingId: string;
  frequency: "weekly";
  intervalWeeks: number;
  weekdays: number[];
  startsOn: string;
  termination: { type: "endsOn"; endsOn: string } | { type: "occurrenceCount"; occurrenceCount: number };
  startTime: string;
  endTime: string;
  teacherMembershipIds: string[];
  roomId: string | null;
  sessionTypeId: string | null;
  location: string | null;
  notes: string | null;
}

function normalizeText(value: string | null | undefined): string | null {
  const normalized = value?.trim() ?? "";
  return normalized.length > 0 ? normalized : null;
}

export function canonicalizeRecurrence(
  definition: RecurrenceDefinition,
): CanonicalRecurrenceDefinition {
  return {
    subjectOfferingId: definition.subjectOfferingId,
    frequency: "weekly",
    intervalWeeks: definition.intervalWeeks,
    weekdays: [...new Set(definition.weekdays)].sort((a, b) => a - b),
    startsOn: definition.startsOn,
    termination: definition.termination.type === "endsOn"
      ? { type: "endsOn", endsOn: definition.termination.endsOn }
      : { type: "occurrenceCount", occurrenceCount: definition.termination.occurrenceCount },
    startTime: definition.startTime,
    endTime: definition.endTime,
    teacherMembershipIds: [...new Set(definition.teacherMembershipIds ?? [])].sort(),
    roomId: definition.roomId ?? null,
    sessionTypeId: definition.sessionTypeId ?? null,
    location: normalizeText(definition.location),
    notes: normalizeText(definition.notes),
  };
}

export function recurrenceDefinitionsEqual(
  left: CanonicalRecurrenceDefinition,
  right: CanonicalRecurrenceDefinition,
): boolean {
  if (
    left.subjectOfferingId !== right.subjectOfferingId ||
    left.frequency !== right.frequency ||
    left.intervalWeeks !== right.intervalWeeks ||
    left.startsOn !== right.startsOn ||
    left.startTime !== right.startTime ||
    left.endTime !== right.endTime ||
    left.roomId !== right.roomId ||
    left.sessionTypeId !== right.sessionTypeId ||
    left.location !== right.location ||
    left.notes !== right.notes ||
    left.termination.type !== right.termination.type ||
    left.weekdays.length !== right.weekdays.length ||
    left.teacherMembershipIds.length !== right.teacherMembershipIds.length
  ) return false;
  if (!left.weekdays.every((value, index) => value === right.weekdays[index])) return false;
  if (!left.teacherMembershipIds.every((value, index) => value === right.teacherMembershipIds[index])) return false;
  return left.termination.type === "endsOn" && right.termination.type === "endsOn"
    ? left.termination.endsOn === right.termination.endsOn
    : left.termination.type === "occurrenceCount" && right.termination.type === "occurrenceCount"
      && left.termination.occurrenceCount === right.termination.occurrenceCount;
}
