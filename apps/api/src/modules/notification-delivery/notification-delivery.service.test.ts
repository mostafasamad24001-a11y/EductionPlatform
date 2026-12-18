/**
 * Prompt 5 — delivery orchestration tests (LOCAL-FIRST, real test database).
 *
 * - Fake in-memory providers only: zero network, zero credentials.
 * - Preference suppression and missing destinations are asserted to create
 *   NO intent (they are not failures and carry no error code).
 * - Temporary vs permanent provider failures stay distinguishable (Prompt 6
 *   consumes exactly this).
 * - No automatic retry: attempt #1 only, verified by re-orchestration.
 * - Idempotency is DB-backed (unique intent per notification+channel,
 *   unique attempt number per intent).
 */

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
import { NotificationNotFoundError } from "../notification/notification-errors.js";
import { createNotificationPreferencesService } from "../notification/preferences.service.js";
import {
  createNotificationDeliveryService,
  defaultDeliveryDeps,
  notificationDeliveryService,
} from "./notification-delivery.service.js";
import {
  getFakeProviderInvocationCount,
  resetFakeProviders,
  setFakeProviderBehavior,
} from "./notification-delivery.providers.js";

let db: PostgresJsDatabase<typeof schema>;

const institutionIds: string[] = [];
const userIds: string[] = [];
const notificationIds: string[] = [];

interface Fixture {
  institutionId: string;
  userId: string;
  membershipId: string;
  notificationId: string;
}

beforeAll(() => {
  db = getTestDb();
});

afterAll(async () => {
  if (notificationIds.length > 0) {
    const intents = await db
      .select({ id: notification_delivery_intents.id })
      .from(notification_delivery_intents)
      .where(inArray(notification_delivery_intents.notification_id, notificationIds));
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
      .where(inArray(notification_recipients.notification_id, notificationIds));
    await db.delete(notifications).where(inArray(notifications.id, notificationIds));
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
  await closeTestDb();
});

beforeEach(() => {
  resetFakeProviders();
  delete process.env.NOTIFICATION_PROVIDER_MODE;
});

async function seed(
  options: {
    eventType?: string;
    phone?: string | null;
    withRecipient?: boolean;
  } = {},
): Promise<Fixture> {
  const eventType = options.eventType ?? "assignment_published";
  const phone = options.phone === undefined ? "+15550000001" : options.phone;

  const institutionId = randomUuid();
  await db.insert(institutions).values({
    id: institutionId,
    name: `Delivery Test ${institutionId.slice(0, 8)}`,
    slug: uniqueSlug("delivery-test"),
  });
  institutionIds.push(institutionId);

  const userId = randomUuid();
  await db.insert(application_users).values({
    id: userId,
    email: uniqueEmail("delivery"),
    phone,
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
    event_type: eventType,
    title: "Delivery test notification",
    body: "Body under the 1000-char check.",
    target_path: "/assignments/x",
    source_entity_type: "assignment",
    source_entity_id: randomUuid(),
  });
  notificationIds.push(notificationId);

  if (options.withRecipient !== false) {
    await db.insert(notification_recipients).values({
      institution_id: institutionId,
      notification_id: notificationId,
      membership_id: membershipId,
    });
  }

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

describe("notification-delivery.service (orchestration, real DB)", () => {
  it("creates email and sms intents and marks them SUCCEEDED via fake providers", async () => {
    const fixture = await seed();

    const snapshot = await notificationDeliveryService.orchestrateDelivery(
      db,
      fixture.notificationId,
      { institutionId: fixture.institutionId },
    );

    expect(snapshot.channels.email).toMatchObject({
      planned: true,
      status: "succeeded",
      attemptCount: 1,
      errorCode: null,
      retryable: false,
    });
    expect(snapshot.channels.sms).toMatchObject({
      planned: true,
      status: "succeeded",
      attemptCount: 1,
      errorCode: null,
      retryable: false,
    });

    const intents = await intentsFor(fixture.notificationId);
    expect(intents.map((row) => row.channel)).toEqual(["email", "sms"]);
    expect(intents.every((row) => row.status === "succeeded")).toBe(true);

    const attempts = await attemptsFor(fixture.notificationId);
    expect(attempts).toHaveLength(2);
    expect(attempts.every((row) => row.status === "succeeded")).toBe(true);
    expect(attempts.map((row) => row.provider).sort()).toEqual([
      "fake-email",
      "fake-sms",
    ]);
    expect(attempts.every((row) => (row.provider_message_id ?? "").startsWith("fake-"))).toBe(true);
    // Privacy: no destination material persisted on attempts.
    expect(JSON.stringify(attempts)).not.toContain("@test.example.com");

    expect(getFakeProviderInvocationCount("email")).toBe(1);
    expect(getFakeProviderInvocationCount("sms")).toBe(1);
  });

  it("re-orchestration is idempotent: no duplicate intents, attempts, or sends", async () => {
    const fixture = await seed();

    await notificationDeliveryService.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });
    const second = await notificationDeliveryService.orchestrateDelivery(
      db,
      fixture.notificationId,
      { institutionId: fixture.institutionId },
    );

    expect(second.channels.email.attemptCount).toBe(1);
    expect(second.channels.sms.attemptCount).toBe(1);
    expect(await intentsFor(fixture.notificationId)).toHaveLength(2);
    expect(await attemptsFor(fixture.notificationId)).toHaveLength(2);
    expect(getFakeProviderInvocationCount("email")).toBe(1);
    expect(getFakeProviderInvocationCount("sms")).toBe(1);
  });

  it("concurrent orchestration still yields exactly attempt #1 per intent", async () => {
    const fixture = await seed();

    await Promise.all([
      notificationDeliveryService.orchestrateDelivery(db, fixture.notificationId, {
        institutionId: fixture.institutionId,
      }),
      notificationDeliveryService.orchestrateDelivery(db, fixture.notificationId, {
        institutionId: fixture.institutionId,
      }),
    ]);

    const intents = await intentsFor(fixture.notificationId);
    expect(intents).toHaveLength(2);
    const attempts = await attemptsFor(fixture.notificationId);
    expect(attempts).toHaveLength(2);
    expect(getFakeProviderInvocationCount("email")).toBe(1);
    expect(getFakeProviderInvocationCount("sms")).toBe(1);
  });

  it("preference suppression creates NO intent and is not a failure", async () => {
    const fixture = await seed();
    const service = createNotificationDeliveryService({
      ...defaultDeliveryDeps,
      preferences: createNotificationPreferencesService({
        getOverrides: () => ({ [fixture.membershipId]: { email: false } }),
      }),
    });

    const snapshot = await service.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });

    expect(snapshot.channels.email).toMatchObject({
      planned: false,
      status: "suppressed",
      suppressionReason: "preference",
      attemptCount: 0,
      errorCode: null,
      retryable: false,
    });
    expect(snapshot.channels.sms.planned).toBe(true);
    expect(snapshot.channels.sms.status).toBe("succeeded");

    const intents = await intentsFor(fixture.notificationId);
    expect(intents.map((row) => row.channel)).toEqual(["sms"]); // no email intent
    expect(getFakeProviderInvocationCount("email")).toBe(0);
  });

  it("mandatory attendance alert delivery: opt-out bypass, external email sent", async () => {
    const fixture = await seed({ eventType: "attendance risk alert" });
    const service = createNotificationDeliveryService({
      ...defaultDeliveryDeps,
      preferences: createNotificationPreferencesService({
        getOverrides: () => ({
          [fixture.membershipId]: { email: false, sms: false },
        }),
      }),
    });

    const snapshot = await service.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });

    expect(snapshot.channels.email).toMatchObject({
      planned: true,
      status: "succeeded",
    });
    expect(snapshot.channels.sms).toMatchObject({
      planned: true,
      status: "succeeded",
    });
    expect(getFakeProviderInvocationCount("email")).toBe(1);
    expect(getFakeProviderInvocationCount("sms")).toBe(1);
  });

  it("temporary provider failure records failed_retryable and does NOT retry", async () => {
    const fixture = await seed();
    setFakeProviderBehavior("email", "temporary_failure");

    const first = await notificationDeliveryService.orchestrateDelivery(
      db,
      fixture.notificationId,
      { institutionId: fixture.institutionId },
    );

    expect(first.channels.email).toMatchObject({
      planned: true,
      status: "failed_retryable",
      errorCode: "email_provider_temporary_failure",
      retryable: true,
    });

    // Explicit re-run: Prompt 5 must NOT create attempt #2.
    const second = await notificationDeliveryService.orchestrateDelivery(
      db,
      fixture.notificationId,
      { institutionId: fixture.institutionId },
    );
    expect(second.channels.email.attemptCount).toBe(1);
    expect(getFakeProviderInvocationCount("email")).toBe(1);

    const intents = await intentsFor(fixture.notificationId);
    const emailIntent = intents.find((row) => row.channel === "email")!;
    expect(emailIntent.status).toBe("failed_retryable");
    expect(emailIntent.last_error_code).toBe("email_provider_temporary_failure");
  });

  it("permanent provider failure is distinguishable (failed_permanent) and notification survives", async () => {
    const fixture = await seed();
    setFakeProviderBehavior("email", "permanent_failure");

    const snapshot = await notificationDeliveryService.orchestrateDelivery(
      db,
      fixture.notificationId,
      { institutionId: fixture.institutionId },
    );

    expect(snapshot.channels.email).toMatchObject({
      status: "failed_permanent",
      errorCode: "email_provider_permanent_failure",
      retryable: false,
    });

    // The notification is NEVER deleted by provider failure (domain != delivery).
    const notificationRows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.id, fixture.notificationId));
    expect(notificationRows).toHaveLength(1);

    const attempts = await attemptsFor(fixture.notificationId);
    const emailAttempt = attempts.find((row) =>
      row.provider.startsWith("fake-email"),
    );
    expect(emailAttempt?.status).toBe("failed");
    expect(emailAttempt?.retryable).toBe(false);

    const second = await notificationDeliveryService.orchestrateDelivery(
      db,
      fixture.notificationId,
      { institutionId: fixture.institutionId },
    );
    expect(second.channels.email.attemptCount).toBe(1); // still no attempt #2
    expect(getFakeProviderInvocationCount("email")).toBe(1);
  });

  it("provider exception is sanitized to unknown_provider_failure (retryable)", async () => {
    const fixture = await seed();
    setFakeProviderBehavior("email", "throw");

    const snapshot = await notificationDeliveryService.orchestrateDelivery(
      db,
      fixture.notificationId,
      { institutionId: fixture.institutionId },
    );

    expect(snapshot.channels.email).toMatchObject({
      status: "failed_retryable",
      errorCode: "unknown_provider_failure",
      retryable: true,
    });
    const attempts = await attemptsFor(fixture.notificationId);
    const emailAttempt = attempts.find((row) =>
      row.provider.startsWith("fake-email"),
    );
    expect(emailAttempt?.error_code).toBe("unknown_provider_failure");
  });

  it("missing destination (no phone) suppresses SMS — not a failure", async () => {
    const fixture = await seed({ phone: null });

    const snapshot = await notificationDeliveryService.orchestrateDelivery(
      db,
      fixture.notificationId,
      { institutionId: fixture.institutionId },
    );

    expect(snapshot.channels.sms).toMatchObject({
      planned: false,
      status: "suppressed",
      suppressionReason: "destination",
      errorCode: null,
    });
    expect(snapshot.channels.email.status).toBe("succeeded");
    expect((await intentsFor(fixture.notificationId)).map((row) => row.channel)).toEqual([
      "email",
    ]);
    expect(getFakeProviderInvocationCount("sms")).toBe(0);
  });

  it("no recipients: no intents, no provider calls, snapshot read-only", async () => {
    const fixture = await seed({ withRecipient: false });

    const snapshot = await notificationDeliveryService.getDeliverySnapshot(
      db,
      fixture.notificationId,
      { institutionId: fixture.institutionId },
    );
    expect(snapshot.channels.email.planned).toBe(false);
    expect(snapshot.channels.sms.planned).toBe(false);
    expect(await intentsFor(fixture.notificationId)).toHaveLength(0);
    expect(getFakeProviderInvocationCount("email")).toBe(0);

    const snap2 = await notificationDeliveryService.orchestrateDelivery(
      db,
      fixture.notificationId,
      { institutionId: fixture.institutionId },
    );
    expect(snap2.channels.email.planned).toBe(false);
    expect(await intentsFor(fixture.notificationId)).toHaveLength(0);
    expect(getFakeProviderInvocationCount("email")).toBe(0);
  });

  it("crash-window attempt stays IN_PROGRESS and is never blindly resent", async () => {
    const fixture = await seed();
    const intentId = randomUuid();
    await db.insert(notification_delivery_intents).values({
      id: intentId,
      notification_id: fixture.notificationId,
      channel: "sms",
      status: "ready",
    });
    await db.insert(notification_delivery_attempts).values({
      intent_id: intentId,
      attempt_number: 1,
      provider: "fake-sms",
      status: "in_progress",
    });

    const snapshot = await notificationDeliveryService.orchestrateDelivery(
      db,
      fixture.notificationId,
      { institutionId: fixture.institutionId },
    );

    expect(snapshot.channels.sms).toMatchObject({
      planned: true,
      status: "ready",
      attemptCount: 1,
    });
    expect(getFakeProviderInvocationCount("sms")).toBe(0); // reserved row wins
    const attempts = await attemptsFor(fixture.notificationId);
    const smsAttempt = attempts.find((row) => row.provider === "fake-sms");
    expect(smsAttempt?.status).toBe("in_progress"); // recognized uncertain state
    // Email channel completed normally in the same orchestration run.
    const emailAttempt = attempts.find((row) => row.provider === "fake-email");
    expect(emailAttempt?.status).toBe("succeeded");
  });

  it("unconfigured provider records provider_unavailable (operational, retryable)", async () => {
    const fixture = await seed();
    process.env.NOTIFICATION_PROVIDER_MODE = "disabled";

    const snapshot = await notificationDeliveryService.orchestrateDelivery(
      db,
      fixture.notificationId,
      { institutionId: fixture.institutionId },
    );

    expect(snapshot.channels.email).toMatchObject({
      planned: true,
      status: "failed_retryable",
      errorCode: "provider_unavailable",
      retryable: true,
    });
    const attempts = await attemptsFor(fixture.notificationId);
    const emailAttempt = attempts.find((row) => row.provider === "unconfigured");
    expect(emailAttempt?.status).toBe("failed");
    expect(getFakeProviderInvocationCount("email")).toBe(0);
  });

  it("orchestrateDelivery and getDeliverySnapshot return 404 across institutions", async () => {
    const fixture = await seed();
    const otherInstitutionId = randomUuid();
    await db.insert(institutions).values({
      id: otherInstitutionId,
      name: `Other ${otherInstitutionId.slice(0, 8)}`,
      slug: uniqueSlug("other-tenant"),
    });
    institutionIds.push(otherInstitutionId);

    await expect(
      notificationDeliveryService.orchestrateDelivery(db, fixture.notificationId, {
        institutionId: otherInstitutionId,
      }),
    ).rejects.toBeInstanceOf(NotificationNotFoundError);
    await expect(
      notificationDeliveryService.getDeliverySnapshot(db, fixture.notificationId, {
        institutionId: otherInstitutionId,
      }),
    ).rejects.toBeInstanceOf(NotificationNotFoundError);

    expect(await intentsFor(fixture.notificationId)).toHaveLength(0);
    expect(getFakeProviderInvocationCount("email")).toBe(0);

    // Unknown id is a plain 404 too.
    await expect(
      notificationDeliveryService.orchestrateDelivery(db, randomUuid(), {
        institutionId: fixture.institutionId,
      }),
    ).rejects.toBeInstanceOf(NotificationNotFoundError);
  });

  it("deliverIntent sends attempt #1 for a ready intent, then is idempotent", async () => {
    const fixture = await seed();
    const intentId = randomUuid();
    await db.insert(notification_delivery_intents).values({
      id: intentId,
      notification_id: fixture.notificationId,
      channel: "email",
      status: "ready",
    });

    const sent = await notificationDeliveryService.deliverIntent(db, intentId, {
      institutionId: fixture.institutionId,
    });
    expect(sent.channels.email).toMatchObject({
      planned: true,
      status: "succeeded",
      attemptCount: 1,
    });
    expect(getFakeProviderInvocationCount("email")).toBe(1);

    // Second call: intent terminal -> no new attempt.
    const again = await notificationDeliveryService.deliverIntent(db, intentId, {
      institutionId: fixture.institutionId,
    });
    expect(again.channels.email.attemptCount).toBe(1);
    expect(getFakeProviderInvocationCount("email")).toBe(1);

    await expect(
      notificationDeliveryService.deliverIntent(db, randomUuid()),
    ).rejects.toBeInstanceOf(NotificationNotFoundError);
  });

  it("listDeliveryAttempts returns normalized attempt history (no destination data)", async () => {
    const fixture = await seed();
    await notificationDeliveryService.orchestrateDelivery(db, fixture.notificationId, {
      institutionId: fixture.institutionId,
    });

    const attempts = await notificationDeliveryService.listDeliveryAttempts(
      db,
      fixture.notificationId,
      { institutionId: fixture.institutionId },
    );
    expect(attempts.map((row) => row.channel).sort()).toEqual(["email", "sms"]);
    expect(attempts.every((row) => row.attemptNumber === 1)).toBe(true);
    expect(attempts.every((row) => row.status === "succeeded")).toBe(true);
    expect(attempts.every((row) => row.provider.startsWith("fake-"))).toBe(true);
    expect(JSON.stringify(attempts)).not.toContain("@test.example.com");
    expect(JSON.stringify(attempts)).not.toContain("+1555");
  });
});
