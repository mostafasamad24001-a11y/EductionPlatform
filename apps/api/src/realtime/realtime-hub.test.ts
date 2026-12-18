import { beforeEach, describe, expect, it } from "vitest";
import type { OutgoingRealtimeEvent, RealtimeEvent } from "@education-template/shared";
import {
  MAX_SUBSCRIPTIONS_PER_IDENTITY,
  clearRealtimeSubscriptions,
  identitySubscriptionCount,
  publishRealtime,
  realtimeSubscriptionCount,
  subscribeRealtime,
} from "./realtime-hub.js";
import { RealtimeConnectionLimitError } from "../lib/errors/app-errors.js";

const INST_A = "11111111-1111-4111-8111-111111111111";
const INST_B = "22222222-2222-4222-8222-222222222222";
const USER_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const USER_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MEM_A1 = "10101010-1010-4101-8101-101010101010";
const MEM_A2 = "20202020-2020-4202-8202-202020202020";
const MEM_B1 = "30303030-3030-4303-8303-303030303030";
const RESOURCE = "40404040-4040-4404-8404-404040404040";

function userEvent(overrides: Partial<OutgoingRealtimeEvent> = {}): OutgoingRealtimeEvent {
  return {
    version: 1,
    id: "50505050-5050-4505-8505-505050505050",
    type: "notification.updated",
    scope: "USER",
    occurredAt: "2026-10-01T10:00:00.000Z",
    institutionId: INST_A,
    resourceId: RESOURCE,
    targetMembershipIds: [MEM_A1],
    ...overrides,
  };
}

function institutionEvent(
  overrides: Partial<OutgoingRealtimeEvent> = {},
): OutgoingRealtimeEvent {
  return {
    version: 1,
    id: "60606060-6060-4606-8606-606060606060",
    type: "schedule.changed",
    scope: "INSTITUTION",
    occurredAt: "2026-10-01T10:00:00.000Z",
    institutionId: INST_A,
    resourceId: RESOURCE,
    ...overrides,
  };
}

function recorder(): { events: RealtimeEvent[]; handler: (event: RealtimeEvent) => void } {
  const events: RealtimeEvent[] = [];
  return { events, handler: (event) => void events.push(event) };
}

beforeEach(() => {
  clearRealtimeSubscriptions();
});

describe("subscribeRealtime — subscription accounting", () => {
  it("registers and unregisters subscribers idempotently", () => {
    const unsubscribe = subscribeRealtime(
      { applicationUserId: USER_A, membershipId: MEM_A1, institutionId: INST_A },
      () => {},
    );
    expect(realtimeSubscriptionCount()).toBe(1);

    unsubscribe();
    unsubscribe();
    expect(realtimeSubscriptionCount()).toBe(0);
  });

  it("caps concurrent streams per (applicationUserId, institutionId)", () => {
    const subscription = {
      applicationUserId: USER_A,
      membershipId: MEM_A1,
      institutionId: INST_A,
    };
    const unsubscribers: Array<() => void> = [];
    for (let index = 0; index < MAX_SUBSCRIPTIONS_PER_IDENTITY; index += 1) {
      unsubscribers.push(subscribeRealtime(subscription, () => {}));
    }

    expect(identitySubscriptionCount(USER_A, INST_A)).toBe(
      MAX_SUBSCRIPTIONS_PER_IDENTITY,
    );
    expect(() => subscribeRealtime(subscription, () => {})).toThrow(
      RealtimeConnectionLimitError,
    );
    expect(realtimeSubscriptionCount()).toBe(MAX_SUBSCRIPTIONS_PER_IDENTITY);

    unsubscribers[0]!();
    expect(identitySubscriptionCount(USER_A, INST_A)).toBe(
      MAX_SUBSCRIPTIONS_PER_IDENTITY - 1,
    );
    expect(() => subscribeRealtime(subscription, () => {})).not.toThrow();
  });

  it("counts the cap per institution and per user, not globally", () => {
    for (let index = 0; index < MAX_SUBSCRIPTIONS_PER_IDENTITY; index += 1) {
      subscribeRealtime(
        { applicationUserId: USER_A, membershipId: MEM_A1, institutionId: INST_A },
        () => {},
      );
    }
    expect(() =>
      subscribeRealtime(
        { applicationUserId: USER_A, membershipId: MEM_A1, institutionId: INST_A },
        () => {},
      ),
    ).toThrow(RealtimeConnectionLimitError);

    // Same user, different tenant: its own budget.
    expect(() =>
      subscribeRealtime(
        { applicationUserId: USER_A, membershipId: MEM_A1, institutionId: INST_B },
        () => {},
      ),
    ).not.toThrow();

    // Different user, same tenant: its own budget.
    expect(() =>
      subscribeRealtime(
        { applicationUserId: USER_B, membershipId: MEM_A2, institutionId: INST_A },
        () => {},
      ),
    ).not.toThrow();

    expect(realtimeSubscriptionCount()).toBe(
      MAX_SUBSCRIPTIONS_PER_IDENTITY + 2,
    );
  });

  it("clearRealtimeSubscriptions drops every subscriber", () => {
    subscribeRealtime(
      { applicationUserId: USER_A, membershipId: MEM_A1, institutionId: INST_A },
      () => {},
    );
    subscribeRealtime(
      { applicationUserId: USER_B, membershipId: MEM_B1, institutionId: INST_B },
      () => {},
    );
    clearRealtimeSubscriptions();
    expect(realtimeSubscriptionCount()).toBe(0);

    const target = recorder();
    subscribeRealtime(
      { applicationUserId: USER_A, membershipId: MEM_A1, institutionId: INST_A },
      target.handler,
    );
    publishRealtime(userEvent());
    expect(target.events).toHaveLength(1);
  });
});

describe("publishRealtime — tenant and user isolation", () => {
  it("delivers a USER event only to the targeted membership of the tenant", () => {
    const targeted = recorder();
    const sameTenantOtherMembership = recorder();
    const otherTenant = recorder();

    subscribeRealtime(
      { applicationUserId: USER_A, membershipId: MEM_A1, institutionId: INST_A },
      targeted.handler,
    );
    subscribeRealtime(
      { applicationUserId: USER_B, membershipId: MEM_A2, institutionId: INST_A },
      sameTenantOtherMembership.handler,
    );
    subscribeRealtime(
      { applicationUserId: USER_B, membershipId: MEM_B1, institutionId: INST_B },
      otherTenant.handler,
    );

    const delivered = publishRealtime(userEvent({ targetMembershipIds: [MEM_A1] }));

    expect(delivered).toBe(1);
    expect(targeted.events).toHaveLength(1);
    expect(sameTenantOtherMembership.events).toHaveLength(0);
    expect(otherTenant.events).toHaveLength(0);
  });

  it("delivers a USER event to every listed membership and nobody else", () => {
    const first = recorder();
    const second = recorder();
    const third = recorder();

    subscribeRealtime(
      { applicationUserId: USER_A, membershipId: MEM_A1, institutionId: INST_A },
      first.handler,
    );
    subscribeRealtime(
      { applicationUserId: USER_B, membershipId: MEM_A2, institutionId: INST_A },
      second.handler,
    );
    subscribeRealtime(
      { applicationUserId: USER_B, membershipId: MEM_B1, institutionId: INST_A },
      third.handler,
    );

    publishRealtime(userEvent({ targetMembershipIds: [MEM_A1, MEM_B1] }));

    expect(first.events).toHaveLength(1);
    expect(second.events).toHaveLength(0);
    expect(third.events).toHaveLength(1);
  });

  it("delivers an INSTITUTION event to every subscriber of that tenant only", () => {
    const inTenant = recorder();
    const alsoInTenant = recorder();
    const otherTenant = recorder();

    subscribeRealtime(
      { applicationUserId: USER_A, membershipId: MEM_A1, institutionId: INST_A },
      inTenant.handler,
    );
    subscribeRealtime(
      { applicationUserId: USER_B, membershipId: MEM_A2, institutionId: INST_A },
      alsoInTenant.handler,
    );
    subscribeRealtime(
      { applicationUserId: USER_B, membershipId: MEM_B1, institutionId: INST_B },
      otherTenant.handler,
    );

    const delivered = publishRealtime(institutionEvent());

    expect(delivered).toBe(2);
    expect(inTenant.events).toHaveLength(1);
    expect(alsoInTenant.events).toHaveLength(1);
    expect(otherTenant.events).toHaveLength(0);
  });

  it("never routes an event across tenants even when membership ids coincide", () => {
    const sameMembershipIdOtherTenant = recorder();
    subscribeRealtime(
      { applicationUserId: USER_B, membershipId: MEM_A1, institutionId: INST_B },
      sameMembershipIdOtherTenant.handler,
    );

    publishRealtime(userEvent({ targetMembershipIds: [MEM_A1] }));
    publishRealtime(institutionEvent({ institutionId: INST_A }));

    expect(sameMembershipIdOtherTenant.events).toHaveLength(0);
  });
});

describe("publishRealtime — envelope hygiene", () => {
  it("strips targetMembershipIds so a recipient never learns the recipient list", () => {
    const target = recorder();
    subscribeRealtime(
      { applicationUserId: USER_A, membershipId: MEM_A1, institutionId: INST_A },
      target.handler,
    );

    publishRealtime(userEvent({ targetMembershipIds: [MEM_A1, MEM_A2] }));

    expect(target.events).toHaveLength(1);
    const event = target.events[0]!;
    expect(Object.keys(event).sort()).toEqual(
      [
        "id",
        "institutionId",
        "occurredAt",
        "resourceId",
        "scope",
        "type",
        "version",
      ].sort(),
    );
    expect(event).not.toHaveProperty("targetMembershipIds");
    expect(event.institutionId).toBe(INST_A);
    expect(event.resourceId).toBe(RESOURCE);
  });

  it("drops an envelope that fails the outgoing schema instead of throwing", () => {
    const target = recorder();
    subscribeRealtime(
      { applicationUserId: USER_A, membershipId: MEM_A1, institutionId: INST_A },
      target.handler,
    );

    // USER scope without any target: schema-invalid, so nothing is delivered.
    expect(
      publishRealtime(userEvent({ targetMembershipIds: [] })),
    ).toBe(0);
    // INSTITUTION scope that carries targeting metadata: schema-invalid.
    expect(
      publishRealtime(
        institutionEvent({ targetMembershipIds: [MEM_A1] } as Partial<OutgoingRealtimeEvent>),
      ),
    ).toBe(0);
    // Unknown event type.
    expect(
      publishRealtime({ ...userEvent(), type: "grade.published" as never }),
    ).toBe(0);
    // Non-UUID tenant.
    expect(publishRealtime(userEvent({ institutionId: "not-a-uuid" }))).toBe(0);

    expect(target.events).toHaveLength(0);
  });

  it("isolates a throwing subscriber from the rest of the fan-out", () => {
    const broken = recorder();
    const healthy = recorder();
    broken.handler = () => {
      throw new Error("subscriber blew up");
    };

    subscribeRealtime(
      { applicationUserId: USER_A, membershipId: MEM_A1, institutionId: INST_A },
      broken.handler,
    );
    subscribeRealtime(
      { applicationUserId: USER_B, membershipId: MEM_A2, institutionId: INST_A },
      healthy.handler,
    );

    expect(publishRealtime(institutionEvent())).toBe(1);
    expect(healthy.events).toHaveLength(1);
    expect(realtimeSubscriptionCount()).toBe(2);
  });
});
