import type { RecurrenceDefinition } from "@education-template/shared";

export interface RecurrenceFormValues {
  subjectOfferingId: string;
  intervalWeeks: number;
  weekdays: number[];
  startsOn: string;
  terminationType: "endsOn" | "occurrenceCount";
  endsOn: string;
  occurrenceCount: number;
  startTime: string;
  endTime: string;
  teacherMembershipIds: string[];
  roomId?: string | null;
  sessionTypeId?: string | null;
  location: string;
  notes: string;
}

export function buildRecurrenceDefinition(value: RecurrenceFormValues): RecurrenceDefinition {
  return {
    subjectOfferingId: value.subjectOfferingId,
    frequency: "weekly",
    intervalWeeks: value.intervalWeeks,
    weekdays: [...new Set(value.weekdays)].sort((a, b) => a - b),
    startsOn: value.startsOn,
    termination: value.terminationType === "endsOn"
      ? { type: "endsOn", endsOn: value.endsOn }
      : { type: "occurrenceCount", occurrenceCount: value.occurrenceCount },
    startTime: value.startTime,
    endTime: value.endTime,
    teacherMembershipIds: [...new Set(value.teacherMembershipIds)].sort(),
    roomId: value.roomId ?? null,
    sessionTypeId: value.sessionTypeId ?? null,
    location: value.location.trim() || null,
    notes: value.notes.trim() || null,
  };
}

export function recurrenceDefinitionFingerprint(value: RecurrenceDefinition): string {
  const termination = value.termination.type === "endsOn"
    ? `endsOn:${value.termination.endsOn}`
    : `occurrenceCount:${value.termination.occurrenceCount}`;
  return [value.subjectOfferingId, value.intervalWeeks, [...value.weekdays].sort().join(","),
    value.startsOn, termination, value.startTime, value.endTime,
    [...(value.teacherMembershipIds ?? [])].sort().join(","), value.roomId ?? "", value.sessionTypeId ?? "", value.location?.trim() ?? "", value.notes?.trim() ?? ""].join("|");
}
