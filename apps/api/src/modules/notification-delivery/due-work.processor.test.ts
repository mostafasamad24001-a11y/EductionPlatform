/**
 * Prompt 6 — due-work processor tests (LOCAL-FIRST, real test database).
 *
 * Covers: DB-backed retry scheduling (backoff + cap + Retry-After), attempt
 * exhaustion, permanent-failure non-resends, lease claim / stale-worker
 * recovery, uncertain-attempt reconciliation with ONE idempotent replay,
 * duplicate-prevention, plan re-evaluation before a retry, count-only
 * summaries, and the absence of any background scheduler (work only ever
 * runs inside an explicit runOnce()).
 */

import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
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
import { createNotificationPreferencesService } from "../notification/preferences.service.js";
import {
  getFakeProviderDeliveryCountForIntent,
  getFakeProviderInvocationCountForIntent,
  getFakeProviderReplayCountForIntent,
  getProvider,
  resetFakeProviders,
  setFakeProviderBehavior,
  setFakeRetryAfterMs,
} from "./notification-delivery.providers.js";
import {
  createNotificationDeliveryService,
  defaultDeliveryDeps,
  notificationDeliveryService,
  type NotificationDeliveryService,
} from "./notification-delivery.service.js";
import { createDueWorkProcessor, type DueWorkSummary } from "./due-work.processor.js";
import { RETRY_POLICY } from "./notification-retry-policy.js";

type TestDb = PostgresJsDatabase<typeof schema>;

let db: TestDb;
const institutionIds: string[] = [];
const userIds: string[] = [];
const notificationIds: string[] = [];

interface Fixture {
  institutionId: string;
  userId: string;
  membershipId: string;
  notificationId: string;
}

/** The production service instance (test DB comes from the test environment). */
const delivery: NotificationDeliveryService = notificationDeliveryService;

/**
 * Delete only the rows this file created.
 *
 * The suites run in parallel threads against one database, so a global
 * `DELETE FROM notifications` would land between another suite's insert and
 * its fan-out and fail on `notification_recipients_notification_fk`. Restricting
 * every delete to this file's own ids keeps the isolation without touching
 * anyone else's fixtures.
 */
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

beforeEach(async () => {
  resetFakeProviders();
  delete process.env.NOTIFICATION_PROVIDER_MODE;

  // `runOnce()` claims globally, which is what makes it safe to run more than
  // one at a time — but it also means due work left behind by one test would
  // be picked up by the next. Each test therefore starts from an empty
  // schedule, so every assertion below counts only its own fixture.
  // Scoped to THIS file's own fixtures: a global delete would race the
  // fixtures of other suites running in parallel threads and fail their
  // inserts on `notification_recipients_notification_fk`.
  await purgeFixtures();
});

/**
 * Drive one claim cycle to completion.
 *
 * A retry that runs in a due-work processor reschedules itself, so a single
 * `runOnce()` is not the end of a fixture's work. Tests that must observe a
 * settled state call this with an already-successful behavior; tests that
 * never reach due time must not call it at all.
 */
async function drainRetryWork(
  service: NotificationDeliveryService = delivery,
): Promise<void> {
  setFakeProviderBehavior("email", "success");
  await createDueWorkProcessor({
    db,
    now: () => new Date(Date.now() + 24 * 60 * 60 * 1000),
    delivery: service,
    // Phases 1-2 only: this file exercises delivery work. Claiming the
    // reminder phase here would cancel schedules belonging to the reminder
    // suite, which runs in a parallel thread against the same database.
    phases: ["uncertain", "retries"],
  }).runOnce();
}

async function seed(): Promise<Fixture> {
  const institutionId = randomUuid();
  await db.insert(institutions).values({
    id: institutionId,
    name: `DueWork Test ${institutionId.slice(0, 8)}`,
    slug: uniqueSlug("duework-test"),
  });
  institutionIds.push(institutionId);

  const userId = randomUuid();
  await db.insert(application_users).values({
    id: userId,
    email: uniqueEmail("duework"),
    phone: "+15550000001",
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
    title: "Due-work test notification",
    body: "Body under the 1000-char check.",
    target_path: "/assignments/x",
    source_entity_type: "assignment",
    source_entity_id: randomUuid(),
  });
  notificationIds.push(notificationId);

  // Email only: `assignment_published` is an email+sms-allowed type, and a
  // phone here would produce a second intent that is irrelevant to retry tests.
  await db.update(application_users).set({ phone: null }).where(eq(application_users.id, userId));

  await db.insert(notification_recipients).values({
    institution_id: institutionId,
    notification_id: notificationId,
    membership_id: membershipId,
  });

  return { institutionId, userId, membershipId, notificationId };
}

async function intentsFor(notificationId: string) {
  const rows = await db
    .select()
    .from(notification_delivery_intents)
    .where(eq(notification_delivery_intents.notification_id, notificationId));
  return rows.sort((a, b) => a.channel.localeCompare(b.channel));
}

async function attemptsFor(notificationId: string) {
  const intentIds = (await intentsFor(notificationId)).map((row) => row.id);
  if (intentIds.length === 0) return [];
  const rows = await db
    .select()
    .from(notification_delivery_attempts)
    .where(inArray(notification_delivery_attempts.intent_id, intentIds));
  return rows.sort((a, b) => a.attempt_number - b.attempt_number);
}

/**
 * Provider invocations against THIS fixture's intents, summed over the
 * notification's channels.
 *
 * `runOnce()` claims globally, so a whole-channel count also sees deliveries
 * the processor legitimately performed for fixtures other suites inserted into
 * the shared database. Per-intent counting makes every assertion below exact
 * for the fixture it belongs to, whatever else is in flight.
 */
async function invocationsFor(notificationId: string): Promise<number> {
  const intentIds = (await intentsFor(notificationId)).map((row) => row.id);
  return intentIds.reduce(
    (sum, id) => sum + getFakeProviderInvocationCountForIntent(id),
    0,
  );
}

/** Frozen clock offset from the real one — scheduling is exact in tests. */
function clockFromNow(ms: number) {
  return { now: new Date(Date.now() + ms) };
}

function processor(
  clock: { now: Date },
  service: NotificationDeliveryService = delivery,
) {
  return createDueWorkProcessor({
    db,
    now: () => clock.now,
    delivery: service,
    // Phases 1-2 only — see drainRetryWork for why.
    phases: ["uncertain", "retries"],
  });
}

describe("due-work.processor (scheduled retries, real DB)", () => {
  it("is the only scheduler: nothing runs in the background, work needs runOnce()", async () => {
    const fixture = await seed();
    setFakeProviderBehavior("email", "temporary_failure");
    await delivery.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });

    const afterOrchestrate = (await intentsFor(fixture.notificationId))[0]!;
    expect(afterOrchestrate.status).toBe("failed_retryable");
    expect(afterOrchestrate.next_attempt_at).not.toBeNull();
    expect(await attemptsFor(fixture.notificationId)).toHaveLength(1);

    // Wait a little: a hidden scheduler would show up as an extra attempt.
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(await attemptsFor(fixture.notificationId)).toHaveLength(1);
    expect(await invocationsFor(fixture.notificationId)).toBe(1);

    // With nothing due, a run claims nothing and changes nothing.
    const idle = await processor(clockFromNow(0)).runOnce();
    expect(idle.retries.claimed).toBe(0);
    expect(idle.uncertain.found).toBe(0);
    expect(idle.reminders.claimed).toBe(0);
    expect(await invocationsFor(fixture.notificationId)).toBe(1);

    // Leaving the suite: the retry is still scheduled and must not survive
    // into the next test, which counts its own claims.
    await drainRetryWork();
  });

  it("runs attempt #2 from stored DB state at due time and can succeed", async () => {
    const fixture = await seed();
    setFakeProviderBehavior("email", "temporary_failure");
    await delivery.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });

    const scheduled = (await intentsFor(fixture.notificationId))[0]!;
    const delayMs = scheduled.next_attempt_at!.getTime() - Date.now();
    expect(delayMs).toBeGreaterThan(55_000); // deterministic 60s ladder
    expect(delayMs).toBeLessThan(75_000);

    setFakeProviderBehavior("email", "success");
    const clock = clockFromNow(delayMs + 1_000);
    const summary = await processor(clock).runOnce();

    expect(summary.retries.claimed).toBe(1);
    expect(summary.retries.succeeded).toBe(1);

    const intents = await intentsFor(fixture.notificationId);
    expect(intents[0]!.status).toBe("succeeded");
    expect(intents[0]!.next_attempt_at).toBeNull();
    expect(intents[0]!.lease_token).toBeNull();

    const attempts = await attemptsFor(fixture.notificationId);
    expect(attempts.map((row) => row.attempt_number)).toEqual([1, 2]);
    expect(attempts[1]!.status).toBe("succeeded");
    // the retry stamped the injected clock, not a fresh one
    expect(attempts[1]!.completed_at!.getTime()).toBe(clock.now.getTime());
  });

  it("honours a Retry-After hint and clamps it to the 5-minute cap", async () => {
    const honouredFixture = await seed();
    setFakeProviderBehavior("email", "rate_limited");
    setFakeRetryAfterMs(90_000);
    await delivery.orchestrateDelivery(db, honouredFixture.notificationId, {
      institutionId: honouredFixture.institutionId,
    });
    const honoured = (await intentsFor(honouredFixture.notificationId))[0]!;
    const honouredMs = honoured.next_attempt_at!.getTime() - Date.now();
    expect(honouredMs).toBeGreaterThan(80_000); // 90s hint wins over the 60s ladder
    expect(honouredMs).toBeLessThan(100_000);

    // Drain the honoured schedule before seeding the capped case, so this
    // test's two fixtures cannot cross-contaminate the next test's claims.
    setFakeProviderBehavior("email", "success");
    await processor(clockFromNow(honouredMs + 1_000)).runOnce();

    const cappedFixture = await seed();
    setFakeProviderBehavior("email", "rate_limited");
    setFakeRetryAfterMs(600_000);
    await delivery.orchestrateDelivery(db, cappedFixture.notificationId, {
      institutionId: cappedFixture.institutionId,
    });
    const capped = (await intentsFor(cappedFixture.notificationId))[0]!;
    const cappedMs = capped.next_attempt_at!.getTime() - Date.now();
    expect(cappedMs).toBeGreaterThan(290_000); // clamped to the cap
    expect(cappedMs).toBeLessThan(310_000);

    await drainRetryWork();
  });

  it("exhausts after the canonical budget and never sends again", async () => {
    const fixture = await seed();
    setFakeProviderBehavior("email", "temporary_failure");
    await delivery.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });

    // attempt #2 at +60s
    const clock2 = clockFromNow(RETRY_POLICY.firstRetryDelayMs + 1_000);
    await processor(clock2).runOnce();
    // attempt #3 at +60s+300s (the cap step)
    const clock3 = clockFromNow(
      RETRY_POLICY.firstRetryDelayMs + RETRY_POLICY.maxDelayMs + 2_000,
    );
    const third = await processor(clock3).runOnce();
    expect(third.retries.exhausted).toBe(1);

    const intents = await intentsFor(fixture.notificationId);
    expect(intents[0]!.status).toBe("exhausted");
    expect(intents[0]!.next_attempt_at).toBeNull();
    expect(await attemptsFor(fixture.notificationId)).toHaveLength(3);
    expect(await invocationsFor(fixture.notificationId)).toBe(3);

    // ... and forever after. The intent is terminal, so a clock past attempt
    // #3's schedule has nothing left to claim.
    const later = await processor(clockFromNow(10 * 60 * 60 * 1000)).runOnce();
    expect(later.retries.claimed).toBe(0);
    expect(await attemptsFor(fixture.notificationId)).toHaveLength(3);
    expect(await invocationsFor(fixture.notificationId)).toBe(3);
  });

  it("never retries a permanent failure and never writes a schedule for it", async () => {
    const fixture = await seed();
    setFakeProviderBehavior("email", "permanent_failure");
    await delivery.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });

    const intents = await intentsFor(fixture.notificationId);
    expect(intents[0]!.status).toBe("failed_permanent");
    expect(intents[0]!.next_attempt_at).toBeNull();

    // Nothing is scheduled, so the drain below must claim nothing.
    await drainRetryWork();

    const summary = await processor(clockFromNow(10 * 60 * 60 * 1000)).runOnce();
    expect(summary.retries.claimed).toBe(0);
    expect(await attemptsFor(fixture.notificationId)).toHaveLength(1);
    expect(await invocationsFor(fixture.notificationId)).toBe(1);
  });

  it("two concurrent runs claim a due intent exactly once (lease + skip locked)", async () => {
    const fixture = await seed();
    setFakeProviderBehavior("email", "temporary_failure");
    await delivery.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });

    setFakeProviderBehavior("email", "success");
    const clock = clockFromNow(RETRY_POLICY.firstRetryDelayMs + 1_000);
    const [first, second] = await Promise.all([
      processor(clock).runOnce(),
      processor(clock).runOnce(),
    ]);

    const claimed = first.retries.claimed + second.retries.claimed;
    expect(claimed).toBe(1);
    expect(await attemptsFor(fixture.notificationId)).toHaveLength(2);
    expect(await invocationsFor(fixture.notificationId)).toBe(2);
  });

  it("respects a live lease and recovers an expired one (stale worker)", async () => {
    const fixture = await seed();
    setFakeProviderBehavior("email", "temporary_failure");
    await delivery.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });
    const intent = (await intentsFor(fixture.notificationId))[0]!;
    const clock = clockFromNow(RETRY_POLICY.firstRetryDelayMs + 1_000);

    // A live claim from another run is left alone.
    await db
      .update(notification_delivery_intents)
      .set({
        lease_token: randomUUID(),
        lease_until: new Date(clock.now.getTime() + 30_000),
      })
      .where(eq(notification_delivery_intents.id, intent.id));
    const blocked = await processor(clock).runOnce();
    expect(blocked.retries.claimed).toBe(0);
    expect(await attemptsFor(fixture.notificationId)).toHaveLength(1);

    // The same claim, now expired: this run takes the work over and finishes it.
    setFakeProviderBehavior("email", "success");
    await db
      .update(notification_delivery_intents)
      .set({ lease_until: new Date(clock.now.getTime() - 1_000) })
      .where(eq(notification_delivery_intents.id, intent.id));
    const recovered = await processor(clock).runOnce();
    expect(recovered.retries.claimed).toBe(1);
    expect(recovered.retries.succeeded).toBe(1);
    expect((await intentsFor(fixture.notificationId))[0]!.status).toBe("succeeded");
  });

  it("re-evaluates the plan before a retry: suppression is not a failure", async () => {
    const fixture = await seed();
    const service = createNotificationDeliveryService({
      ...defaultDeliveryDeps,
      preferences: createNotificationPreferencesService({
        getOverrides: () => ({ [fixture.membershipId]: { email: false } }),
      }),
    });

    // Attempt #1 still delivers: build the retryable intent with defaults.
    setFakeProviderBehavior("email", "temporary_failure");
    await notificationDeliveryService.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });
    const before = (await intentsFor(fixture.notificationId))[0]!;
    expect(before.status).toBe("failed_retryable");
    const attemptsBefore = (await attemptsFor(fixture.notificationId)).length;

    // By due time the recipient no longer wants email.
    const clock = clockFromNow(RETRY_POLICY.firstRetryDelayMs + 1_000);
    const summary = await processor(clock, service).runOnce();

    expect(summary.retries.suppressed).toBe(1);
    // no provider call, no new attempt, no failure recorded, schedule cleared
    expect(await invocationsFor(fixture.notificationId)).toBe(1);
    expect(await attemptsFor(fixture.notificationId)).toHaveLength(attemptsBefore);
    const after = (await intentsFor(fixture.notificationId))[0]!;
    expect(after.status).toBe("failed_retryable");
    expect(after.next_attempt_at).toBeNull();
    expect(after.last_error_code).toBe(before.last_error_code);
  });

  it("summary is count-only: safe to log or return", async () => {
    const fixture = await seed();
    setFakeProviderBehavior("email", "temporary_failure");
    await delivery.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });

    const clock = clockFromNow(RETRY_POLICY.firstRetryDelayMs + 1_000);
    setFakeProviderBehavior("email", "success");
    const summary: DueWorkSummary = await processor(clock).runOnce();

    const serialized = JSON.stringify(summary);
    expect(serialized).not.toMatch(/@/); // no addresses
    expect(serialized).not.toMatch(/\+1555/); // no phones
    expect(serialized).not.toMatch(/Body under/); // no message bodies
    expect(summary.now).toBe(clock.now.toISOString());

    // The claim above is settled (attempt #2 succeeded); nothing is left.
    expect((await intentsFor(fixture.notificationId))[0]!.next_attempt_at).toBeNull();
  });
});

describe("due-work.processor (uncertain attempt reconciliation, real DB)", () => {
  async function seedCrashedAttempt(options: {
    reconciled?: boolean;
    startedAt?: Date;
  } = {}): Promise<Fixture & { intentId: string }> {
    const fixture = await seed();
    const intentId = randomUuid();
    await db.insert(notification_delivery_intents).values({
      id: intentId,
      notification_id: fixture.notificationId,
      channel: "email",
      status: "ready",
    });
    await db.insert(notification_delivery_attempts).values({
      intent_id: intentId,
      attempt_number: 1,
      provider: "fake",
      status: "in_progress",
      started_at: options.startedAt ?? new Date(),
      reconciled_at: options.reconciled ? new Date() : null,
    });
    return { ...fixture, intentId };
  }

  it("replays the ONE idempotent reconciliation: outcome accepted, no duplicate delivery", async () => {
    const fixture = await seedCrashedAttempt({
      startedAt: new Date(Date.now() - 10 * 60 * 1000),
    });
    setFakeProviderBehavior("email", "success");

    // The original invocation really happened (only its RESULT was lost).
    const provider = getProvider("email")!;
    const lost = await provider.send({
      notificationId: fixture.notificationId,
      channel: "email",
      destinations: ["crash-window@example.com"],
      content: { title: "Test notification", body: "Test body." },
      idempotencyKey: `${fixture.intentId}:1`,
    });
    expect(lost.status).toBe("succeeded");
    expect(getFakeProviderDeliveryCountForIntent(fixture.intentId)).toBe(1);
    expect(getFakeProviderReplayCountForIntent(fixture.intentId)).toBe(0);

    const summary = await processor(clockFromNow(0)).runOnce();
    expect(summary.uncertain.found).toBe(1);
    expect(summary.uncertain.resolved).toBe(1);
    expect(summary.uncertain.parked).toBe(0);

    // the replay presented the SAME key: recorded, recognised, NOT delivered
    expect(getFakeProviderReplayCountForIntent(fixture.intentId)).toBe(1);
    expect(getFakeProviderDeliveryCountForIntent(fixture.intentId)).toBe(1);

    const intents = await intentsFor(fixture.notificationId);
    expect(intents[0]!.status).toBe("succeeded");
    const attempts = await attemptsFor(fixture.notificationId);
    expect(attempts).toHaveLength(1);
    expect(attempts[0]!.status).toBe("succeeded");
    expect(attempts[0]!.reconciled_at).not.toBeNull();
  });

  it("parks as uncertain when the one replay is unanswered — never a second replay", async () => {
    const fixture = await seedCrashedAttempt({
      startedAt: new Date(Date.now() - 10 * 60 * 1000),
    });
    setFakeProviderBehavior("email", "reject");

    const summary = await processor(clockFromNow(0)).runOnce();
    expect(summary.uncertain.found).toBe(1);
    expect(summary.uncertain.parked).toBe(1);

    const intents = await intentsFor(fixture.notificationId);
    expect(intents[0]!.status).toBe("uncertain");
    expect(intents[0]!.next_attempt_at).toBeNull();
    const attempts = await attemptsFor(fixture.notificationId);
    expect(attempts[0]!.status).toBe("in_progress");
    expect(attempts[0]!.reconciled_at).not.toBeNull();
    expect(
      getFakeProviderDeliveryCountForIntent(fixture.intentId),
    ).toBe(0); // nothing was recorded

    // A later run never attempts this intent again.
    setFakeProviderBehavior("email", "success");
    const later = await processor(clockFromNow(60 * 60 * 1000)).runOnce();
    expect(later.uncertain.found).toBe(0);
    expect(later.retries.claimed).toBe(0);
    expect(getFakeProviderInvocationCountForIntent(fixture.intentId)).toBe(1); // only the rejected replay
  });

  it("parks without any provider call when no provider is configured", async () => {
    const fixture = await seedCrashedAttempt({
      startedAt: new Date(Date.now() - 10 * 60 * 1000),
    });
    process.env.NOTIFICATION_PROVIDER_MODE = "disabled";

    const summary = await processor(clockFromNow(0)).runOnce();
    expect(summary.uncertain.parked).toBe(1);
    expect((await intentsFor(fixture.notificationId))[0]!.status).toBe("uncertain");
    expect(getFakeProviderInvocationCountForIntent(fixture.intentId)).toBe(0);
  });

  it("does not touch an attempt that is still within its lease window", async () => {
    const fixture = await seedCrashedAttempt(); // started just now
    setFakeProviderBehavior("email", "success");

    const summary = await processor(clockFromNow(0)).runOnce();
    expect(summary.uncertain.found).toBe(0);
    expect((await intentsFor(fixture.notificationId))[0]!.status).toBe("ready");
    expect(getFakeProviderInvocationCountForIntent(fixture.intentId)).toBe(0);
  });
});

describe("due-work.processor (read surfaces stay side-effect free)", () => {
  it("reading a delivery snapshot and attempt history changes nothing", async () => {
    const fixture = await seed();
    setFakeProviderBehavior("email", "temporary_failure");
    await delivery.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });

    const beforeIntents = await intentsFor(fixture.notificationId);
    const beforeAttempts = await attemptsFor(fixture.notificationId);
    const invocationsBefore = await invocationsFor(fixture.notificationId);

    for (let i = 0; i < 3; i += 1) {
      await delivery.getDeliverySnapshot(db, fixture.notificationId, {
        institutionId: fixture.institutionId,
      });
      await delivery.listDeliveryAttempts(db, fixture.notificationId, {
        institutionId: fixture.institutionId,
      });
    }

    expect(await intentsFor(fixture.notificationId)).toEqual(beforeIntents);
    expect(await attemptsFor(fixture.notificationId)).toEqual(beforeAttempts);
    expect(await invocationsFor(fixture.notificationId)).toBe(invocationsBefore);
  });
});
