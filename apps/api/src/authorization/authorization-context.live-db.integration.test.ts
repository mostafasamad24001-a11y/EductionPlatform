import { config as dotenvConfig } from "dotenv";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { eq } from "drizzle-orm";
import {
  createDatabase,
  closeDatabase,
  parseDatabaseConfig,
  application_users,
  institutions,
  institution_memberships,
} from "@education-template/database";
import {
  roles,
  membership_roles,
} from "@education-template/database/schema";
import { resolveMembershipAuthorization } from "./authorization-context.js";
import {
  assertFKExists,
  cleanupDisposableAuthUsers,
  createDisposableAuthUser,
  createTrustedRequestDbProxy,
  type TrustedRequestIdentity,
} from "../test-helpers/live-db.fixture.js";

/**
 * Live database integration tests for RBAC authorization context.
 *
 * Proves:
 * - Role resolution from membership (fresh from DB, no cache)
 * - Permission resolution from membership (single JOIN query)
 * - Same-membership multi-role union (student + teacher = 21)
 * - Cross-tenant isolation (different memberships → different permissions)
 * - Zero-role membership → 0 permissions
 * - Role freshness (role change reflected on next resolution)
 *
 * Requires:
 *   TEST_DATABASE_URL=postgresql://... DB_TEST_CONFIRMATION=development
 *
 * Safety:
 * - Only creates rows with unique test UUIDs/emails/slugs
 * - Cleans up all test data in afterAll (except system roles/permissions)
 * - Does NOT modify system role-permission mappings
 */

const REQUIRED_CONFIRMATION = "development";

let dbClient: ReturnType<typeof createDatabase>["client"];
let db: ReturnType<typeof createDatabase>["db"];

const createdUserIds: string[] = [];
const createdAuthUserIds: string[] = [];
const createdInstitutionIds: string[] = [];
const createdMembershipIds: string[] = [];
const createdMembershipRoleIds: Array<{ membershipId: string; roleId: string }> = [];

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
  // Clean up membership_roles first (FK dependency)
  for (const { membershipId } of createdMembershipRoleIds) {
    try {
      await db
        .delete(membership_roles)
        .where(
          eq(membership_roles.membership_id, membershipId) as never,
        );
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
  if (dbClient) {
    await cleanupDisposableAuthUsers(dbClient, createdAuthUserIds);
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

async function createTestUser(_authUserId: string, email: string): Promise<string> {
  const authSubjectId = await createDisposableAuthUser(dbClient!);
  const rows = await db
    .insert(application_users)
    .values({
      auth_user_id: authSubjectId,
      email,
      preferred_language: "en",
      status: "active",
    })
    .returning({ id: application_users.id });

  const firstRow = rows[0];
  if (!firstRow) throw new Error("Failed to create test user");
  createdUserIds.push(firstRow.id);
  createdAuthUserIds.push(authSubjectId);
  trustedState.authUserId = authSubjectId;
  trustedState.current = { authUserId: authSubjectId };
  return firstRow.id;
}

async function createTestInstitution(name: string): Promise<{ id: string; slug: string }> {
  const slug = uniqueSlug("rbac-test");
  const rows = await db
    .insert(institutions)
    .values({
      name,
      slug,
      status: "active",
      default_language: "en",
      timezone: "UTC",
    })
    .returning({ id: institutions.id, slug: institutions.slug });

  const firstRow = rows[0];
  if (!firstRow) throw new Error("Failed to create test institution");
  createdInstitutionIds.push(firstRow.id);
  return firstRow;
}

async function createTestMembership(userId: string, institutionId: string): Promise<string> {
  const rows = await db
    .insert(institution_memberships)
    .values({
      user_id: userId,
      institution_id: institutionId,
      status: "active",
    })
    .returning({ id: institution_memberships.id });

  const firstRow = rows[0];
  if (!firstRow) throw new Error("Failed to create test membership");
  createdMembershipIds.push(firstRow.id);
  return firstRow.id;
}

async function assignRoleToMembership(membershipId: string, roleKey: string): Promise<void> {
  const [role] = await db
    .select()
    .from(roles)
    .where(eq(roles.key, roleKey))
    .limit(1);

  if (!role) throw new Error(`System role '${roleKey}' not found`);

  await db.insert(membership_roles).values({
    membership_id: membershipId,
    role_id: role.id,
  });

  createdMembershipRoleIds.push({ membershipId, roleId: role.id });
}

const { trustedState } = vi.hoisted(() => ({
  trustedState: {
    current: null as TrustedRequestIdentity | null,
    authUserId: null as string | null,
  },
}));

vi.mock("../lib/db/database.js", () => ({
  getDb: () =>
    createTrustedRequestDbProxy(db as Parameters<typeof createTrustedRequestDbProxy>[0], () => {
      if (!trustedState.current) {
        throw new Error("Trusted request identity was not established");
      }
      return trustedState.current;
    }),
  closeDb: vi.fn(),
}));

function useTrustedTenant(institutionId: string, membershipId: string): void {
  const authUserId = trustedState.authUserId;
  if (!authUserId) throw new Error("No authenticated fixture user");
  trustedState.current = {
    authUserId,
    tenant: { institutionId, membershipId },
  };
}

describe("Live RBAC authorization context integration", () => {
  // -----------------------------------------------------------------------
  // 1. Student role → 12 permissions (includes announcements.read + Phase-8
  //    attendance.read; P10 pin refresh — the seed grew the role and the
  //    wholesale collection failure had been hiding these live pins)
  // -----------------------------------------------------------------------
  it("1: student membership → 12 permissions", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("rbac-student"));
    const inst = await createTestInstitution("RBAC Student Inst");
    const memId = await createTestMembership(appId, inst.id);
    await assignRoleToMembership(memId, "student");

    useTrustedTenant(inst.id, memId);
    const ctx = await resolveMembershipAuthorization(memId);

    expect(ctx.roles).toEqual(["student"]);
    expect(ctx.permissions.size).toBe(12);
    expect(ctx.permissions.has("users.read")).toBe(true);
    expect(ctx.permissions.has("content.read")).toBe(true);
    expect(ctx.permissions.has("announcements.read")).toBe(true);
    expect(ctx.permissions.has("attendance.read")).toBe(true);
    expect(ctx.permissions.has("users.manage")).toBe(false);
  });

  // -----------------------------------------------------------------------
  // 2. Teacher role → 19 permissions (includes announcements.read + Phase-8
  //    support.cases.create; P10 pin refresh)
  // -----------------------------------------------------------------------
  it("2: teacher membership → 19 permissions", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("rbac-teacher"));
    const inst = await createTestInstitution("RBAC Teacher Inst");
    const memId = await createTestMembership(appId, inst.id);
    await assignRoleToMembership(memId, "teacher");

    useTrustedTenant(inst.id, memId);
    const ctx = await resolveMembershipAuthorization(memId);

    expect(ctx.roles).toEqual(["teacher"]);
    expect(ctx.permissions.size).toBe(19);
    expect(ctx.permissions.has("attendance.record")).toBe(true);
    expect(ctx.permissions.has("grades.manage")).toBe(true);
    expect(ctx.permissions.has("academics.read")).toBe(true);
    expect(ctx.permissions.has("announcements.read")).toBe(true);
    expect(ctx.permissions.has("support.cases.create")).toBe(true);
    expect(ctx.permissions.has("users.manage")).toBe(false);
  });

  // -----------------------------------------------------------------------
  // 3. Admin role → 27 permissions (includes announcements.read +
  //    announcements.manage + audit.read + Phase-8 support.cases.manage;
  //    P10 pin refresh)
  // -----------------------------------------------------------------------
  it("3: admin membership → 27 permissions", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("rbac-admin"));
    const inst = await createTestInstitution("RBAC Admin Inst");
    const memId = await createTestMembership(appId, inst.id);
    await assignRoleToMembership(memId, "admin");

    useTrustedTenant(inst.id, memId);
    const ctx = await resolveMembershipAuthorization(memId);

    expect(ctx.roles).toEqual(["admin"]);
    expect(ctx.permissions.size).toBe(27);
    expect(ctx.permissions.has("users.manage")).toBe(true);
    expect(ctx.permissions.has("institutions.manage")).toBe(true);
    expect(ctx.permissions.has("timetable.manage")).toBe(true);
    expect(ctx.permissions.has("academics.read")).toBe(true);
    expect(ctx.permissions.has("academics.manage")).toBe(true);
    expect(ctx.permissions.has("announcements.read")).toBe(true);
    expect(ctx.permissions.has("announcements.manage")).toBe(true);
    expect(ctx.permissions.has("audit.read")).toBe(true);
    expect(ctx.permissions.has("support.cases.manage")).toBe(true);
  });

  // -----------------------------------------------------------------------
  // 4. Student + Teacher same membership → 22 unique (student=12 + teacher=19,
  //    shared=9; P10 pin refresh — support.cases.create is granted to both)
  // -----------------------------------------------------------------------
  it("4: student + teacher same membership → 22 unique permissions, 2 roles", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("rbac-multi"));
    const inst = await createTestInstitution("RBAC Multi Role Inst");
    const memId = await createTestMembership(appId, inst.id);
    await assignRoleToMembership(memId, "student");
    await assignRoleToMembership(memId, "teacher");

    useTrustedTenant(inst.id, memId);
    const ctx = await resolveMembershipAuthorization(memId);

    expect(ctx.roles.length).toBe(2);
    expect(ctx.roles).toContain("student");
    expect(ctx.roles).toContain("teacher");
    // student=12 + teacher=19, shared=9, unique=22
    expect(ctx.permissions.size).toBe(22);
  });

  // -----------------------------------------------------------------------
  // 5. Zero roles → 0 permissions
  // -----------------------------------------------------------------------
  it("5: zero roles → 0 permissions", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("rbac-zero"));
    const inst = await createTestInstitution("RBAC Zero Role Inst");
    const memId = await createTestMembership(appId, inst.id);
    // No roles assigned

    useTrustedTenant(inst.id, memId);
    const ctx = await resolveMembershipAuthorization(memId);

    expect(ctx.roles).toEqual([]);
    expect(ctx.permissions.size).toBe(0);
  });

  // -----------------------------------------------------------------------
  // 6. Cross-tenant isolation: A=teacher, B=student
  // -----------------------------------------------------------------------
  it("6: cross-tenant isolation — A=teacher=19, B=student=12", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("rbac-cross"));
    const instA = await createTestInstitution("RBAC Cross A");
    const instB = await createTestInstitution("RBAC Cross B");
    const memIdA = await createTestMembership(appId, instA.id);
    const memIdB = await createTestMembership(appId, instB.id);
    await assignRoleToMembership(memIdA, "teacher");
    await assignRoleToMembership(memIdB, "student");

    useTrustedTenant(instA.id, memIdA);
    const ctxA = await resolveMembershipAuthorization(memIdA);
    useTrustedTenant(instB.id, memIdB);
    const ctxB = await resolveMembershipAuthorization(memIdB);

    expect(ctxA.roles).toEqual(["teacher"]);
    expect(ctxA.permissions.size).toBe(19);

    expect(ctxB.roles).toEqual(["student"]);
    expect(ctxB.permissions.size).toBe(12);

    // Cross-tenant union must NOT happen
    const aPermArray = Array.from(ctxA.permissions);
    const bPermArray = Array.from(ctxB.permissions);
    const union = new Set([...aPermArray, ...bPermArray]);

    // Union should have more than either individual set (proving they are different)
    expect(union.size).toBeGreaterThan(ctxA.permissions.size);
    expect(union.size).toBeGreaterThan(ctxB.permissions.size);
    // But each context must be independent
    expect(ctxA.permissions.size).toBe(19);
    expect(ctxB.permissions.size).toBe(12);
  });

  // -----------------------------------------------------------------------
  // 7. Role freshness: remove teacher, assign student → next resolve reflects
  // -----------------------------------------------------------------------
  it("7: role freshness — remove teacher role, assign student, next resolve = student only", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("rbac-fresh"));
    const inst = await createTestInstitution("RBAC Fresh Inst");
    const memId = await createTestMembership(appId, inst.id);

    // Start with teacher
    await assignRoleToMembership(memId, "teacher");

    useTrustedTenant(inst.id, memId);
    const ctxBefore = await resolveMembershipAuthorization(memId);
    expect(ctxBefore.roles).toEqual(["teacher"]);
    expect(ctxBefore.permissions.size).toBe(19);

    // Remove teacher role
    await db
      .delete(membership_roles)
      .where(
        eq(membership_roles.membership_id, memId) as never,
      );

    // Assign student role
    await assignRoleToMembership(memId, "student");

    // Next resolve must reflect new roles
    useTrustedTenant(inst.id, memId);
    const ctxAfter = await resolveMembershipAuthorization(memId);
    expect(ctxAfter.roles).toEqual(["student"]);
    expect(ctxAfter.permissions.size).toBe(12);
  });

  // -----------------------------------------------------------------------
  // 8. Permission keys are unique (no duplicates in resolved set)
  // -----------------------------------------------------------------------
  it("8: resolved permissions are unique (no duplicates from JOIN)", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("rbac-dedup"));
    const inst = await createTestInstitution("RBAC Dedup Inst");
    const memId = await createTestMembership(appId, inst.id);
    await assignRoleToMembership(memId, "student");
    await assignRoleToMembership(memId, "teacher");

    useTrustedTenant(inst.id, memId);
    const ctx = await resolveMembershipAuthorization(memId);

    // Convert to array and check for duplicates
    const permArray = Array.from(ctx.permissions);
    const permSet = new Set(permArray);
    expect(permArray.length).toBe(permSet.size);
  });
});

describe("FK constraint integrity", () => {
  it("application_users_auth_user_id_users_id_fk exists after all tests", async () => {
    await assertFKExists(dbClient!);
  });
});
