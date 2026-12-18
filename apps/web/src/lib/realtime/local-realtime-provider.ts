import { realtimeEventSchema, realtimeConnectedSchema } from "@education-template/shared";
import { onlineManager } from "@tanstack/react-query";
import { getAccessToken } from "../auth-token.js";
import { apiBaseUrl } from "../api-client.js";
import {
  DEFAULT_RECONNECT_POLICY,
  MAX_SEEN_EVENT_IDS,
  computeBackoffDelay,
  type RealtimeClient,
  type RealtimeConnectionState,
  type RealtimeSubscriptionOptions,
  type ReconnectPolicy,
} from "./realtime-types.js";

/**
 * Local realtime provider — authenticated streaming HTTP to `GET
 * /api/v1/realtime` using SSE wire semantics over `fetch`.
 *
 * Transport rules enforced here:
 * - The bearer token is sent in the Authorization header only. It is fetched
 *   at connect time (never captured in a closure), so a refreshed token is
 *   picked up by the next attempt.
 * - No credentials in the URL: no query string, no hash.
 * - Without a credential there is no connection, no timer and no retry — the
 *   owner must re-subscribe once it is authenticated again.
 * - 401/403 are terminal for this subscription (stop, never hammer auth).
 * - Offline pauses retries; the `online` event re-arms them.
 */

export interface LocalRealtimeClientDeps {
  getAccessToken: () => Promise<string | null>;
  fetchImpl: typeof fetch;
  apiBaseUrl: string;
  random: () => number;
  policy: ReconnectPolicy;
}

interface SseMessage {
  event: string;
  data: string;
  id?: string;
}

/** Split an SSE buffer into complete messages plus the unconsumed remainder. */
export function parseSseBuffer(buffer: string): {
  messages: SseMessage[];
  rest: string;
} {
  const messages: SseMessage[] = [];
  let rest = buffer;
  let boundary = rest.indexOf("\n\n");
  while (boundary !== -1) {
    const raw = rest.slice(0, boundary);
    rest = rest.slice(boundary + 2);
    boundary = rest.indexOf("\n\n");

    const message: SseMessage = { event: "message", data: "" };
    const dataLines: string[] = [];
    let sawField = false;
    for (const line of raw.split(/\r?\n/)) {
      if (line === "" || line.startsWith(":")) continue;
      const separator = line.indexOf(":");
      const field = separator === -1 ? line : line.slice(0, separator);
      const value = separator === -1 ? "" : line.slice(separator + 1).replace(/^ /, "");
      if (field === "event") message.event = value;
      else if (field === "data") dataLines.push(value);
      else if (field === "id") message.id = value;
      else continue;
      sawField = true;
    }
    // A block holding nothing but comments must not surface as an event.
    if (!sawField) continue;
    message.data = dataLines.join("\n");
    messages.push(message);
  }
  return { messages, rest };
}

function defaultDeps(): LocalRealtimeClientDeps {
  return {
    getAccessToken,
    fetchImpl: (...args: Parameters<typeof fetch>) => fetch(...args),
    apiBaseUrl,
    random: Math.random,
    policy: DEFAULT_RECONNECT_POLICY,
  };
}

export function createLocalRealtimeClient(
  overrides: Partial<LocalRealtimeClientDeps> = {},
): RealtimeClient {
  const deps: LocalRealtimeClientDeps = { ...defaultDeps(), ...overrides };

  return {
    kind: "local",
    subscribe(options: RealtimeSubscriptionOptions): () => void {
      return openLocalStream(deps, options);
    },
  };
}

function openLocalStream(
  deps: LocalRealtimeClientDeps,
  options: RealtimeSubscriptionOptions,
): () => void {
  const { institutionId, onEvent, onStateChange, onReconnected } = options;

  let stopped = false;
  let attempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let controller: AbortController | null = null;
  let unsubscribeOnline: (() => void) | null = null;
  let waitingForOnline = false;

  const seenIds = new Set<string>();
  const seenOrder: string[] = [];

  const setState = (state: RealtimeConnectionState): void => {
    try {
      onStateChange?.(state);
    } catch {
      // A state observer must never break the transport.
    }
  };

  const seenOnce = (id: string): boolean => {
    if (seenIds.has(id)) return false;
    seenIds.add(id);
    seenOrder.push(id);
    if (seenOrder.length > MAX_SEEN_EVENT_IDS) {
      const oldest = seenOrder.shift();
      if (oldest !== undefined) seenIds.delete(oldest);
    }
    return true;
  };

  const isOffline = (): boolean => onlineManager.isOnline() === false;

  const clearOnlineListener = (): void => {
    unsubscribeOnline?.();
    unsubscribeOnline = null;
  };

  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    clearOnlineListener();
    controller?.abort();
    controller = null;
    setState("stopped");
  };

  const scheduleReconnect = (): void => {
    if (stopped) return;
    setState("reconnecting");

    if (isOffline()) {
      waitingForOnline = true;
      return;
    }

    attempt += 1;
    const delay = computeBackoffDelay(attempt, deps.policy, deps.random);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      if (!stopped) void run();
    }, delay);
  };

  const handleMessage = (message: SseMessage): void => {
    // Teardown is a hard boundary: a frame already in flight must not reach a
    // subscriber after the owner has released the subscription.
    if (stopped) return;
    if (message.event === "connected") {
      try {
        realtimeConnectedSchema.parse(JSON.parse(message.data));
      } catch {
        return;
      }
      const wasReconnecting = attempt > 0;
      attempt = 0;
      setState("connected");
      if (wasReconnecting) {
        try {
          onReconnected?.();
        } catch {
          // A resync observer must never break the stream.
        }
      }
      return;
    }

    let payload: unknown;
    try {
      payload = JSON.parse(message.data);
    } catch {
      return;
    }
    const parsed = realtimeEventSchema.safeParse(payload);
    if (!parsed.success) return;
    // Defence in depth: the server already scopes delivery, but a frame that
    // names another tenant must never reach a subscriber of this one.
    if (parsed.data.institutionId !== institutionId) return;
    if (message.id !== undefined && !seenOnce(message.id)) return;
    if (message.id === undefined && !seenOnce(parsed.data.id)) return;
    try {
      onEvent(parsed.data);
    } catch {
      // A subscriber error must never tear down the transport.
    }
  };

  const run = async (): Promise<void> => {
    if (stopped) return;
    if (isOffline()) {
      waitingForOnline = true;
      setState(attempt === 0 ? "connecting" : "reconnecting");
      return;
    }
    waitingForOnline = false;
    setState(attempt === 0 ? "connecting" : "reconnecting");

    let token: string | null = null;
    try {
      token = await deps.getAccessToken();
    } catch {
      token = null;
    }
    if (stopped) return;
    if (!token) {
      // Unauthenticated: no connection, no timer, no retry.
      stop();
      return;
    }

    const localController = new AbortController();
    controller = localController;

    let response: Response;
    try {
      response = await deps.fetchImpl(`${deps.apiBaseUrl}/realtime`, {
        method: "GET",
        headers: {
          Accept: "text/event-stream",
          Authorization: `Bearer ${token}`,
          "X-Institution-Id": institutionId,
          "Cache-Control": "no-cache",
        },
        cache: "no-store",
        signal: localController.signal,
      });
    } catch {
      controller = null;
      if (stopped) return;
      if (localController.signal.aborted) {
        // Connectivity can stabilize before an aborted fetch rejects. In that
        // order the online observer still sees the old controller and cannot
        // start the next request, so resume here once the abort has settled.
        if (!isOffline()) void run();
        return;
      }
      scheduleReconnect();
      return;
    }

    if (stopped) return;

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        stop();
        return;
      }
      scheduleReconnect();
      return;
    }

    if (!response.body) {
      scheduleReconnect();
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const { messages, rest } = parseSseBuffer(buffer);
        buffer = rest;
        for (const message of messages) handleMessage(message);
        if (stopped) break;
      }
    } catch {
      // Abort or socket failure — fall through to the reconnect decision.
    } finally {
      try {
        await reader.cancel();
      } catch {
        // Already closed.
      }
    }

    if (stopped) return;
    controller = null;
    scheduleReconnect();
  };

  unsubscribeOnline = onlineManager.subscribe((isOnline) => {
    if (stopped) return;
    if (!isOnline) {
      waitingForOnline = true;
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
      controller?.abort();
      return;
    }
    if (!waitingForOnline) return;
    waitingForOnline = false;
    if (reconnectTimer !== null) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (!controller) void run();
  });

  void run();

  return stop;
}
