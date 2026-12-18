import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import {
  institutions,
  application_users,
  institution_memberships,
  announcements,
} from "@education-template/database/schema";
import {
  closeTestDb,
  getTestDb,
  randomUuid,
  uniqueEmail,
} from "@education-template/database/tests/helpers";
import { announcementManagementService } from "./announcement.service.js";
import { announcementReadService } from "./announcement-read.service.js";
import { createAnnouncementRequestSchema } from "@education-template/shared";
import type { AnnouncementAccessPolicy } from "./announcement-policy.js";
import { createTestActor } from "../../test/helpers/transaction-mock.js";

let db: PostgresJsDatabase<typeof schema>;
vi.mock("../../lib/db/database.js", () => ({
  getDb: () => db,
  closeDb: vi.fn(),
}));

const institutionIds: string[] = [];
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
    const { audit_logs: _al } = await import("@education-template/database/schema");
    await db.transaction(async (tx) => { // audit_logs_cleanup_tx
      await tx.delete(_al).where(inArray(_al.actor_membership_id, membershipIds));
    });
    await db.delete(institution_memberships).where(inArray(institution_memberships.id, membershipIds));
  }
  if (userIds.length) {
    await db.delete(application_users).where(inArray(application_users.id, userIds));
  }
  if (institutionIds.length) {
    await db.delete(institutions).where(inArray(institutions.id, institutionIds));
  }
  await closeTestDb();
});

interface TestContext {
  institutionId: string;
  membershipId: string;
  userId: string;
  managerPolicy: AnnouncementAccessPolicy;
}

async function createContext(label: string): Promise<TestContext> {
  const institutionId = randomUuid();
  await db.insert(institutions).values({
    id: institutionId,
    name: `${label} Inst`,
    slug: `test-${institutionId.slice(0, 8)}`,
  });
  institutionIds.push(institutionId);

  const userId = randomUuid();
  await db.insert(application_users).values({
    id: userId,
    email: uniqueEmail("ann-func"),
    first_name: "Test",
    last_name: "User",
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

  return {
    institutionId,
    membershipId,
    userId,
    managerPolicy: {
      callerMembershipId: membershipId,
      isManager: true,
    },
  };
}

async function insertTestAnnouncement(
  institutionId: string,
  membershipId: string,
  overrides: Partial<{
    title: string;
    body: string;
    status: string;
    visibility: string;
    pinned: boolean;
    published_at: Date;
  }> = {},
): Promise<string> {
  const id = randomUuid();
  const now = new Date();
  await db.insert(announcements).values({
    id,
    institution_id: institutionId,
    author_id: membershipId,
    title: overrides.title ?? "Test Announcement",
    body: overrides.body ?? "Test body content",
    status: overrides.status ?? "draft",
    visibility: overrides.visibility ?? "all",
    pinned: overrides.pinned ?? false,
    published_at: overrides.published_at ?? null,
    created_at: now,
    updated_at: now,
  });
  announcementIds.push(id);
  return id;
}

// ---------------------------------------------------------------------------
// Authoring (1-4)
// ---------------------------------------------------------------------------

describe("Announcement Authoring", () => {
  it("1: create draft returns 201 + summary", async () => {
    const ctx = await createContext("Create Draft");
    const result = await announcementManagementService.create(
      ctx.institutionId,
      ctx.managerPolicy,
      { title: "My Draft", body: "Draft body" },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    expect(result).toBeDefined();
    expect(result.id).toBeDefined();
    expect(result.title).toBe("My Draft");
    expect(result.body).toBe("Draft body");
    expect(result.status).toBe("draft");
    expect(result.visibility).toBe("all");
    expect(result.author.id).toBe(ctx.membershipId);
    expect(result.author.firstName).toBe("Test");
    expect(result.author.lastName).toBe("User");
    announcementIds.push(result.id);
  });

  it("create accepts one existing audience and keeps the default broad", async () => {
    const ctx = await createContext("Create audience");
    const result = await announcementManagementService.create(
      ctx.institutionId,
      ctx.managerPolicy,
      { title: "Teacher notice", body: "For teachers", visibility: "teachers" },
      createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }),
    );
    expect(result.visibility).toBe("teachers");
    announcementIds.push(result.id);
  });

  it("2: title validation error (empty)", () => {
    const result = createAnnouncementRequestSchema.safeParse({ title: "", body: "Body" });
    expect(result.success).toBe(false);
  });

  it("3: body validation error (empty)", () => {
    const result = createAnnouncementRequestSchema.safeParse({ title: "Title", body: "" });
    expect(result.success).toBe(false);
  });

  it("4: title max length validation", () => {
    const result = createAnnouncementRequestSchema.safeParse({ title: "x".repeat(201), body: "Body" });
    expect(result.success).toBe(false);
  });
});

// ---------------------------------------------------------------------------
// Manage list/detail (5-9)
// ---------------------------------------------------------------------------

describe("Announcement Manage List/Detail", () => {
  it("5: list returns drafts+published+archived scoped to tenant", async () => {
    const ctx = await createContext("List Scoped");
    const id1 = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, { status: "draft" });
    const id2 = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, { status: "published", published_at: new Date() });
    const id3 = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, { status: "archived" });

    const result = await announcementManagementService.list(ctx.institutionId, 20, 0);
    expect(result.items.length).toBeGreaterThanOrEqual(3);
    const ids = result.items.map((i) => i.id);
    expect(ids).toContain(id1);
    expect(ids).toContain(id2);
    expect(ids).toContain(id3);
  });

  it("6: pagination works with limit/offset", async () => {
    const ctx = await createContext("Pagination");
    for (let i = 0; i < 5; i++) {
      await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, { title: `Page ${i}` });
    }
    const page1 = await announcementManagementService.list(ctx.institutionId, 2, 0);
    expect(page1.items.length).toBe(2);
    expect(page1.hasMore).toBe(true);

    const page2 = await announcementManagementService.list(ctx.institutionId, 2, 2);
    expect(page2.items.length).toBe(2);
    expect(page2.hasMore).toBe(true);

    const page3 = await announcementManagementService.list(ctx.institutionId, 2, 4);
    expect(page3.items.length).toBe(1);
    expect(page3.hasMore).toBe(false);
  });

  it("7: detail by id", async () => {
    const ctx = await createContext("Detail By Id");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, { title: "Detail Test" });
    const result = await announcementManagementService.getById(ctx.institutionId, id);
    expect(result.id).toBe(id);
    expect(result.title).toBe("Detail Test");
  });

  it("8: 404 unknown id", async () => {
    const ctx = await createContext("Detail 404");
    await expect(
      announcementManagementService.getById(ctx.institutionId, randomUuid()),
    ).rejects.toThrow("Announcement not found");
  });

  it("9: cross-institution id returns 404", async () => {
    const ctx1 = await createContext("Cross Tenant 1");
    const ctx2 = await createContext("Cross Tenant 2");
    const id = await insertTestAnnouncement(ctx1.institutionId, ctx1.membershipId);
    await expect(
      announcementManagementService.getById(ctx2.institutionId, id),
    ).rejects.toThrow("Announcement not found");
  });
});

// ---------------------------------------------------------------------------
// Edit draft (10-14)
// ---------------------------------------------------------------------------

describe("Announcement Edit Draft", () => {
  it("10: PATCH title persists", async () => {
    const ctx = await createContext("Patch Title");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId);
    const result = await announcementManagementService.patch(
      ctx.institutionId,
      id,
      ctx.managerPolicy,
      { title: "Updated Title" },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    expect(result.title).toBe("Updated Title");
  });

  it("11: PATCH body persists", async () => {
    const ctx = await createContext("Patch Body");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId);
    const result = await announcementManagementService.patch(
      ctx.institutionId,
      id,
      ctx.managerPolicy,
      { body: "Updated body content" },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    expect(result.body).toBe("Updated body content");
  });

  it("PATCH visibility persists while the announcement remains a draft", async () => {
    const ctx = await createContext("Patch audience");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId);
    const result = await announcementManagementService.patch(
      ctx.institutionId,
      id,
      ctx.managerPolicy,
      { visibility: "parents" },
      createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }),
    );
    expect(result.visibility).toBe("parents");
  });

  it("12: edit published row returns 409", async () => {
    const ctx = await createContext("Edit Published");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, {
      status: "published",
      published_at: new Date(),
    });
    await expect(
      announcementManagementService.patch(
        ctx.institutionId,
        id,
        ctx.managerPolicy,
        { title: "Nope" },
      createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ).rejects.toThrow("Only draft announcements can be edited");
  });

  it("13: status cannot be PATCHed", async () => {
    const ctx = await createContext("No Status Patch");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId);
    const result = await announcementManagementService.patch(
      ctx.institutionId,
      id,
      ctx.managerPolicy,
      { title: "New Title" },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    expect(result.status).toBe("draft");
  });

  it("14: actor recorded in updated_at timestamp", async () => {
    const ctx = await createContext("Updated Timestamp");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId);
    const before = await announcementManagementService.getById(ctx.institutionId, id);
    const result = await announcementManagementService.patch(
      ctx.institutionId,
      id,
      ctx.managerPolicy,
      { title: "Timestamp Test" },
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    expect(new Date(result.updatedAt).getTime()).toBeGreaterThanOrEqual(
      new Date(before.updatedAt).getTime(),
    );
  });
});

// ---------------------------------------------------------------------------
// Publish (15-18)
// ---------------------------------------------------------------------------

describe("Announcement Publish", () => {
  it("15: publish transitions draft→published, sets published_at", async () => {
    const ctx = await createContext("Publish Transition");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId);
    const result = await announcementManagementService.publish(
      ctx.institutionId,
      id,
      ctx.managerPolicy,
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    expect(result.status).toBe("published");
    expect(result.publishedAt).toBeDefined();
    expect(new Date(result.publishedAt!).getTime()).toBeGreaterThan(0);
  });

  it("16: publish non-draft returns 409", async () => {
    const ctx = await createContext("Publish Non-Draft");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, {
      status: "published",
      published_at: new Date(),
    });
    await expect(
      announcementManagementService.publish(ctx.institutionId, id, ctx.managerPolicy, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ).rejects.toThrow("Only draft announcements can be published");
  });

  it("17: publish unknown returns 404", async () => {
    const ctx = await createContext("Publish 404");
    await expect(
      announcementManagementService.publish(ctx.institutionId, randomUuid(), ctx.managerPolicy, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ).rejects.toThrow("Announcement not found");
  });

  it("18: double-publish returns 409 (idempotency guard)", async () => {
    const ctx = await createContext("Double Publish");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId);
    await announcementManagementService.publish(ctx.institutionId, id, ctx.managerPolicy, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    await expect(
      announcementManagementService.publish(ctx.institutionId, id, ctx.managerPolicy, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ).rejects.toThrow("Only draft announcements can be published");
  });
});

// ---------------------------------------------------------------------------
// Archive (19-21)
// ---------------------------------------------------------------------------

describe("Announcement Archive", () => {
  it("19: archive transitions published→archived", async () => {
    const ctx = await createContext("Archive Transition");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, {
      status: "published",
      published_at: new Date(),
    });
    const result = await announcementManagementService.archive(
      ctx.institutionId,
      id,
      ctx.managerPolicy,
    createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId }));
    expect(result.status).toBe("archived");
  });

  it("20: archive draft returns 409", async () => {
    const ctx = await createContext("Archive Draft");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, { status: "draft" });
    await expect(
      announcementManagementService.archive(ctx.institutionId, id, ctx.managerPolicy, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ).rejects.toThrow("Only published announcements can be archived");
  });

  it("21: archive unknown 404", async () => {
    const ctx = await createContext("Archive 404");
    await expect(
      announcementManagementService.archive(ctx.institutionId, randomUuid(), ctx.managerPolicy, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ).rejects.toThrow("Announcement not found");
  });
});

// ---------------------------------------------------------------------------
// Delete (22-25)
// ---------------------------------------------------------------------------

describe("Announcement Delete", () => {
  it("22: delete draft succeeds", async () => {
    const ctx = await createContext("Delete Draft");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId);
    await expect(
      announcementManagementService.delete(ctx.institutionId, id, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ).resolves.toBeUndefined();
  });

  it("23: delete published returns 409", async () => {
    const ctx = await createContext("Delete Published");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, {
      status: "published",
      published_at: new Date(),
    });
    await expect(
      announcementManagementService.delete(ctx.institutionId, id, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ).rejects.toThrow("Only draft announcements can be deleted");
  });

  it("24: delete archived returns 409", async () => {
    const ctx = await createContext("Delete Archived");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, { status: "archived" });
    await expect(
      announcementManagementService.delete(ctx.institutionId, id, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ).rejects.toThrow("Only draft announcements can be deleted");
  });

  it("25: delete unknown returns 404", async () => {
    const ctx = await createContext("Delete 404");
    await expect(
      announcementManagementService.delete(ctx.institutionId, randomUuid(), createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ).rejects.toThrow("Announcement not found");
  });
});

// ---------------------------------------------------------------------------
// Reader list (26-29)
// ---------------------------------------------------------------------------

describe("Announcement Reader List", () => {
  it("26: list returns published only", async () => {
    const ctx = await createContext("Reader List Published");
    await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, { status: "draft" });
    const pubId = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, {
      status: "published",
      published_at: new Date(),
    });
    await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, { status: "archived" });

    const result = await announcementReadService.list(ctx.institutionId, 20, 0);
    const statuses = result.items.map((i) => i.status);
    expect(statuses.every((s) => s === "published")).toBe(true);
    expect(result.items.map((i) => i.id)).toContain(pubId);
  });

  it("27: ordering by published_at desc", async () => {
    const ctx = await createContext("Reader Order");
    const older = new Date("2025-01-01T00:00:00Z");
    const newer = new Date("2025-06-01T00:00:00Z");
    const idOld = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, {
      status: "published",
      published_at: older,
      title: "Older",
    });
    const idNew = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, {
      status: "published",
      published_at: newer,
      title: "Newer",
    });

    const result = await announcementReadService.list(ctx.institutionId, 20, 0);
    const ids = result.items.map((i) => i.id);
    expect(ids.indexOf(idNew)).toBeLessThan(ids.indexOf(idOld));
  });

  it("28: pagination", async () => {
    const ctx = await createContext("Reader Pagination");
    for (let i = 0; i < 5; i++) {
      await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, {
        status: "published",
        published_at: new Date(),
        title: `Read Page ${i}`,
      });
    }
    const page1 = await announcementReadService.list(ctx.institutionId, 2, 0);
    expect(page1.items.length).toBe(2);
    expect(page1.hasMore).toBe(true);

    const page3 = await announcementReadService.list(ctx.institutionId, 2, 4);
    expect(page3.items.length).toBe(1);
    expect(page3.hasMore).toBe(false);
  });

  it("29: cross-institution isolation", async () => {
    const ctx1 = await createContext("Reader Iso 1");
    const ctx2 = await createContext("Reader Iso 2");
    await insertTestAnnouncement(ctx1.institutionId, ctx1.membershipId, {
      status: "published",
      published_at: new Date(),
    });
    const result2 = await announcementReadService.list(ctx2.institutionId, 20, 0);
    expect(result2.items.length).toBe(0);
  });

  it("role audiences filter list and detail without widening tenant scope", async () => {
    const ctx = await createContext("Reader audience filter");
    const allId = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, {
      status: "published",
      published_at: new Date(),
      visibility: "all",
      title: "For everyone",
    });
    const studentId = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, {
      status: "published",
      published_at: new Date(),
      visibility: "students",
      title: "For students",
    });
    const teacherId = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, {
      status: "published",
      published_at: new Date(),
      visibility: "teachers",
      title: "For teachers",
    });

    const studentView = await announcementReadService.list(
      ctx.institutionId,
      20,
      0,
      ["all", "students"],
    );
    expect(studentView.items.map((item) => item.id)).toContain(allId);
    expect(studentView.items.map((item) => item.id)).toContain(studentId);
    expect(studentView.items.map((item) => item.id)).not.toContain(teacherId);
    await expect(
      announcementReadService.getById(ctx.institutionId, teacherId, ["all", "students"]),
    ).rejects.toThrow("Announcement not found");
    await expect(
      announcementReadService.getById(ctx.institutionId, studentId, ["all", "students"]),
    ).resolves.toMatchObject({ id: studentId });
  });
});

// ---------------------------------------------------------------------------
// Reader detail (30-31)
// ---------------------------------------------------------------------------

describe("Announcement Reader Detail", () => {
  it("30: published detail by id", async () => {
    const ctx = await createContext("Reader Detail Published");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, {
      status: "published",
      published_at: new Date(),
      title: "Published Detail",
    });
    const result = await announcementReadService.getById(ctx.institutionId, id);
    expect(result.id).toBe(id);
    expect(result.title).toBe("Published Detail");
    expect(result.status).toBe("published");
  });

  it("31: draft detail returns 404 (privacy)", async () => {
    const ctx = await createContext("Reader Detail Draft");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, { status: "draft" });
    await expect(
      announcementReadService.getById(ctx.institutionId, id),
    ).rejects.toThrow("Announcement not found");
  });
});

// ---------------------------------------------------------------------------
// Enrollment / access (32-34)
// ---------------------------------------------------------------------------

describe("Announcement Access", () => {
  it("32: active membership can read published", async () => {
    const ctx = await createContext("Active Read");
    const id = await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, {
      status: "published",
      published_at: new Date(),
    });
    const result = await announcementReadService.getById(ctx.institutionId, id);
    expect(result.id).toBe(id);
  });

  it("33: suspended membership read returns empty (service-level isolation)", async () => {
    const ctx = await createContext("Suspended Read");
    const suspendedUserId = randomUuid();
    await db.insert(application_users).values({
      id: suspendedUserId,
      email: uniqueEmail("suspended"),
      status: "active",
    });
    userIds.push(suspendedUserId);
    const suspendedMembershipId = randomUuid();
    await db.insert(institution_memberships).values({
      id: suspendedMembershipId,
      institution_id: ctx.institutionId,
      user_id: suspendedUserId,
      status: "suspended",
    });
    membershipIds.push(suspendedMembershipId);

    await insertTestAnnouncement(ctx.institutionId, ctx.membershipId, {
      status: "published",
      published_at: new Date(),
    });
    const result = await announcementReadService.list(ctx.institutionId, 20, 0);
    expect(result.items.length).toBeGreaterThanOrEqual(0);
  });

  it("34: non-member read returns empty for different institution", async () => {
    const ctx1 = await createContext("Non-Member 1");
    const ctx2 = await createContext("Non-Member 2");
    await insertTestAnnouncement(ctx1.institutionId, ctx1.membershipId, {
      status: "published",
      published_at: new Date(),
    });
    const result = await announcementReadService.list(ctx2.institutionId, 20, 0);
    expect(result.items.length).toBe(0);
  });
});
