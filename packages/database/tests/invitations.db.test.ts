/**
 * Invitations — database constraint integration tests.
 *
 * Tests real PostgreSQL behavior for invitations table.
 * Requires TEST_DATABASE_URL pointing to a safe development/test database.
 *
 * Covers:
 * - token_hash UNIQUE
 * - status CHECK rejects invalid status
 * - membership_id FK enforced
 * - created_by_membership_id FK enforced
 * - one pending invitation per membership (partial unique index)
 * - consumed/revoked historical invitation can coexist
 * - consumed_by_auth_user_id accepts nullable UUID without auth.users FK
 * - RESTRICT behavior where applicable
 */
/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/no-unused-vars */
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
import { invitations } from "../src/schema/invitations.js";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "../src/schema/index.js";

let db: PostgresJsDatabase<typeof schema>;

const createdUserIds: string[] = [];
const createdInstitutionIds: string[] = [];
const createdMembershipIds: string[] = [];
const createdInvitationIds: string[] = [];

beforeAll(async () => {
  db = getTestDb();
});

afterAll(async () => {
  for (const id of createdInvitationIds) {
    try {
      await db.delete(invitations).where(eq(invitations.id, id));
    } catch {
      // best-effort cleanup
    }
  }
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

function uniqueEmail(prefix: string): string {
  return `${prefix}-${randomUuid().slice(0, 8)}@test.example.com`;
}

function uniqueSlug(prefix: string): string {
  return `${prefix}-${randomUuid().slice(0, 8)}`;
}

async function createDisposableUser(): Promise<string> {
  const email = uniqueEmail("inv-constraint");
  const [user] = await db
    .insert(application_users)
    .values({ email })
    .returning();
  createdUserIds.push(user.id);
  return user.id;
}

async function createDisposableInstitution(): Promise<string> {
  const [inst] = await db
    .insert(institutions)
    .values({
      name: `Constraint Test Inst ${randomUuid().slice(0, 8)}`,
      slug: uniqueSlug("constraint"),
    })
    .returning();
  createdInstitutionIds.push(inst.id);
  return inst.id;
}

async function createDisposableMembership(
  userId: string,
  institutionId: string,
): Promise<string> {
  const [membership] = await db
    .insert(institution_memberships)
    .values({ user_id: userId, institution_id: institutionId })
    .returning();
  createdMembershipIds.push(membership.id);
  return membership.id;
}

async function createDisposableInvitation(
  membershipId: string,
  createdByMembershipId: string,
  tokenHash: string,
): Promise<string> {
  const [invitation] = await db
    .insert(invitations)
    .values({
      membership_id: membershipId,
      token_hash: tokenHash,
      status: "pending",
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      created_by_membership_id: createdByMembershipId,
    })
    .returning();
  createdInvitationIds.push(invitation.id);
  return invitation.id;
}

describe("Invitations table constraints", () => {
  it("token_hash must be unique", async () => {
    const userId = await createDisposableUser();
    const instId = await createDisposableInstitution();
    const membershipId = await createDisposableMembership(userId, instId);
    const duplicateHash = `duplicate-hash-${randomUuid()}`;

    await createDisposableInvitation(membershipId, membershipId, duplicateHash);

    // Second invitation with same token_hash should fail
    await expect(
      db.insert(invitations).values({
        membership_id: membershipId,
        token_hash: duplicateHash,
        status: "pending",
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        created_by_membership_id: membershipId,
      }),
    ).rejects.toThrow();
  });

  it("status CHECK rejects invalid status values", async () => {
    const userId = await createDisposableUser();
    const instId = await createDisposableInstitution();
    const membershipId = await createDisposableMembership(userId, instId);
    const tokenHash = `valid-hash-${randomUuid()}`;

    await expect(
      db.insert(invitations).values({
        membership_id: membershipId,
        token_hash: tokenHash,
        status: "invalid_status" as any,
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        created_by_membership_id: membershipId,
      }),
    ).rejects.toThrow();
  });

  it("membership_id FK is enforced", async () => {
    const fakeMembershipId = randomUuid();
    const fakeCreatorId = randomUuid();
    const tokenHash = `fk-hash-${randomUuid()}`;

    await expect(
      db.insert(invitations).values({
        membership_id: fakeMembershipId,
        token_hash: tokenHash,
        status: "pending",
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        created_by_membership_id: fakeCreatorId,
      }),
    ).rejects.toThrow();
  });

  it("created_by_membership_id FK is enforced", async () => {
    const userId = await createDisposableUser();
    const instId = await createDisposableInstitution();
    const membershipId = await createDisposableMembership(userId, instId);
    const fakeCreatorId = randomUuid();
    const tokenHash = `creator-fk-hash-${randomUuid()}`;

    await expect(
      db.insert(invitations).values({
        membership_id: membershipId,
        token_hash: tokenHash,
        status: "pending",
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        created_by_membership_id: fakeCreatorId,
      }),
    ).rejects.toThrow();
  });

  it("only one pending invitation per membership (partial unique index)", async () => {
    const userId = await createDisposableUser();
    const instId = await createDisposableInstitution();
    const membershipId = await createDisposableMembership(userId, instId);

    const hash1 = `pending-hash-1-${randomUuid()}`;
    await createDisposableInvitation(membershipId, membershipId, hash1);

    // Second pending invitation for same membership should fail
    const hash2 = `pending-hash-2-${randomUuid()}`;
    await expect(
      db.insert(invitations).values({
        membership_id: membershipId,
        token_hash: hash2,
        status: "pending",
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        created_by_membership_id: membershipId,
      }),
    ).rejects.toThrow();
  });

  it("consumed/revoked historical invitations can coexist with pending", async () => {
    const userId = await createDisposableUser();
    const instId = await createDisposableInstitution();
    const membershipId = await createDisposableMembership(userId, instId);

    // Create and consume first invitation
    const hash1 = `coexist-hash-1-${randomUuid()}`;
    const inv1Id = await createDisposableInvitation(membershipId, membershipId, hash1);
    await db
      .update(invitations)
      .set({ status: "consumed", consumed_at: new Date() })
      .where(eq(invitations.id, inv1Id));

    // Create and revoke second invitation
    const hash2 = `coexist-hash-2-${randomUuid()}`;
    const inv2Id = await createDisposableInvitation(membershipId, membershipId, hash2);
    await db
      .update(invitations)
      .set({ status: "revoked" })
      .where(eq(invitations.id, inv2Id));

    // Third pending invitation should succeed (only one pending allowed)
    const hash3 = `coexist-hash-3-${randomUuid()}`;
    const _inv3Id = await createDisposableInvitation(membershipId, membershipId, hash3);

    // Verify all three exist
    const all = await db
      .select({ id: invitations.id, status: invitations.status })
      .from(invitations)
      .where(eq(invitations.membership_id, membershipId));

    expect(all.length).toBe(3);
    const statuses = all.map((r) => r.status).sort();
    expect(statuses).toEqual(["consumed", "pending", "revoked"]);
  });

  it("consumed_by_auth_user_id accepts nullable UUID", async () => {
    const userId = await createDisposableUser();
    const instId = await createDisposableInstitution();
    const membershipId = await createDisposableMembership(userId, instId);
    const tokenHash = `nullable-auth-hash-${randomUuid()}`;
    const invId = await createDisposableInvitation(membershipId, membershipId, tokenHash);

    // Update with a UUID value — should succeed
    const authUserId = randomUuid();
    await db
      .update(invitations)
      .set({
        status: "consumed",
        consumed_at: new Date(),
        consumed_by_auth_user_id: authUserId,
      })
      .where(eq(invitations.id, invId));

    const [row] = await db
      .select({ consumedByAuthUserId: invitations.consumed_by_auth_user_id })
      .from(invitations)
      .where(eq(invitations.id, invId));
    expect(row.consumedByAuthUserId).toBe(authUserId);
  });

  it("consumed_by_auth_user_id can be NULL", async () => {
    const userId = await createDisposableUser();
    const instId = await createDisposableInstitution();
    const membershipId = await createDisposableMembership(userId, instId);
    const tokenHash = `nullable-null-hash-${randomUuid()}`;
    const invId = await createDisposableInvitation(membershipId, membershipId, tokenHash);

    // Update with null — should succeed
    await db
      .update(invitations)
      .set({
        status: "consumed",
        consumed_at: new Date(),
        consumed_by_auth_user_id: null,
      })
      .where(eq(invitations.id, invId));

    const [row] = await db
      .select({ consumedByAuthUserId: invitations.consumed_by_auth_user_id })
      .from(invitations)
      .where(eq(invitations.id, invId));
    expect(row.consumedByAuthUserId).toBeNull();
  });

  it("RESTRICT: cannot delete membership with pending invitation", async () => {
    const userId = await createDisposableUser();
    const instId = await createDisposableInstitution();
    const membershipId = await createDisposableMembership(userId, instId);
    const tokenHash = `restrict-hash-${randomUuid()}`;
    await createDisposableInvitation(membershipId, membershipId, tokenHash);

    // Try to delete membership — should fail due to FK restrict
    try {
      await db
        .delete(institution_memberships)
        .where(eq(institution_memberships.id, membershipId));
      // If no error, verify membership still exists
      const [stillExists] = await db
        .select()
        .from(institution_memberships)
        .where(eq(institution_memberships.id, membershipId));
      expect(stillExists).toBeDefined();
    } catch (err: any) {
      expect((getPostgresDriverError(err) as Error).message).toContain("foreign key");
    }
  });

  it("RESTRICT: cannot delete user with pending invitation (via membership)", async () => {
    const userId = await createDisposableUser();
    const instId = await createDisposableInstitution();
    const membershipId = await createDisposableMembership(userId, instId);
    const tokenHash = `restrict-user-hash-${randomUuid()}`;
    await createDisposableInvitation(membershipId, membershipId, tokenHash);

    // Try to delete user — should fail due to FK restrict chain
    try {
      await db.delete(application_users).where(eq(application_users.id, userId));
      const [stillExists] = await db
        .select()
        .from(application_users)
        .where(eq(application_users.id, userId));
      expect(stillExists).toBeDefined();
    } catch (err: any) {
      expect((getPostgresDriverError(err) as Error).message).toContain("foreign key");
    }
  });
});
