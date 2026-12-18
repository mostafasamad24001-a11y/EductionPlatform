import { randomUUID } from "node:crypto";
import type { OutgoingRealtimeEvent, RealtimeEventType } from "@education-template/shared";
import { publishRealtime } from "./realtime-hub.js";

/**
 * Realtime emission boundary.
 *
 * Every publisher helper is called AFTER the owning database transaction has
 * resolved, so a rolled-back mutation can never leave a stray event behind.
 * Every helper is total: a failure inside the realtime layer is logged and
 * swallowed, because realtime is a freshness hint and must never turn a
 * committed business write into an error.
 */

export interface RealtimePublisherLogger {
  warn(payload: unknown, message: string): void;
}

let logger: RealtimePublisherLogger | null = null;

/** Injected by buildApp so realtime diagnostics flow through Fastify logging. */
export function setRealtimePublisherLogger(next: RealtimePublisherLogger | null): void {
  logger = next;
}

function emit(
  type: RealtimeEventType,
  scope: "USER" | "INSTITUTION",
  input: {
    institutionId: string;
    resourceId: string | null;
    targetMembershipIds?: string[];
  },
): void {
  const event: OutgoingRealtimeEvent = {
    version: 1,
    id: randomUUID(),
    type,
    scope,
    occurredAt: new Date().toISOString(),
    institutionId: input.institutionId,
    resourceId: input.resourceId,
    ...(input.targetMembershipIds !== undefined
      ? { targetMembershipIds: input.targetMembershipIds }
      : {}),
  };

  try {
    publishRealtime(event);
  } catch (error) {
    logger?.warn({ err: error, realtimeEventType: type }, "realtime publish failed");
  }
}

/** A notification row plus its recipient fan-out committed successfully. */
export function publishNotificationCreated(input: {
  institutionId: string;
  resourceId: string;
  targetMembershipIds: string[];
}): void {
  if (input.targetMembershipIds.length === 0) return;
  emit("notification.created", "USER", input);
}

/** Read state moved for one membership (mark-one / mark-all read). */
export function publishNotificationUpdated(input: {
  institutionId: string;
  resourceId: string | null;
  targetMembershipIds: string[];
}): void {
  if (input.targetMembershipIds.length === 0) return;
  emit("notification.updated", "USER", input);
}

/** A holiday changed inside this tenant. */
export function publishHolidayChanged(input: {
  institutionId: string;
  resourceId: string;
}): void {
  emit("holiday.changed", "INSTITUTION", input);
}

/** An academic context (e.g., academic year, term) changed inside this tenant. */
export function publishAcademicContextChanged(input: {
  institutionId: string;
  resourceId: string;
}): void {
  emit("academic.context.changed", "INSTITUTION", input);
}

/** A scheduled session (or recurrence batch) changed inside this tenant. */
export function publishScheduleChanged(input: {
  institutionId: string;
  resourceId: string;
}): void {
  emit("schedule.changed", "INSTITUTION", input);
}
