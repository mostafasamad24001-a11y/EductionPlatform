/**
 * Announcements DB schema — integration tests.
 *
 * Verifies the announcements table DDL, constraints, indexes, and FK behavior
 * against the live test database.  Tests mirror the actual 0019 migration DDL.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";
import {
  institutions,
  application_users,
  institution_memberships,
  announcements,
} from "../src/schema/index.js";
import { closeTestDb, getTestDb, randomUuid } from "./helpers.js";

let db: PostgresJsDatabase<typeof schema>;
const instIds: string[] = [];
const userIds: string[] = [];
const membershipIds: string[] = [];
const announcementIds: string[] = [];

beforeAll(() => {
  db = getTestDb();
});

afterAll(async () => {
  if (announcementIds.length) {
    await db.delete(announcements).where(inArray(announcements.id, announcementIds));
  }
  if (membershipIds.length) {
    await db.delete(institution_memberships).where(inArray(institution_memberships.id, membershipIds));
  }
  if (userIds.length) {
    await db.delete(application_users).where(inArray(application_users.id, userIds));
  }
  if (instIds.length) {
    await db.delete(institutions).where(inArray(institutions.id, instIds));
  }
  await closeTestDb();
});

async function createInstitution(): Promise<string> {
  const id = randomUuid();
  await db.insert(institutions).values({
    id,
    name: `Ann Test Inst ${id.slice(0, 8)}`,
    slug: `ann-test-${id.slice(0, 8)}`,
  });
  instIds.push(id);
  return id;
}

async function createUser(): Promise<string> {
  const id = randomUuid();
  await db.insert(application_users).values({
    id,
    email: `ann-test-${id.slice(0, 8)}@test.example.com`,
    status: "active",
  });
  userIds.push(id);
  return id;
}

async function createMembership(instId: string, userId: string): Promise<string> {
  const id = randomUuid();
  await db.insert(institution_memberships).values({
    id,
    institution_id: instId,
    user_id: userId,
    status: "active",
  });
  membershipIds.push(id);
  return id;
}

async function insertAnnouncement(
  overrides: Partial<{
    id: string;
    institution_id: string;
    author_id: string;
    title: string;
    body: string;
    status: string;
    visibility: string;
    pinned: boolean;
    published_at: Date;
  }> = {},
) {
  const instId = overrides.institution_id ?? (await createInstitution());
  const userId = overrides.author_id
    ? overrides.author_id
    : await createUser().then((uid) => createMembership(instId, uid));
  const id = overrides.id ?? randomUuid();
  const row = {
    id,
    institution_id: instId,
    author_id: userId,
    title: overrides.title ?? "Test Announcement",
    body: overrides.body ?? "Test body content",
    status: overrides.status ?? "draft",
    visibility: overrides.visibility ?? "all",
    pinned: overrides.pinned ?? false,
    published_at: overrides.published_at ?? null,
  };
  await db.insert(announcements).values(row);
  announcementIds.push(id);
  return row;
}

/* ------------------------------------------------------------------ */
/* 17 Announcement Table / Domain DB Tests                             */
/* ------------------------------------------------------------------ */

describe("announcements DB schema", () => {
  it("1. inserts a valid draft row with defaults", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const id = randomUuid();
    await db.insert(announcements).values({
      id,
      institution_id: instId,
      author_id: memId,
      title: "Draft Announcement",
      body: "Body text",
    });
    announcementIds.push(id);
    const rows = await db.select().from(announcements).where(eq(announcements.id, id));
    expect(rows.length).toBe(1);
    expect(rows[0].status).toBe("draft");
    expect(rows[0].visibility).toBe("all");
    expect(rows[0].pinned).toBe(false);
    expect(rows[0].created_at).toBeDefined();
    expect(rows[0].updated_at).toBeDefined();
  });

  it("2. title length up to 255 chars accepted", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const id = randomUuid();
    const title = "A".repeat(255);
    await db.insert(announcements).values({
      id,
      institution_id: instId,
      author_id: memId,
      title,
      body: "Body",
    });
    announcementIds.push(id);
    const rows = await db.select().from(announcements).where(eq(announcements.id, id));
    expect(rows[0].title).toBe(title);
  });

  it("3. title exceeding 255 chars is rejected", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    await expect(
      db.insert(announcements).values({
        institution_id: instId,
        author_id: memId,
        title: "A".repeat(256),
        body: "Body",
      }),
    ).rejects.toThrow();
  });

  it("4. body accepts long text", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const id = randomUuid();
    const body = "X".repeat(5000);
    await db.insert(announcements).values({
      id,
      institution_id: instId,
      author_id: memId,
      title: "Long Body Test",
      body,
    });
    announcementIds.push(id);
    const rows = await db.select().from(announcements).where(eq(announcements.id, id));
    expect(rows[0].body).toBe(body);
  });

  it("5. body empty string is accepted (TEXT column)", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const id = randomUuid();
    await db.insert(announcements).values({
      id,
      institution_id: instId,
      author_id: memId,
      title: "Empty Body",
      body: "",
    });
    announcementIds.push(id);
    const rows = await db.select().from(announcements).where(eq(announcements.id, id));
    expect(rows[0].body).toBe("");
  });

  it("6. status defaults to draft", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const id = randomUuid();
    await db.insert(announcements).values({
      id,
      institution_id: instId,
      author_id: memId,
      title: "Default Status",
      body: "Body",
    });
    announcementIds.push(id);
    const rows = await db.select().from(announcements).where(eq(announcements.id, id));
    expect(rows[0].status).toBe("draft");
  });

  it("7. invalid status is rejected (CHECK constraint)", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    await expect(
      db.insert(announcements).values({
        institution_id: instId,
        author_id: memId,
        title: "Bad Status",
        body: "Body",
        status: "invalid_status",
      }),
    ).rejects.toThrow();
  });

  it("8. published row with published_at is accepted", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const id = randomUuid();
    const now = new Date();
    await db.insert(announcements).values({
      id,
      institution_id: instId,
      author_id: memId,
      title: "Published",
      body: "Body",
      status: "published",
      published_at: now,
    });
    announcementIds.push(id);
    const rows = await db.select().from(announcements).where(eq(announcements.id, id));
    expect(rows[0].status).toBe("published");
    expect(rows[0].published_at).not.toBeNull();
  });

  it("9. non-published row may have null published_at", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const id = randomUuid();
    await db.insert(announcements).values({
      id,
      institution_id: instId,
      author_id: memId,
      title: "Draft No Publish",
      body: "Body",
      status: "draft",
      published_at: null,
    });
    announcementIds.push(id);
    const rows = await db.select().from(announcements).where(eq(announcements.id, id));
    expect(rows[0].published_at).toBeNull();
  });

  it("10. published_at before created_at is accepted (no DB CHECK)", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const id = randomUuid();
    const past = new Date("2020-01-01T00:00:00Z");
    await db.insert(announcements).values({
      id,
      institution_id: instId,
      author_id: memId,
      title: "Old Publish Date",
      body: "Body",
      status: "published",
      published_at: past,
    });
    announcementIds.push(id);
    const rows = await db.select().from(announcements).where(eq(announcements.id, id));
    expect(rows[0].published_at).toEqual(past);
  });

  it("11. institution FK restrict on delete", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const annId = randomUuid();
    await db.insert(announcements).values({
      id: annId,
      institution_id: instId,
      author_id: memId,
      title: "FK Test",
      body: "Body",
    });
    announcementIds.push(annId);
    // Attempting to delete the institution should fail (FK restrict)
    await expect(
      db.delete(institutions).where(eq(institutions.id, instId)),
    ).rejects.toThrow();
  });

  it("12. author FK restrict on delete (single-column FK)", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const annId = randomUuid();
    await db.insert(announcements).values({
      id: annId,
      institution_id: instId,
      author_id: memId,
      title: "Author FK Test",
      body: "Body",
    });
    announcementIds.push(annId);
    // Deleting the membership that is the author should fail (FK restrict)
    await expect(
      db.delete(institution_memberships).where(eq(institution_memberships.id, memId)),
    ).rejects.toThrow();
  });

  it("13. visibility CHECK constraint accepts valid values", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    for (const vis of ["all", "students", "teachers", "parents"]) {
      const id = randomUuid();
      await db.insert(announcements).values({
        id,
        institution_id: instId,
        author_id: memId,
        title: `Vis ${vis}`,
        body: "Body",
        visibility: vis,
      });
      announcementIds.push(id);
    }
    const rows = await db
      .select()
      .from(announcements)
      .where(eq(announcements.institution_id, instId));
    expect(rows.length).toBe(4);
  });

  it("14. invalid visibility is rejected (CHECK constraint)", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    await expect(
      db.insert(announcements).values({
        institution_id: instId,
        author_id: memId,
        title: "Bad Vis",
        body: "Body",
        visibility: "invalid",
      }),
    ).rejects.toThrow();
  });

  it("15. unique (institution_id, id) enforced via PK", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const id = randomUuid();
    await db.insert(announcements).values({
      id,
      institution_id: instId,
      author_id: memId,
      title: "Unique Test",
      body: "Body",
    });
    announcementIds.push(id);
    // Same id in same institution — should violate PK
    await expect(
      db.insert(announcements).values({
        id,
        institution_id: instId,
        author_id: memId,
        title: "Duplicate PK",
        body: "Body",
      }),
    ).rejects.toThrow();
  });

  it("16. reader index ordering returns published announcements", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const id1 = randomUuid();
    const id2 = randomUuid();
    const earlier = new Date("2026-01-01T00:00:00Z");
    const later = new Date("2026-06-01T00:00:00Z");
    await db.insert(announcements).values([
      {
        id: id1,
        institution_id: instId,
        author_id: memId,
        title: "Older",
        body: "Body 1",
        status: "published",
        published_at: earlier,
      },
      {
        id: id2,
        institution_id: instId,
        author_id: memId,
        title: "Newer",
        body: "Body 2",
        status: "published",
        published_at: later,
      },
    ]);
    announcementIds.push(id1, id2);
    const rows = await db.execute<{ id: string; published_at: Date }>(sql`
      SELECT id, published_at
      FROM announcements
      WHERE institution_id = ${instId} AND status = 'published'
      ORDER BY published_at DESC, id DESC
      LIMIT 10
    `);
    expect(rows.length).toBe(2);
    expect(rows[0].id).toBe(id2);
    expect(rows[1].id).toBe(id1);
  });

  it("17. manage index ordering returns newest draft first", async () => {
    const instId = await createInstitution();
    const memId = await createMembership(instId, await createUser());
    const id1 = randomUuid();
    const id2 = randomUuid();
    const earlier = new Date("2026-01-01T00:00:00Z");
    const later = new Date("2026-06-01T00:00:00Z");
    await db.insert(announcements).values([
      {
        id: id1,
        institution_id: instId,
        author_id: memId,
        title: "Older Draft",
        body: "Body 1",
        status: "draft",
        created_at: earlier,
      },
      {
        id: id2,
        institution_id: instId,
        author_id: memId,
        title: "Newer Draft",
        body: "Body 2",
        status: "draft",
        created_at: later,
      },
    ]);
    announcementIds.push(id1, id2);
    const rows = await db.execute<{ id: string; created_at: Date }>(sql`
      SELECT id, created_at
      FROM announcements
      WHERE institution_id = ${instId} AND status = 'draft'
      ORDER BY created_at DESC, id DESC
      LIMIT 10
    `);
    expect(rows.length).toBe(2);
    expect(rows[0].id).toBe(id2);
    expect(rows[1].id).toBe(id1);
  });
});
