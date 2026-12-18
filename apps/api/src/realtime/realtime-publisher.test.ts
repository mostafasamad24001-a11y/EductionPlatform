import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RealtimeEvent } from "@education-template/shared";
import {
  clearRealtimeSubscriptions,
  subscribeRealtime,
} from "./realtime-hub.js";

const control = vi.hoisted(() => ({ hubShouldThrow: false }));

vi.mock("./realtime-hub.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./realtime-hub.js")>();
  return {
    ...actual,
    publishRealtime: (event: Parameters<typeof actual.publishRealtime>[0]) => {
      if (control.hubShouldThrow) throw new Error("hub exploded");
      return actual.publishRealtime(event);
    },
  };
});

const {
  publishNotificationCreated,
  publishNotificationUpdated,
  publishScheduleChanged,
  setRealtimePublisherLogger,
} = await import("./realtime-publisher.js");

const INST_A = "11111111-1111-4111-8111-111111111111";
const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const MEM_A1 = "10101010-1010-4101-8101-101010101010";
const RESOURCE = "40404040-4040-4404-8404-404040404040";

function recorder(): { events: RealtimeEvent[]; handler: (event: RealtimeEvent) => void } {
  const events: RealtimeEvent[] = [];
  return { events, handler: (event) => void events.push(event) };
}

function subscribeTarget(): RealtimeEvent[] {
  const target = recorder();
  subscribeRealtime(
    { applicationUserId: USER_A, membershipId: MEM_A1, institutionId: INST_A },
    target.handler,
  );
  return target.events;
}

beforeEach(() => {
  clearRealtimeSubscriptions();
  control.hubShouldThrow = false;
  setRealtimePublisherLogger(null);
});

describe("publishNotificationCreated", () => {
  it("emits a USER scoped notification.created for the committed row", () => {
    const events = subscribeTarget();

    publishNotificationCreated({
      institutionId: INST_A,
      resourceId: RESOURCE,
      targetMembershipIds: [MEM_A1],
    });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      version: 1,
      type: "notification.created",
      scope: "USER",
      institutionId: INST_A,
      resourceId: RESOURCE,
    });
    expect(events[0]!.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(Number.isNaN(Date.parse(events[0]!.occurredAt))).toBe(false);
  });

  it("emits nothing when there is no recipient", () => {
    const events = subscribeTarget();

    publishNotificationCreated({
      institutionId: INST_A,
      resourceId: RESOURCE,
      targetMembershipIds: [],
    });

    expect(events).toHaveLength(0);
  });
});

describe("publishNotificationUpdated", () => {
  it("carries a nullable resourceId for aggregate-wide read state", () => {
    const events = subscribeTarget();

    publishNotificationUpdated({
      institutionId: INST_A,
      resourceId: RESOURCE,
      targetMembershipIds: [MEM_A1],
    });
    publishNotificationUpdated({
      institutionId: INST_A,
      resourceId: null,
      targetMembershipIds: [MEM_A1],
    });

    expect(events).toHaveLength(2);
    expect(events[0]!.type).toBe("notification.updated");
    expect(events[0]!.resourceId).toBe(RESOURCE);
    expect(events[1]!.resourceId).toBeNull();
  });

  it("emits nothing for an empty recipient list", () => {
    const events = subscribeTarget();

    publishNotificationUpdated({
      institutionId: INST_A,
      resourceId: null,
      targetMembershipIds: [],
    });

    expect(events).toHaveLength(0);
  });
});

describe("publishScheduleChanged", () => {
  it("emits an INSTITUTION scoped schedule.changed", () => {
    const events = subscribeTarget();

    publishScheduleChanged({ institutionId: INST_A, resourceId: RESOURCE });

    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      type: "schedule.changed",
      scope: "INSTITUTION",
      institutionId: INST_A,
      resourceId: RESOURCE,
    });
    expect(events[0]).not.toHaveProperty("targetMembershipIds");
  });
});

describe("failure containment", () => {
  it("swallows a hub failure and routes it to the injected logger", () => {
    const warn = vi.fn();
    setRealtimePublisherLogger({ warn });
    control.hubShouldThrow = true;

    expect(() =>
      publishScheduleChanged({ institutionId: INST_A, resourceId: RESOURCE }),
    ).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![1]).toBe("realtime publish failed");
  });

  it("is a total no-op when no logger is injected", () => {
    control.hubShouldThrow = true;

    expect(() =>
      publishNotificationCreated({
        institutionId: INST_A,
        resourceId: RESOURCE,
        targetMembershipIds: [MEM_A1],
      }),
    ).not.toThrow();
  });

  it("does not throw when nothing is subscribed", () => {
    expect(() =>
      publishNotificationUpdated({
        institutionId: INST_A,
        resourceId: RESOURCE,
        targetMembershipIds: [MEM_A1],
      }),
    ).not.toThrow();
  });
});
