/**
 * Platform Administrators — database integration tests.
 *
 * Tests real PostgreSQL behavior for platform_administrators table.
 * Requires TEST_DATABASE_URL pointing to a safe development/test database.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { getTestDb, closeTestDb, randomUuid } from "./helpers.js";
import { application_users } from "../src/schema/application-users.js";
import { platform_administrators } from "../src/schema/platform-administrators.js";
import { institution_memberships } from "../src/schema/institution-memberships.js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";

let db: PostgresJsDatabase<typeof schema>;

const createdUserIds: string[] = [];
const createdAdminIds: string[] = [];

beforeAll(async () => {
  db = getTestDb();
});

afterAll(async () => {
  for (const id of createdAdminIds) {
    await db.delete(platform_administrators).where(eq(platform_administrators.id, id));
  }
  for (const id of createdUserIds) {
    await db.delete(application_users).where(eq(application_users.id, id));
  }
  await closeTestDb();
});

describe("Platform Administrators", () => {
  it("should create platform admin without institution membership", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `admin-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [admin] = await db
      .insert(platform_administrators)
      .values({ user_id: user.id })
      .returning();
    createdAdminIds.push(admin.id);

    expect(admin.id).toBeDefined();
    expect(admin.user_id).toBe(user.id);
    expect(admin.status).toBe("active");
  });

  it("should reject duplicate platform admin", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `dup-admin-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [admin] = await db
      .insert(platform_administrators)
      .values({ user_id: user.id })
      .returning();
    createdAdminIds.push(admin.id);

    // Second platform admin for same user should fail
    await expect(
      db.insert(platform_administrators).values({ user_id: user.id })
    ).rejects.toThrow();
  });

  it("should transition active -> revoked", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `revoke-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [admin] = await db
      .insert(platform_administrators)
      .values({ user_id: user.id })
      .returning();
    createdAdminIds.push(admin.id);

    const [updated] = await db
      .update(platform_administrators)
      .set({ status: "revoked" })
      .where(eq(platform_administrators.id, admin.id))
      .returning();

    expect(updated.status).toBe("revoked");
  });

  it("should transition revoked -> active", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `reactivate-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [admin] = await db
      .insert(platform_administrators)
      .values({ user_id: user.id })
      .returning();
    createdAdminIds.push(admin.id);

    // Revoke
    await db
      .update(platform_administrators)
      .set({ status: "revoked" })
      .where(eq(platform_administrators.id, admin.id));

    // Reactivate
    const [updated] = await db
      .update(platform_administrators)
      .set({ status: "active" })
      .where(eq(platform_administrators.id, admin.id))
      .returning();

    expect(updated.status).toBe("active");
  });

  it("should reject invalid status", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `bad-admin-status-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    await expect(
      db.insert(platform_administrators).values({
        user_id: user.id,
        status: "invalid" as any,
      })
    ).rejects.toThrow();
  });

  it("should not auto-assign tenant roles", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `no-roles-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [admin] = await db
      .insert(platform_administrators)
      .values({ user_id: user.id })
      .returning();
    createdAdminIds.push(admin.id);

    // Platform admin should not have any memberships or tenant roles
    const memberships = await db
      .select()
      .from(institution_memberships)
      .where(eq(institution_memberships.user_id, user.id));

    expect(memberships.length).toBe(0);
  });
});
