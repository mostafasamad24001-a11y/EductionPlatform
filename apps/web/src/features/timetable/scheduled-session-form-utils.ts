import type {
  CreateScheduledSessionRequest,
  UpdateScheduledSessionRequest,
} from "@education-template/shared";

/**
 * Pure helpers for the ScheduledSession create/edit forms.
 *
 * Teacher-selection semantics (historical-teacher classification):
 *  - A session records a fixed set of `teacherMembershipIds`.
 *  - On edit-open we resolve which of those are STILL eligible on the offering
 *    (current). Anyone in the original set that is NOT current is retained as
 *    "historical" and must not be silently dropped.
 *  - The selection is always the merged set: current + retained historical.
 *  - Dirty is a SET comparison against the original recorded IDs.
 *  - If unchanged, teacherMembershipIds is OMITTED from the PATCH so the write
 *    never rewrites an assignment it did not intend to change.
 */

/** True when two membership-ID lists represent the same SET (order-insensitive). */
export function membershipSetsEqual(
  a: readonly string[],
  b: readonly string[],
): boolean {
  if (a.length !== b.length) return false;
  const set = new Set(b);
  for (const id of a) if (!set.has(id)) return false;
  return true;
}

/**
 * The historical-teacher classification.
 * Returns IDs from `original` that are NOT currently eligible (`current`).
 */
export function historicalTeacherIds(
  original: readonly string[],
  current: readonly string[],
): string[] {
  const eligible = new Set(current);
  return original.filter((id) => !eligible.has(id));
}

/** Members of `selected` that ARE currently eligible (`current`). */
export function currentTeacherIds(
  selected: readonly string[],
  current: readonly string[],
): string[] {
  const eligible = new Set(current);
  return selected.filter((id) => eligible.has(id));
}

/**
 * Final teacher list for an UPDATE payload.
 * - Unchanged set → undefined (OMIT teacherMembershipIds entirely).
 * - Changed set → the full new selection (already retains any historical IDs).
 */
export function resolveUpdateTeacherIds(
  originalTeacherIds: readonly string[],
  selectedTeacherIds: readonly string[],
): string[] | undefined {
  if (membershipSetsEqual(originalTeacherIds, selectedTeacherIds)) {
    return undefined;
  }
  return [...selectedTeacherIds];
}

interface CreateFormValues {
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  notes: string;
  teacherMembershipIds: string[];
  roomId?: string | null;
  sessionTypeId?: string | null;
}

export interface UpdateFormBaseline extends CreateFormValues {
  status: "scheduled" | "cancelled";
}

export interface UpdateFormValues extends CreateFormValues {
  status: "scheduled" | "cancelled";
}

/** Transport normalization used by both the edit baseline and PATCH diff. */
export function normalizeOptionalText(value: string | null): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

/** Build the CREATE payload from form values + selected offering. */
export function buildCreatePayload(
  subjectOfferingId: string,
  values: CreateFormValues,
): CreateScheduledSessionRequest {
  return {
    subjectOfferingId,
    date: values.date,
    startTime: values.startTime,
    endTime: values.endTime,
    roomId: values.roomId ?? null,
    sessionTypeId: values.sessionTypeId ?? null,
    ...(values.location.trim() !== ""
      ? { location: values.location.trim() }
      : { location: null }),
    ...(values.notes.trim() !== ""
      ? { notes: values.notes.trim() }
      : { notes: null }),
    ...(values.teacherMembershipIds.length > 0
      ? { teacherMembershipIds: values.teacherMembershipIds }
      : {}),
  };
}

/**
 * Build a true dirty PATCH. Every scalar is normalized and compared with the
 * edit-open baseline; unchanged fields are omitted. Teacher IDs use set
 * equality and, when dirty, carry the complete final replacement set.
 */
export function buildUpdatePayload(
  baseline: UpdateFormBaseline,
  values: UpdateFormValues,
): UpdateScheduledSessionRequest {
  const payload: UpdateScheduledSessionRequest = {};
  if (values.date !== baseline.date) payload.date = values.date;
  if (values.startTime !== baseline.startTime) payload.startTime = values.startTime;
  if (values.endTime !== baseline.endTime) payload.endTime = values.endTime;
  if ((values.roomId ?? null) !== (baseline.roomId ?? null)) payload.roomId = values.roomId ?? null;
  if ((values.sessionTypeId ?? null) !== (baseline.sessionTypeId ?? null)) payload.sessionTypeId = values.sessionTypeId ?? null;

  const location = normalizeOptionalText(values.location);
  const baselineLocation = normalizeOptionalText(baseline.location);
  if (location !== baselineLocation) payload.location = location;

  const notes = normalizeOptionalText(values.notes);
  const baselineNotes = normalizeOptionalText(baseline.notes);
  if (notes !== baselineNotes) payload.notes = notes;

  if (values.status !== baseline.status) payload.status = values.status;

  const teachers = resolveUpdateTeacherIds(
    baseline.teacherMembershipIds,
    values.teacherMembershipIds,
  );
  if (teachers !== undefined) {
    payload.teacherMembershipIds = teachers;
  }

  return payload;
}
