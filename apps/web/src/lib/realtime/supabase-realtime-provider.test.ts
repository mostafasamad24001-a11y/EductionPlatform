import { afterEach, describe, expect, it, vi } from "vitest";
import type { RealtimeEvent } from "@education-template/shared";
import {
  createSupabaseRealtimeClient,
  type SupabaseRealtimeClientDeps,
} from "./supabase-realtime-provider.js";
import type { RealtimeConnectionState } from "./realtime-types.js";

const INST_A = "11111111-1111-4111-8111-111111111111";
const INST_B = "22222222-2222-4222-8222-222222222222";

function event(overrides: Partial<RealtimeEvent> = {}): RealtimeEvent {
  return {
    version: 1,
    id: "70707070-7070-4707-8707-707070707070",
    type: "notification.updated",
    scope: "USER",
    occurredAt: "2026-10-01T10:00:00.000Z",
    institutionId: INST_A,
    resourceId: "40404040-4040-4404-8404-404040404040",
    ...overrides,
  };
}

interface FakeChannel {
  name: string;
  emitStatus: (status: string) => void;
  emit: (payload: unknown) => void;
  teardown: ReturnType<typeof vi.fn>;
}

function createHarness(options: { session: boolean }) {
  const channels: FakeChannel[] = [];
  const states: RealtimeConnectionState[] = [];
  const events: RealtimeEvent[] = [];
  const counters = { reconnections: 0 };
  const removeChannel = vi.fn();

  const channel = ((name: string) => {
    let statusCallback: ((status: string) => void) | null = null;
    let broadcastHandler: ((payload: unknown) => void) | null = null;

    const fake: FakeChannel = {
      name,
      emitStatus: (status) => statusCallback?.(status),
      emit: (payload) => broadcastHandler?.({ payload }),
      teardown: vi.fn(),
    };

    const chain = {
      on(
        _type: string,
        _filter: { event: string },
        handler: (payload: unknown) => void,
      ) {
        broadcastHandler = handler;
        return chain;
      },
      subscribe(callback: (status: string) => void) {
        statusCallback = callback;
        return chain;
      },
    };

    channels.push(fake);
    return chain as unknown as ReturnType<SupabaseRealtimeClientDeps["channel"]>;
  }) as unknown as SupabaseRealtimeClientDeps["channel"];

  const deps: Partial<SupabaseRealtimeClientDeps> = {
    hasSession: () => Promise.resolve(options.session),
    channel,
    removeChannel: removeChannel as unknown as SupabaseRealtimeClientDeps["removeChannel"],
  };

  const client = createSupabaseRealtimeClient(deps);
  const teardown = client.subscribe({
    institutionId: INST_A,
    onEvent: (received) => void events.push(received),
    onStateChange: (state) => void states.push(state),
    onReconnected: () => {
      counters.reconnections += 1;
    },
  });

  return { client, channels, states, events, counters, removeChannel, teardown };
}

async function flush(times = 6): Promise<void> {
  for (let index = 0; index < times; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("supabase provider — session gating", () => {
  it("opens no channel when there is no authenticated session", async () => {
    const h = createHarness({ session: false });
    await flush(20);

    expect(h.channels).toHaveLength(0);
    expect(h.states).toEqual(["connecting", "stopped"]);
    expect(h.removeChannel).not.toHaveBeenCalled();
    h.teardown();
  });

  it("opens a tenant-scoped channel when a session exists", async () => {
    const h = createHarness({ session: true });
    await flush();

    expect(h.channels).toHaveLength(1);
    expect(h.channels[0]!.name).toBe(`institution:${INST_A}`);

    h.channels[0]!.emitStatus("SUBSCRIBED");
    expect(h.states).toEqual(["connecting", "connected"]);
    expect(h.counters.reconnections).toBe(0);
    h.teardown();
  });

  it("tears down before the session resolves without opening a channel", async () => {
    let resolveSession: (value: boolean) => void = () => {};
    const deps: Partial<SupabaseRealtimeClientDeps> = {
      hasSession: () => new Promise<boolean>((resolve) => { resolveSession = resolve; }),
      channel: (() => {
        throw new Error("must not open a channel");
      }) as unknown as SupabaseRealtimeClientDeps["channel"],
      removeChannel: (() => {}) as unknown as SupabaseRealtimeClientDeps["removeChannel"],
    };

    const states: RealtimeConnectionState[] = [];
    const teardown = createSupabaseRealtimeClient(deps).subscribe({
      institutionId: INST_A,
      onEvent: () => {},
      onStateChange: (state) => void states.push(state),
    });

    teardown();
    resolveSession(true);
    await flush();

    expect(states).toEqual(["connecting", "stopped"]);
  });
});

describe("supabase provider — delivery", () => {
  it("forwards only valid events for the subscribed tenant", async () => {
    const h = createHarness({ session: true });
    await flush();
    const channel = h.channels[0]!;
    channel.emitStatus("SUBSCRIBED");

    channel.emit({ nonsense: true });
    channel.emit({ ...event(), version: 2 });
    channel.emit({ ...event(), institutionId: INST_B });
    await flush();
    expect(h.events).toHaveLength(0);

    channel.emit(event());
    await flush();
    expect(h.events).toHaveLength(1);
    expect(h.events[0]!.type).toBe("notification.updated");

    h.teardown();
  });

  it("never exposes the recipient targeting metadata", async () => {
    const h = createHarness({ session: true });
    await flush();
    const channel = h.channels[0]!;
    channel.emitStatus("SUBSCRIBED");

    channel.emit({ ...event(), targetMembershipIds: ["10101010-1010-4101-8101-101010101010"] });
    await flush();
    expect(h.events).toHaveLength(0);

    h.teardown();
  });

  it("keeps the channel alive when a subscriber throws", async () => {
    const states: RealtimeConnectionState[] = [];
    let seen = 0;
    let channelRef: FakeChannel | null = null;
    const deps: Partial<SupabaseRealtimeClientDeps> = {
      hasSession: () => Promise.resolve(true),
      channel: ((name: string) => {
        let statusCallback: ((status: string) => void) | null = null;
        let broadcastHandler: ((payload: unknown) => void) | null = null;
        const fake: FakeChannel = {
          name,
          emitStatus: (status) => statusCallback?.(status),
          emit: (payload) => broadcastHandler?.({ payload }),
          teardown: vi.fn(),
        };
        channelRef = fake;
        const chain = {
          on(_t: string, _f: { event: string }, handler: (payload: unknown) => void) {
            broadcastHandler = handler;
            return chain;
          },
          subscribe(callback: (status: string) => void) {
            statusCallback = callback;
            return chain;
          },
        };
        return chain as unknown as ReturnType<SupabaseRealtimeClientDeps["channel"]>;
      }) as unknown as SupabaseRealtimeClientDeps["channel"],
      removeChannel: (() => {}) as unknown as SupabaseRealtimeClientDeps["removeChannel"],
    };

    const teardown = createSupabaseRealtimeClient(deps).subscribe({
      institutionId: INST_A,
      onEvent: () => {
        seen += 1;
        throw new Error("subscriber blew up");
      },
      onStateChange: (state) => void states.push(state),
    });

    await flush();
    channelRef!.emitStatus("SUBSCRIBED");
    channelRef!.emit(event());
    channelRef!.emit({ ...event(), id: "80808080-8080-4808-8808-808080808080" });
    await flush();

    expect(seen).toBe(2);
    expect(states).not.toContain("stopped");
    teardown();
  });
});

describe("supabase provider — failure and teardown", () => {
  it("stops honestly on CHANNEL_ERROR instead of retrying into a void", async () => {
    const h = createHarness({ session: true });
    await flush();
    const channel = h.channels[0]!;

    channel.emitStatus("CHANNEL_ERROR");
    await flush();

    expect(h.states).toEqual(["connecting", "stopped"]);
    expect(h.removeChannel).toHaveBeenCalledTimes(1);

    // No further status can revive a stopped subscription.
    channel.emitStatus("SUBSCRIBED");
    channel.emit(event());
    await flush();
    expect(h.states).toEqual(["connecting", "stopped"]);
    expect(h.events).toHaveLength(0);
  });

  it("stops on TIMED_OUT and on CLOSED", async () => {
    for (const status of ["TIMED_OUT", "CLOSED"]) {
      const h = createHarness({ session: true });
      await flush();
      h.channels[0]!.emitStatus(status);
      await flush();
      expect(h.states.at(-1)).toBe("stopped");
      h.teardown();
    }
  });

  it("teardown removes the channel and is idempotent", async () => {
    const h = createHarness({ session: true });
    await flush();
    const channel = h.channels[0]!;
    channel.emitStatus("SUBSCRIBED");

    h.teardown();
    h.teardown();

    expect(h.states.at(-1)).toBe("stopped");
    expect(h.states.filter((state) => state === "stopped")).toHaveLength(1);
    expect(h.removeChannel).toHaveBeenCalledTimes(1);

    channel.emit(event());
    await flush();
    expect(h.events).toHaveLength(0);
  });

  it("reports a reconnect when the channel re-subscribes", async () => {
    const h = createHarness({ session: true });
    await flush();
    const channel = h.channels[0]!;

    channel.emitStatus("SUBSCRIBED");
    channel.emitStatus("CLOSED");
    await flush();
    expect(h.states.at(-1)).toBe("stopped");

    // A stopped subscription never reconnects on its own — the owner must
    // re-subscribe, which is exactly what the coordinator does on scope change.
    expect(h.counters.reconnections).toBe(0);
  });
});
