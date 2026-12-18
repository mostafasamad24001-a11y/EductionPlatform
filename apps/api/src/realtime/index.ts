/**
 * Realtime module barrel — public surface for cross-module consumers.
 *
 * Platform lifecycle services import revocation helpers from here:
 *   revokeInstitutionSubscriptions (hub subscriptions) and
 *   revokeInstitutionStreams (open SSE transports).
 */
export {
  subscribeRealtime,
  publishRealtime,
  clearRealtimeSubscriptions,
  revokeInstitutionSubscriptions,
  realtimeSubscriptionCount,
  identitySubscriptionCount,
  MAX_SUBSCRIPTIONS_PER_IDENTITY,
  type RealtimeSubscription,
  type RealtimeEventHandler,
} from "./realtime-hub.js";

export {
  registerRealtimeStream,
  unregisterRealtimeStream,
  closeRealtimeStreams,
  realtimeStreamCount,
  revokeInstitutionStreams,
} from "./realtime-streams.js";
