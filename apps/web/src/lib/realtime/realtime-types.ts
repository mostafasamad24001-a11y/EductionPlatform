import type { RealtimeEvent } from "@education-template/shared";

/**
 * Provider-neutral realtime contract.
 *
 * Realtime is a freshness hint only: the API + PostgreSQL remain the source of
 * truth. Every provider exposes the same `subscribe` surface so the app never
 * learns which transport is live. Exactly two providers exist today:
 *
 * - `local`      — authenticated streaming HTTP (SSE semantics) to Fastify
 * - `supabase`   — adapter for a future Supabase Realtime integration; it is a
 *                  thin translation layer, NOT a claim that Supabase Realtime
 *                  is configured in this repository.
 */

export type RealtimeConnectionState =
  /** No subscription requested yet. */
  | "idle"
  /** First connection attempt in flight. */
  | "connecting"
  /** Stream is live and heartbeats/events are flowing. */
  | "connected"
  /** The stream dropped and a backoff retry is pending. */
  | "reconnecting"
  /**
   * Terminal for this subscription: no credentials, an auth refusal, or an
   * explicit stop. Never retried automatically — the owner must re-subscribe.
   */
  | "stopped";

export interface RealtimeSubscriptionOptions {
  /** Tenant to listen to. Never taken from a client-supplied channel. */
  institutionId: string;
  /** Called for every validated, in-scope event. */
  onEvent: (event: RealtimeEvent) => void;
  /** Optional connection lifecycle observer. */
  onStateChange?: (state: RealtimeConnectionState) => void;
  /**
   * Fired when a dropped stream has been re-established. The owner should
   * treat it as a resync hint: anything that changed while disconnected is
   * unknown, so cached query families are invalidated.
   */
  onReconnected?: () => void;
}

export interface RealtimeClient {
  readonly kind: "local" | "supabase";
  /**
   * Open a subscription. Returns an idempotent teardown function; calling it
   * must abort in-flight work, close the stream and release every timer.
   */
  subscribe: (options: RealtimeSubscriptionOptions) => () => void;
}

export interface ReconnectPolicy {
  /** Delay before the first retry. */
  baseMs: number;
  /** Upper bound for any single delay. */
  capMs: number;
  /** Growth factor per consecutive failure. */
  factor: number;
  /** Jitter fraction applied symmetrically, e.g. 0.2 => ±20%. */
  jitter: number;
}

export const DEFAULT_RECONNECT_POLICY: ReconnectPolicy = {
  baseMs: 1_000,
  capMs: 30_000,
  factor: 2,
  jitter: 0.2,
};

/** Bounded duplicate suppression for replayed / out-of-order event ids. */
export const MAX_SEEN_EVENT_IDS = 250;

export function computeBackoffDelay(
  attempt: number,
  policy: ReconnectPolicy,
  random: () => number,
): number {
  const exponential = Math.min(
    policy.capMs,
    policy.baseMs * Math.pow(policy.factor, Math.max(0, attempt - 1)),
  );
  const spread = exponential * policy.jitter;
  return Math.max(0, Math.round(exponential - spread + random() * spread * 2));
}
