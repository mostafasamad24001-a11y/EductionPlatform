import { z } from "zod";

const uuid = z.string().guid();
const instant = z.string().datetime({ offset: true });

/** Wire version of the realtime envelope. *
 * Realtime is a freshness/invalidation hint only — the API and PostgreSQL
 * remain the source of truth. A version bump is a breaking contract change and
 * must be accompanied by a client that can reject unknown versions.
 */
export const REALTIME_EVENT_VERSION = 1;

/** Channels this release subscribes to. Nothing else is in scope. */
export const realtimeEventTypeSchema = z.enum([
  "notification.created",
  "notification.updated",
  "schedule.changed",
  "calendar.event.changed",
  "holiday.changed",
  "academic.context.changed",
]);

export type RealtimeEventType = z.infer<typeof realtimeEventTypeSchema>;

/** USER      — delivered only to explicitly targeted memberships of the tenant.
 * INSTITUTION — delivered to every subscriber of the tenant.
 */
export const realtimeEventScopeSchema = z.enum(["USER", "INSTITUTION"]);
export type RealtimeEventScope = z.infer<typeof realtimeEventScopeSchema>;

/**
 * Client-facing envelope.
 *
 * Deliberately minimal: identifiers and scoping only, never a database row.
 * `resourceId` tells the client which aggregate moved so it can reason about
 * invalidation; it is null for events without a single owning resource.
 */
export const realtimeEventSchema = z
  .object({
    version: z.literal(REALTIME_EVENT_VERSION),
    id: uuid,
    type: realtimeEventTypeSchema,
    scope: realtimeEventScopeSchema,
    occurredAt: instant,
    institutionId: uuid,
    resourceId: uuid.nullable(),
  })
  .strict();

export type RealtimeEvent = z.infer<typeof realtimeEventSchema>;

/**
 * Server-side envelope: the same contract plus fan-out targeting.
 *
 * `targetMembershipIds` is internal transport metadata. The hub strips it
 * before serializing to a client so one recipient can never learn the identity
 * of the others. It is therefore never part of `realtimeEventSchema`.
 */
export const outgoingRealtimeEventSchema = realtimeEventSchema
  .extend({
    targetMembershipIds: z.array(uuid).optional(),
  })
  .strict()
  .superRefine((event, ctx) => {
    if (event.scope === "USER") {
      if (!event.targetMembershipIds || event.targetMembershipIds.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["targetMembershipIds"],
          message: "USER scoped events require at least one targetMembershipIds entry",
        });
      }
      return;
    }
    if (event.targetMembershipIds !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["targetMembershipIds"],
        message: "INSTITUTION scoped events must not carry targetMembershipIds",
      });
    }
  });

export type OutgoingRealtimeEvent = z.infer<typeof outgoingRealtimeEventSchema>;

/** First frame of an accepted stream. Gives the client everything it needs to
 * behave politely (server-chosen heartbeat cadence) without inventing config.
 */
export const realtimeConnectedSchema = z
  .object({
    version: z.literal(REALTIME_EVENT_VERSION),
    connectionId: uuid,
    institutionId: uuid,
    heartbeatIntervalMs: z.number().int().positive(),
  })
  .strict();

export type RealtimeConnected = z.infer<typeof realtimeConnectedSchema>;