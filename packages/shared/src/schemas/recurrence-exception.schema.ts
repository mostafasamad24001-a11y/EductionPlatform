import { z } from "zod";

export const recurrenceOccurrenceStateSchema = z.enum([
  "normal",
  "cancelled",
  "rescheduled",
  "modified",
  "deleted",
  "untracked_missing",
]);

export const recurrenceOccurrenceHistoryItemSchema = z.object({
  occurrenceDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  scheduledSessionId: z.string().guid().nullable(),
  currentDate: z.string().nullable(),
  currentStartTime: z.string().nullable(),
  currentEndTime: z.string().nullable(),
  state: recurrenceOccurrenceStateSchema,
});

export type RecurrenceOccurrenceState = z.infer<typeof recurrenceOccurrenceStateSchema>;
export type RecurrenceOccurrenceHistoryItem = z.infer<typeof recurrenceOccurrenceHistoryItemSchema>;
