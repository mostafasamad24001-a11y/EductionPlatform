/**
 * Change event types for schedule/calendar change propagation (Prompt 7).
 *
 * These events are emitted after committed changes to authoritative sources
 * to invalidate caches, trigger realtime updates, and integrate with
 * Notification V1. All events follow the pattern: <domain>.<action> where
 * action is always "changed" since events represent state changes, not queries.
 *
 * Tenant isolation rule: USER-scoped events require targetMembershipIds;
 * INSTITUTION-scoped events must not carry targetMembershipIds.
 */

import { z } from "zod";
import { REALTIME_EVENT_VERSION } from "./realtime.schema.js";

const uuid = z.string().guid();

/** Event types for change propagation */
export const changeEventTypeSchema = z.enum([
  "schedule.changed",
  "calendar.event.changed",
  "holiday.changed",
  "academic.context.changed",
]);
export type ChangeEventType = z.infer<typeof changeEventTypeSchema>;

/** Scope of the change event */
export const changeEventScopeSchema = z.enum(["USER", "INSTITUTION"]);
export type ChangeEventScope = z.infer<typeof changeEventScopeSchema>;

/** Change event resource identifier */
export const changeEventResourceSchema = z.object({
  /** The institution to which the change applies */
  institutionId: uuid,
  /** The specific resource affected (nullable for broad changes) */
  resourceId: uuid.nullable(),
  /** The date or date range affected (optional, ISO date string) */
  affectedDate: z.string().optional(),
  /** The academic year affected (optional) */
  academicYear: z.string().optional(),
});
export type ChangeEventResource = z.infer<typeof changeEventResourceSchema>;

/** Full change event envelope */
export const changeEventSchema = z.object({
  version: z.literal(REALTIME_EVENT_VERSION),
  id: uuid,
  type: changeEventTypeSchema,
  scope: changeEventScopeSchema,
  occurredAt: z.string().datetime({ offset: true }),
  institutionId: uuid,
  resource: changeEventResourceSchema,
  /** Target memberships for USER-scoped events (stripped before client delivery) */
  targetMembershipIds: z.array(uuid).optional(),
});
export type ChangeEvent = z.infer<typeof changeEventSchema>;

/** Outgoing change event (server-side, before hub stripping) */
export const outgoingChangeEventSchema = changeEventSchema.extend({
  targetMembershipIds: z.array(uuid).optional(),
})
  .strict()
  .superRefine((event, ctx) => {
    if (event.scope === "USER") {
      if (!event.targetMembershipIds || event.targetMembershipIds.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["targetMembershipIds"],
          message: "USER scoped change events require at least one targetMembershipIds entry",
        });
      }
      return;
    }
    if (event.scope === "INSTITUTION" && event.targetMembershipIds !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetMembershipIds"],
        message: "INSTITUTION scoped change events must not carry targetMembershipIds",
      });
    }
  });
export type OutgoingChangeEvent = z.infer<typeof outgoingChangeEventSchema>;

/**
 * Change event metadata for audit and tracking purposes.
 *
 * Emitted alongside the change event to provide additional context about
 * what changed, who triggered it, and what the before/after state was.
 */
export const changeEventMetadataSchema = z.object({
  /** The primary key(s) of the changed resource */
  resourceId: z.string(),
  /** The field(s) that changed (for multi-field events) */
  changedFields: z.array(z.string()).default([]),
  /** The previous state snapshot (for rollback/recovery) */
  previousState: z.record(z.string(), z.any()).optional(),
  /** The new state snapshot */
  newState: z.record(z.string(), z.any()),
  /** The user/membership that triggered the change */
  triggeredByMembershipId: z.string(),
  /** Timestamp of the original committed change */
  committedAt: z.string().datetime({ offset: true }),
});
export type ChangeEventMetadata = z.infer<typeof changeEventMetadataSchema>;

/** Cache invalidation hints carried by change events */
export const changeEventCacheHintSchema = z.object({
  /** Invalidate unified calendar feed for this institution */
  invalidateUnifiedCalendar: z.boolean().default(false),
  /** Invalidate day view cache for the affected date */
  invalidateDayView: z.boolean().default(false),
  /** Invalidate month view cache for the affected month */
  invalidateMonthView: z.boolean().default(false),
  /** Specific event IDs that should be re-fetched */
  reFetchEventIds: z.array(z.string()).default([]),
});
export type ChangeEventCacheHint = z.infer<typeof changeEventCacheHintSchema>;

/** Partition keys for change event fan-out */
export const changeEventPartitionSchema = z.object({
  institutionId: uuid,
  eventType: changeEventTypeSchema,
  scope: changeEventScopeSchema,
});
export type ChangeEventPartition = z.infer<typeof changeEventPartitionSchema>;

/** Pre-defined change event patterns for common scenarios */
export const scheduleChangedEventSchema = changeEventSchema.pick({
  type: true,
  scope: true,
  institutionId: true,
  resource: true,
});
export type ScheduleChangedEvent = z.infer<typeof scheduleChangedEventSchema>;

export const calendarEventChangedEventSchema = changeEventSchema.pick({
  type: true,
  scope: true,
  institutionId: true,
  resource: true,
});
export type CalendarEventChangedEvent = z.infer<typeof calendarEventChangedEventSchema>;

export const holidayChangedEventSchema = changeEventSchema.pick({
  type: true,
  scope: true,
  institutionId: true,
  resource: true,
});
export type HolidayChangedEvent = z.infer<typeof holidayChangedEventSchema>;

export const academicContextChangedEventSchema = changeEventSchema.pick({
  type: true,
  scope: true,
  institutionId: true,
  resource: true,
});
export type AcademicContextChangedEvent = z.infer<typeof academicContextChangedEventSchema>;

/** Channel names for realtime subscription */
export const changeEventChannelSchema = z.enum([
  "schedule",
  "calendar",
  "holidays",
  "academic",
]);
export type ChangeEventChannel = z.infer<typeof changeEventChannelSchema>;

/** Rule: Change events are post-commit only.
 *  Pre-commit mutations must never emit or throw on realtime failure.
 *  Delivery errors are logged but never bubble up.
 */
export const changeEventPostCommitRuleSchema = z.literal(true);
export type ChangeEventPostCommitRule = z.infer<typeof changeEventPostCommitRuleSchema>;

/** Rule: Tenant isolation - USER scope requires targetMembershipIds */
export const changeEventTenantIsolationRuleSchema = z.object({
  scope: z.literal("USER"),
  targetMembershipIds: z.array(z.string().guid()).min(1),
});
export type ChangeEventTenantIsolationRule = z.infer<typeof changeEventTenantIsolationRuleSchema>;

/** Rule: INSTITUTION scope must NOT carry targetMembershipIds */
export const changeEventInstitutionScopeRuleSchema = z.object({
  scope: z.literal("INSTITUTION"),
  mustOmitTargetMembershipIds: z.literal(true),
});
export type ChangeEventInstitutionScopeRule = z.infer<typeof changeEventInstitutionScopeRuleSchema>;

/** Deliverability status for change event fan-out */
export const changeEventDeliverabilityStatusSchema = z.enum(["delivered", "dropped", "deferred"]);
export type ChangeEventDeliverabilityStatus = z.infer<typeof changeEventDeliverabilityStatusSchema>;

/** Batch change event for multiple sources */
export const batchChangeEventSchema = z.object({
  version: z.literal(REALTIME_EVENT_VERSION),
  id: uuid,
  type: changeEventTypeSchema,
  scope: changeEventScopeSchema,
  occurredAt: z.string().datetime({ offset: true }),
  institutionId: uuid,
  /** Which sources contributed to this batch */
  sources: z.array(z.enum(["schedule", "calendar", "holiday", "assignment", "assessment"])),
  /** Individual events in the batch */
  events: z.array(changeEventResourceSchema),
});
export type BatchChangeEvent = z.infer<typeof batchChangeEventSchema>;

/** Error type for change event delivery failures */
export const changeEventErrorSchema = z.object({
  eventId: uuid,
  institutionId: uuid,
  error: z.string(),
  retryCount: z.number().int().default(0),
  maxRetries: z.number().int().default(3),
});
export type ChangeEventError = z.infer<typeof changeEventErrorSchema>;

/** Timeout configuration for change event fan-out */
export const changeEventTimeoutConfigSchema = z.object({
  /** Maximum time in ms for fan-out to complete */
  fanOutTimeoutMs: z.number().int().positive().default(5000),
  /** Timeout per membership in USER-scoped events */
  perMembershipTimeoutMs: z.number().int().positive().default(1000),
  /** Whether to retry on delivery failure */
  enableRetries: z.boolean().default(true),
});
export type ChangeEventTimeoutConfig = z.infer<typeof changeEventTimeoutConfigSchema>;

/** Summary of change event for audit logs */
export const changeEventAuditSummarySchema = z.object({
  eventId: z.string(),
  eventType: changeEventTypeSchema,
  institutionId: z.string(),
  scope: changeEventScopeSchema,
  source: z.enum(["db-mutation", "api-request", "realtime-forward"]).optional(),
  deliveredAt: z.string().datetime({ offset: true }),
  deliveredTo: z.number().int().default(0),
  failedTo: z.number().int().default(0),
});
export type ChangeEventAuditSummary = z.infer<typeof changeEventAuditSummarySchema>;

// Export re-exports from the realtime schema for convenience
export { REALTIME_EVENT_VERSION };