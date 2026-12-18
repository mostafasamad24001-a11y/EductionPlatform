/**
 * Prompt 6 — reminder SCHEDULING + DUE-TIME MATERIALIZATION (real database).
 *
 * Layer separation under test:
 *   scheduleReminder / rescheduleReminder / cancelRemindersForSource  write
 *   ONE durable row and nothing else — they never create a Notification,
 *   never invoke a provider and never touch a delivery intent. Materialization
 *   happens only inside the due-work processor, at due time, under a lease.
 *
 * Reminder BEHAVIOUR is reported as N/A: the production registry
 * `REMINDER_POLICIES` is deliberately EMPTY (source audit in
 * notification-reminders.ts cites NOTIFICATIONS-PLAN.md §11, the attendance
 * module and the absence of a master-architecture file). Nothing in this
 * repository owns a reminder offset or a recipient rule, so no reminder type
 * is invented here. The tests below therefore drive the machinery with an
 * INJECTED FIXTURE policy and assert only what the infrastructure owns:
 * durability, idempotency, single-materialization, atomicity, cancellation
 * and re-scheduling.
 */

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import {
  application_users,
  institutions,
  institution_memberships,
  notification_delivery_attempts,
  notification_delivery_intents,
  notification_recipients,
  notification_reminder_schedules,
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
  createDueWorkProcessor,
  type DueWorkSummary,
} from "../notification-delivery/due-work.processor.js";
import type { NotificationDeliveryService } from "../notification-delivery/notification-delivery.service.js";
import {
  resetFakeProviders,
} from "../notification-delivery/notification-delivery.providers.js";
import {
  buildReminderDedupeKey,
  REMINDER_POLICIES,
  type ReminderCancelReason,
  type ReminderDecision,
  type ReminderPolicy,
  type ReminderScheduleSnapshot,
} from "./notification-reminders.js";
import {
  cancelRemindersForSource,
  rescheduleReminder,
  scheduleReminder,
  type ReminderScheduleRequest,
} from "./notification-reminder.service.js";

type TestDb = PostgresJsDatabase<typeof schema>;

let db: TestDb;
const institutionIds: string[] = [];
const userIds: string[] = [];
const membershipIds: string[] = [];
const scheduleIds: string[] = [];

/**
 * Frozen reference instant for every relative time in this file.
 *
 * Scheduling is exact, so a test must never compare an instant written by the
 * service against a `Date.now()` recomputed a millisecond later. The processor
 * still gets a real (but steppable) clock; only the ABSOLUTE instants a test
 * writes and then asserts on are derived from this constant.
 */
const BASE_NOW = Date.now();

const REMINDER_TYPE = "fixture_due_soon_reminder";
const SOURCE_KIND = "fixture_assignment";

interface Fixture {
  institutionId: string;
  membershipId: string;
}

beforeAll(() => {
  db = getTestDb();
});

/** Delete only rows this file created — parallel suites share the database. */
async function purgeFixtures(): Promise<void> {
  if (scheduleIds.length > 0) {
    // Every Notification this file produced came from one of its own
    // schedules, so derive them from the schedules instead of trusting a
    // caller-maintained array (a missed push there would leak rows and their
    // RESTRICT foreign keys would then block every later delete).
    const owned = await db
      .select({
        id: notification_reminder_schedules.source_id,
        institutionId: notification_reminder_schedules.institution_id,
      })
      .from(notification_reminder_schedules)
      .where(inArray(notification_reminder_schedules.id, scheduleIds));
    if (owned.length > 0) {
      const ownedNotifications = await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          inArray(notifications.source_entity_id, owned.map((row) => row.id)),
        );
      const ownedIds = ownedNotifications.map((row) => row.id);
      if (ownedIds.length > 0) {
        const intents = await db
          .select({ id: notification_delivery_intents.id })
          .from(notification_delivery_intents)
          .where(
            inArray(notification_delivery_intents.notification_id, ownedIds),
          );
        const intentIds = intents.map((row) => row.id);
        if (intentIds.length > 0) {
          await db
            .delete(notification_delivery_attempts)
            .where(inArray(notification_delivery_attempts.intent_id, intentIds));
          await db
            .delete(notification_delivery_intents)
            .where(inArray(notification_delivery_intents.id, intentIds));
        }
        await db
          .delete(notification_recipients)
          .where(inArray(notification_recipients.notification_id, ownedIds));
        await db
          .delete(notifications)
          .where(inArray(notifications.id, ownedIds));
      }
    }
  }
  if (scheduleIds.length > 0) {
    await db
      .delete(notification_reminder_schedules)
      .where(inArray(notification_reminder_schedules.id, scheduleIds));
  }
  if (membershipIds.length > 0) {
    await db
      .delete(institution_memberships)
      .where(inArray(institution_memberships.id, membershipIds));
  }
  if (institutionIds.length > 0) {
    await db.delete(institutions).where(inArray(institutions.id, institutionIds));
  }
  if (userIds.length > 0) {
    await db.delete(application_users).where(inArray(application_users.id, userIds));
  }
}

afterAll(async () => {
  await purgeFixtures();
  await closeTestDb();
});

beforeEach(async () => {
  resetFakeProviders();
  delete process.env.NOTIFICATION_PROVIDER_MODE;
  // Reminders and retries share one processor run, so each test starts from
  // an empty schedule and counts only its own fixture. The registry is cleared
  // only AFTER the purge, because the purge needs those ids to find the rows.
  await purgeFixtures();
  scheduleIds.length = 0;
});

async function seed(options: { members?: number } = {}): Promise<Fixture> {
  const memberCount = options.members ?? 1;

  const institutionId = randomUuid();
  await db.insert(institutions).values({
    id: institutionId,
    name: `Reminder Test ${institutionId.slice(0, 8)}`,
    slug: uniqueSlug("reminder-test"),
  });
  institutionIds.push(institutionId);

  const membershipIdList: string[] = [];
  for (let i = 0; i < memberCount; i += 1) {
    const userId = randomUuid();
    await db.insert(application_users).values({
      id: userId,
      email: uniqueEmail("reminder"),
      phone: null, // in-app only: reminder tests never exercise a provider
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
    membershipIds.push(membershipId);
    membershipIdList.push(membershipId);
  }

  return { institutionId, membershipId: membershipIdList[0]! };
}

function scheduleRequest(
  fixture: Fixture,
  overrides: Partial<ReminderScheduleRequest> = {},
): ReminderScheduleRequest {
  return {
    institutionId: fixture.institutionId,
    reminderType: REMINDER_TYPE,
    sourceKind: SOURCE_KIND,
    sourceId: randomUuid(),
    fingerprint: "fingerprint-v1",
    scheduledFor: new Date(BASE_NOW + 60_000),
    ...overrides,
  };
}

async function scheduleIdFor(request: ReminderScheduleRequest): Promise<string> {
  const rows = await db
    .select({ id: notification_reminder_schedules.id })
    .from(notification_reminder_schedules)
    .where(
      eq(
        notification_reminder_schedules.dedupe_key,
        buildReminderDedupeKey(request),
      ),
    );
  const id = rows[0]?.id;
  if (id) scheduleIds.push(id);
  return id ?? "";
}

async function scheduleRow(id: string) {
  const rows = await db
    .select()
    .from(notification_reminder_schedules)
    .where(eq(notification_reminder_schedules.id, id))
    .limit(1);
  return rows[0] ?? null;
}

async function allNotifications(institutionId: string) {
  const rows = await db
    .select({
      id: notifications.id,
      eventType: notifications.event_type,
      sourceEntityType: notifications.source_entity_type,
      sourceEntityId: notifications.source_entity_id,
    })
    .from(notifications)
    .where(eq(notifications.institution_id, institutionId));
  return rows;
}

async function allDeliveryIntents(institutionId: string) {
  return db
    .select({ id: notification_delivery_intents.id })
    .from(notification_delivery_intents)
    .innerJoin(
      notifications,
      eq(notification_delivery_intents.notification_id, notifications.id),
    )
    .where(eq(notifications.institution_id, institutionId));
}

/** A policy whose due-time decision is supplied by the test. */
function fixturePolicy(
  decide: (schedule: ReminderScheduleSnapshot) => ReminderDecision,
): ReminderPolicy {
  return {
    reminderType: REMINDER_TYPE,
    sourceKind: SOURCE_KIND,
    revalidate: async (_db, schedule) => decide(schedule),
  };
}

/**
 * Reminder processing with delivery-work phases disabled.
 *
 * Materialized reminders still run the production post-commit delivery
 * orchestration asynchronously. Therefore this suite asserts fixture-owned
 * notification/intent rows, not global provider counters that can include
 * another fixture's completed post-commit work.
 *
 * Two guards keep this processor run from claiming delivery work:
 *
 *  - `phases: ["reminders"]` means `runOnce()` never CLAIMS delivery work
 *    (claims are global by design), so due retries and stale attempts are
 *    never leased, replayed or closed from here.
 *  - the inert delivery service makes accidental delivery-phase additions
 *    harmless to provider state.
 */
const inertDelivery: NotificationDeliveryService = {
  reconcileAttempt: async () => "skipped",
  processDueRetry: async () => "skipped",
} as unknown as NotificationDeliveryService;

function processorFor(
  policies: readonly ReminderPolicy[],
  clock: { now: Date },
) {
  return createDueWorkProcessor({
    db,
    now: () => clock.now,
    reminderPolicies: policies,
    phases: ["reminders"],
    delivery: inertDelivery,
  });
}

function clockFromNow(ms: number) {
  return { now: new Date(Date.now() + ms) };
}

const materializeDecision = (
  fixture: Fixture,
  sourceId: string,
): ReminderDecision => ({
  action: "materialize",
  notification: {
    eventType: "assignment_published",
    title: "Reminder: assignment due soon",
    body: "Reminder body under the 1000-char check.",
    targetPath: `/assignments/${sourceId}`,
    recipientMembershipIds: [fixture.membershipId],
  },
});

describe("reminder scheduling writes (durable, no side effects)", () => {
  it("ships with an EMPTY production registry — no reminder type is invented", () => {
    // The source audit in notification-reminders.ts is the authority here.
    expect(REMINDER_POLICIES).toEqual([]);
  });

  it("scheduleReminder writes exactly one durable row and no Notification", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture);

    const result = await scheduleReminder(db, request);
    const id = await scheduleIdFor(request);
    scheduleIds.push(result.id);
    expect(result.created).toBe(true);
    expect(result.armed).toBe(true);

    const row = await scheduleRow(result.id);
    expect(row).not.toBeNull();
    expect(row!.state).toBe("scheduled");
    expect(row!.reminder_type).toBe(REMINDER_TYPE);
    expect(row!.source_kind).toBe(SOURCE_KIND);
    expect(row!.source_id).toBe(request.sourceId);
    expect(row!.source_fingerprint).toBe("fingerprint-v1");
    expect(row!.lease_token).toBeNull();
    expect(row!.lease_until).toBeNull();
    expect(row!.processed_at).toBeNull();
    expect(row!.cancelled_at).toBeNull();
    expect(row!.cancellation_reason).toBeNull();
    expect(id).toBe(result.id);

    // Scheduling is NOT materialization: no Notification or delivery intent.
    expect(await allNotifications(fixture.institutionId)).toHaveLength(0);
    expect(await allDeliveryIntents(fixture.institutionId)).toHaveLength(0);
  });

  it("a repeat schedule request converges on the SAME row (idempotent)", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture);

    const first = await scheduleReminder(db, request);
    scheduleIds.push(first.id);
    const second = await scheduleReminder(db, request);
    const moved = new Date(BASE_NOW + 120_000);
    const third = await scheduleReminder(db, {
      ...request,
      // A later canonical instant still refreshes the same row.
      scheduledFor: moved,
    });

    expect(second.created).toBe(false);
    expect(second.armed).toBe(true);
    expect(third.id).toBe(first.id);

    const row = await scheduleRow(first.id);
    expect(row!.scheduled_for.getTime()).toBe(moved.getTime());

    // Still exactly ONE schedule row for that source occurrence.
    const rows = await db
      .select({ id: notification_reminder_schedules.id })
      .from(notification_reminder_schedules)
      .where(
        eq(
          notification_reminder_schedules.dedupe_key,
          buildReminderDedupeKey(request),
        ),
      );
    expect(rows).toHaveLength(1);
  });

  it("the dedupe key is tenant + policy + source occurrence", async () => {
    const fixtureA = await seed();
    const fixtureB = await seed();
    const sourceId = randomUuid();

    const a = await scheduleReminder(
      db,
      scheduleRequest(fixtureA, { sourceId }),
    );
    scheduleIds.push(a.id);
    const b = await scheduleReminder(
      db,
      scheduleRequest(fixtureB, { sourceId }),
    );
    scheduleIds.push(b.id);

    // Same source occurrence, different tenant => different schedules.
    expect(a.id).not.toBe(b.id);
    expect(buildReminderDedupeKey(scheduleRequest(fixtureA, { sourceId })))
      .not.toBe(buildReminderDedupeKey(scheduleRequest(fixtureB, { sourceId })));

    const other = await scheduleReminder(
      db,
      scheduleRequest(fixtureA, { sourceId, reminderType: "another_policy" }),
    );
    scheduleIds.push(other.id);
    // Same tenant + source, different policy => a distinct schedule.
    expect(other.id).not.toBe(a.id);
  });

  it("rescheduleReminder moves a PENDING row and the old instant stops existing", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);

    const movedTo = new Date(Date.now() + 3_600_000);
    const moved = await rescheduleReminder(db, {
      ...request,
      scheduledFor: movedTo,
      fingerprint: "fingerprint-v2",
    });

    expect(moved.updated).toBe(true);
    expect(moved.id).toBe(created.id);

    const row = await scheduleRow(created.id);
    expect(row!.scheduled_for.getTime()).toBe(movedTo.getTime());
    expect(row!.source_fingerprint).toBe("fingerprint-v2");
    // Same row — a source time change never creates a second schedule.
    expect(row!.id).toBe(created.id);

    // The old instant is gone, so a run at the OLD time claims nothing.
    const beforeOld = await processorFor([], clockFromNow(70_000)).runOnce();
    expect(beforeOld.reminders.claimed).toBe(0);
  });

  it("cancelRemindersForSource ends pending rows in ONE statement", async () => {
    const fixture = await seed();
    const sourceId = randomUuid();
    const at = new Date(Date.now() + 5_000);

    const first = await scheduleReminder(
      db,
      scheduleRequest(fixture, { sourceId, reminderType: "policy_one" }),
    );
    scheduleIds.push(first.id);
    const second = await scheduleReminder(
      db,
      scheduleRequest(fixture, { sourceId, reminderType: "policy_two" }),
    );
    scheduleIds.push(second.id);

    const cancelled = await cancelRemindersForSource(db, {
      sourceKind: SOURCE_KIND,
      sourceId,
      reason: "source_completed",
      institutionId: fixture.institutionId,
      at,
    });
    expect(cancelled).toBe(2);

    for (const id of [first.id, second.id]) {
      const row = await scheduleRow(id);
      expect(row!.state).toBe("cancelled");
      expect(row!.cancelled_at!.getTime()).toBe(at.getTime());
      expect(row!.cancellation_reason).toBe("source_completed");
      expect(row!.lease_token).toBeNull();
    }

    // A cancelled schedule never fires.
    const summary = await processorFor([], clockFromNow(3_600_000)).runOnce();
    expect(summary.reminders.claimed).toBe(0);
    expect(await allNotifications(fixture.institutionId)).toHaveLength(0);
  });

  it("a cancelled row can be re-armed by a source that becomes eligible again", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture);
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);

    await cancelRemindersForSource(db, {
      sourceKind: SOURCE_KIND,
      sourceId: request.sourceId,
      reason: "source_cancelled",
      institutionId: fixture.institutionId,
      at: new Date(),
    });

    const rearmed = await scheduleReminder(db, request);
    expect(rearmed.id).toBe(created.id);
    expect(rearmed.created).toBe(false);
    expect(rearmed.armed).toBe(true);

    const row = await scheduleRow(created.id);
    expect(row!.state).toBe("scheduled");
    expect(row!.cancelled_at).toBeNull();
    expect(row!.cancellation_reason).toBeNull();
  });

  it("cancellation reasons are bounded — free text is rejected by the DB", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture);
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);

    const legal: ReminderCancelReason[] = [
      "source_cancelled",
      "source_rescheduled",
      "source_completed",
      "recipient_ineligible",
      "policy_suppressed",
    ];
    for (const reason of legal) {
      const count = await cancelRemindersForSource(db, {
        sourceKind: SOURCE_KIND,
        sourceId: request.sourceId,
        reason,
        institutionId: fixture.institutionId,
        at: new Date(),
      });
      expect(count).toBe(1);
      const row = await scheduleRow(created.id);
      expect(row!.cancellation_reason).toBe(reason);
      // Re-arm for the next reason.
      await scheduleReminder(db, request);
    }

    // The reason CHECK column mirrors ReminderCancelReason exactly: anything
    // outside the union cannot be written at all.
    await expect(
      db.execute(sql`
        UPDATE notification_reminder_schedules
        SET state = 'cancelled', cancellation_reason = 'made_up_reason'
        WHERE id = ${created.id}
      `),
    ).rejects.toThrow();
  });
});

describe("due-time materialization (processor, injected fixture policy)", () => {
  it("materializes EXACTLY one Notification at due time, never before", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);
    const policies = [fixturePolicy(() => materializeDecision(fixture, request.sourceId))];

    // Not due yet: the schedule is untouched and nothing is created.
    const early = await processorFor(policies, clockFromNow(0)).runOnce();
    expect(early.reminders.claimed).toBe(0);
    expect((await scheduleRow(created.id))!.state).toBe("scheduled");
    expect(await allNotifications(fixture.institutionId)).toHaveLength(0);

    // Due: exactly one Notification.
    const due = await processorFor(policies, clockFromNow(61_000)).runOnce();
    expect(due.reminders.claimed).toBe(1);
    expect(due.reminders.materialized).toBe(1);
    expect(due.notificationsCreated).toBe(1);

    const row = await scheduleRow(created.id);
    expect(row!.state).toBe("materialized");
    expect(row!.processed_at).not.toBeNull();
    expect(row!.lease_token).toBeNull();
    expect(row!.lease_until).toBeNull();

    const notifs = await allNotifications(fixture.institutionId);
    expect(notifs).toHaveLength(1);
    expect(notifs[0]!.sourceEntityId).toBe(request.sourceId);
    expect(notifs[0]!.sourceEntityType).toBe(SOURCE_KIND);
    // The reminder's own identity is its event type, so it cannot collide with
    // the immediate source event's notification.
    expect(notifs[0]!.eventType).toBe("assignment_published");
  });

  it("a materialized schedule is NEVER re-armed by a repeat declaration", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);
    const policies = [fixturePolicy(() => materializeDecision(fixture, request.sourceId))];

    await processorFor(policies, clockFromNow(61_000)).runOnce();
    expect(await allNotifications(fixture.institutionId)).toHaveLength(1);

    // The source domain declares the same occurrence again (retry, re-drive).
    const repeat = await scheduleReminder(db, request);
    expect(repeat.id).toBe(created.id);
    expect(repeat.created).toBe(false);
    // `armed: false` — the reminder already happened.
    expect(repeat.armed).toBe(false);
    expect((await scheduleRow(created.id))!.state).toBe("materialized");

    // And a later run still creates nothing.
    const later = await processorFor(policies, clockFromNow(3_600_000)).runOnce();
    expect(later.reminders.claimed).toBe(0);
    expect(later.notificationsCreated).toBe(0);
    expect(await allNotifications(fixture.institutionId)).toHaveLength(1);
  });

  it("two concurrent runs claim a due schedule exactly once", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);
    const policies = [fixturePolicy(() => materializeDecision(fixture, request.sourceId))];
    const clock = clockFromNow(61_000);

    const [first, second] = await Promise.all([
      processorFor(policies, clock).runOnce(),
      processorFor(policies, clock).runOnce(),
    ]);

    expect(first.reminders.claimed + second.reminders.claimed).toBe(1);
    expect(first.reminders.materialized + second.reminders.materialized).toBe(1);
    // ONE Notification — the (institution, source, event_type) unique index is
    // the second line of defence behind the atomic claim.
    expect(await allNotifications(fixture.institutionId)).toHaveLength(1);
  });

  it("respects a live lease and reclaims an expired one (crash recovery)", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);
    const policies = [fixturePolicy(() => materializeDecision(fixture, request.sourceId))];
    const clock = clockFromNow(61_000);

    // Another worker holds a live claim.
    await db
      .update(notification_reminder_schedules)
      .set({
        state: "processing",
        lease_token: randomUuid(),
        lease_until: new Date(clock.now.getTime() + 30_000),
      })
      .where(eq(notification_reminder_schedules.id, created.id));

    const blocked = await processorFor(policies, clock).runOnce();
    expect(blocked.reminders.claimed).toBe(0);
    expect(await allNotifications(fixture.institutionId)).toHaveLength(0);

    // The worker died: its lease expired, so the work is safe to redo.
    await db
      .update(notification_reminder_schedules)
      .set({ lease_until: new Date(clock.now.getTime() - 1_000) })
      .where(eq(notification_reminder_schedules.id, created.id));

    const recovered = await processorFor(policies, clock).runOnce();
    expect(recovered.reminders.claimed).toBe(1);
    expect(recovered.reminders.materialized).toBe(1);
    expect((await scheduleRow(created.id))!.state).toBe("materialized");
    expect(await allNotifications(fixture.institutionId)).toHaveLength(1);
  });

  it("an unknown reminder type is cancelled as policy_suppressed, never fired", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);

    // No policies at all — the production registry shape.
    const summary = await processorFor([], clockFromNow(61_000)).runOnce();

    expect(summary.reminders.claimed).toBe(1);
    expect(summary.reminders.cancelled).toBe(1);
    expect(summary.notificationsCreated).toBe(0);

    const row = await scheduleRow(created.id);
    expect(row!.state).toBe("cancelled");
    expect(row!.cancellation_reason).toBe("policy_suppressed");
    expect(await allNotifications(fixture.institutionId)).toHaveLength(0);
    // Suppression creates no notification or downstream delivery intent.
    expect(await allDeliveryIntents(fixture.institutionId)).toHaveLength(0);
  });

  it("a policy that does not own the source kind is also policy_suppressed", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);

    const foreign: ReminderPolicy = {
      reminderType: REMINDER_TYPE,
      sourceKind: "some_other_source",
      revalidate: async () => materializeDecision(fixture, request.sourceId),
    };

    const summary = await processorFor([foreign], clockFromNow(61_000)).runOnce();
    expect(summary.reminders.cancelled).toBe(1);
    expect((await scheduleRow(created.id))!.cancellation_reason).toBe(
      "policy_suppressed",
    );
    expect(await allNotifications(fixture.institutionId)).toHaveLength(0);
  });

  it("cancel-at-due-time is a normal outcome: no Notification, no failure", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);

    const policies = [
      fixturePolicy(() => ({ action: "cancel", reason: "source_completed" })),
    ];
    const summary = await processorFor(policies, clockFromNow(61_000)).runOnce();

    expect(summary.reminders.cancelled).toBe(1);
    expect(summary.notificationsCreated).toBe(0);
    expect(summary.reminders.errored).toBe(0);

    const row = await scheduleRow(created.id);
    expect(row!.state).toBe("cancelled");
    expect(row!.cancellation_reason).toBe("source_completed");
    expect(row!.processed_at).toBeNull();
    expect(await allNotifications(fixture.institutionId)).toHaveLength(0);
    expect(await allDeliveryIntents(fixture.institutionId)).toHaveLength(0);
  });

  it("reschedule-at-due-time keeps the SAME row and moves the instant", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);

    const movedTo = new Date(Date.now() + 7_200_000);
    const policies = [
      fixturePolicy(() => ({
        action: "reschedule",
        scheduledFor: movedTo,
        fingerprint: "fingerprint-v3",
      })),
    ];

    const summary = await processorFor(policies, clockFromNow(61_000)).runOnce();
    expect(summary.reminders.rescheduled).toBe(1);
    expect(summary.notificationsCreated).toBe(0);

    const row = await scheduleRow(created.id);
    expect(row!.state).toBe("scheduled");
    expect(row!.scheduled_for.getTime()).toBe(movedTo.getTime());
    expect(row!.source_fingerprint).toBe("fingerprint-v3");
    expect(row!.lease_token).toBeNull();
    expect(await allNotifications(fixture.institutionId)).toHaveLength(0);

    // It fires later, once, at the NEW instant.
    const laterPolicies = [fixturePolicy(() => materializeDecision(fixture, request.sourceId))];
    const later = await processorFor(laterPolicies, clockFromNow(7_201_000)).runOnce();
    expect(later.reminders.materialized).toBe(1);
    expect(await allNotifications(fixture.institutionId)).toHaveLength(1);
  });

  it("zero eligible recipients at due time cancels — never a failure, no send", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);

    const policies = [
      fixturePolicy(() => ({
        action: "materialize",
        notification: {
          eventType: "assignment_published",
          title: "Reminder with no audience",
          body: "Body under the 1000-char check.",
          targetPath: "/assignments/x",
          recipientMembershipIds: [],
        },
      })),
    ];

    const summary = await processorFor(policies, clockFromNow(61_000)).runOnce();
    expect(summary.reminders.claimed).toBe(1);
    expect(summary.reminders.cancelled).toBe(1);
    expect(summary.reminders.errored).toBe(0);
    expect(summary.notificationsCreated).toBe(0);

    const row = await scheduleRow(created.id);
    expect(row!.state).toBe("cancelled");
    expect(row!.cancellation_reason).toBe("recipient_ineligible");
    expect(await allNotifications(fixture.institutionId)).toHaveLength(0);
  });

  it("two recipients on one schedule both receive the materialized Notification", async () => {
    const fixture = await seed({ members: 2 });
    const secondMembership = membershipIds[membershipIds.length - 1]!;
    const request = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);

    const policies = [
      fixturePolicy(() => ({
        action: "materialize",
        notification: {
          eventType: "assignment_published",
          title: "Reminder for both members",
          body: "Body under the 1000-char check.",
          targetPath: `/assignments/${request.sourceId}`,
          recipientMembershipIds: [fixture.membershipId, secondMembership],
        },
      })),
    ];

    await processorFor(policies, clockFromNow(61_000)).runOnce();

    const notifs = await allNotifications(fixture.institutionId);
    expect(notifs).toHaveLength(1);
    const recipients = await db
      .select({ membershipId: notification_recipients.membership_id })
      .from(notification_recipients)
      .where(eq(notification_recipients.notification_id, notifs[0]!.id));
    expect(recipients.map((row) => row.membershipId).sort()).toEqual(
      [fixture.membershipId, secondMembership].sort(),
    );
  });

  it("a crash between Notification and schedule flip cannot duplicate the send", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);

    // Simulate the crash: the processor died AFTER claiming (state
    // `processing`, lease set) and BEFORE its transaction committed, so no
    // Notification exists and the lease later expires.
    await db
      .update(notification_reminder_schedules)
      .set({
        state: "processing",
        lease_token: randomUuid(),
        lease_until: new Date(Date.now() - 1_000),
      })
      .where(eq(notification_reminder_schedules.id, created.id));

    const policies = [fixturePolicy(() => materializeDecision(fixture, request.sourceId))];
    const summary = await processorFor(policies, clockFromNow(61_000)).runOnce();

    // The interrupted claim was redone, and exactly ONE Notification exists.
    expect(summary.reminders.materialized).toBe(1);
    expect(summary.notificationsCreated).toBe(1);
    expect(await allNotifications(fixture.institutionId)).toHaveLength(1);
    expect((await scheduleRow(created.id))!.state).toBe("materialized");
  });

  it("after materialization, scheduleIds and notification ids stay distinct", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);
    const policies = [fixturePolicy(() => materializeDecision(fixture, request.sourceId))];

    await processorFor(policies, clockFromNow(61_000)).runOnce();
    const notifs = await allNotifications(fixture.institutionId);
    expect(notifs).toHaveLength(1);

    // The schedule row and the Notification it produced are different rows in
    // different tables: the schedule is never the Notification.
    expect(notifs[0]!.id).not.toBe(created.id);
    // Re-running after materialization adds nothing (unique event identity).
    const again = await processorFor(policies, clockFromNow(3_600_000)).runOnce();
    expect(again.reminders.claimed).toBe(0);
    expect(await allNotifications(fixture.institutionId)).toHaveLength(1);
  });

  it("summary is count-only: safe to log or return", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const created = await scheduleReminder(db, request);
    scheduleIds.push(created.id);
    const policies = [fixturePolicy(() => materializeDecision(fixture, request.sourceId))];

    const clock = clockFromNow(61_000);
    const summary: DueWorkSummary = await processorFor(policies, clock).runOnce();

    const serialized = JSON.stringify(summary);
    expect(serialized).not.toMatch(/Reminder body/);
    expect(serialized).not.toMatch(/Reminder: assignment due soon/);
    expect(summary.now).toBe(clock.now.toISOString());
    expect(summary.notificationsCreated).toBe(1);
  });

  it("scheduling a reminder is idempotent under concurrent declarations", async () => {
    const fixture = await seed();
    const request = scheduleRequest(fixture);

    const results = await Promise.all([
      scheduleReminder(db, request),
      scheduleReminder(db, request),
      scheduleReminder(db, request),
    ]);
    for (const result of results) scheduleIds.push(result.id);

    const ids = new Set(results.map((result) => result.id));
    expect(ids.size).toBe(1);
    expect(results.filter((result) => result.created)).toHaveLength(1);

    const rows = await db
      .select({ id: notification_reminder_schedules.id })
      .from(notification_reminder_schedules)
      .where(
        eq(
          notification_reminder_schedules.dedupe_key,
          buildReminderDedupeKey(request),
        ),
      );
    expect(rows).toHaveLength(1);
  });

  it("reschedule never touches a materialized or cancelled row", async () => {
    const fixture = await seed();
    const materializedRequest = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const materialized = await scheduleReminder(db, materializedRequest);
    scheduleIds.push(materialized.id);
    const policies = [fixturePolicy(() => materializeDecision(fixture, materializedRequest.sourceId))];
    await processorFor(policies, clockFromNow(61_000)).runOnce();
    expect((await scheduleRow(materialized.id))!.state).toBe("materialized");

    const moved = await rescheduleReminder(db, {
      ...materializedRequest,
      scheduledFor: new Date(Date.now() + 999_999),
    });
    expect(moved.updated).toBe(false);
    expect(moved.id).toBe(materialized.id);
    // A sent reminder is never silently re-armed by a time change.
    expect((await scheduleRow(materialized.id))!.state).toBe("materialized");

    const cancelledRequest = scheduleRequest(fixture, {
      scheduledFor: new Date(Date.now() + 60_000),
    });
    const cancelled = await scheduleReminder(db, cancelledRequest);
    scheduleIds.push(cancelled.id);
    await cancelRemindersForSource(db, {
      sourceKind: SOURCE_KIND,
      sourceId: cancelledRequest.sourceId,
      reason: "source_cancelled",
      institutionId: fixture.institutionId,
      at: new Date(),
    });

    const movedCancelled = await rescheduleReminder(db, {
      ...cancelledRequest,
      scheduledFor: new Date(Date.now() + 999_999),
    });
    expect(movedCancelled.updated).toBe(false);
    expect((await scheduleRow(cancelled.id))!.state).toBe("cancelled");
  });
});
