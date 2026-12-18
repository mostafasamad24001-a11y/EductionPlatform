import {
  outgoingRealtimeEventSchema,
  type OutgoingRealtimeEvent,
  type RealtimeEvent,
} from "@education-template/shared";
import { RealtimeConnectionLimitError } from "../lib/errors/app-errors.js";

/**
 * In-process realtime hub (prompt: provider-neutral realtime parity).
 *
 * Deliberately provider neutral: the local provider is this module plus an
 * authenticated streaming HTTP route. A future Supabase provider would not use
 * this hub at all — it would forward `publish` output to Postgres changes.
 *
 * Contract:
 * - `publish` validates the outgoing envelope; an invalid envelope is dropped,
 *   never thrown, because realtime failure must not fail a committed business
 *   mutation.
 * - Delivery is scoped: `institutionId` must match the subscriber, and
 *   USER-scoped events additionally require the subscriber's membership to be
 *   listed in `targetMembershipIds`.
 * - `targetMembershipIds` is stripped before the handler runs so a recipient
 *   can never observe the identity of the other recipients.
 * - Subscriptions are capped per (applicationUserId, institutionId) so a
 *   reconnect storm cannot grow without bound.
 */

export interface RealtimeSubscription {
  applicationUserId: string;
  membershipId: string;
  institutionId: string;
}

/** Receives the already-scoped, already-stripped client envelope. */
export type RealtimeEventHandler = (event: RealtimeEvent) => void;

/** Maximum concurrent streams per identity inside one institution. */
export const MAX_SUBSCRIPTIONS_PER_IDENTITY = 8;

interface Registration {
  subscription: RealtimeSubscription;
  handler: RealtimeEventHandler;
  active: boolean;
}

let registrations: Registration[] = [];

function identityKey(subscription: RealtimeSubscription): string {
  return `${subscription.applicationUserId}:${subscription.institutionId}`;
}

function matches(registration: Registration, event: OutgoingRealtimeEvent): boolean {
  const { subscription } = registration;
  if (subscription.institutionId !== event.institutionId) return false;
  if (event.scope === "INSTITUTION") return true;
  const targets = event.targetMembershipIds;
  return targets !== undefined && targets.includes(subscription.membershipId);
}

/** Public envelope: never exposes the fan-out targeting keys. */
function toClientEvent(event: OutgoingRealtimeEvent): RealtimeEvent {
  const { targetMembershipIds: _stripped, ...clientEvent } = event;
  return clientEvent;
}

/**
 * Register a subscriber. Returns an idempotent unsubscribe function.
 * Throws RealtimeConnectionLimitError when the identity is already at the cap.
 */
export function subscribeRealtime(
  subscription: RealtimeSubscription,
  handler: RealtimeEventHandler,
): () => void {
  const key = identityKey(subscription);
  const owned = registrations.filter(
    (registration) => registration.active && identityKey(registration.subscription) === key,
  ).length;
  if (owned >= MAX_SUBSCRIPTIONS_PER_IDENTITY) {
    throw new RealtimeConnectionLimitError();
  }

  const registration: Registration = { subscription, handler, active: true };
  registrations.push(registration);

  return () => {
    if (!registration.active) return;
    registration.active = false;
    registrations = registrations.filter((entry) => entry !== registration);
  };
}

/**
 * Fan an outgoing event out to matching subscribers.
 * Returns the number of handlers invoked. Never throws.
 */
export function publishRealtime(event: OutgoingRealtimeEvent): number {
  const parsed = outgoingRealtimeEventSchema.safeParse(event);
  if (!parsed.success) return 0;

  let delivered = 0;
  for (const registration of registrations) {
    if (!registration.active) continue;
    if (!matches(registration, parsed.data)) continue;
    try {
      registration.handler(toClientEvent(parsed.data));
      delivered += 1;
    } catch {
      // A broken subscriber must never break the fan-out for the others.
    }
  }
  return delivered;
}

/** Total active subscriptions (observability + tests). */
export function realtimeSubscriptionCount(): number {
  return registrations.filter((registration) => registration.active).length;
}

/** Active subscriptions for one identity inside one institution (tests). */
export function identitySubscriptionCount(
  applicationUserId: string,
  institutionId: string,
): number {
  const key = `${applicationUserId}:${institutionId}`;
  return registrations.filter(
    (registration) =>
      registration.active && identityKey(registration.subscription) === key,
  ).length;
}

/**
 * Drop every subscription. Used by the Fastify onClose hook and by tests —
 * it guarantees a closed server never retains a privileged stream.
 */
export function clearRealtimeSubscriptions(): void {
  for (const registration of registrations) {
    registration.active = false;
  }
  registrations = [];
}

/**
 * Revoke every subscription for one institution (Phase 3 — Prompt 3).
 * Called post-commit after suspend/archive so no live subscription outlives
 * the lifecycle change. Returns the number of revoked subscriptions.
 */
export function revokeInstitutionSubscriptions(
  institutionId: string,
): number {
  let revoked = 0;
  for (const registration of registrations) {
    if (!registration.active) continue;
    if (registration.subscription.institutionId !== institutionId) continue;
    registration.active = false;
    revoked += 1;
  }
  registrations = registrations.filter((registration) => registration.active);
  return revoked;
}
