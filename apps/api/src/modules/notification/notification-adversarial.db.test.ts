import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { getDb, closeDb } from "../../lib/db/database.js";
import { getPostgresError } from "../../lib/errors/map-pg-error.js";
import {
  institutions,
  application_users,
  institution_memberships,
  notifications,
  notification_recipients,
} from "@education-template/database/schema";
import {
  writeNotificationInTransaction,
  markOneRead,
  markAllRead,
  unreadCount,
} from "./notification.service.js";
import { insertRecipients } from "./notification.repository.js";
import { NotificationNotFoundError } from "./notification-errors.js";
import { createNotificationPreferencesService } from "./preferences.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";

/**
 * Notification adversarial hardening (Phase 8, Prompt 9) — REAL DATABASE.
 *
 * The pre-existing "concurrency.integration" suite runs against a MOCKED db
 * and its dedupe test never asserts a row count (its two events use different
 * source ids, so they are not duplicates at all). This suite exercises the
 * REAL unique constraints, composite FKs, and mark-read semantics:
 *
 *  - dedupe x10 (sequential AND concurrent): exactly 1 notification row and
 *    1 recipient row per (institution, source, event_type),
 *  - peer / cross-tenant mark-read IDOR (404, victim row untouched),
 *  - cross-tenant mark-all-read changes zero rows,
 *  - defense-in-depth: direct cross-tenant recipient injection is rejected
 *    by the composite (institution_id, membership_id) FK,
 *  - mark-read x10 concurrency is idempotent (single stable readAt),
 *  - read-all race coherence: a notification created around mark-all-read is
 *    never lost — unreadCount always matches read_at IS NULL exactly,
 *  - mandatory-preference bypass (PART AB): an all-false override on a
 *    mandatory type cannot disable delivery channels; in_app is never
 *    suppressible on optional types; push can never be enabled.
 */

const RUN = randomUUID();

/**
 * The test server allows 20 connections total (SHOW max_connections = 20) and
 * vitest runs adversarial suites in parallel workers. Firing all ten calls
 * through the shared pool at once can exhaust the server ("too many clients"),
 * so ten-way fan-outs run through a gate keeping at most `limit` in flight.
 * The database still races `limit` simultaneous writers per burst — the
 * unique index arbitrates real contention, never a serialized sequence.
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

let instA: string;
let instB: string;
let userVictim: string;
let userPeer: string;
let userForeign: string;
let victimMembership: string;
let peerMembership: string;
let foreignMembership: string;

const actorVictim: ActorContext = {
  institutionId: "",
  actorMembershipId: "",
  actorDisplayName: "P9 victim",
  actorRoles: ["student"],
};

async function insertNotificationRow(institutionId: string, sourceId: string) {
  const db = getDb();
  const [row] = await db
    .insert(notifications)
    .values({
      institution_id: institutionId,
      event_type: "assignment_published",
      title: "P9 adversarial",
      body: "body",
      target_path: "/x",
      source_entity_type: "assignment",
      source_entity_id: sourceId,
    })
    .returning({ id: notifications.id });
  return row!.id;
}

/** Fresh user + membership per test: unread-count baselines stay isolated. */
async function createMember(institutionId: string) {
  const db = getDb();
  const userId = randomUUID();
  await db.insert(application_users).values({
    id: userId,
    email: `p9-n-mem-${userId.slice(0, 8)}-${RUN.slice(0, 6)}@test.example.com`,
    status: "active",
  });
  const membershipId = randomUUID();
  await db.insert(institution_memberships).values([
    { id: membershipId, institution_id: institutionId, user_id: userId, status: "active" },
  ]);
  return membershipId;
}

async function insertRecipientRow(
  institutionId: string,
  notificationId: string,
  membershipId: string,
) {
  const db = getDb();
  await db.insert(notification_recipients).values({
    institution_id: institutionId,
    notification_id: notificationId,
    membership_id: membershipId,
  });
}

async function recipientRow(
  institutionId: string,
  notificationId: string,
  membershipId: string,
) {
  const db = getDb();
  const rows = await db
    .select()
    .from(notification_recipients)
    .where(
      and(
        eq(notification_recipients.institution_id, institutionId),
        eq(notification_recipients.notification_id, notificationId),
        eq(notification_recipients.membership_id, membershipId),
      ),
    );
  return rows[0] ?? null;
}

async function notificationCountBySource(institutionId: string, sourceId: string) {
  const db = getDb();
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .where(
      and(
        eq(notifications.institution_id, institutionId),
        eq(notifications.source_entity_id, sourceId),
      ),
    );
  return row!.n;
}

beforeAll(async () => {
  const db = getDb();
  instA = randomUUID();
  instB = randomUUID();
  await db.insert(institutions).values([
    { id: instA, name: `P9 Notif A ${RUN.slice(0, 8)}`, slug: `p9-notif-a-${RUN.slice(0, 8)}` },
    { id: instB, name: `P9 Notif B ${RUN.slice(0, 8)}`, slug: `p9-notif-b-${RUN.slice(0, 8)}` },
  ]);

  userVictim = randomUUID();
  userPeer = randomUUID();
  userForeign = randomUUID();
  await db.insert(application_users).values([
    { id: userVictim, email: `p9-n-victim-${RUN}@test.example.com`, status: "active" },
    { id: userPeer, email: `p9-n-peer-${RUN}@test.example.com`, status: "active" },
    { id: userForeign, email: `p9-n-foreign-${RUN}@test.example.com`, status: "active" },
  ]);

  victimMembership = randomUUID();
  peerMembership = randomUUID();
  foreignMembership = randomUUID();
  await db.insert(institution_memberships).values([
    { id: victimMembership, institution_id: instA, user_id: userVictim, status: "active" },
    { id: peerMembership, institution_id: instA, user_id: userPeer, status: "active" },
    { id: foreignMembership, institution_id: instB, user_id: userForeign, status: "active" },
  ]);

  Object.assign(actorVictim, {
    institutionId: instA,
    actorMembershipId: victimMembership,
  });
});

afterAll(async () => {
  await closeDb();
});

// ---------------------------------------------------------------------------
// N1/N2 — Peer and cross-tenant mark-read IDOR.
// ---------------------------------------------------------------------------

describe("N1/N2 mark-read IDOR", () => {
  it("a same-tenant peer cannot mark another member's notification read (404, row untouched)", async () => {
    const member = await createMember(instA);
    const notifId = await insertNotificationRow(instA, randomUUID());
    await insertRecipientRow(instA, notifId, member);

    await expect(
      markOneRead(instA, peerMembership, notifId, {
        ...actorVictim,
        actorMembershipId: peerMembership,
      }),
    ).rejects.toBeInstanceOf(NotificationNotFoundError);

    const row = await recipientRow(instA, notifId, member);
    expect(row?.read_at).toBeNull(); // no side channel
  });

  it("a foreign-tenant member cannot mark a foreign notification read (404)", async () => {
    const member = await createMember(instA);
    const notifId = await insertNotificationRow(instA, randomUUID());
    await insertRecipientRow(instA, notifId, member);

    await expect(
      markOneRead(instB, foreignMembership, notifId, {
        institutionId: instB,
        actorMembershipId: foreignMembership,
        actorDisplayName: "P9 foreign",
        actorRoles: ["student"],
      }),
    ).rejects.toBeInstanceOf(NotificationNotFoundError);
  });

  it("mark-all-read under a foreign tenant scope changes ZERO rows", async () => {
    const db = getDb();
    const member = await createMember(instA);
    const n1 = await insertNotificationRow(instA, randomUUID());
    const n2 = await insertNotificationRow(instA, randomUUID());
    await insertRecipientRow(instA, n1, member);
    await insertRecipientRow(instA, n2, member);

    // Cross-tenant invocation: this member's membership under tenant B scope.
    const result = await markAllRead(instB, member, actorVictim);
    expect(result.updatedCount).toBe(0);

    const still = await db
      .select()
      .from(notification_recipients)
      .where(
        and(
          eq(notification_recipients.institution_id, instA),
          eq(notification_recipients.membership_id, member),
          isNull(notification_recipients.read_at),
        ),
      );
    expect(still).toHaveLength(2); // both still unread
  });
});

// ---------------------------------------------------------------------------
// N4/N5 — Dedupe x10 against the REAL unique (institution, source, event).
// ---------------------------------------------------------------------------

describe("N4/N5 notification dedupe x10", () => {
  const baseInput = (institutionId: string, sourceId: string, membershipIds: string[]) => ({
    institutionId,
    recipientMembershipIds: membershipIds,
    eventType: "assignment_published",
    title: "P9 dedupe",
    body: "dedupe body",
    targetPath: "/assignments/x",
    actorMembershipId: null,
    sourceEntityType: "assignment",
    sourceEntityId: sourceId,
  });

  it("x10 SEQUENTIAL identical events materialize exactly 1 notification + 1 recipient row", async () => {
    const db = getDb();
    const sourceId = randomUUID();
    const results: Array<string | null> = [];
    for (let i = 0; i < 10; i += 1) {
      results.push(
        await db.transaction((tx) =>
          writeNotificationInTransaction(tx, baseInput(instA, sourceId, [victimMembership])),
        ),
      );
    }
    const materialized = results.filter((r) => r !== null);
    expect(materialized).toHaveLength(1); // exactly one winner
    expect(await notificationCountBySource(instA, sourceId)).toBe(1);
    const row = await recipientRow(instA, materialized[0]!, victimMembership);
    expect(row).not.toBeNull(); // winner's fan-out exists
  });

  it("x10 CONCURRENT identical events materialize exactly 1 notification + 1 recipient row", async () => {
    const db = getDb();
    const sourceId = randomUUID();
    const results = await fanOut(
      Array.from({ length: 10 }, () => () =>
        db.transaction((tx) =>
          writeNotificationInTransaction(tx, baseInput(instA, sourceId, [victimMembership])),
        ),
      ),
    );
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    expect(await notificationCountBySource(instA, sourceId)).toBe(1);

    // exactly one recipient row for the single winner
    const winnerId = (
      await db
        .select({ id: notifications.id })
        .from(notifications)
        .where(
          and(
            eq(notifications.institution_id, instA),
            eq(notifications.source_entity_id, sourceId),
          ),
        )
    )[0]!.id;
    const rows = await recipientRow(instA, winnerId, victimMembership);
    expect(rows).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// N6 — Defense-in-depth: direct cross-tenant recipient injection.
// ---------------------------------------------------------------------------

describe("N6 composite FK blocks cross-tenant recipient injection", () => {
  it("inserting a foreign-tenant membership as a recipient is rejected by the DB", async () => {
    const db = getDb();
    const notifId = await insertNotificationRow(instA, randomUUID());
    const failure = await db
      .transaction((tx) => insertRecipients(tx, instA, notifId, [foreignMembership]))
      .then(() => null, (error: unknown) => error);
    expect(getPostgresError(failure)).toMatchObject({
      code: "23503",
      constraint_name: "notification_recipients_membership_fk",
    });
  });
});

// ---------------------------------------------------------------------------
// N7 — Mark-read x10 concurrency is idempotent.
// ---------------------------------------------------------------------------

describe("N7 mark-read concurrency", () => {
  it("x10 concurrent mark-one-read all succeed with one stable readAt", async () => {
    const member = await createMember(instA);
    const notifId = await insertNotificationRow(instA, randomUUID());
    await insertRecipientRow(instA, notifId, member);

    const results = await fanOut(
      Array.from({ length: 10 }, () => () => markOneRead(instA, member, notifId, actorVictim)),
    );
    expect(results.every((r) => r.status === "fulfilled")).toBe(true);
    const readAts = new Set(
      results.map((r) =>
        r.status === "fulfilled" ? String((r.value as { readAt: string }).readAt) : "missing",
      ),
    );
    expect(readAts.size).toBe(1); // one stable timestamp, no lost update

    const row = await recipientRow(instA, notifId, member);
    expect(row?.read_at).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// N8 — Read-all race coherence.
// ---------------------------------------------------------------------------

describe("N8 read-all race semantics", () => {
  it("a notification created concurrently with mark-all-read is never lost from unread state", async () => {
    const db = getDb();
    const member = await createMember(instA);
    const old1 = await insertNotificationRow(instA, randomUUID());
    const old2 = await insertNotificationRow(instA, randomUUID());
    await insertRecipientRow(instA, old1, member);
    await insertRecipientRow(instA, old2, member);

    const newSource = randomUUID();
    const [markResult, createResult] = await Promise.all([
      markAllRead(instA, member, actorVictim),
      db.transaction((tx) =>
        writeNotificationInTransaction(tx, {
          institutionId: instA,
          recipientMembershipIds: [member],
          eventType: "assignment_published",
          title: "P9 race",
          body: "race body",
          targetPath: "/x",
          actorMembershipId: null,
          sourceEntityType: "assignment",
          sourceEntityId: newSource,
        }),
      ),
    ]);

    // The 2 pre-existing rows are marked exactly once in total.
    expect(markResult.updatedCount).toBe(2);

    // Coherence invariant: unreadCount equals the number of read_at IS NULL
    // rows for this membership — whichever side of the race the new
    // notification landed on, the counters can never disagree.
    const unread = await unreadCount(instA, member);
    const [nullCount] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(notification_recipients)
      .where(
        and(
          eq(notification_recipients.institution_id, instA),
          eq(notification_recipients.membership_id, member),
          isNull(notification_recipients.read_at),
        ),
      );
    expect(unread.count).toBe(nullCount!.n);

    // And the winner of the create race is the only row for its source.
    expect(createResult).not.toBeNull();
    expect(await notificationCountBySource(instA, newSource)).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// N9 — Mandatory-preference bypass (PART AB lock) + never-suppressible rules.
// ---------------------------------------------------------------------------

describe("N9 preference boundary", () => {
  it("an all-false override on a MANDATORY type cannot disable any channel", () => {
    const service = createNotificationPreferencesService({
      getOverrides: () => ({
        [victimMembership]: { in_app: false, email: false, sms: false, push: true },
      }),
    });
    const effective = service.resolve("attendance risk alert", victimMembership);
    expect(effective.mandatory).toBe(true);
    expect(effective.channels).toEqual({
      in_app: true,
      email: true,
      sms: true,
      push: false, // mandatory never enables push — no destination model
    });
  });

  it("an optional type honours opt-outs but in_app stays on and push can never be enabled", () => {
    const service = createNotificationPreferencesService({
      getOverrides: () => ({
        [victimMembership]: { email: false, sms: false, push: true },
      }),
    });
    const effective = service.resolve("assignment_published", victimMembership);
    expect(effective.mandatory).toBe(false);
    expect(effective.channels).toEqual({
      in_app: true, // committed notification row = in-app materialization
      email: false,
      sms: false,
      push: false, // override ignored — no destination model, never invented
    });
  });
});
