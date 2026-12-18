import { afterEach, describe, expect, it, vi } from "vitest";
import { PassThrough } from "node:stream";
import {
  subscribeRealtime,
  publishRealtime,
  realtimeSubscriptionCount,
  identitySubscriptionCount,
  clearRealtimeSubscriptions,
  revokeInstitutionSubscriptions,
} from "./realtime-hub.js";
import {
  registerRealtimeStream,
  unregisterRealtimeStream,
  closeRealtimeStreams,
  revokeInstitutionStreams,
  realtimeStreamCount,
} from "./realtime-streams.js";

const INST_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const INST_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const USER_1 = "11111111-1111-4111-8111-111111111111";
const USER_2 = "22222222-2222-4222-8222-222222222222";
const MEMBERSHIP_1 = "33333333-3333-4333-8333-333333333333";
const MEMBERSHIP_2 = "44444444-4444-4444-8444-444444444444";

const institutionEvent = (institutionId: string) =>
  ({
    version: 1,
    id: "55555555-5555-4555-8555-555555555555",
    type: "notification.created",
    scope: "INSTITUTION",
    occurredAt: new Date().toISOString(),
    institutionId,
    resourceId: null,
  }) as const;

afterEach(() => {
  clearRealtimeSubscriptions();
  closeRealtimeStreams();
  vi.restoreAllMocks();
});

describe("revokeInstitutionSubscriptions", () => {
  it("R1: revokes only the target institution's active subscriptions", () => {
    const receivedA: unknown[] = [];
    const receivedB: unknown[] = [];
    subscribeRealtime(
      { applicationUserId: USER_1, membershipId: MEMBERSHIP_1, institutionId: INST_A },
      (event) => receivedA.push(event),
    );
    subscribeRealtime(
      { applicationUserId: USER_2, membershipId: MEMBERSHIP_2, institutionId: INST_B },
      (event) => receivedB.push(event),
    );
    expect(realtimeSubscriptionCount()).toBe(2);

    const revoked = revokeInstitutionSubscriptions(INST_A);

    expect(revoked).toBe(1);
    expect(realtimeSubscriptionCount()).toBe(1);
    expect(identitySubscriptionCount(USER_1, INST_A)).toBe(0);
    expect(identitySubscriptionCount(USER_2, INST_B)).toBe(1);

    publishRealtime(institutionEvent(INST_A));
    expect(receivedA).toHaveLength(0);
    expect(receivedB).toHaveLength(0);

    publishRealtime(institutionEvent(INST_B));
    expect(receivedB).toHaveLength(1);
  });

  it("R2: counts every active subscription for the institution and ignores inactive ones", () => {
    const unsubscribe = subscribeRealtime(
      { applicationUserId: USER_1, membershipId: MEMBERSHIP_1, institutionId: INST_A },
      () => {},
    );
    subscribeRealtime(
      { applicationUserId: USER_1, membershipId: MEMBERSHIP_1, institutionId: INST_A },
      () => {},
    );
    unsubscribe();
    subscribeRealtime(
      { applicationUserId: USER_2, membershipId: MEMBERSHIP_2, institutionId: INST_A },
      () => {},
    );
    expect(realtimeSubscriptionCount()).toBe(2);

    expect(revokeInstitutionSubscriptions(INST_A)).toBe(2);
    expect(realtimeSubscriptionCount()).toBe(0);
  });

  it("R3: revoking an institution with no subscriptions is a no-op returning 0", () => {
    subscribeRealtime(
      { applicationUserId: USER_2, membershipId: MEMBERSHIP_2, institutionId: INST_B },
      () => {},
    );
    expect(revokeInstitutionSubscriptions(INST_A)).toBe(0);
    expect(realtimeSubscriptionCount()).toBe(1);
    expect(revokeInstitutionSubscriptions(INST_A)).toBe(0);
  });

  it("R4: revoked registrations cannot be revived by a later unsubscribe call", () => {
    const unsubscribe = subscribeRealtime(
      { applicationUserId: USER_1, membershipId: MEMBERSHIP_1, institutionId: INST_A },
      () => {},
    );
    revokeInstitutionSubscriptions(INST_A);
    expect(() => unsubscribe()).not.toThrow();
    expect(realtimeSubscriptionCount()).toBe(0);
  });
});

describe("revokeInstitutionStreams", () => {
  it("R5: ends and unregisters only the target institution's streams", () => {
    const streamA = new PassThrough();
    const streamA2 = new PassThrough();
    const streamB = new PassThrough();
    registerRealtimeStream(streamA, INST_A);
    registerRealtimeStream(streamA2, INST_A);
    registerRealtimeStream(streamB, INST_B);
    expect(realtimeStreamCount()).toBe(3);

    revokeInstitutionStreams(INST_A);

    expect(realtimeStreamCount()).toBe(1);
    expect(streamA.writableEnded).toBe(true);
    expect(streamA2.writableEnded).toBe(true);
    expect(streamB.writableEnded).toBe(false);
  });

  it("R6: revoke is idempotent and unregistered streams stay closed", () => {
    const stream = new PassThrough();
    registerRealtimeStream(stream, INST_A);
    revokeInstitutionStreams(INST_A);
    expect(realtimeStreamCount()).toBe(0);

    revokeInstitutionStreams(INST_A);
    expect(realtimeStreamCount()).toBe(0);
    expect(stream.writableEnded).toBe(true);
  });

  it("R7: unregisterRealtimeStream keeps a voluntarily closed stream out of later revokes", () => {
    const stream = new PassThrough();
    registerRealtimeStream(stream, INST_A);
    unregisterRealtimeStream(stream);
    expect(realtimeStreamCount()).toBe(0);

    revokeInstitutionStreams(INST_A);
    expect(stream.writableEnded).toBe(false);
  });
});
