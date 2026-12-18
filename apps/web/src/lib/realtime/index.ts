import { createLocalRealtimeClient } from "./local-realtime-provider.js";
import type { RealtimeClient } from "./realtime-types.js";

export type {
  RealtimeClient,
  RealtimeConnectionState,
  RealtimeSubscriptionOptions,
  ReconnectPolicy,
} from "./realtime-types.js";
export {
  DEFAULT_RECONNECT_POLICY,
  MAX_SEEN_EVENT_IDS,
  computeBackoffDelay,
} from "./realtime-types.js";
export { createLocalRealtimeClient, parseSseBuffer } from "./local-realtime-provider.js";
/**
 * Provider selection.
 *
 * Fastify's authenticated SSE endpoint is the active transport for the current
 * app in every auth mode. Supabase Realtime remains an unconfigured adapter
 * and must not be selected just because Supabase Auth is enabled. A future
 * production transport can be selected here only after its shared publisher
 * and multi-instance behavior are implemented and verified.
 */
export function createRealtimeClient(): RealtimeClient {
  return createLocalRealtimeClient();
}
