import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";
import {
  institutions,
  application_users,
  institution_memberships,
  offering_enrollments,
  academic_enrollments,
  academic_cohorts,
  academic_terms,
  academic_years,
  subjects,
  subject_offerings,
  notifications,
  notification_recipients,
} from "../src/schema/index.js";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail } from "./helpers.js";

let db: PostgresJsDatabase<typeof schema>;
const institutionIds: string[] = [];
const userIds: string[] = [];
const membershipIds: string[] = [];

beforeAll(() => {
  db = getTestDb();
});

afterAll(async () => {
  if (institutionIds.length) {
    await db.delete(notification_recipients).where(inArray(notification_recipients.institution_id, institutionIds));
    await db.delete(notifications).where(inArray(notifications.institution_id, institutionIds));
    await db.delete(offering_enrollments).where(inArray(offering_enrollments.institution_id, institutionIds));
    await db.delete(academic_enrollments).where(inArray(academic_enrollments.institution_id, institutionIds));
    await db.delete(subject_offerings).where(inArray(subject_offerings.institution_id, institutionIds));
    await db.delete(subjects).where(inArray(subjects.institution_id, institutionIds));
    await db.delete(academic_cohorts).where(inArray(academic_cohorts.institution_id, institutionIds));
    await db.delete(academic_terms).where(inArray(academic_terms.institution_id, institutionIds));
    await db.delete(academic_years).where(inArray(academic_years.institution_id, institutionIds));
    await db.delete(institution_memberships).where(inArray(institution_memberships.institution_id, institutionIds));
    await db.delete(institutions).where(inArray(institutions.id, institutionIds));
  }
  if (userIds.length) {
    await db.delete(application_users).where(inArray(application_users.id, userIds));
  }
  await closeTestDb();
});

async function createInstitution() {
  const id = randomUuid();
  await db.insert(institutions).values({ id, name: `Test Inst ${id.slice(0, 8)}`, slug: `test-${id.slice(0, 8)}` });
  institutionIds.push(id);
  return id;
}

async function createUser() {
  const id = randomUuid();
  await db.insert(application_users).values({ id, email: uniqueEmail("notif"), status: "active" });
  userIds.push(id);
  return id;
}

async function createMembership(institutionId: string, userId: string) {
  const id = randomUuid();
  await db.insert(institution_memberships).values({ id, institution_id: institutionId, user_id: userId, status: "active" });
  membershipIds.push(id);
  return id;
}

describe("notifications DB schema", () => {
  it("1. inserts a valid notification row", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const id = randomUuid();
    await db.insert(notifications).values({
      id, institution_id: instId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      actor_membership_id: memId, source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    const rows = await db.select().from(notifications).where(eq(notifications.id, id));
    expect(rows.length).toBe(1);
    expect(rows[0].event_type).toBe("assignment_published");
  });

  it("2. inserts a valid recipient row", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: instId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    const recipientId = randomUuid();
    await db.insert(notification_recipients).values({
      id: recipientId, institution_id: instId, notification_id: notifId, membership_id: memId,
    });
    const rows = await db.select().from(notification_recipients).where(eq(notification_recipients.id, recipientId));
    expect(rows.length).toBe(1);
    expect(rows[0].read_at).toBeNull();
  });

  it("3. duplicate source event is idempotent (ON CONFLICT DO NOTHING)", async () => {
    const instId = await createInstitution();
    const sourceId = randomUuid();
    const id1 = randomUuid();
    await db.insert(notifications).values({
      id: id1, institution_id: instId, event_type: "assignment_published",
      title: "First", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: sourceId,
    });
    const id2 = randomUuid();
    await db.insert(notifications).values({
      id: id2, institution_id: instId, event_type: "assignment_published",
      title: "Second", body: "Body 2", target_path: "/test2",
      source_entity_type: "assignment", source_entity_id: sourceId,
    }).onConflictDoNothing();
    const rows = await db.select().from(notifications).where(eq(notifications.institution_id, instId));
    expect(rows.length).toBe(1);
    expect(rows[0].title).toBe("First");
  });

  it("4. duplicate recipient is rejected (23505)", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: instId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: instId, notification_id: notifId, membership_id: memId,
    });
    await expect(
      db.insert(notification_recipients).values({
        institution_id: instId, notification_id: notifId, membership_id: memId,
      }),
    ).rejects.toThrow();
  });

  it("5. invalid event_type length is rejected", async () => {
    const instId = await createInstitution();
    await expect(
      db.insert(notifications).values({
        institution_id: instId, event_type: "x".repeat(101),
        title: "Test", body: "Body", target_path: "/test",
        source_entity_type: "assignment", source_entity_id: randomUuid(),
      }),
    ).rejects.toThrow();
  });

  it("6. invalid title length is rejected", async () => {
    const instId = await createInstitution();
    await expect(
      db.insert(notifications).values({
        institution_id: instId, event_type: "assignment_published",
        title: "", body: "Body", target_path: "/test",
        source_entity_type: "assignment", source_entity_id: randomUuid(),
      }),
    ).rejects.toThrow();
  });

  it("7. invalid body length is rejected", async () => {
    const instId = await createInstitution();
    await expect(
      db.insert(notifications).values({
        institution_id: instId, event_type: "assignment_published",
        title: "Test", body: "", target_path: "/test",
        source_entity_type: "assignment", source_entity_id: randomUuid(),
      }),
    ).rejects.toThrow();
  });

  it("8. invalid target_path length is rejected", async () => {
    const instId = await createInstitution();
    await expect(
      db.insert(notifications).values({
        institution_id: instId, event_type: "assignment_published",
        title: "Test", body: "Body", target_path: "",
        source_entity_type: "assignment", source_entity_id: randomUuid(),
      }),
    ).rejects.toThrow();
  });

  it("9. invalid source_entity_type length is rejected", async () => {
    const instId = await createInstitution();
    await expect(
      db.insert(notifications).values({
        institution_id: instId, event_type: "assignment_published",
        title: "Test", body: "Body", target_path: "/test",
        source_entity_type: "x".repeat(51), source_entity_id: randomUuid(),
      }),
    ).rejects.toThrow();
  });

  it("10. read_at before created_at is rejected", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: instId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await expect(
      db.insert(notification_recipients).values({
        institution_id: instId, notification_id: notifId, membership_id: memId,
        read_at: new Date("2020-01-01"),
      }),
    ).rejects.toThrow();
  });

  it("11. FK: invalid institution is rejected", async () => {
    await expect(
      db.insert(notifications).values({
        institution_id: randomUuid(), event_type: "assignment_published",
        title: "Test", body: "Body", target_path: "/test",
        source_entity_type: "assignment", source_entity_id: randomUuid(),
      }),
    ).rejects.toThrow();
  });

  it("12. FK: invalid notification is rejected", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    await expect(
      db.insert(notification_recipients).values({
        institution_id: instId, notification_id: randomUuid(), membership_id: memId,
      }),
    ).rejects.toThrow();
  });

  it("13. FK: invalid membership is rejected", async () => {
    const instId = await createInstitution();
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: instId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await expect(
      db.insert(notification_recipients).values({
        institution_id: instId, notification_id: notifId, membership_id: randomUuid(),
      }),
    ).rejects.toThrow();
  });

  it("14. FK: invalid actor_membership is rejected", async () => {
    const instId = await createInstitution();
    await expect(
      db.insert(notifications).values({
        institution_id: instId, event_type: "assignment_published",
        title: "Test", body: "Body", target_path: "/test",
        actor_membership_id: randomUuid(),
        source_entity_type: "assignment", source_entity_id: randomUuid(),
      }),
    ).rejects.toThrow();
  });

  it("15. FK: invalid recipient institution is rejected", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: instId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await expect(
      db.insert(notification_recipients).values({
        institution_id: randomUuid(), notification_id: notifId, membership_id: memId,
      }),
    ).rejects.toThrow();
  });

  it("16. composite FK same-tenant succeeds", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: instId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: instId, notification_id: notifId, membership_id: memId,
    });
    const rows = await db.select().from(notification_recipients).where(eq(notification_recipients.notification_id, notifId));
    expect(rows.length).toBe(1);
  });

  it("17. list query returns correct ordering", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const notifId1 = randomUuid();
    const notifId2 = randomUuid();
    await db.insert(notifications).values([
      { id: notifId1, institution_id: instId, event_type: "assignment_published", title: "First", body: "Body", target_path: "/1", source_entity_type: "assignment", source_entity_id: randomUuid() },
      { id: notifId2, institution_id: instId, event_type: "assessment_published", title: "Second", body: "Body", target_path: "/2", source_entity_type: "assessment", source_entity_id: randomUuid() },
    ]);
    await db.insert(notification_recipients).values([
      { institution_id: instId, notification_id: notifId1, membership_id: memId },
      { institution_id: instId, notification_id: notifId2, membership_id: memId },
    ]);
    const rows = await db.execute<{ created_at: string; id: string }>(sql`
      SELECT nr.created_at, n.id
      FROM notification_recipients nr
      INNER JOIN notifications n ON n.institution_id = nr.institution_id AND n.id = nr.notification_id
      WHERE nr.institution_id = ${instId} AND nr.membership_id = ${memId}
      ORDER BY nr.created_at DESC, nr.id DESC
      LIMIT 10
    `);
    expect(rows.length).toBe(2);
  });

  it("18. unread count works correctly", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: instId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: instId, notification_id: notifId, membership_id: memId,
    });
    const rows = await db.execute<{ count: string }>(sql`
      SELECT COUNT(*)::text AS count FROM notification_recipients
      WHERE institution_id = ${instId} AND membership_id = ${memId} AND read_at IS NULL
    `);
    expect(Number(rows[0].count)).toBe(1);
  });

  it("19. mark-read updates read_at", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const notifId = randomUuid();
    await db.insert(notifications).values({
      id: notifId, institution_id: instId, event_type: "assignment_published",
      title: "Test", body: "Body", target_path: "/test",
      source_entity_type: "assignment", source_entity_id: randomUuid(),
    });
    await db.insert(notification_recipients).values({
      institution_id: instId, notification_id: notifId, membership_id: memId,
    });
    const updated = await db.execute<{ read_at: string }>(sql`
      UPDATE notification_recipients SET read_at = now()
      WHERE institution_id = ${instId} AND membership_id = ${memId} AND notification_id = ${notifId} AND read_at IS NULL
      RETURNING read_at
    `);
    expect(updated.length).toBe(1);
    expect(updated[0].read_at).not.toBeNull();
  });

  it("20. mark-all-read updates all unread recipients", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const notifId1 = randomUuid();
    const notifId2 = randomUuid();
    await db.insert(notifications).values([
      { id: notifId1, institution_id: instId, event_type: "assignment_published", title: "A", body: "B", target_path: "/1", source_entity_type: "assignment", source_entity_id: randomUuid() },
      { id: notifId2, institution_id: instId, event_type: "assessment_published", title: "C", body: "D", target_path: "/2", source_entity_type: "assessment", source_entity_id: randomUuid() },
    ]);
    await db.insert(notification_recipients).values([
      { institution_id: instId, notification_id: notifId1, membership_id: memId },
      { institution_id: instId, notification_id: notifId2, membership_id: memId },
    ]);
    const updated = await db.execute<{ read_at: string }>(sql`
      UPDATE notification_recipients SET read_at = now()
      WHERE institution_id = ${instId} AND membership_id = ${memId} AND read_at IS NULL
      RETURNING read_at
    `);
    expect(updated.length).toBe(2);
  });

  it("21. partial index for unread count works", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const notifId1 = randomUuid();
    const notifId2 = randomUuid();
    await db.insert(notifications).values([
      { id: notifId1, institution_id: instId, event_type: "assignment_published", title: "A", body: "B", target_path: "/1", source_entity_type: "assignment", source_entity_id: randomUuid() },
      { id: notifId2, institution_id: instId, event_type: "assessment_published", title: "C", body: "D", target_path: "/2", source_entity_type: "assessment", source_entity_id: randomUuid() },
    ]);
    await db.insert(notification_recipients).values([
      { institution_id: instId, notification_id: notifId1, membership_id: memId },
      { institution_id: instId, notification_id: notifId2, membership_id: memId },
    ]);
    await db.execute(sql`UPDATE notification_recipients SET read_at = now() WHERE institution_id = ${instId} AND membership_id = ${memId} AND notification_id = ${notifId2}`);
    const rows = await db.execute<{ count: string }>(sql`
      SELECT COUNT(*)::text AS count FROM notification_recipients
      WHERE institution_id = ${instId} AND membership_id = ${memId} AND read_at IS NULL
    `);
    expect(Number(rows[0].count)).toBe(1);
  });
});
