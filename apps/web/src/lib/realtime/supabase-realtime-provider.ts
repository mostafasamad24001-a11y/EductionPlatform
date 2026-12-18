import { realtimeEventSchema } from "@education-template/shared";
import { supabase } from "../supabase.js";
import type {
  RealtimeClient,
  RealtimeConnectionState,
  RealtimeSubscriptionOptions,
} from "./realtime-types.js";

/**
 * Supabase Realtime adapter.
 *
 * This repository runs local-first: no hosted Supabase project, no Realtime
 * server and no table that publishes change events. This file therefore
 * translates the Supabase client into the provider-neutral contract WITHOUT
 * pretending Realtime is configured:
 *
 * - it refuses to open anything without an authenticated session;
 * - it scopes the channel name to the resolved tenant (server-authoritative
 *   scope is still enforced by the API, never by the client);
 * - it forwards only payloads that validate as a `RealtimeEvent`;
 * - a failed subscribe stops the subscription instead of retrying forever,
 *   because there is no configured backend to converge on.
 *
 * Business behaviour never depends on it: queries keep their 30s polling
 * fallback regardless of the transport.
 */

export interface SupabaseRealtimeClientDeps {
  /** Resolves whether an authenticated Supabase session exists right now. */
  hasSession: () => Promise<boolean>;
  channel: typeof supabase.channel;
  removeChannel: typeof supabase.removeChannel;
}

function defaultDeps(): SupabaseRealtimeClientDeps {
  return {
    hasSession: async () => {
      try {
        const { data } = await supabase.auth.getSession();
        return data.session !== null;
      } catch {
        return false;
      }
    },
    channel: (...args: Parameters<typeof supabase.channel>) => supabase.channel(...args),
    removeChannel: (channel: ReturnType<typeof supabase.channel>) => supabase.removeChannel(channel),
  };
}

export function createSupabaseRealtimeClient(
  overrides: Partial<SupabaseRealtimeClientDeps> = {},
): RealtimeClient {
  const deps: SupabaseRealtimeClientDeps = { ...defaultDeps(), ...overrides };

  return {
    kind: "supabase",
    subscribe(options: RealtimeSubscriptionOptions): () => void {
      return openSupabaseChannel(deps, options);
    },
  };
}

function openSupabaseChannel(
  deps: SupabaseRealtimeClientDeps,
  options: RealtimeSubscriptionOptions,
): () => void {
  const { institutionId, onEvent, onStateChange, onReconnected } = options;

  let stopped = false;
  let subscribedOnce = false;
  let channel: ReturnType<typeof supabase.channel> | null = null;

  const setState = (state: RealtimeConnectionState): void => {
    try {
      onStateChange?.(state);
    } catch {
      // A state observer must never break the transport.
    }
  };

  const teardown = (): void => {
    if (channel) {
      try {
        deps.removeChannel(channel);
      } catch {
        // Already removed.
      }
      channel = null;
    }
  };

  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    teardown();
    setState("stopped");
  };

  setState("connecting");

  void (async () => {
    const hasSession = await deps.hasSession();
    if (stopped) return;
    if (!hasSession) {
      // Unauthenticated: no channel, no timers, no retry.
      stop();
      return;
    }

    // Tenant-scoped channel name. It is only a routing hint — the API remains
    // the authority on who may observe which tenant's events.
    channel = deps.channel(`institution:${institutionId}`);

    channel
      .on("broadcast", { event: "realtime.event" }, (payload) => {
        if (stopped) return;
        const parsed = realtimeEventSchema.safeParse(payload.payload);
        if (!parsed.success) return;
        if (parsed.data.institutionId !== institutionId) return;
        try {
          onEvent(parsed.data);
        } catch {
          // A subscriber error must never break the channel.
        }
      })
      .subscribe((status) => {
        if (stopped) return;
        if (status === "SUBSCRIBED") {
          const isReconnect = subscribedOnce;
          subscribedOnce = true;
          setState("connected");
          if (isReconnect) {
            try {
              onReconnected?.();
            } catch {
              // A resync observer must never break the channel.
            }
          }
          return;
        }
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          // No configured Realtime backend to converge on — stop honestly
          // instead of retrying into a void. Queries keep polling.
          stop();
        }
      });
  })();

  return stop;
}
