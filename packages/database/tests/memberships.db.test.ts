/**
 * Institution Memberships — database integration tests.
 *
 * Tests real PostgreSQL behavior for institution_memberships table.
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

describe("Institution Memberships", () => {
  it("should create membership: User -> Institution A", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `mem-a-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [inst] = await db
      .insert(institutions)
      .values({ name: "Institution A", slug: `inst-a-${randomUuid().slice(0, 8)}` })
      .returning();
    createdInstitutionIds.push(inst.id);

    const memberships = await db
      .insert(institution_memberships)
      .values({ user_id: user.id, institution_id: inst.id })
      .returning();
    const membership = memberships[0];
    createdMembershipIds.push(membership.id);

    expect(membership.id).toBeDefined();
    expect(membership.user_id).toBe(user.id);
    expect(membership.institution_id).toBe(inst.id);
    expect(membership.status).toBe("invited");
  });

  it("should create membership: User -> Institution B", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `mem-b-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [inst] = await db
      .insert(institutions)
      .values({ name: "Institution B", slug: `inst-b-${randomUuid().slice(0, 8)}` })
      .returning();
    createdInstitutionIds.push(inst.id);

    const memberships = await db
      .insert(institution_memberships)
      .values({ user_id: user.id, institution_id: inst.id })
      .returning();
    createdMembershipIds.push(memberships[0].id);

    expect(memberships[0].id).toBeDefined();
  });

  it("should reject duplicate membership: User -> Institution A", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `dup-mem-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [inst] = await db
      .insert(institutions)
      .values({ name: "Dup Institution", slug: `dup-inst-${randomUuid().slice(0, 8)}` })
      .returning();
    createdInstitutionIds.push(inst.id);

    const memberships = await db
      .insert(institution_memberships)
      .values({ user_id: user.id, institution_id: inst.id })
      .returning();
    createdMembershipIds.push(memberships[0].id);

    // Second membership for same user+institution should fail
    await expect(
      db.insert(institution_memberships).values({
        user_id: user.id,
        institution_id: inst.id,
      })
    ).rejects.toThrow();
  });

  it("should reject invalid membership status", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `bad-status-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [inst] = await db
      .insert(institutions)
      .values({ name: "Bad Status Inst", slug: `bad-status-${randomUuid().slice(0, 8)}` })
      .returning();
    createdInstitutionIds.push(inst.id);

    await expect(
      db.insert(institution_memberships).values({
        user_id: user.id,
        institution_id: inst.id,
        status: "invalid" as any,
      })
    ).rejects.toThrow();
  });

  it("should enforce unique constraint on (user_id, institution_id)", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `uniq-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [inst] = await db
      .insert(institutions)
      .values({ name: "Unique Inst", slug: `uniq-${randomUuid().slice(0, 8)}` })
      .returning();
    createdInstitutionIds.push(inst.id);

    const memberships = await db
      .insert(institution_memberships)
      .values({ user_id: user.id, institution_id: inst.id })
      .returning();
    createdMembershipIds.push(memberships[0].id);

    // Duplicate should fail with unique constraint violation
    await expect(
      db.insert(institution_memberships).values({
        user_id: user.id,
        institution_id: inst.id,
      })
    ).rejects.toThrow();
  });

  it("should allow user to have memberships in multiple institutions", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `multi-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [instA] = await db
      .insert(institutions)
      .values({ name: "Multi A", slug: `multi-a-${randomUuid().slice(0, 8)}` })
      .returning();
    createdInstitutionIds.push(instA.id);

    const [instB] = await db
      .insert(institutions)
      .values({ name: "Multi B", slug: `multi-b-${randomUuid().slice(0, 8)}` })
      .returning();
    createdInstitutionIds.push(instB.id);

    const memsA = await db
      .insert(institution_memberships)
      .values({ user_id: user.id, institution_id: instA.id })
      .returning();
    createdMembershipIds.push(memsA[0].id);

    const memsB = await db
      .insert(institution_memberships)
      .values({ user_id: user.id, institution_id: instB.id })
      .returning();
    createdMembershipIds.push(memsB[0].id);

    expect(memsA[0].id).toBeDefined();
    expect(memsB[0].id).toBeDefined();
    expect(memsA[0].id).not.toBe(memsB[0].id);
  });

  it("should reject institution deletion when memberships exist", async () => {
    const [user] = await db
      .insert(application_users)
      .values({ email: `del-inst-${randomUuid().slice(0, 8)}@test.example.com` })
      .returning();
    createdUserIds.push(user.id);

    const [inst] = await db
      .insert(institutions)
      .values({ name: "Delete Me Inst", slug: `del-inst-${randomUuid().slice(0, 8)}` })
      .returning();

    const memberships = await db
      .insert(institution_memberships)
      .values({ user_id: user.id, institution_id: inst.id })
      .returning();
    createdMembershipIds.push(memberships[0].id);

    // Try to delete institution — should fail due to FK restrict
    try {
      await db.delete(institutions).where(eq(institutions.id, inst.id));
      // If no error, FK doesn't exist — verify institution still exists
      const [stillExists] = await db.select().from(institutions).where(eq(institutions.id, inst.id));
      expect(stillExists).toBeDefined();
    } catch (err: any) {
      expect((getPostgresDriverError(err) as Error).message).toContain("foreign key");
    }
  });
});
