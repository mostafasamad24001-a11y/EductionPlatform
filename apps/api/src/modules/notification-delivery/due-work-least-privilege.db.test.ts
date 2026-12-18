/**
 * Prompt 11 — real PostgreSQL least-privilege evidence for the scheduled
 * worker. All fixtures are synthetic and all database targets are guarded
 * disposable local databases. The positive path switches from the test admin
 * connection to the dedicated runtime login and then to the non-login
 * restricted role; the negative path calls the same functions as the runtime
 * login WITHOUT that role switch and must be rejected.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import postgres from "postgres";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import {
  application_users,
  institution_memberships,
  institutions,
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
import { withRestrictedWorkerRole } from "../../lib/db/restricted-worker-context.js";

type TestDb = PostgresJsDatabase<typeof schema>;

let db: TestDb;
let runtimeClient: ReturnType<typeof postgres> | null = null;
const institutionIds: string[] = [];
const userIds: string[] = [];
const notificationIds: string[] = [];
const scheduleIds: string[] = [];

function runtimeTestUrl(): string {
  const raw = process.env["TEST_DATABASE_URL"];
  if (!raw) throw new Error("TEST_DATABASE_URL is required for this suite");
  const url = new URL(raw);
  url.username = "education_platform_runtime";
  url.password = process.env["TEST_DATABASE_ROLE_PASSWORD"] ?? "";
  return url.toString();
}

async function seedFixture() {
  const institutionId = randomUuid();
  const userId = randomUuid();
  const membershipId = randomUuid();
  const sourceId = randomUuid();
  const originalSourceId = randomUuid();
  institutionIds.push(institutionId);
  userIds.push(userId);

  await db.insert(institutions).values({
    id: institutionId,
    name: `Least Privilege ${uniqueSlug("p11")}`,
    slug: uniqueSlug("p11-institution"),
  });
  await db.insert(application_users).values({
    id: userId,
    email: uniqueEmail("p11-worker"),
    phone: "+15550000099",
    status: "active",
  });
  await db.insert(institution_memberships).values({
    id: membershipId,
    institution_id: institutionId,
    user_id: userId,
    status: "active",
  });

  const notificationId = randomUuid();
  notificationIds.push(notificationId);
  await db.insert(notifications).values({
    id: notificationId,
    institution_id: institutionId,
    event_type: "assignment_published",
    title: "Original notification",
    body: "Synthetic fixture body",
    target_path: "/assignments",
    source_entity_type: "assignment",
    source_entity_id: originalSourceId,
  });
  await db.insert(notification_recipients).values({
    institution_id: institutionId,
    notification_id: notificationId,
    membership_id: membershipId,
  });

  const scheduleId = randomUuid();
  const token = randomUUID();
  scheduleIds.push(scheduleId);
  await db.insert(notification_reminder_schedules).values({
    id: scheduleId,
    institution_id: institutionId,
    reminder_type: "assignment_due",
    source_kind: "assignment",
    source_id: sourceId,
    source_fingerprint: "synthetic-fingerprint",
    scheduled_for: new Date(Date.now() + 60_000),
    state: "processing",
    dedupe_key: `p11-${scheduleId}`,
    lease_token: token,
    lease_until: new Date(Date.now() + 300_000),
  });

  return { institutionId, membershipId, notificationId, scheduleId, token, sourceId };
}

async function purgeFixtures(): Promise<void> {
  if (scheduleIds.length > 0) {
    await db
      .delete(notification_reminder_schedules)
      .where(inArray(notification_reminder_schedules.id, scheduleIds));
  }
  if (notificationIds.length > 0) {
    for (const id of notificationIds) {
      const intents = await db
        .select({ id: notification_delivery_intents.id })
        .from(notification_delivery_intents)
        .where(eq(notification_delivery_intents.notification_id, id));
      for (const intent of intents) {
        await db
          .delete(notification_delivery_attempts)
          .where(eq(notification_delivery_attempts.intent_id, intent.id));
      }
      await db
        .delete(notification_delivery_intents)
        .where(eq(notification_delivery_intents.notification_id, id));
      await db
        .delete(notification_recipients)
        .where(eq(notification_recipients.notification_id, id));
    }
    await db
      .delete(notifications)
      .where(inArray(notifications.id, notificationIds));
  }
  for (const institutionId of institutionIds) {
    await db
      .delete(institution_memberships)
      .where(eq(institution_memberships.institution_id, institutionId));
    await db.delete(institutions).where(eq(institutions.id, institutionId));
  }
  for (const userId of userIds) {
    await db.delete(application_users).where(eq(application_users.id, userId));
  }
}

beforeAll(() => {
  db = getTestDb();
  runtimeClient = postgres(runtimeTestUrl(), { max: 1, prepare: false });
});

afterAll(async () => {
  await purgeFixtures();
  await runtimeClient?.end({ timeout: 5 });
  await closeTestDb();
});

describe("Prompt 11/20 restricted due-work boundary", () => {
  it("materializes, delivers, and reads through fixed restricted-role functions", async () => {
    const fixture = await seedFixture();
    const processedAt = new Date();

    const materialized = await withRestrictedWorkerRole(db, (tx) =>
      tx.execute<{ outcome: string; notification_id: string | null }>(sql`
        SELECT * FROM "app_security"."due_work_materialize_reminder"(
          ${fixture.scheduleId}::uuid, ${fixture.token}::uuid,
          ${fixture.institutionId}::uuid,\n          ${sql`ARRAY[${fixture.membershipId}::uuid]::uuid[]`},
          ${"assignment_published"}, ${"Reminder materialized"},
          ${"Synthetic reminder body"}, ${"/assignments"},
          ${null}::uuid, ${"assignment"}, ${fixture.sourceId}::uuid,
          ${processedAt.toISOString()}::timestamptz
        )
      `),
    );
    expect(materialized[0]?.outcome).toBe("materialized");
    const createdId = materialized[0]?.notification_id;
    expect(createdId).toBeTruthy();
    notificationIds.push(createdId!);

    const created = await db
      .select()
      .from(notifications)
      .where(eq(notifications.id, createdId!));
    expect(created[0]?.title).toBe("Reminder materialized");

    const recipients = await db
      .select()
      .from(notification_recipients)
      .where(eq(notification_recipients.notification_id, createdId!));
    expect(recipients.map((row) => row.membership_id)).toEqual([fixture.membershipId]);

    const schedule = await db
      .select()
      .from(notification_reminder_schedules)
      .where(eq(notification_reminder_schedules.id, fixture.scheduleId));
    expect(schedule[0]?.state).toBe("materialized");
    expect(schedule[0]?.lease_token).toBeNull();

    const intent = await withRestrictedWorkerRole(db, (tx) =>
      tx.execute<{ id: string; status: string; prior_attempt: boolean }>(sql`
        SELECT * FROM "app_security"."due_work_ensure_intent"(
          ${createdId!}::uuid, ${"email"}, ${fixture.institutionId}::uuid
        )
      `),
    );
    expect(intent[0]).toMatchObject({ status: "ready", prior_attempt: false });

    const reservation = await withRestrictedWorkerRole(db, (tx) =>
      tx.execute<{
        outcome: string;
        attempt_id: string | null;
        reserved_number: number | null;
      }>(sql`
        SELECT * FROM "app_security"."due_work_reserve_initial_attempt"(
          ${intent[0]!.id}::uuid, ${"fake-email"},
          ${processedAt.toISOString()}::timestamptz
        )
      `),
    );
    expect(reservation[0]).toMatchObject({
      outcome: "reserved",
      reserved_number: 1,
    });

    const recorded = await withRestrictedWorkerRole(db, (tx) =>
      tx.execute<{ outcome: string }>(sql`
        SELECT "app_security"."due_work_record_initial_result"(
          ${intent[0]!.id}::uuid, ${reservation[0]!.attempt_id}::uuid,
          ${processedAt.toISOString()}::timestamptz, ${"succeeded"},
          ${"synthetic-message-id"}, ${null}, ${null}, ${0}::integer
        ) AS "outcome"
      `),
    );
    expect(recorded[0]?.outcome).toBe("succeeded");

    const snapshot = await withRestrictedWorkerRole(db, (tx) =>
      tx.execute<{
        channel: string;
        intent_status: string;
        attempt_count: number;
      }>(sql`
        SELECT * FROM "app_security"."due_work_delivery_snapshot"(
          ${createdId!}::uuid, ${fixture.institutionId}::uuid
        )
      `),
    );
    expect(snapshot.find((row) => row.channel === "email")).toMatchObject({
      intent_status: "succeeded",
      attempt_count: 1,
    });
  });

  it("rejects the same function and direct tenant DML without the restricted role", async () => {
    const fixture = await seedFixture();
    await expect(
      runtimeClient!.unsafe(
        `SELECT * FROM "app_security"."due_work_materialize_reminder"(
          $1::uuid, $2::uuid, $3::uuid, $4::uuid[],
          $5, $6, $7, $8, $9::uuid, $10, $11::uuid, $12::timestamptz
        )`,
        [
          fixture.scheduleId,
          fixture.token,
          fixture.institutionId,
          [fixture.membershipId],
          "assignment_published",
          "Denied",
          "Denied",
          "/assignments",
          null,
          "assignment",
          fixture.sourceId,
          new Date().toISOString(),
        ],
      ),
    ).rejects.toMatchObject({ code: "42501" });

    await expect(
      runtimeClient!`UPDATE "public"."notifications" SET "title" = 'denied' WHERE "id" = ${fixture.notificationId}`,
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("F-13: wrong institution/recipient binding is fail-closed and leaves schedule unmaterialized", async () => {
    const fixture = await seedFixture();
    const wrongInstitutionId = randomUuid();
    institutionIds.push(wrongInstitutionId);
    await db.insert(institutions).values({
      id: wrongInstitutionId,
      name: "Prompt20 wrong institution",
      slug: uniqueSlug("p20-wrong-inst"),
      status: "active",
    });

    const result = await withRestrictedWorkerRole(db, (tx) =>
      tx.execute<{ outcome: string; notification_id: string | null }>(sql`
        SELECT * FROM "app_security"."due_work_materialize_reminder"(
          ${fixture.scheduleId}::uuid, ${fixture.token}::uuid,
          ${wrongInstitutionId}::uuid,
          ${sql`ARRAY[${fixture.membershipId}::uuid]::uuid[]`},
          ${"assignment_published"}, ${"Should not materialize"},
          ${"Should not materialize"}, ${"/assignments"},
          ${null}::uuid, ${"assignment"}, ${fixture.sourceId}::uuid,
          ${new Date().toISOString()}::timestamptz
        )
      `),
    );
    expect(result[0]).toMatchObject({ outcome: "stale", notification_id: null });

    const schedule = await db
      .select()
      .from(notification_reminder_schedules)
      .where(eq(notification_reminder_schedules.id, fixture.scheduleId));
    expect(schedule[0]?.state).toBe("processing");
    expect(schedule[0]?.lease_token).toBe(fixture.token);

    const leaked = await db
      .select({ id: notifications.id })
      .from(notifications)
      .where(eq(notifications.source_entity_id, fixture.sourceId));
    // only the original seeded notification for this source exists
    expect(leaked.length).toBe(0);
  });

  it("F-14: retry snapshot returns no rows unless claim token matches the locked intent lease", async () => {
    const fixture = await seedFixture();
    // create a claimed intent via worker-safe function, then query snapshot with wrong token
    const createdId = randomUuid();
    notificationIds.push(createdId);
    await db.insert(notifications).values({
      id: createdId,
      institution_id: fixture.institutionId,
      event_type: "assignment_published",
      title: "Retry source",
      body: "Retry body",
      target_path: "/assignments",
      source_entity_type: "assignment",
      source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: fixture.institutionId,
      notification_id: createdId,
      membership_id: fixture.membershipId,
    });
    const intentId = randomUuid();
    const leaseToken = randomUUID();
    await db.insert(notification_delivery_intents).values({
      id: intentId,
      notification_id: createdId,
      channel: "email",
      status: "failed_retryable",
      next_attempt_at: new Date(Date.now() - 1000),
      lease_token: leaseToken,
      lease_until: new Date(Date.now() + 60_000),
    } as never);

    const wrongToken = randomUUID();
    const leaked = await withRestrictedWorkerRole(db, (tx) =>
      tx.execute<{ intent_id: string }>(sql`
        SELECT * FROM "app_security"."due_work_retry_snapshot"(
          ${intentId}::uuid, ${wrongToken}::uuid
        )
      `),
    );
    expect(leaked).toHaveLength(0);

    const authorized = await withRestrictedWorkerRole(db, (tx) =>
      tx.execute<{ intent_id: string; membership_id: string | null }>(sql`
        SELECT * FROM "app_security"."due_work_retry_snapshot"(
          ${intentId}::uuid, ${leaseToken}::uuid
        )
      `),
    );
    expect(authorized).toHaveLength(1);
    expect(authorized[0]).toMatchObject({ intent_id: intentId });
  });
});
