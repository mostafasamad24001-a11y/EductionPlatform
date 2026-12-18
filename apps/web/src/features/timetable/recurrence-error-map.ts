import { ApiClientError } from "@/lib/api-client";
import { TimetableWriteUnavailableError } from "./timetable-write-guard";

export function mapRecurrenceError(error: unknown): string {
  if (error instanceof TimetableWriteUnavailableError) return "You no longer have permission to generate sessions.";
  if (error instanceof ApiClientError) {
    const messages: Record<string, string> = {
      SCHEDULED_SESSION_RECURRENCE_OCCURRENCE_LIMIT_EXCEEDED: "The recurrence exceeds the 64-occurrence or 366-day limit.",
      SCHEDULED_SESSION_RECURRENCE_IDEMPOTENCY_KEY_REUSED: "This generation attempt changed after it was committed. Start a new recurrence.",
      SCHEDULED_SESSION_TIME_RANGE_INVALID: "Start time must be before end time.",
      SCHEDULED_SESSION_OUTSIDE_TERM: "Every occurrence must be inside the academic term.",
      SCHEDULED_SESSION_DUPLICATE: "A generated occurrence duplicates an existing session.",
      SCHEDULED_SESSION_COHORT_CONFLICT: "A generated occurrence conflicts with the cohort timetable.",
      SCHEDULED_SESSION_TEACHER_CONFLICT: "A generated occurrence conflicts with a teacher timetable.",
      SCHEDULED_SESSION_ROOM_CONFLICT: "The selected room is already occupied during this time.",
      ROOM_ARCHIVED: "The selected room is archived and cannot be scheduled.",
    };
    return messages[error.code] ?? (error.status === 403 ? "You no longer have permission to generate sessions." : "The recurrence could not be processed.");
  }
  return "The recurrence could not be processed. Please try again.";
}
