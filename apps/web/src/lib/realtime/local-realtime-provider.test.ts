import { afterEach, describe, expect, it, vi } from "vitest";
import type { RealtimeEvent } from "@education-template/shared";
import { onlineManager } from "@tanstack/react-query";
import {
  createLocalRealtimeClient,
  parseSseBuffer,
  type LocalRealtimeClientDeps,
} from "./local-realtime-provider.js";
import {
  DEFAULT_RECONNECT_POLICY,
  computeBackoffDelay,
  type RealtimeConnectionState,
} from "./realtime-types.js";

const INST_A = "11111111-1111-4111-8111-111111111111";
const INST_B = "22222222-2222-4222-8222-222222222222";
const API_BASE = "http://localhost:3001/api/v1";

const FAST_POLICY = { baseMs: 4, capMs: 40, factor: 2, jitter: 0 };

function connectedFrame(institutionId: string): string {
  return [
    "event: connected",
    `data: ${JSON.stringify({
      version: 1,
      connectionId: "50505050-5050-4505-8505-505050505050",
      institutionId,
      heartbeatIntervalMs: 25_000,
    })}`,
    "",
    "",
  ].join("\n");
}

/**
 * SSE event frame. `sseId` is the wire `id:` field; pass `null` to omit it so
 * the client has to fall back to the payload id for de-duplication.
 */
function eventFrame(
  payload: Partial<RealtimeEvent> & { id: string },
  sseId?: string | null,
): string {
  const full: RealtimeEvent = {
    version: 1,
    type: "schedule.changed",
    scope: "INSTITUTION",
    occurredAt: "2026-10-01T10:00:00.000Z",
    institutionId: INST_A,
    resourceId: "40404040-4040-4404-8404-404040404040",
    ...payload,
  };
  const idLine = sseId === null ? [] : [`id: ${sseId ?? payload.id}`];
  return [
    ...idLine,
    `event: ${full.type}`,
    `data: ${JSON.stringify(full)}`,
    "",
    "",
  ].join("\n");
}

interface FakeStream {
  response: Response;
  push: (text: string) => void;
  fail: (error?: unknown) => void;
}

function createFakeStream(): FakeStream {
  const encoder = new TextEncoder();
  type Item =
    | { kind: "chunk"; bytes: Uint8Array }
    | { kind: "error"; error: unknown }
    | { kind: "end" };
  const queue: Item[] = [];
  let waiter: {
    resolve: (result: { value?: Uint8Array; done: boolean }) => void;
    reject: (error: unknown) => void;
  } | null = null;

  const pump = (): void => {
    if (!waiter) return;
    const item = queue.shift();
    if (!item) return;
    const pending = waiter;
    waiter = null;
    if (item.kind === "chunk") pending.resolve({ value: item.bytes, done: false });
    else if (item.kind === "error") pending.reject(item.error);
    else pending.resolve({ value: undefined, done: true });
  };

  const reader = {
    read: (): Promise<{ value?: Uint8Array; done: boolean }> =>
      new Promise((resolve, reject) => {
        waiter = { resolve, reject };
        pump();
      }),
    cancel: (): Promise<void> => {
      queue.length = 0;
      if (waiter) {
        const pending = waiter;
        waiter = null;
        pending.resolve({ value: undefined, done: true });
      }
      return Promise.resolve();
    },
  };

  return {
    response: {
      ok: true,
      status: 200,
      body: { getReader: () => reader },
    } as unknown as Response,
    push: (text) => {
      queue.push({ kind: "chunk", bytes: encoder.encode(text) });
      pump();
    },
    fail: (error = new Error("stream failed")) => {
      queue.push({ kind: "error", error });
      pump();
    },
  };
}

async function flush(times = 8): Promise<void> {
  for (let index = 0; index < times; index += 1) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

async function until(predicate: () => boolean, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) throw new Error("condition not reached in time");
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

type ScriptedResponse = FakeStream | { ok: boolean; status: number };

interface Harness {
  fetchImpl: ReturnType<typeof vi.fn>;
  states: RealtimeConnectionState[];
  events: RealtimeEvent[];
  counters: { reconnections: number };
  streams: FakeStream[];
  teardown: () => void;
}

function harness(token: string | null = "access-token", script: ScriptedResponse[] = []): Harness {
  const states: RealtimeConnectionState[] = [];
  const events: RealtimeEvent[] = [];
  const counters = { reconnections: 0 };
  const streams: FakeStream[] = [];
  let call = 0;

  const fetchImpl = vi.fn(async () => {
    const next = script[call];
    call += 1;
    if (next === undefined) throw new Error("no scripted response left");
    if ("status" in next) {
      return { ok: next.ok, status: next.status, body: null } as unknown as Response;
    }
    streams.push(next);
    return next.response;
  });

  const deps: Partial<LocalRealtimeClientDeps> = {
    getAccessToken: () => Promise.resolve(token),
    fetchImpl: fetchImpl as unknown as typeof fetch,
    apiBaseUrl: API_BASE,
    random: () => 0.5,
    policy: FAST_POLICY,
  };

  const teardown = createLocalRealtimeClient(deps).subscribe({
    institutionId: INST_A,
    onEvent: (event) => void events.push(event),
    onStateChange: (state) => void states.push(state),
    onReconnected: () => {
      counters.reconnections += 1;
    },
  });

  return { fetchImpl, states, events, counters, streams, teardown };
}

async function connect(h: Harness): Promise<FakeStream> {
  await until(() => h.streams.length >= 1);
  const stream = h.streams[0]!;
  stream.push(connectedFrame(INST_A));
  await until(() => h.states.includes("connected"));
  return stream;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("computeBackoffDelay", () => {
  const policy = DEFAULT_RECONNECT_POLICY;

  it("grows exponentially without jitter", () => {
    const noJitter = { ...policy, jitter: 0 };
    expect(computeBackoffDelay(1, noJitter, () => 0.5)).toBe(1_000);
    expect(computeBackoffDelay(2, noJitter, () => 0.5)).toBe(2_000);
    expect(computeBackoffDelay(3, noJitter, () => 0.5)).toBe(4_000);
    expect(computeBackoffDelay(6, noJitter, () => 0.5)).toBe(30_000);
  });

  it("respects the cap on a long outage", () => {
    expect(computeBackoffDelay(50, { ...policy, jitter: 0 }, () => 0.5)).toBe(
      policy.capMs,
    );
  });

  it("applies symmetric jitter around the nominal delay", () => {
    expect(computeBackoffDelay(1, policy, () => 0)).toBe(800);
    expect(computeBackoffDelay(1, policy, () => 0.5)).toBe(1_000);
    expect(computeBackoffDelay(1, policy, () => 1)).toBe(1_200);
  });

  it("never returns a negative delay", () => {
    expect(computeBackoffDelay(0, { ...policy, jitter: 1 }, () => 0)).toBe(0);
  });
});

describe("parseSseBuffer", () => {
  it("returns complete messages and keeps the remainder for the next read", () => {
    const partial = parseSseBuffer(
      'event: connected\ndata: {"a":1}\n\nevent: schedu',
    );
    expect(partial.messages).toEqual([{ event: "connected", data: '{"a":1}' }]);
    expect(partial.rest).toBe("event: schedu");

    const completed = parseSseBuffer(
      `${partial.rest}le.changed\ndata: {"b":2}\n\n: ping\n\n`,
    );
    expect(completed.messages).toHaveLength(1);
    expect(completed.messages[0]!.event).toBe("schedule.changed");
    expect(completed.messages[0]!.data).toBe('{"b":2}');
    expect(completed.rest).toBe("");
  });

  it("skips comment frames and joins multi-line data", () => {
    const { messages } = parseSseBuffer(
      ': ping\n\nevent: x\ndata: line1\ndata: line2\nid: 7\n\n',
    );
    expect(messages).toEqual([{ event: "x", data: "line1\nline2", id: "7" }]);
  });
});

describe("local provider — authentication gating", () => {
  it("opens no connection, no timer and no retry when there is no credential", async () => {
    const h = harness(null, []);
    await flush();
    await flush();

    expect(h.fetchImpl).not.toHaveBeenCalled();
    expect(h.states).toEqual(["connecting", "stopped"]);
    h.teardown();
  });

  it("stops terminally on 401 without hammering auth", async () => {
    const h = harness("access-token", [{ ok: false, status: 401 }]);
    await flush(25);

    expect(h.fetchImpl).toHaveBeenCalledTimes(1);
    expect(h.states).toEqual(["connecting", "stopped"]);
    h.teardown();
  });

  it("stops terminally on 403 without hammering auth", async () => {
    const h = harness("access-token", [{ ok: false, status: 403 }]);
    await flush(25);

    expect(h.fetchImpl).toHaveBeenCalledTimes(1);
    expect(h.states).toEqual(["connecting", "stopped"]);
    h.teardown();
  });
});

describe("local provider — transport hygiene", () => {
  it("sends the bearer token in the header only and never in the URL", async () => {
    const h = harness("super-secret-token", [createFakeStream()]);
    await until(() => h.fetchImpl.mock.calls.length === 1);

    const [url, init] = h.fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`${API_BASE}/realtime`);
    expect(url).not.toContain("token");
    expect(url).not.toContain("?");
    expect(url).not.toContain("#");

    const headers = init.headers as Record<string, string>;
    expect(headers["Authorization"]).toBe("Bearer super-secret-token");
    expect(headers["X-Institution-Id"]).toBe(INST_A);
    expect(headers["Accept"]).toBe("text/event-stream");

    h.teardown();
    await flush();
  });

  it("becomes connected on a valid connected frame without firing onReconnected", async () => {
    const h = harness("access-token", [createFakeStream()]);
    const stream = await connect(h);

    expect(h.states).toEqual(["connecting", "connected"]);
    expect(h.counters.reconnections).toBe(0);
    expect(h.streams).toHaveLength(1);
    stream.push(": ping\n\n");
    await flush();
    h.teardown();
    await flush();
  });

  it("buffers partial frames, skips heartbeats and drops malformed payloads", async () => {
    const h = harness("access-token", [createFakeStream()]);
    const stream = await connect(h);

    // Heartbeat comments never surface.
    stream.push(": ping\n\n");
    await flush();
    expect(h.events).toHaveLength(0);

    // An incomplete frame is not processed until its terminator arrives.
    const id = "70707070-7070-4707-8707-707070707070";
    const frame = eventFrame({ id });
    const cut = frame.indexOf("\n\n");
    stream.push(frame.slice(0, cut + 1));
    await flush();
    expect(h.events).toHaveLength(0);

    stream.push(frame.slice(cut + 1));
    await flush();
    expect(h.events).toHaveLength(1);

    // Unparseable payloads are dropped silently.
    stream.push("event: schedule.changed\ndata: not-json\n\n");
    await flush();
    expect(h.events).toHaveLength(1);

    h.teardown();
    await flush();
  });

  it("rejects unknown versions, foreign tenants and replayed ids", async () => {
    const h = harness("access-token", [createFakeStream()]);
    const stream = await connect(h);

    const id = "70707070-7070-4707-8707-707070707070";
    const otherId = "80808080-8080-4808-8808-808080808080";

    // Unknown wire version.
    stream.push(eventFrame({ id, version: 2 as unknown as 1 }));
    // A frame naming another tenant.
    stream.push(eventFrame({ id: otherId, institutionId: INST_B }));
    await flush();
    expect(h.events).toHaveLength(0);

    // Valid, delivered exactly once.
    stream.push(eventFrame({ id }));
    await flush();
    stream.push(eventFrame({ id }));
    await flush();
    expect(h.events).toHaveLength(1);

    // Same payload replayed without a wire id still de-duplicates.
    const bare = eventFrame({ id: otherId }, null);
    stream.push(bare);
    await flush();
    stream.push(bare);
    await flush();
    expect(h.events).toHaveLength(2);
    expect(h.events.map((event) => event.id)).toEqual([id, otherId]);

    h.teardown();
    await flush();
  });

  it("keeps the transport alive when a subscriber throws", async () => {
    const states: RealtimeConnectionState[] = [];
    let seen = 0;
    const fake = createFakeStream();
    const teardown = createLocalRealtimeClient({
      getAccessToken: () => Promise.resolve("access-token"),
      fetchImpl: (async () => fake.response) as unknown as typeof fetch,
      apiBaseUrl: API_BASE,
      random: () => 0.5,
      policy: FAST_POLICY,
    }).subscribe({
      institutionId: INST_A,
      onEvent: () => {
        seen += 1;
        throw new Error("subscriber blew up");
      },
      onStateChange: (state) => void states.push(state),
    });

    await until(() => states.includes("connecting"));
    fake.push(connectedFrame(INST_A));
    await until(() => states.includes("connected"));
    fake.push(eventFrame({ id: "90909090-9090-4909-8909-909090909090" }));
    fake.push(eventFrame({ id: "a0a0a0a0-a0a0-4a0a-8a0a-a0a0a0a0a0a0" }));
    await flush();

    expect(seen).toBe(2);
    expect(states).not.toContain("stopped");

    teardown();
    await flush();
  });
});

describe("local provider — reconnect, offline and teardown", () => {
  it("retries a broken stream with backoff and reports the reconnect", async () => {
    const first = createFakeStream();
    const second = createFakeStream();
    const h = harness("access-token", [first, second]);

    await until(() => h.fetchImpl.mock.calls.length === 1);
    first.push(connectedFrame(INST_A));
    await until(() => h.states.includes("connected"));

    first.fail();
    await until(() => h.states.includes("reconnecting"));
    await until(() => h.fetchImpl.mock.calls.length === 2);

    second.push(connectedFrame(INST_A));
    await until(() => h.counters.reconnections === 1);
    expect(h.counters.reconnections).toBe(1);

    h.teardown();
    await flush();
  });

  it("retries a non-auth server error rather than stopping", async () => {
    const stream = createFakeStream();
    const h = harness("access-token", [{ ok: false, status: 500 }, stream]);

    await until(() => h.fetchImpl.mock.calls.length === 2);
    stream.push(connectedFrame(INST_A));
    await until(() => h.states.includes("connected"));

    expect(h.states[0]).toBe("connecting");
    expect(h.states).not.toContain("stopped");
    h.teardown();
    await flush();
  });

  it("pauses retries while offline and resumes on the online event", async () => {
    const first = createFakeStream();
    const second = createFakeStream();
    const h = harness("access-token", [first, second]);

    await until(() => h.fetchImpl.mock.calls.length === 1);
    first.push(connectedFrame(INST_A));
    await until(() => h.states.includes("connected"));

    Object.defineProperty(window.navigator, "onLine", { configurable: true, value: false });
    try {
      window.dispatchEvent(new Event("offline"));
      first.fail();
      await until(() => h.states.includes("reconnecting"));
      await new Promise((resolve) => setTimeout(resolve, 80));
      expect(h.fetchImpl).toHaveBeenCalledTimes(1);

      Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
      window.dispatchEvent(new Event("online"));
      await until(() => h.fetchImpl.mock.calls.length === 2);
    } finally {
      Object.defineProperty(window.navigator, "onLine", { configurable: true, value: true });
    }

    h.teardown();
    await flush();
  });

  it("reconnects when connectivity returns before an aborted fetch settles", async () => {
    const first = createFakeStream();
    const third = createFakeStream();
    let calls = 0;
    const deferred = {
      reject: undefined as ((reason?: unknown) => void) | undefined,
    };
    const fetchImpl = vi.fn(async () => {
      calls += 1;
      if (calls === 1) return first.response;
      if (calls === 2) {
        return await new Promise<Response>((_resolve, reject) => {
          deferred.reject = () =>
            reject(new Error("aborted fetch settled late"));
        });
      }
      if (calls === 3) return third.response;
      throw new Error("unexpected extra fetch");
    });
    const states: RealtimeConnectionState[] = [];
    const teardown = createLocalRealtimeClient({
      getAccessToken: () => Promise.resolve("access-token"),
      fetchImpl: fetchImpl as unknown as typeof fetch,
      apiBaseUrl: API_BASE,
      random: () => 0.5,
      policy: FAST_POLICY,
    }).subscribe({
      institutionId: INST_A,
      onEvent: () => undefined,
      onStateChange: (state) => states.push(state),
    });

    try {
      await until(() => calls === 1);
      first.push(connectedFrame(INST_A));
      await until(() => states.includes("connected"));
      first.fail();
      await until(() => calls === 2);

      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
      deferred.reject?.();

      await until(() => calls === 3);
      third.push(connectedFrame(INST_A));
      await until(() => states.filter((state) => state === "connected").length === 2);
    } finally {
      teardown();
      onlineManager.setOnline(true);
    }
  });

  it("teardown stops the stream, clears timers and is idempotent", async () => {
    const h = harness("access-token", [createFakeStream()]);
    const stream = await connect(h);

    h.teardown();
    h.teardown();

    expect(h.states.at(-1)).toBe("stopped");
    expect(h.states.filter((state) => state === "stopped")).toHaveLength(1);

    stream.push(eventFrame({ id: "b0b0b0b0-b0b0-4b0b-8b0b-b0b0b0b0b0b0" }));
    stream.fail();
    await new Promise((resolve) => setTimeout(resolve, 80));

    expect(h.events).toHaveLength(0);
    expect(h.fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("a stale teardown does not poison a later subscription", async () => {
    const h = harness("access-token", [createFakeStream()]);
    await until(() => h.fetchImpl.mock.calls.length === 1);
    h.teardown();
    await flush();

    const states: RealtimeConnectionState[] = [];
    const fake = createFakeStream();
    const teardown = createLocalRealtimeClient({
      getAccessToken: () => Promise.resolve("access-token"),
      fetchImpl: (async () => fake.response) as unknown as typeof fetch,
      apiBaseUrl: API_BASE,
      random: () => 0.5,
      policy: FAST_POLICY,
    }).subscribe({
      institutionId: INST_B,
      onEvent: () => {},
      onStateChange: (state) => void states.push(state),
    });

    await until(() => states.includes("connecting"));
    fake.push(connectedFrame(INST_B));
    await until(() => states.includes("connected"));
    expect(states).not.toContain("stopped");
    teardown();
    await flush();
  });

  it("handles an asynchronously rejected reader cancellation during sign-out", async () => {
    let rejectRead: ((error: Error) => void) | undefined;
    const cancel = vi.fn().mockRejectedValue(new DOMException("Stream aborted", "AbortError"));
    const read = vi.fn(() => new Promise((_, reject) => { rejectRead = reject; }));
    const teardown = createLocalRealtimeClient({
      getAccessToken: async () => "demo-access-token",
      fetchImpl: (async () => ({
        ok: true,
        status: 200,
        body: { getReader: () => ({ read, cancel }) },
      })) as unknown as typeof fetch,
      apiBaseUrl: API_BASE,
      policy: FAST_POLICY,
    }).subscribe({ institutionId: INST_A, onEvent: () => undefined });

    await until(() => read.mock.calls.length === 1);
    teardown();
    rejectRead?.(new DOMException("Stream aborted", "AbortError"));
    await until(() => cancel.mock.calls.length === 1);
    await flush();
    expect(cancel).toHaveBeenCalledOnce();
    // Vitest also fails this test on any unhandled promise rejection.
  });
});
