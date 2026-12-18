import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { RealtimeEvent } from "@education-template/shared";
import { RealtimeCoordinator } from "./RealtimeCoordinator";
import type { RealtimeSubscriptionOptions } from "@/lib/realtime/realtime-types";

const INST_A = "11111111-1111-4111-8111-111111111111";
const INST_B = "22222222-2222-4222-8222-222222222222";

const mocks = vi.hoisted(() => ({
  state: {
    isAuthenticated: true,
    userId: "user-a",
    selectedInstitutionId: "11111111-1111-4111-8111-111111111111" as string | null,
    membershipId: "membership-a",
    roles: ["student"] as string[],
    permissions: ["notifications.read"] as string[],
    authorizationLoading: false,
    authorizationError: false,
  },
  subscriptions: [] as RealtimeSubscriptionOptions[],
  teardowns: [] as ReturnType<typeof vi.fn>[],
  client: {
    kind: "local" as const,
    subscribe: vi.fn(),
  },
}));

vi.mock("@/lib/realtime", () => ({
  createRealtimeClient: () => mocks.client,
}));

vi.mock("@/lib/auth-adapter", () => ({
  useAuth: () => ({
    isAuthenticated: mocks.state.isAuthenticated,
    supabaseUser: mocks.state.isAuthenticated ? { id: mocks.state.userId } : null,
  }),
}));

vi.mock("@/features/institutions/InstitutionProvider", () => ({
  useInstitution: () => ({
    selectedInstitutionId: mocks.state.selectedInstitutionId,
    selectedInstitution: mocks.state.selectedInstitutionId
      ? { membershipId: mocks.state.membershipId }
      : null,
  }),
}));

vi.mock("@/features/authorization/use-authorization", () => ({
  useAuthorization: () => ({
    authorization: {
      roles: mocks.state.roles,
      permissions: mocks.state.permissions,
    },
    isLoading: mocks.state.authorizationLoading,
    isError: mocks.state.authorizationError,
  }),
}));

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

let queryClient: QueryClient;
/** Query-key prefixes observed on `invalidateQueries`, in call order. */
let invalidated: unknown[][] = [];

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

function render() {
  return renderHook(() => RealtimeCoordinator(), { wrapper });
}

function lastSubscription(): RealtimeSubscriptionOptions {
  const options = mocks.subscriptions.at(-1);
  if (!options) throw new Error("no subscription was opened");
  return options;
}

function invalidatedKeys(): unknown[][] {
  return invalidated;
}

beforeEach(() => {
  mocks.state.isAuthenticated = true;
  mocks.state.userId = "user-a";
  mocks.state.selectedInstitutionId = INST_A;
  mocks.state.membershipId = "membership-a";
  mocks.state.roles = ["student"];
  mocks.state.permissions = ["notifications.read"];
  mocks.state.authorizationLoading = false;
  mocks.state.authorizationError = false;
  mocks.subscriptions.length = 0;
  mocks.teardowns.length = 0;
  mocks.client.subscribe.mockReset();
  mocks.client.subscribe.mockImplementation((options: RealtimeSubscriptionOptions) => {
    mocks.subscriptions.push(options);
    const teardown = vi.fn();
    mocks.teardowns.push(teardown);
    return teardown;
  });

  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  invalidated = [];
  const original = queryClient.invalidateQueries.bind(queryClient);
  queryClient.invalidateQueries = (async (filters?: unknown) => {
    const key = (filters as { queryKey?: unknown[] } | undefined)?.queryKey;
    if (key !== undefined) invalidated.push(key);
    return original(filters as never);
  }) as typeof queryClient.invalidateQueries;
});

afterEach(() => {
  queryClient.clear();
});

describe("RealtimeCoordinator — subscription lifecycle", () => {
  it("subscribes for the authenticated user inside the selected tenant", () => {
    const { unmount } = render();

    expect(mocks.client.subscribe).toHaveBeenCalledTimes(1);
    expect(lastSubscription().institutionId).toBe(INST_A);

    unmount();
    expect(mocks.teardowns[0]).toHaveBeenCalledTimes(1);
  });

  it("does not subscribe while unauthenticated", () => {
    mocks.state.isAuthenticated = false;
    const { unmount } = render();

    expect(mocks.client.subscribe).not.toHaveBeenCalled();
    unmount();
  });

  it("does not subscribe until a tenant is selected", () => {
    mocks.state.selectedInstitutionId = null;
    const { unmount } = render();

    expect(mocks.client.subscribe).not.toHaveBeenCalled();
    unmount();
  });

  it("does not subscribe until the current authorization context is ready", () => {
    mocks.state.authorizationLoading = true;
    const { rerender, unmount } = render();
    expect(mocks.client.subscribe).not.toHaveBeenCalled();

    act(() => {
      mocks.state.authorizationLoading = false;
    });
    rerender();

    expect(mocks.client.subscribe).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("tears down and re-subscribes when the selected tenant changes", () => {
    const { rerender, unmount } = render();
    expect(lastSubscription().institutionId).toBe(INST_A);

    act(() => {
      mocks.state.selectedInstitutionId = INST_B;
    });
    rerender();

    expect(mocks.teardowns[0]).toHaveBeenCalledTimes(1);
    expect(mocks.client.subscribe).toHaveBeenCalledTimes(2);
    expect(lastSubscription().institutionId).toBe(INST_B);

    unmount();
    expect(mocks.teardowns[1]).toHaveBeenCalledTimes(1);
  });

  it("tears down on logout and does not re-subscribe", () => {
    const { rerender, unmount } = render();
    expect(mocks.client.subscribe).toHaveBeenCalledTimes(1);

    act(() => {
      mocks.state.isAuthenticated = false;
    });
    rerender();

    expect(mocks.teardowns[0]).toHaveBeenCalledTimes(1);
    expect(mocks.client.subscribe).toHaveBeenCalledTimes(1);

    unmount();
  });

  it("replaces the private subscription when the authenticated account changes", () => {
    const { rerender, unmount } = render();
    expect(mocks.client.subscribe).toHaveBeenCalledTimes(1);

    act(() => {
      mocks.state.userId = "user-b";
    });
    rerender();

    expect(mocks.teardowns[0]).toHaveBeenCalledTimes(1);
    expect(mocks.client.subscribe).toHaveBeenCalledTimes(2);

    unmount();
    expect(mocks.teardowns[1]).toHaveBeenCalledTimes(1);
  });

  it("replaces the subscription when membership or persona changes", () => {
    const { rerender, unmount } = render();

    act(() => {
      mocks.state.membershipId = "membership-b";
      mocks.state.roles = ["teacher"];
      mocks.state.permissions = ["notifications.read", "schedule.manage"];
    });
    rerender();

    expect(mocks.teardowns[0]).toHaveBeenCalledTimes(1);
    expect(mocks.client.subscribe).toHaveBeenCalledTimes(2);

    unmount();
    expect(mocks.teardowns[1]).toHaveBeenCalledTimes(1);
  });
});

describe("RealtimeCoordinator — invalidation mapping", () => {
  it("invalidates the notification family for notification events", () => {
    render();
    const options = lastSubscription();

    act(() => {
      options.onEvent(event({ type: "notification.created" }));
    });
    act(() => {
      options.onEvent(event({ id: "80808080-8080-4808-8808-808080808080", type: "notification.updated" }));
    });

    expect(invalidatedKeys()).toEqual([
      ["notifications"],
      ["notifications"],
    ]);
  });

  it("invalidates timetable and recurrence families for schedule events", () => {
    render();
    const options = lastSubscription();

    act(() => {
      options.onEvent(event({ type: "schedule.changed", scope: "INSTITUTION" }));
    });

    expect(invalidatedKeys()).toEqual([["timetable"], ["recurrences"]]);
  });

  it.each(["calendar.event.changed", "holiday.changed"] as const)(
    "invalidates only the current institution calendar for %s",
    (type) => {
      render();
      act(() => {
        lastSubscription().onEvent(event({ type, scope: "INSTITUTION" }));
      });

      expect(invalidatedKeys()).toEqual([
        ["calendar", INST_A, "events"],
      ]);
    },
  );

  it("invalidates only current-institution academic context families", () => {
    render();
    act(() => {
      lastSubscription().onEvent(
        event({ type: "academic.context.changed", scope: "INSTITUTION" }),
      );
    });

    expect(invalidatedKeys()).toEqual([
      ["academics", INST_A, "years"],
      ["academics", INST_A, "terms"],
      ["calendar", INST_A, "events"],
      ["institution-config", INST_A, "effective"],
    ]);
  });

  it("ignores events naming another tenant", () => {
    render();
    const options = lastSubscription();

    act(() => {
      options.onEvent(event({ institutionId: INST_B }));
      options.onEvent(event({ id: "80808080-8080-4808-8808-808080808080", institutionId: INST_B, type: "schedule.changed" }));
    });

    expect(invalidatedKeys()).toEqual([]);
  });

  it("ignores calendar and academic events naming another tenant", () => {
    render();
    const options = lastSubscription();

    act(() => {
      options.onEvent(
        event({
          institutionId: INST_B,
          type: "calendar.event.changed",
          scope: "INSTITUTION",
        }),
      );
      options.onEvent(
        event({
          institutionId: INST_B,
          type: "academic.context.changed",
          scope: "INSTITUTION",
        }),
      );
    });

    expect(invalidatedKeys()).toEqual([]);
  });

  it("ignores unknown event types without invalidating anything", () => {
    render();
    const options = lastSubscription();

    act(() => {
      options.onEvent(event({ type: "totally.unknown.event" as RealtimeEvent["type"] }));
      options.onEvent(event({ id: "90909090-9090-4909-8909-909090909090", type: "future.event.v2" as RealtimeEvent["type"] }));
    });

    expect(invalidatedKeys()).toEqual([]);
  });

  it("re-invalidates only known tenant-scoped families after a reconnect", () => {
    render();
    const options = lastSubscription();

    act(() => {
      options.onReconnected?.();
    });

    expect(invalidatedKeys()).toEqual([
      ["notifications"],
      ["timetable"],
      ["recurrences"],
      ["calendar", INST_A, "events"],
      ["academics", INST_A, "years"],
      ["academics", INST_A, "terms"],
      ["institution-config", INST_A, "effective"],
    ]);
  });
});
