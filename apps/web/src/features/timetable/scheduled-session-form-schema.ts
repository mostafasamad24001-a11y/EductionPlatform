import { z } from "zod";
import {
  createScheduledSessionRequestSchema,
  updateScheduledSessionRequestSchema,
} from "@education-template/shared";

export interface ScheduledSessionScalarValues {
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  notes: string;
}

export interface ScheduledSessionCreateContext {
  subjectOfferingId: string;
  teacherMembershipIds: string[];
  roomId: string | null;
  sessionTypeId: string | null;
}

const scalarShape = {
  date: z.string().min(1, "Date is required."),
  startTime: z.string().min(1, "Start time is required."),
  endTime: z.string().min(1, "End time is required."),
  location: z.string(),
  notes: z.string(),
};

/**
 * Raw layer adds friendly required-messages only; format rules (YYYY-MM-DD,
 * HH:MM, caps) come from the shared schemas the API route parses with.
 * The parse OUTPUT is not used to build payloads — transport building stays
 * with the tested `buildCreatePayload`/`buildUpdatePayload` helpers — the
 * schema's job is submit-time validation parity.
 *
 * When no offering is selected yet the shared pipe is skipped so the resolver
 * passes and the submit handler can surface its visible "select an offering"
 * form-level message (an unregistered-field pipe error would be silent).
 */
export function buildScheduledSessionCreateSchema(
  context: ScheduledSessionCreateContext,
): z.ZodType<
  z.infer<typeof createScheduledSessionRequestSchema>,
  ScheduledSessionScalarValues
> {
  const shaped = z.object(scalarShape).transform((value) => ({
    subjectOfferingId: context.subjectOfferingId,
    date: value.date,
    startTime: value.startTime,
    endTime: value.endTime,
    teacherMembershipIds: context.teacherMembershipIds,
    roomId: context.roomId,
    sessionTypeId: context.sessionTypeId,
    location: value.location.trim() || null,
    notes: value.notes.trim() || null,
  }));
  if (!context.subjectOfferingId) {
    // Type assertion: the DTO-shaped output is intentionally unused when the
    // pipe is skipped (payloads come from the build helpers, not the resolver).
    return shaped as unknown as z.ZodType<
      z.infer<typeof createScheduledSessionRequestSchema>,
      ScheduledSessionScalarValues
    >;
  }
  return shaped.pipe(
    createScheduledSessionRequestSchema as unknown as z.ZodType<
      z.output<typeof createScheduledSessionRequestSchema>,
      z.output<typeof shaped>
    >,
  );
}

export function buildScheduledSessionUpdateSchema(): z.ZodType<
  z.infer<typeof updateScheduledSessionRequestSchema>,
  ScheduledSessionScalarValues
> {
  return z
    .object(scalarShape)
    .transform((value) => ({
      date: value.date,
      startTime: value.startTime,
      endTime: value.endTime,
      location: value.location.trim() || null,
      notes: value.notes.trim() || null,
    }))
    .pipe(
      updateScheduledSessionRequestSchema as unknown as z.ZodType<
        z.output<typeof updateScheduledSessionRequestSchema>,
        {
          date: string;
          startTime: string;
          endTime: string;
          location: string | null;
          notes: string | null;
        }
      >,
    );
}
