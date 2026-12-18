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

async function createContext(label: string) {
  const institutionId = randomUuid();
  await db.insert(institutions).values({
    id: institutionId,
    name: `${label} Inst`,
    slug: `conc-${institutionId.slice(0, 8)}`,
  });
  institutionIds.push(institutionId);

  const userId = randomUuid();
  await db.insert(application_users).values({
    id: userId,
    email: uniqueEmail("conc"),
    first_name: "Conc",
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

  const policy: AnnouncementAccessPolicy = {
    callerMembershipId: membershipId,
    isManager: true,
  };

  return { institutionId, membershipId, policy };
}

async function insertAnnouncement(
  institutionId: string,
  membershipId: string,
  status: string,
  publishedAt: Date | null = null,
): Promise<string> {
  const id = randomUuid();
  const now = new Date();
  await db.insert(announcements).values({
    id,
    institution_id: institutionId,
    author_id: membershipId,
    title: `Concurrent Test ${id.slice(0, 8)}`,
    body: "Concurrent body",
    status,
    visibility: "all",
    pinned: false,
    published_at: publishedAt,
    created_at: now,
    updated_at: now,
  });
  announcementIds.push(id);
  return id;
}

// ---------------------------------------------------------------------------
// Concurrency tests (1-4)
// ---------------------------------------------------------------------------

describe("Announcement Concurrency", () => {
  it("1: parallel publish of same draft → exactly one succeeds, one 409", async () => {
    const ctx = await createContext("Conc Publish");
    const id = await insertAnnouncement(ctx.institutionId, ctx.membershipId, "draft");

    const results = await Promise.allSettled([
      announcementManagementService.publish(ctx.institutionId, id, ctx.policy, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
      announcementManagementService.publish(ctx.institutionId, id, ctx.policy, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ]);

    const succeeded = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected");

    expect(succeeded.length).toBe(1);
    expect(failed.length).toBe(1);

    const failedReason = (failed[0] as PromiseRejectedResult).reason;
    expect(failedReason.message).toMatch(/Only draft announcements can be published/);
  });

  it("2: parallel archive of same published row → one succeeds, one 409", async () => {
    const ctx = await createContext("Conc Archive");
    const id = await insertAnnouncement(ctx.institutionId, ctx.membershipId, "published", new Date());

    const results = await Promise.allSettled([
      announcementManagementService.archive(ctx.institutionId, id, ctx.policy, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
      announcementManagementService.archive(ctx.institutionId, id, ctx.policy, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ]);

    const succeeded = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected");

    expect(succeeded.length).toBe(1);
    expect(failed.length).toBe(1);

    const failedReason = (failed[0] as PromiseRejectedResult).reason;
    expect(failedReason.message).toMatch(/Only published announcements can be archived/);
  });

  it("3: parallel delete of same draft → one succeeds, one 409 or 404", async () => {
    const ctx = await createContext("Conc Delete");
    const id = await insertAnnouncement(ctx.institutionId, ctx.membershipId, "draft");

    const results = await Promise.allSettled([
      announcementManagementService.delete(ctx.institutionId, id, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
      announcementManagementService.delete(ctx.institutionId, id, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ]);

    const succeeded = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected");

    expect(succeeded.length).toBe(1);
    expect(failed.length).toBe(1);
  });

  it("4: concurrent edit-and-publish serialize safely regardless of lock winner", async () => {
    const ctx = await createContext("Conc Edit Publish");
    const id = await insertAnnouncement(ctx.institutionId, ctx.membershipId, "draft");

    const originalRow = await announcementManagementService.getById(ctx.institutionId, id);
    const originalTitle = originalRow.title;

    const [publishResult, patchResult] = await Promise.allSettled([
      announcementManagementService.publish(ctx.institutionId, id, ctx.policy, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
      announcementManagementService.patch(ctx.institutionId, id, ctx.policy, { title: "Concurrent Edit" }, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ]);

    expect(publishResult.status).toBe("fulfilled");

    const finalRow = await announcementManagementService.getById(ctx.institutionId, id);

    expect(finalRow.status).toBe("published");
    expect(finalRow.publishedAt).toBeTruthy();

    if (patchResult.status === "fulfilled") {
      expect(finalRow.title).toBe("Concurrent Edit");
    } else {
      const patchReason = (patchResult as PromiseRejectedResult).reason;
      expect(patchReason.message).toBe("Only draft announcements can be edited");
      expect(finalRow.title).toBe(originalTitle);
    }

    await expect(
      announcementManagementService.patch(ctx.institutionId, id, ctx.policy, { title: "Post-Publish Patch" }, createTestActor({ institutionId: ctx.institutionId, actorMembershipId: ctx.membershipId })),
    ).rejects.toThrow(/Only draft announcements can be edited/);
  });
});
