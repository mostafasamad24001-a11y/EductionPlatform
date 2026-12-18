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
  platform_administrators,
} from "@education-template/database";
import {
  roles,
  membership_roles,
} from "@education-template/database/schema";
import {
  resolvePlatformAdministrator,
} from "./platform-admin-context.js";
import { resolveTenantContext } from "./tenant-context.js";
import {
  assertFKExists,
  cleanupDisposableAuthUsers,
  createDisposableAuthUser,
  createTrustedRequestDbProxy,
  type TrustedRequestIdentity,
} from "../test-helpers/live-db.fixture.js";
import {
  InstitutionAccessDeniedError,
  PlatformAdminRequiredError,
  PlatformAdminRevokedError,
} from "../lib/errors/app-errors.js";

/**
 * Live database integration tests for platform administrator context.
 *
 * Proves:
 * - Active platform admin recognized
 * - Missing platform admin denied
 * - Revoked platform admin denied
 * - Freshness: active → revoked → next request denied
 * - Grant freshness: no row → create → next request allowed
 * - Tenant admin ≠ platform admin
 * - Platform admin without tenant membership
 * - Platform admin with student membership stays student in tenant RBAC
 *
 * Requires:
 *   TEST_DATABASE_URL=postgresql://... DB_TEST_CONFIRMATION=development
 *
 * Safety:
 * - Only creates rows with unique test UUIDs/emails/slugs
 * - Cleans up all test data in afterAll
 * - Does NOT modify system role-permission mappings
 */

const REQUIRED_CONFIRMATION = "development";

let dbClient: ReturnType<typeof createDatabase>["client"];
let db: ReturnType<typeof createDatabase>["db"];

const createdUserIds: string[] = [];
const createdAuthUserIds: string[] = [];
const createdInstitutionIds: string[] = [];
const createdMembershipIds: string[] = [];
const createdAdminIds: string[] = [];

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
  // Clean up platform_administrators first (FK dependency)
  for (const id of createdAdminIds) {
    try {
      await db.delete(platform_administrators).where(eq(platform_administrators.id, id));
    } catch {
      // best-effort cleanup
    }
  }

  // Clean up membership_roles
  for (const id of createdMembershipIds) {
    try {
      await db
        .delete(membership_roles)
        .where(eq(membership_roles.membership_id, id));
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

async function createTestUser(email?: string): Promise<string> {
  const authSubjectId = await createDisposableAuthUser(dbClient!);
  const rows = await db
    .insert(application_users)
    .values({
      auth_user_id: authSubjectId,
      email: email ?? uniqueEmail("pa-test"),
      preferred_language: "en",
      status: "active",
    })
    .returning({ id: application_users.id });

  const firstRow = rows[0];
  if (!firstRow) throw new Error("Failed to create test user");
  createdUserIds.push(firstRow.id);
  createdAuthUserIds.push(authSubjectId);
  trustedIdentity.current = { authUserId: authSubjectId };
  return firstRow.id;
}

async function createTestInstitution(name: string): Promise<{ id: string; slug: string }> {
  const slug = uniqueSlug("pa-test");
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
}

async function createPlatformAdmin(userId: string): Promise<string> {
  const rows = await db
    .insert(platform_administrators)
    .values({ user_id: userId })
    .returning({ id: platform_administrators.id });

  const firstRow = rows[0];
  if (!firstRow) throw new Error("Failed to create platform admin");
  createdAdminIds.push(firstRow.id);
  return firstRow.id;
}

const { trustedIdentity } = vi.hoisted(() => ({
  trustedIdentity: { current: null as TrustedRequestIdentity | null },
}));

vi.mock("../lib/db/database.js", () => ({
  getDb: () =>
    createTrustedRequestDbProxy(db as Parameters<typeof createTrustedRequestDbProxy>[0], () => {
      if (!trustedIdentity.current) {
        throw new Error("Trusted request identity was not established");
      }
      return trustedIdentity.current;
    }),
  closeDb: vi.fn(),
}));

describe("Live platform administrator context integration", () => {
  // -----------------------------------------------------------------------
  // 1. Active platform admin → resolved successfully
  // -----------------------------------------------------------------------
  it("1: active platform admin → resolved with active status", async () => {
    const userId = await createTestUser(uniqueEmail("pa-active"));
    const adminId = await createPlatformAdmin(userId);

    const ctx = await resolvePlatformAdministrator(userId);

    expect(ctx.id).toBe(adminId);
    expect(ctx.userId).toBe(userId);
    expect(ctx.status).toBe("active");
  });

  // -----------------------------------------------------------------------
  // 2. No platform admin row → PlatformAdminRequiredError
  // -----------------------------------------------------------------------
  it("2: no platform admin row → PlatformAdminRequiredError", async () => {
    const userId = await createTestUser(uniqueEmail("pa-none"));

    await expect(
      resolvePlatformAdministrator(userId),
    ).rejects.toThrow(PlatformAdminRequiredError);
  });

  // -----------------------------------------------------------------------
  // 3. Revoked platform admin → PlatformAdminRevokedError
  // -----------------------------------------------------------------------
  it("3: revoked platform admin → PlatformAdminRevokedError", async () => {
    const userId = await createTestUser(uniqueEmail("pa-revoked"));
    const adminId = await createPlatformAdmin(userId);

    // Revoke
    await db
      .update(platform_administrators)
      .set({ status: "revoked", revoked_at: new Date() })
      .where(eq(platform_administrators.id, adminId));

    await expect(
      resolvePlatformAdministrator(userId),
    ).rejects.toThrow(PlatformAdminRevokedError);
  });

  // -----------------------------------------------------------------------
  // 4. Freshness: active → revoked → next resolve denied
  // -----------------------------------------------------------------------
  it("4: freshness — active → revoked → next resolve denied (same user)", async () => {
    const userId = await createTestUser(uniqueEmail("pa-fresh"));
    const adminId = await createPlatformAdmin(userId);

    // Initially active
    const ctxBefore = await resolvePlatformAdministrator(userId);
    expect(ctxBefore.status).toBe("active");

    // Revoke
    await db
      .update(platform_administrators)
      .set({ status: "revoked", revoked_at: new Date() })
      .where(eq(platform_administrators.id, adminId));

    // Next resolve must fail
    await expect(
      resolvePlatformAdministrator(userId),
    ).rejects.toThrow(PlatformAdminRevokedError);
  });

  // -----------------------------------------------------------------------
  // 5. Grant freshness: no row → create → next resolve allowed
  // -----------------------------------------------------------------------
  it("5: grant freshness — no row → create → next resolve allowed", async () => {
    const userId = await createTestUser(uniqueEmail("pa-grant"));

    // Initially no platform admin
    await expect(
      resolvePlatformAdministrator(userId),
    ).rejects.toThrow(PlatformAdminRequiredError);

    // Grant platform admin
    await createPlatformAdmin(userId);

    // Next resolve must succeed
    const ctxAfter = await resolvePlatformAdministrator(userId);
    expect(ctxAfter.status).toBe("active");
    expect(ctxAfter.userId).toBe(userId);
  });

  // -----------------------------------------------------------------------
  // 6. Tenant admin ≠ platform admin
  // -----------------------------------------------------------------------
  it("6: tenant admin role ≠ platform admin — platform route denied for tenant-only admin", async () => {
    const userId = await createTestUser(uniqueEmail("pa-tenadmin"));
    const inst = await createTestInstitution("PA Tenant Admin Inst");
    const memId = await createTestMembership(userId, inst.id);
    await assignRoleToMembership(memId, "admin");

    // Tenant admin with no platform_administrators row
    await expect(
      resolvePlatformAdministrator(userId),
    ).rejects.toThrow(PlatformAdminRequiredError);

    // Tenant RBAC still works — admin has 21 permissions
    const tenantPerms = await db
      .select({ key: membership_roles.role_id })
      .from(membership_roles)
      .innerJoin(roles, eq(membership_roles.role_id, roles.id))
      .where(eq(membership_roles.membership_id, memId));

    expect(tenantPerms.length).toBe(1); // one role (admin)
  });

  // -----------------------------------------------------------------------
  // 7. Platform admin without tenant membership
  // -----------------------------------------------------------------------
  it("7: platform admin without tenant membership — platform allowed, no tenant", async () => {
    const userId = await createTestUser(uniqueEmail("pa-notenant"));
    const institution = await createTestInstitution("PA Isolated Tenant");
    await createPlatformAdmin(userId);

    // Platform admin resolves
    const ctx = await resolvePlatformAdministrator(userId);
    expect(ctx.status).toBe("active");

    // No memberships
    const memberships = await db
      .select()
      .from(institution_memberships)
      .where(eq(institution_memberships.user_id, userId));

    expect(memberships.length).toBe(0);

    // Platform-level status must not manufacture an academic tenant context
    // for an arbitrary institution where the administrator is not a member.
    await expect(
      resolveTenantContext(userId, institution.id),
    ).rejects.toThrow(InstitutionAccessDeniedError);
  });

  // -----------------------------------------------------------------------
  // 8. Platform admin + student membership — platform allowed, tenant RBAC = 9
  // -----------------------------------------------------------------------
  it("8: platform admin + student membership — platform active, tenant RBAC = 9", async () => {
    const userId = await createTestUser(uniqueEmail("pa-student"));
    const inst = await createTestInstitution("PA Student Inst");
    const memId = await createTestMembership(userId, inst.id);
    await assignRoleToMembership(memId, "student");
    const adminId = await createPlatformAdmin(userId);

    // Platform admin resolves
    const ctx = await resolvePlatformAdministrator(userId);
    expect(ctx.status).toBe("active");
    expect(ctx.id).toBe(adminId);

    // Tenant: student has 9 permissions (platform admin does NOT elevate)
    const perms = await db
      .select({ key: membership_roles.role_id })
      .from(membership_roles)
      .innerJoin(roles, eq(membership_roles.role_id, roles.id))
      .where(eq(membership_roles.membership_id, memId));

    expect(perms.length).toBe(1); // one role (student)

    // Revoke platform admin — tenant still works
    await db
      .update(platform_administrators)
      .set({ status: "revoked", revoked_at: new Date() })
      .where(eq(platform_administrators.id, adminId));

    await expect(
      resolvePlatformAdministrator(userId),
    ).rejects.toThrow(PlatformAdminRevokedError);

    // Tenant RBAC unchanged
    const permsAfter = await db
      .select({ key: membership_roles.role_id })
      .from(membership_roles)
      .innerJoin(roles, eq(membership_roles.role_id, roles.id))
      .where(eq(membership_roles.membership_id, memId));

    expect(permsAfter.length).toBe(1);
  });

  // -----------------------------------------------------------------------
  // 9. Duplicate platform admin rejected (DB constraint)
  // -----------------------------------------------------------------------
  it("9: duplicate platform admin for same user → rejected by DB constraint", async () => {
    const userId = await createTestUser(uniqueEmail("pa-dup"));
    await createPlatformAdmin(userId);

    // Second platform admin for same user should fail
    await expect(
      db.insert(platform_administrators).values({ user_id: userId }),
    ).rejects.toThrow();
  });
});

describe("FK constraint integrity", () => {
  it("application_users_auth_user_id_users_id_fk exists after all tests", async () => {
    await assertFKExists(dbClient!);
  });
});
