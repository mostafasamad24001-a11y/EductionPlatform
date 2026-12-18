import { config as dotenvConfig } from "dotenv";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import {
  createDatabase,
  closeDatabase,
  parseDatabaseConfig,
  application_users,
  institutions,
  institution_memberships,
  invitations,
} from "@education-template/database";
import {
  membership_roles,
} from "@education-template/database/schema";
import { invitationRepository } from "./invitation.repository.js";
import { invitationService } from "./invitation.service.js";
import { hashInvitationToken, generateInvitationToken } from "./invitation-token.js";
import { assertFKExists, createDisposableAuthUser, cleanupDisposableAuthUsers } from "../../test-helpers/live-db.fixture.js";

/**
 * Live database integration tests for invitation activation.
 *
 * Proves:
 * - linkAuthUser() works correctly against real DB (NULL check, idempotency)
 * - Membership-bound activation via REAL service path (invitationService.activateAccount)
 * - Invitation determines target user via token chain, not email
 * - auth_user_id set correctly on first-link
 * - CASE B: already-linked identity activates new membership without re-linking
 * - FK constraint preserved after tests
 *
 * NO direct SQL bypass for account linking or activation behavior.
 *
 * Requires:
 *   TEST_DATABASE_URL=postgresql://... DB_TEST_CONFIRMATION=development
 */

const REQUIRED_CONFIRMATION = "development";

let dbClient: ReturnType<typeof createDatabase>["client"];
let db: ReturnType<typeof createDatabase>["db"];

const createdUserIds: string[] = [];
const createdInstitutionIds: string[] = [];
const createdMembershipIds: string[] = [];
const createdInvitationIds: string[] = [];
const disposableAuthUserIds: string[] = [];

beforeAll(async () => {
  const dotenvResult = dotenvConfig({ path: "../../.env" });
  if (dotenvResult.error) {
    throw new Error(`Failed to load .env: ${dotenvResult.error.message}`);
  }

  const url = process.env["TEST_DATABASE_URL"];
  const confirmation = process.env["DB_TEST_CONFIRMATION"];

  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL is required. Set it to a safe development/test database URL.",
    );
  }
  if (confirmation !== REQUIRED_CONFIRMATION) {
    throw new Error("DB_TEST_CONFIRMATION must be 'development'.");
  }

  const config = parseDatabaseConfig({ DATABASE_URL: url });
  const conn = createDatabase(config);
  dbClient = conn.client;
  db = conn.db;
});

afterAll(async () => {
  // Clean up invitations first (FK dependency on memberships)
  for (const id of createdInvitationIds) {
    try {
      await db.delete(invitations).where(eq(invitations.id, id));
    } catch {
      // best-effort cleanup
    }
  }

  // Clean up membership_roles
  for (const membershipId of createdMembershipIds) {
    try {
      await db
        .delete(membership_roles)
        .where(eq(membership_roles.membership_id, membershipId));
    } catch {
      // best-effort cleanup
    }
  }

  // Clean up memberships
  if (createdMembershipIds.length > 0 && dbClient) {
    await dbClient`
      DELETE FROM institution_memberships
      WHERE id IN ${dbClient(createdMembershipIds)}
    `;
  }

  // Clean up institutions
  if (createdInstitutionIds.length > 0 && dbClient) {
    await dbClient`
      DELETE FROM institutions
      WHERE id IN ${dbClient(createdInstitutionIds)}
    `;
  }

  // Clean up users
  if (createdUserIds.length > 0 && dbClient) {
    await dbClient`
      DELETE FROM application_users
      WHERE id IN ${dbClient(createdUserIds)}
    `;
  }

  // Clean up disposable auth.users rows
  if (disposableAuthUserIds.length > 0 && dbClient) {
    await cleanupDisposableAuthUsers(dbClient, disposableAuthUserIds);
  }

  if (dbClient) {
    await closeDatabase(dbClient);
  }
});

function randomUuid(): string {
  return crypto.randomUUID();
}

function uniqueEmail(prefix: string): string {
  return `${prefix}-${randomUuid().slice(0, 8)}@test.example.com`;
}

function uniqueSlug(prefix: string): string {
  return `${prefix}-${randomUuid().slice(0, 8)}`;
}

async function createTestUser(email: string): Promise<string> {
  const rows = await db
    .insert(application_users)
    .values({
      auth_user_id: null,
      email,
      preferred_language: "en",
      status: "invited",
    })
    .returning({ id: application_users.id });

  const firstRow = rows[0];
  if (!firstRow) throw new Error("Failed to create test user");
  createdUserIds.push(firstRow.id);
  return firstRow.id;
}

async function createTestInstitution(name: string): Promise<string> {
  const slug = uniqueSlug("invite-test");
  const rows = await db
    .insert(institutions)
    .values({
      name,
      slug,
      status: "active",
      default_language: "en",
      timezone: "UTC",
    })
    .returning({ id: institutions.id });

  const firstRow = rows[0];
  if (!firstRow) throw new Error("Failed to create test institution");
  createdInstitutionIds.push(firstRow.id);
  return firstRow.id;
}

async function createTestMembership(
  userId: string,
  institutionId: string,
  status: "invited" | "active" = "invited",
): Promise<string> {
  const rows = await db
    .insert(institution_memberships)
    .values({
      user_id: userId,
      institution_id: institutionId,
      status,
    })
    .returning({ id: institution_memberships.id });

  const firstRow = rows[0];
  if (!firstRow) throw new Error("Failed to create test membership");
  createdMembershipIds.push(firstRow.id);
  return firstRow.id;
}

async function createTestInvitation(
  membershipId: string,
  createdByMembershipId: string,
  tokenHash: string,
): Promise<{ id: string; rawToken: string }> {
  const rows = await db
    .insert(invitations)
    .values({
      membership_id: membershipId,
      token_hash: tokenHash,
      status: "pending",
      expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      created_by_membership_id: createdByMembershipId,
    })
    .returning({ id: invitations.id });

  const firstRow = rows[0];
  if (!firstRow) throw new Error("Failed to create test invitation");
  createdInvitationIds.push(firstRow.id);
  return { id: firstRow.id, rawToken: "" };
}

describe("Live linkAuthUser repository method", () => {
  it("linkAuthUser succeeds when auth_user_id is NULL, fails on second call", async () => {
    const email = uniqueEmail("link-test");
    const userId = await createTestUser(email);

    // Verify initial state: auth_user_id is NULL
    const before = await db
      .select({ authUserId: application_users.auth_user_id })
      .from(application_users)
      .where(eq(application_users.id, userId))
      .limit(1);
    expect(before[0]?.authUserId).toBeNull();

    // Create disposable auth user for FK compliance
    const authUserId = await createDisposableAuthUser(dbClient!);
    disposableAuthUserIds.push(authUserId);

    // First call: should succeed (auth_user_id IS NULL)
    const linked = await invitationRepository.linkAuthUser(userId, authUserId, "active");
    expect(linked).toBe(true);

    // Verify DB state: auth_user_id is now set
    const afterLink = await db
      .select({ authUserId: application_users.auth_user_id, status: application_users.status })
      .from(application_users)
      .where(eq(application_users.id, userId))
      .limit(1);
    expect(afterLink[0]?.authUserId).toBe(authUserId);
    expect(afterLink[0]?.status).toBe("active");

    // Second call: should fail (auth_user_id already set, IS NULL check fails)
    const linkedAgain = await invitationRepository.linkAuthUser(userId, authUserId, "active");
    expect(linkedAgain).toBe(false);

    // Verify DB state: unchanged after second call
    const afterSecond = await db
      .select({ authUserId: application_users.auth_user_id })
      .from(application_users)
      .where(eq(application_users.id, userId))
      .limit(1);
    expect(afterSecond[0]?.authUserId).toBe(authUserId);
  });
});

describe("Live membership-bound invitation activation via service", () => {
  it("A: first-link activates membership A, not B (real service path)", async () => {
    // Setup: one user with memberships in two institutions, both invited
    // User has NO auth_user_id yet (first-link scenario)
    const email = uniqueEmail("svc-a");
    const userId = await createTestUser(email);
    const institutionA = await createTestInstitution("Svc Inst A");
    const institutionB = await createTestInstitution("Svc Inst B");

    const membershipA = await createTestMembership(userId, institutionA, "invited");
    const membershipB = await createTestMembership(userId, institutionB, "invited");

    // Create disposable auth user for FK compliance
    const authUserId = await createDisposableAuthUser(dbClient!);
    disposableAuthUserIds.push(authUserId);

    // Create invitation for membership A
    const rawTokenA = generateInvitationToken();
    const tokenHashA = hashInvitationToken(rawTokenA);
    await createTestInvitation(membershipA, membershipA, tokenHashA);

    // Create invitation for membership B (not consumed yet)
    const rawTokenB = generateInvitationToken();
    const tokenHashB = hashInvitationToken(rawTokenB);
    await createTestInvitation(membershipB, membershipB, tokenHashB);

    // Verify initial state
    const beforeA = await db
      .select()
      .from(institution_memberships)
      .where(eq(institution_memberships.id, membershipA))
      .limit(1);
    const beforeB = await db
      .select()
      .from(institution_memberships)
      .where(eq(institution_memberships.id, membershipB))
      .limit(1);
    expect(beforeA[0]?.status).toBe("invited");
    expect(beforeB[0]?.status).toBe("invited");

    // ACTIVATE via real service path (CASE A: first-link)
    const result = await invitationService.activateAccount(rawTokenA, authUserId, email);

    // Verify: membership A is active, membership B is still invited
    const afterA = await db
      .select()
      .from(institution_memberships)
      .where(eq(institution_memberships.id, membershipA))
      .limit(1);
    const afterB = await db
      .select()
      .from(institution_memberships)
      .where(eq(institution_memberships.id, membershipB))
      .limit(1);

    expect(afterA[0]?.status).toBe("active");
    expect(afterB[0]?.status).toBe("invited");

    // Verify: auth_user_id set for user
    const userAfter = await db
      .select()
      .from(application_users)
      .where(eq(application_users.id, userId))
      .limit(1);
    expect(userAfter[0]?.auth_user_id).toBe(authUserId);
    expect(userAfter[0]?.status).toBe("active");

    // Verify service return value
    expect(result.user.id).toBe(userId);
    expect(result.membership.id).toBe(membershipA);
    expect(result.membership.status).toBe("active");
  });

  it("B: already-linked identity activates membership B without re-linking (real service path)", async () => {
    // Setup: one user with membership A (already active) and membership B (invited)
    const email = uniqueEmail("svc-b");
    const userId = await createTestUser(email);
    const institutionA = await createTestInstitution("Svc Inst A2");
    const institutionB = await createTestInstitution("Svc Inst B2");

    const membershipA = await createTestMembership(userId, institutionA, "active");
    const membershipB = await createTestMembership(userId, institutionB, "invited");

    // Create disposable auth user for FK compliance
    const authUserId = await createDisposableAuthUser(dbClient!);
    disposableAuthUserIds.push(authUserId);

    // Link auth_user_id (simulating prior activation)
    await invitationRepository.linkAuthUser(userId, authUserId, "active");

    // Verify: user already linked
    const userBefore = await db
      .select({ authUserId: application_users.auth_user_id })
      .from(application_users)
      .where(eq(application_users.id, userId))
      .limit(1);
    expect(userBefore[0]?.authUserId).toBe(authUserId);

    // Create invitation for membership B
    const rawTokenB = generateInvitationToken();
    const tokenHashB = hashInvitationToken(rawTokenB);
    await createTestInvitation(membershipB, membershipB, tokenHashB);

    // Verify initial state
    const beforeA = await db
      .select()
      .from(institution_memberships)
      .where(eq(institution_memberships.id, membershipA))
      .limit(1);
    const beforeB = await db
      .select()
      .from(institution_memberships)
      .where(eq(institution_memberships.id, membershipB))
      .limit(1);
    expect(beforeA[0]?.status).toBe("active");
    expect(beforeB[0]?.status).toBe("invited");

    // ACTIVATE via real service path (CASE B: already-linked)
    const result = await invitationService.activateAccount(rawTokenB, authUserId, email);

    // Verify: membership A unchanged, membership B now active
    const afterA = await db
      .select()
      .from(institution_memberships)
      .where(eq(institution_memberships.id, membershipA))
      .limit(1);
    const afterB = await db
      .select()
      .from(institution_memberships)
      .where(eq(institution_memberships.id, membershipB))
      .limit(1);

    expect(afterA[0]?.status).toBe("active");
    expect(afterB[0]?.status).toBe("active");

    // Verify: auth_user_id unchanged
    const userAfter = await db
      .select({ authUserId: application_users.auth_user_id })
      .from(application_users)
      .where(eq(application_users.id, userId))
      .limit(1);
    expect(userAfter[0]?.authUserId).toBe(authUserId);

    // Verify service return value
    expect(result.user.id).toBe(userId);
    expect(result.membership.id).toBe(membershipB);
    expect(result.membership.status).toBe("active");
  });

  it("FK constraint preserved after all tests", async () => {
    await assertFKExists(dbClient!);
  });
});
