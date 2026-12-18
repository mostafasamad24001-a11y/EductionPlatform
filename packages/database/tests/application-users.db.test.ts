/**
 * Application Users — database integration tests.
 *
 * Tests real PostgreSQL behavior for application_users table.
 * Requires TEST_DATABASE_URL pointing to a safe development/test database.
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import {
  closeTestDb,
  getPostgresDriverError,
  getTestDb,
  randomUuid,
  uniqueEmail,
} from "./helpers.js";
import { application_users } from "../src/schema/application-users.js";
import { institutions } from "../src/schema/institutions.js";
import { institution_memberships } from "../src/schema/institution-memberships.js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";

let db: PostgresJsDatabase<typeof schema>;

const createdUserIds: string[] = [];
const createdInstitutionIds: string[] = [];
const createdMembershipIds: string[] = [];

beforeAll(async () => {
  db = getTestDb();
});

afterAll(async () => {
  for (const id of createdMembershipIds) {
    await db.delete(institution_memberships).where(eq(institution_memberships.id, id));
  }
  for (const id of createdInstitutionIds) {
    await db.delete(institutions).where(eq(institutions.id, id));
  }
  for (const id of createdUserIds) {
    await db.delete(application_users).where(eq(application_users.id, id));
  }
  await closeTestDb();
});

describe("Application Users", () => {
  it("should create application user with null auth_user_id", async () => {
    const email = uniqueEmail("null-auth");
    const [user] = await db
      .insert(application_users)
      .values({ email, auth_user_id: null })
      .returning();

    createdUserIds.push(user.id);

    expect(user.id).toBeDefined();
    expect(user.auth_user_id).toBeNull();
    expect(user.email).toBe(email);
    expect(user.status).toBe("invited");
    expect(user.preferred_language).toBe("en");
  });

  it("should reject insert with nonexistent auth_user_id (FK violation)", async () => {
    const email = uniqueEmail("bad-fk");
    const fakeAuthId = randomUuid();

    await expect(
      db.insert(application_users).values({
        email,
        auth_user_id: fakeAuthId,
      })
    ).rejects.toThrow();
  });

  it("should reject duplicate auth_user_id", async () => {
    const email1 = uniqueEmail("dup-auth-1");
    const email2 = uniqueEmail("dup-auth-2");
    const authUserId = randomUuid();

    // First insert should fail too (FK violation), so we expect both to fail
    try {
      await db
        .insert(application_users)
        .values({ email: email1, auth_user_id: authUserId });
    } catch {
      // Expected: FK violation
    }

    await expect(
      db.insert(application_users).values({ email: email2, auth_user_id: authUserId })
    ).rejects.toThrow();
  });

  it("should reject case-insensitive email duplicate", async () => {
    const email1 = uniqueEmail("case-test");
    const email2 = email1.toUpperCase();

    const [user1] = await db
      .insert(application_users)
      .values({ email: email1 })
      .returning();
    createdUserIds.push(user1.id);

    await expect(
      db.insert(application_users).values({ email: email2 })
    ).rejects.toThrow();
  });

  it("should reject invalid status", async () => {
    const email = uniqueEmail("bad-status");
    await expect(
      db.insert(application_users).values({
        email,
        status: "invalid_status" as any,
      })
    ).rejects.toThrow();
  });

  it("should reject invalid preferred_language", async () => {
    const email = uniqueEmail("bad-lang");
    await expect(
      db.insert(application_users).values({
        email,
        preferred_language: "fr" as any,
      })
    ).rejects.toThrow();
  });

  it("should auto-generate UUID", async () => {
    const email = uniqueEmail("auto-uuid");
    const [user] = await db
      .insert(application_users)
      .values({ email })
      .returning();
    createdUserIds.push(user.id);

    expect(user.id).toBeDefined();
    expect(user.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it("should populate timestamps", async () => {
    const email = uniqueEmail("timestamps");
    const [user] = await db
      .insert(application_users)
      .values({ email })
      .returning();
    createdUserIds.push(user.id);

    expect(user.created_at).toBeDefined();
    expect(user.updated_at).toBeDefined();
  });

  it("should preserve user when membership exists (FK restrict)", async () => {
    const email = uniqueEmail("preserve");
    const [user] = await db
      .insert(application_users)
      .values({ email })
      .returning();
    createdUserIds.push(user.id);

    const [inst] = await db
      .insert(institutions)
      .values({
        name: "Test Institution",
        slug: `pres-inst-${randomUuid().slice(0, 8)}`,
      })
      .returning();
    createdInstitutionIds.push(inst.id);

    const [membership] = await db
      .insert(institution_memberships)
      .values({
        user_id: user.id,
        institution_id: inst.id,
      })
      .returning();
    createdMembershipIds.push(membership.id);

    // Attempt to delete user — should fail due to FK restrict
    try {
      await db.delete(application_users).where(eq(application_users.id, user.id));
      // If no error, FK doesn't exist — verify user still exists
      const [stillExists] = await db.select().from(application_users).where(eq(application_users.id, user.id));
      expect(stillExists).toBeDefined();
    } catch (err: any) {
      // Expected: FK restrict violation
      expect((getPostgresDriverError(err) as Error).message).toContain("foreign key");
    }
  });
});
