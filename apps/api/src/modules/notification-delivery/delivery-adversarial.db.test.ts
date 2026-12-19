/**
 * Delivery adversarial hardening (Phase 8, Prompt 9) — REAL DATABASE.
 *
 * The Prompt-5/6 suites already lock idempotent orchestration, failure
 * normalization, backoff, exhaustion, leases, and reconciliation at x2
 * concurrency. This suite raises the attack volume to the mandate's x10 and
 * adds the stolen-lease probes the existing suites do not exercise:
 *
 *  - orchestrate x10 (sequential AND concurrent): exactly one intent per
 *    channel, one attempt per intent, ONE provider call per channel,
 *  - deliverIntent x10 concurrent on the same ready intent: attempt #1
 *    exactly once,
 *  - processDueRetry with a WRONG/stolen lease token: no send, no attempt,
 *    no state change ("stale" outcome — the lease token is the capability),
 *  - processDueRetry x10 with the same VALID token after the first
 *    processed: exactly one attempt #2 (stale claim never re-sends),
 *  - due-work processor x10 concurrent runOnce(): every due intent claimed
 *    exactly once (lease + SKIP LOCKED under real contention).
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { asc, eq, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import {
  application_users,
  institutions,
  institution_memberships,
  notification_delivery_attempts,
  notification_delivery_intents,
  notification_recipients,
  notifications,
} from "@education-template/database/schema";
import {
  closeTestDb,
  getTestDb,
  randomUuid,
  uniqueEmail,
  uniqueSlug,
} from "@education-template/database/tests/helpers";
import {
  getFakeProviderInvocationCountForIntent,
  resetFakeProviders,
  setFakeProviderBehavior,
} from "./notification-delivery.providers.js";
import {
  notificationDeliveryService,
  type NotificationDeliveryService,
} from "./notification-delivery.service.js";
import { createDueWorkProcessor } from "./due-work.processor.js";
import { RETRY_POLICY } from "./notification-retry-policy.js";

type TestDb = PostgresJsDatabase<typeof schema>;

/**
 * The test server allows 20 connections total (max_connections = 20) and
 * vitest runs suites in parallel workers, so ten-way fan-outs run through a
 * gate keeping at most `limit` calls in flight. The database still races
 * `limit` simultaneous writers per burst — real contention, never a
 * serialized sequence.
 */
async function fanOut<T>(
  ops: Array<() => Promise<T>>,
  limit = 3,
): Promise<PromiseSettledResult<T>[]> {
  const results: Array<PromiseSettledResult<T> | undefined> = ops.map(() => undefined);
  let next = 0;
  async function worker() {
    for (;;) {
      const index = next;
      next += 1;
      if (index >= ops.length) return;
      try {
        results[index] = { status: "fulfilled", value: await ops[index]!() };
      } catch (reason) {
        results[index] = { status: "rejected", reason };
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, ops.length) }, () => worker()));
  return results as PromiseSettledResult<T>[];
}

let db: TestDb;
const institutionIds: string[] = [];
const userIds: string[] = [];
const notificationIds: string[] = [];

const delivery: NotificationDeliveryService = notificationDeliveryService;

interface Fixture {
  institutionId: string;
  membershipId: string;
  notificationId: string;
  intentId: string;
}

async function purgeFixtures(): Promise<void> {
  const intents =
    notificationIds.length > 0
      ? await db
          .select({ id: notification_delivery_intents.id })
          .from(notification_delivery_intents)
          .where(inArray(notification_delivery_intents.notification_id, notificationIds))
      : [];
  const intentIds = intents.map((row) => row.id);
  if (intentIds.length > 0) {
    await db
      .delete(notification_delivery_attempts)
      .where(inArray(notification_delivery_attempts.intent_id, intentIds));
    await db
      .delete(notification_delivery_intents)
      .where(inArray(notification_delivery_intents.id, intentIds));
  }
  if (notificationIds.length > 0) {
    await db
      .delete(notification_recipients)
      .where(inArray(notification_recipients.notification_id, notificationIds));
    await db
      .delete(notifications)
      .where(inArray(notifications.id, notificationIds));
  }
  if (institutionIds.length > 0) {
    await db
      .delete(institution_memberships)
      .where(inArray(institution_memberships.institution_id, institutionIds));
    await db.delete(institutions).where(inArray(institutions.id, institutionIds));
  }
  if (userIds.length > 0) {
    await db.delete(application_users).where(inArray(application_users.id, userIds));
  }
}

beforeAll(() => {
  db = getTestDb();
});

afterAll(async () => {
  await purgeFixtures();
  await closeTestDb();
});

beforeEach(() => {
  resetFakeProviders();
  delete process.env.NOTIFICATION_PROVIDER_MODE;
});

/** Fresh fixture with ONE email-only recipient (phone-less => no SMS intent). */
async function seedEmailOnly(): Promise<Fixture> {
  const institutionId = randomUuid();
  await db.insert(institutions).values({
    id: institutionId,
    name: `P9 Delivery Adv ${institutionId.slice(0, 8)}`,
    slug: uniqueSlug("p9-delivery-adv"),
  });
  institutionIds.push(institutionId);

  const userId = randomUuid();
  await db.insert(application_users).values({
    id: userId,
    email: uniqueEmail("p9-delivery"),
    phone: null,
    status: "active",
  });
  userIds.push(userId);

  const membershipId = randomUuid();
  await db.insert(institution_memberships).values({
    id: membershipId,
    institution_id: institutionId,
    user_id: userId,
    status: "active",
  });

  const notificationId = randomUuid();
  await db.insert(notifications).values({
    id: notificationId,
    institution_id: institutionId,
    event_type: "assignment_published",
    title: "P9 delivery adversarial",
    body: "body",
    target_path: "/x",
    source_entity_type: "assignment",
    source_entity_id: randomUuid(),
  });
  notificationIds.push(notificationId);

  await db.insert(notification_recipients).values({
    institution_id: institutionId,
    notification_id: notificationId,
    membership_id: membershipId,
  });

  return { institutionId, membershipId, notificationId, intentId: "" };
}

async function intentsFor(notificationId: string) {
  return db
    .select()
    .from(notification_delivery_intents)
    .where(eq(notification_delivery_intents.notification_id, notificationId));
}

async function attemptsFor(notificationId: string) {
  const intentIds = (await intentsFor(notificationId)).map((row) => row.id);
  if (intentIds.length === 0) return [];
  return db
    .select()
    .from(notification_delivery_attempts)
    .where(inArray(notification_delivery_attempts.intent_id, intentIds))
    .orderBy(asc(notification_delivery_attempts.attempt_number));
}

// ---------------------------------------------------------------------------
// D1 — Orchestrate x10: sequential AND concurrent.
// ---------------------------------------------------------------------------

describe("D1 orchestrate x10", () => {
  it("x10 SEQUENTIAL orchestrations yield one intent, one attempt, one provider call", async () => {
    const fixture = await seedEmailOnly();
    for (let i = 0; i < 10; i += 1) {
      await delivery.orchestrateDelivery(db, fixture.notificationId, {
        institutionId: fixture.institutionId,
      });
    }
    const intents = await intentsFor(fixture.notificationId);
    expect(intents).toHaveLength(1); // email only
    expect(intents[0]!.status).toBe("succeeded");
    const attempts = await attemptsFor(fixture.notificationId);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]!.attempt_number).toBe(1);
    expect(getFakeProviderInvocationCountForIntent(intents[0]!.id)).toBe(1);
  });

  it("x10 CONCURRENT orchestrations yield one intent, one attempt, one provider call", async () => {
    const fixture = await seedEmailOnly();
    await fanOut(
      Array.from({ length: 10 }, () => () =>
        delivery.orchestrateDelivery(db, fixture.notificationId, {
          institutionId: fixture.institutionId,
        }),
      ),
    );
    const intents = await intentsFor(fixture.notificationId);
    expect(intents).toHaveLength(1);
    const attempts = await attemptsFor(fixture.notificationId);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]!.attempt_number).toBe(1);
    expect(getFakeProviderInvocationCountForIntent(intents[0]!.id)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// D2 — deliverIntent x10 concurrent on the same ready intent.
// ---------------------------------------------------------------------------

describe("D2 deliverIntent x10", () => {
  it("x10 concurrent deliverIntent calls reserve attempt #1 exactly once", async () => {
    const fixture = await seedEmailOnly();
    // Create the intent WITHOUT delivering (pre-insert ready intent).
    const [intent] = await db
      .insert(notification_delivery_intents)
      .values({ notification_id: fixture.notificationId, channel: "email", status: "ready" })
      .returning({ id: notification_delivery_intents.id });

    await fanOut(
      Array.from({ length: 10 }, () => () =>
        delivery.deliverIntent(db, intent!.id, { institutionId: fixture.institutionId }),
      ),
    );
    const attempts = await attemptsFor(fixture.notificationId);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]!.attempt_number).toBe(1);
    expect(getFakeProviderInvocationCountForIntent(intent!.id)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// D3 — Stolen lease: a wrong token is a capability failure, never a send.
// ---------------------------------------------------------------------------

describe("D3 stolen-lease guard", () => {
  it("processDueRetry with a WRONG lease token sends nothing and changes nothing", async () => {
    const fixture = await seedEmailOnly();
    setFakeProviderBehavior("email", "temporary_failure");
    await delivery.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });
    const [intent] = await intentsFor(fixture.notificationId);
    expect(intent!.status).toBe("failed_retryable");
    const attemptsBefore = await attemptsFor(fixture.notificationId);
    const invocationsBefore = getFakeProviderInvocationCountForIntent(intent!.id);

    // Advance past first retry delay; call with a forged token WITHOUT claiming.
    const at = new Date(Date.now() + RETRY_POLICY.firstRetryDelayMs + 1_000);
    setFakeProviderBehavior("email", "success");
    const outcome = await delivery.processDueRetry(
      db,
      intent!.id,
      at,
      randomUUID(), // forged / stolen token
    );
    expect(outcome).toBe("stale");

    const attemptsAfter = await attemptsFor(fixture.notificationId);
    expect(attemptsAfter).toHaveLength(attemptsBefore.length); // no new attempt
    expect(getFakeProviderInvocationCountForIntent(intent!.id)).toBe(invocationsBefore);

    const [state] = await intentsFor(fixture.notificationId);
    expect(state!.status).toBe("failed_retryable"); // schedule untouched
    expect(state!.next_attempt_at).not.toBeNull();
  });

  it("hides missing intents and live claims owned by another worker", async () => {
    const fixture = await seedEmailOnly();
    setFakeProviderBehavior("email", "temporary_failure");
    await delivery.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });
    const [intent] = await intentsFor(fixture.notificationId);
    expect(intent!.status).toBe("failed_retryable");
    const token = randomUUID();
    const at = new Date(Date.now() + RETRY_POLICY.firstRetryDelayMs + 1_000);
    await db
      .update(notification_delivery_intents)
      .set({ lease_token: token, lease_until: new Date(at.getTime() + 30_000) })
      .where(eq(notification_delivery_intents.id, intent!.id));
    const stateBefore = await intentsFor(fixture.notificationId);
    const attemptsBefore = await attemptsFor(fixture.notificationId);
    const invocationsBefore = getFakeProviderInvocationCountForIntent(intent!.id);
    const wrongToken = randomUUID();
    const missingIntent = randomUUID();
    setFakeProviderBehavior("email", "success");

    expect(await delivery.processDueRetry(db, intent!.id, at, wrongToken)).toBe("stale");
    expect(await delivery.processDueRetry(db, missingIntent, at, token)).toBe("stale");
    expect(await delivery.reconcileAttempt(db, intent!.id, at, wrongToken)).toBe("stale");
    expect(await delivery.reconcileAttempt(db, missingIntent, at, token)).toBe("stale");

    expect(await intentsFor(fixture.notificationId)).toEqual(stateBefore);
    expect(await attemptsFor(fixture.notificationId)).toEqual(attemptsBefore);
    expect(getFakeProviderInvocationCountForIntent(intent!.id)).toBe(invocationsBefore);
    expect(getFakeProviderInvocationCountForIntent(missingIntent)).toBe(0);
  });
});

// ---------------------------------------------------------------------------
// D4 — Same valid token x10: exactly one attempt #2 ever.
// ---------------------------------------------------------------------------

describe("D4 duplicate retry processing", () => {
  it("x10 sequential processDueRetry with the same VALID token produce exactly one attempt #2", async () => {
    const fixture = await seedEmailOnly();
    setFakeProviderBehavior("email", "temporary_failure");
    await delivery.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });
    const [intent] = await intentsFor(fixture.notificationId);

    // Claim exactly like the processor does, then process x10 with the token.
    const token = randomUUID();
    const now = new Date();
    await db
      .update(notification_delivery_intents)
      .set({ lease_token: token, lease_until: new Date(now.getTime() + 30_000) })
      .where(eq(notification_delivery_intents.id, intent!.id));

    const at = new Date(Date.now() + RETRY_POLICY.firstRetryDelayMs + 1_000);
    setFakeProviderBehavior("email", "success");
    const outcomes: string[] = [];
    for (let i = 0; i < 10; i += 1) {
      outcomes.push(
        (await delivery.processDueRetry(db, intent!.id, at, token)) as unknown as string,
      );
    }

    const attempts = await attemptsFor(fixture.notificationId);
    expect(attempts).toHaveLength(2); // #1 (fail) + exactly ONE #2
    expect(attempts[1]!.attempt_number).toBe(2);
    // After the first processed retry the intent left failed_retryable, so
    // every subsequent call was refused without a send.
    expect(outcomes.filter((o) => o === "not_due" || o === "stale")).toHaveLength(9);
    expect(outcomes[0]).toBe("succeeded");
    expect(outcomes.slice(1)).toEqual(Array(9).fill("stale"));
    expect(getFakeProviderInvocationCountForIntent(intent!.id)).toBe(2); // #1 fail + #2 success
  });
});

// ---------------------------------------------------------------------------
// D5 — Processor x10 concurrent under real contention.
// ---------------------------------------------------------------------------

describe("D5 due-work processor x10 concurrency", () => {
  it("x10 concurrent runOnce() claim every due intent exactly once", async () => {
    // Three independent fixtures, each with one due failed_retryable intent.
    const fixtures: Array<{ fixture: Fixture; intentId: string }> = [];
    for (let i = 0; i < 3; i += 1) {
      const fixture = await seedEmailOnly();
      setFakeProviderBehavior("email", "temporary_failure");
      await delivery.orchestrateDelivery(db, fixture.notificationId, {
        institutionId: fixture.institutionId,
      });
      const [intent] = await intentsFor(fixture.notificationId);
      fixtures.push({ fixture, intentId: intent!.id });
    }

    const clock = { now: new Date(Date.now() + RETRY_POLICY.firstRetryDelayMs + 1_000) };
    setFakeProviderBehavior("email", "success");
    const processors = Array.from({ length: 10 }, () =>
      createDueWorkProcessor({
        db,
        now: () => clock.now,
        delivery,
        phases: ["retries"], // delivery work only (no reminder phase claims)
      }),
    );
    const settled = await fanOut(processors.map((p) => () => p.runOnce()));
    expect(settled.every((r) => r.status === "fulfilled")).toBe(true);
    const summaries = settled.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));

    // The aggregate claim count spans the SHARED test database (parallel
    // suites may own other due intents), so the exactness proof is per OUR
    // intent: each was claimed at most once across the 10 runs.
    const claimed = summaries.reduce((sum, s) => sum + s.retries.claimed, 0);
    expect(claimed).toBeGreaterThanOrEqual(3); // all 3 of ours were claimed
    const errored = summaries.reduce((sum, s) => sum + s.retries.errored, 0);
    expect(errored).toBe(0); // no processor errored under contention

    for (const { intentId } of fixtures) {
      const rows = await db
        .select()
        .from(notification_delivery_attempts)
        .where(eq(notification_delivery_attempts.intent_id, intentId));
      expect(rows).toHaveLength(2); // #1 fail + exactly ONE #2
      expect(rows.filter((r) => r.attempt_number === 2)).toHaveLength(1);
      expect(getFakeProviderInvocationCountForIntent(intentId)).toBe(2);
    }
  });
});
