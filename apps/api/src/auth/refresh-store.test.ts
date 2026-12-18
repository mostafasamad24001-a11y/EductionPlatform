import { describe, it, expect } from "vitest";
import { LocalRefreshStore, DEFAULT_REFRESH_TTL_MS } from "./refresh-store.js";
import { SessionExpiredError } from "./session-errors.js";

/**
 * Rotation, replay, expiry and revocation semantics of the in-memory
 * rotating refresh store (PHASE 2 PROMPT 5).
 */

const USER_ID = "10000000-0000-4000-8000-000000000001";
const EMAIL = "admin@education-template.local";

function storeWithClock(ttlMs = DEFAULT_REFRESH_TTL_MS) {
  let now = 1_700_000_000_000;
  const store = new LocalRefreshStore(ttlMs, () => now);
  return {
    store,
    advance(ms: number) {
      now += ms;
    },
  };
}

describe("LocalRefreshStore", () => {
  it("issues a non-empty opaque token with a rotation family", () => {
    const { store } = storeWithClock();
    const first = store.issue(USER_ID, EMAIL);

    expect(first.token.length).toBeGreaterThan(20);
    expect(first.session.userId).toBe(USER_ID);
    expect(first.session.email).toBe(EMAIL);
    expect(first.session.familyId).toMatch(/^[0-9a-f]{32}$/);
    expect(store.size).toBe(1);
  });

  it("rotates within the same family and tracks both tokens", () => {
    const { store } = storeWithClock();
    const first = store.issue(USER_ID, EMAIL);

    const second = store.rotate(first.token);

    expect(second.token).not.toBe(first.token);
    expect(second.session.familyId).toBe(first.session.familyId);
    expect(second.session.userId).toBe(USER_ID);
    expect(store.size).toBe(1);
  });

  it("rejects a missing token", () => {
    const { store } = storeWithClock();
    expect(() => store.rotate(undefined)).toThrow(SessionExpiredError);
    expect(() => store.rotate(null)).toThrow(SessionExpiredError);
    expect(() => store.rotate("")).toThrow(SessionExpiredError);
  });

  it("rejects an unknown token", () => {
    const { store } = storeWithClock();
    expect(() => store.rotate("not-a-real-token")).toThrow(SessionExpiredError);
  });

  it("detects replay of an already rotated token and revokes the family", () => {
    const { store } = storeWithClock();
    const first = store.issue(USER_ID, EMAIL);
    const second = store.rotate(first.token);
    expect(store.size).toBe(1);

    // Replaying the consumed token fails closed…
    expect(() => store.rotate(first.token)).toThrow(SessionExpiredError);

    // …and kills the live token in the same family.
    expect(store.size).toBe(0);
    expect(() => store.rotate(second.token)).toThrow(SessionExpiredError);
  });

  it("rejects an expired token and revokes its family", () => {
    const { store, advance } = storeWithClock(60_000);
    const first = store.issue(USER_ID, EMAIL);

    advance(60_001);

    expect(() => store.rotate(first.token)).toThrow(SessionExpiredError);
    expect(store.size).toBe(0);
  });

  it("keeps a token valid up to (but not including) the expiry instant", () => {
    const { store, advance } = storeWithClock(60_000);
    const first = store.issue(USER_ID, EMAIL);

    advance(59_999);

    expect(store.rotate(first.token).session.userId).toBe(USER_ID);
  });

  it("revokes a live token exactly once (idempotent)", () => {
    const { store } = storeWithClock();
    const first = store.issue(USER_ID, EMAIL);

    expect(store.revoke(first.token)).toBe(true);
    expect(store.revoke(first.token)).toBe(false);
    expect(store.revoke(undefined)).toBe(false);
    expect(store.size).toBe(0);
    expect(() => store.rotate(first.token)).toThrow(SessionExpiredError);
  });

  it("clears everything on clear()", () => {
    const { store } = storeWithClock();
    store.issue(USER_ID, EMAIL);
    store.issue(USER_ID, EMAIL);

    store.clear();

    expect(store.size).toBe(0);
  });

  it("issues distinct tokens for repeated logins", () => {
    const { store } = storeWithClock();
    const first = store.issue(USER_ID, EMAIL);
    const second = store.issue(USER_ID, EMAIL);

    expect(first.token).not.toBe(second.token);
    expect(first.session.familyId).not.toBe(second.session.familyId);
    expect(store.size).toBe(2);

    // Each family rotates independently.
    expect(store.rotate(first.token).session.familyId).toBe(
      first.session.familyId,
    );
    expect(store.rotate(second.token).session.familyId).toBe(
      second.session.familyId,
    );
  });
});
