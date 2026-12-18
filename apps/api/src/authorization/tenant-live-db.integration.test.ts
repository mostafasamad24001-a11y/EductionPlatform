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
import { resolveTenantContext } from "./tenant-context.js";
import {
  InstitutionAccessDeniedError,
  InstitutionSuspendedError,
  InstitutionArchivedError,
  MembershipInvitedError,
  MembershipSuspendedError,
  MembershipArchivedError,
} from "../lib/errors/app-errors.js";
import {
  assertFKExists,
  cleanupDisposableAuthUsers,
  createDisposableAuthUser,
  createTrustedRequestDbProxy,
  type TrustedRequestIdentity,
} from "../test-helpers/live-db.fixture.js";

/**
 * Live database integration tests for tenant context.
 *
 * Proves:
 * - Fresh DB resolution per request (no cache, no mock)
 * - Cross-tenant isolation (header manipulation denied)
 * - Multi-institution membership support
 * - Membership status freshness (active → suspended)
 * - Institution status freshness (active → suspended)
 *
 * Requires:
 *   TEST_DATABASE_URL=postgresql://... DB_TEST_CONFIRMATION=development
 *
 * Safety:
 * - Only creates rows with unique test UUIDs/emails/slugs
 * - Cleans up all test data in afterAll
 * - Uses the confirmed safe development database
 */

const REQUIRED_CONFIRMATION = "development";

let dbClient: ReturnType<typeof createDatabase>["client"];
let db: ReturnType<typeof createDatabase>["db"];

// Track created IDs for cleanup
const createdUserIds: string[] = [];
const createdAuthUserIds: string[] = [];
const createdInstitutionIds: string[] = [];
const createdMembershipIds: string[] = [];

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
  // Clean up in reverse dependency order
  if (createdMembershipIds.length > 0 && dbClient) {
    await dbClient`
      DELETE FROM institution_memberships
      WHERE id IN ${dbClient(createdMembershipIds)}
    `;
  }
  if (createdInstitutionIds.length > 0 && dbClient) {
    await dbClient`
      DELETE FROM institutions
      WHERE id IN ${dbClient(createdInstitutionIds)}
    `;
  }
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

async function createTestUser(
  _authUserId: string,
  email: string,
): Promise<string> {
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
  trustedIdentity.current = { authUserId: authSubjectId };
  return firstRow.id;
}

async function createTestInstitution(
  name: string,
  status: "active" | "suspended" | "archived" = "active",
): Promise<{ id: string; slug: string }> {
  const slug = uniqueSlug("test");
  const rows = await db
    .insert(institutions)
    .values({
      name,
      slug,
      status,
      default_language: "en",
      timezone: "UTC",
    })
    .returning({ id: institutions.id, slug: institutions.slug });

  const firstRow = rows[0];
  if (!firstRow) throw new Error("Failed to create test institution");
  createdInstitutionIds.push(firstRow.id);
  return firstRow;
}

async function createTestMembership(
  userId: string,
  institutionId: string,
  status: "invited" | "active" | "suspended" | "archived" = "active",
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

describe("Live tenant context integration", () => {
  // -----------------------------------------------------------------------
  // A. Active membership → success
  // -----------------------------------------------------------------------
  it("A: active user + active institution + active membership → success", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("tenant-a"));
    const inst = await createTestInstitution("Tenant A School");
    const memId = await createTestMembership(appId, inst.id, "active");

    const ctx = await resolveTenantContext(appId, inst.id);

    expect(ctx.institution.id).toBe(inst.id);
    expect(ctx.institution.name).toBe("Tenant A School");
    expect(ctx.institution.slug).toBe(inst.slug);
    expect(ctx.membership.id).toBe(memId);
    expect(ctx.membership.status).toBe("active");
  });

  // -----------------------------------------------------------------------
  // B. No membership → INSTITUTION_ACCESS_DENIED
  // -----------------------------------------------------------------------
  it("B: active user + random institution UUID → INSTITUTION_ACCESS_DENIED", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("tenant-b"));
    const fakeInstId = randomUuid();

    await expect(resolveTenantContext(appId, fakeInstId)).rejects.toThrow(
      InstitutionAccessDeniedError,
    );
  });

  // -----------------------------------------------------------------------
  // C. Institution exists but user has no membership → same error
  // -----------------------------------------------------------------------
  it("C: institution exists + no membership → INSTITUTION_ACCESS_DENIED", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("tenant-c"));
    const inst = await createTestInstitution("Tenant C School");

    // No membership created — user has no relationship to this institution
    await expect(resolveTenantContext(appId, inst.id)).rejects.toThrow(
      InstitutionAccessDeniedError,
    );
  });

  // -----------------------------------------------------------------------
  // D. Membership invited → MEMBERSHIP_INVITED
  // -----------------------------------------------------------------------
  it("D: membership invited → MEMBERSHIP_INVITED", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("tenant-d"));
    const inst = await createTestInstitution("Tenant D School");
    await createTestMembership(appId, inst.id, "invited");

    await expect(resolveTenantContext(appId, inst.id)).rejects.toThrow(
      MembershipInvitedError,
    );
  });

  // -----------------------------------------------------------------------
  // E. Membership suspended → MEMBERSHIP_SUSPENDED
  // -----------------------------------------------------------------------
  it("E: membership suspended → MEMBERSHIP_SUSPENDED", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("tenant-e"));
    const inst = await createTestInstitution("Tenant E School");
    await createTestMembership(appId, inst.id, "suspended");

    await expect(resolveTenantContext(appId, inst.id)).rejects.toThrow(
      MembershipSuspendedError,
    );
  });

  // -----------------------------------------------------------------------
  // F. Membership archived → MEMBERSHIP_ARCHIVED
  // -----------------------------------------------------------------------
  it("F: membership archived → MEMBERSHIP_ARCHIVED", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("tenant-f"));
    const inst = await createTestInstitution("Tenant F School");
    await createTestMembership(appId, inst.id, "archived");

    await expect(resolveTenantContext(appId, inst.id)).rejects.toThrow(
      MembershipArchivedError,
    );
  });

  // -----------------------------------------------------------------------
  // G. Institution suspended → INSTITUTION_SUSPENDED
  // -----------------------------------------------------------------------
  it("G: institution suspended → INSTITUTION_SUSPENDED", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("tenant-g"));
    const inst = await createTestInstitution(
      "Tenant G School",
      "suspended",
    );
    await createTestMembership(appId, inst.id, "active");

    await expect(resolveTenantContext(appId, inst.id)).rejects.toThrow(
      InstitutionSuspendedError,
    );
  });

  // -----------------------------------------------------------------------
  // H. Institution archived → INSTITUTION_ARCHIVED
  // -----------------------------------------------------------------------
  it("H: institution archived → INSTITUTION_ARCHIVED", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("tenant-h"));
    const inst = await createTestInstitution(
      "Tenant H School",
      "archived",
    );
    await createTestMembership(appId, inst.id, "active");

    await expect(resolveTenantContext(appId, inst.id)).rejects.toThrow(
      InstitutionArchivedError,
    );
  });

  // -----------------------------------------------------------------------
  // Cross-tenant isolation
  // -----------------------------------------------------------------------
  it("cross-tenant isolation: membership in A, no membership in B → denied for B", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("cross-tenant"));

    const instA = await createTestInstitution("Cross-Tenant A");
    const instB = await createTestInstitution("Cross-Tenant B");

    await createTestMembership(appId, instA.id, "active");
    // No membership in instB

    // Access A → success
    const ctxA = await resolveTenantContext(appId, instA.id);
    expect(ctxA.institution.id).toBe(instA.id);

    // Access B → denied
    await expect(resolveTenantContext(appId, instB.id)).rejects.toThrow(
      InstitutionAccessDeniedError,
    );
  });

  // -----------------------------------------------------------------------
  // Multi-institution membership
  // -----------------------------------------------------------------------
  it("multi-institution: active memberships in A and B → independent access", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("multi-inst"));

    const instA = await createTestInstitution("Multi-Inst A");
    const instB = await createTestInstitution("Multi-Inst B");

    const memIdA = await createTestMembership(appId, instA.id, "active");
    const memIdB = await createTestMembership(appId, instB.id, "active");

    // Access A
    const ctxA = await resolveTenantContext(appId, instA.id);
    expect(ctxA.institution.id).toBe(instA.id);
    expect(ctxA.institution.name).toBe("Multi-Inst A");
    expect(ctxA.membership.id).toBe(memIdA);

    // Access B
    const ctxB = await resolveTenantContext(appId, instB.id);
    expect(ctxB.institution.id).toBe(instB.id);
    expect(ctxB.institution.name).toBe("Multi-Inst B");
    expect(ctxB.membership.id).toBe(memIdB);

    // Contexts are independent
    expect(ctxA.institution.id).not.toBe(ctxB.institution.id);
    expect(ctxA.membership.id).not.toBe(ctxB.membership.id);
  });

  // -----------------------------------------------------------------------
  // Membership freshness: active → suspended
  // -----------------------------------------------------------------------
  it("membership freshness: active → suspended → MEMBERSHIP_SUSPENDED", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(authUserId, uniqueEmail("mem-fresh"));
    const inst = await createTestInstitution("Membership Fresh School");
    const memId = await createTestMembership(appId, inst.id, "active");

    // 1. Active membership → success
    const ctx = await resolveTenantContext(appId, inst.id);
    expect(ctx.membership.status).toBe("active");

    // 2. Update membership to suspended
    await db
      .update(institution_memberships)
      .set({ status: "suspended" })
      .where(eq(institution_memberships.id, memId));

    // 3. Same request → must fail
    await expect(resolveTenantContext(appId, inst.id)).rejects.toThrow(
      MembershipSuspendedError,
    );
  });

  // -----------------------------------------------------------------------
  // Institution freshness: active → suspended
  // -----------------------------------------------------------------------
  it("institution freshness: active → suspended → INSTITUTION_SUSPENDED", async () => {
    const authUserId = randomUuid();
    const appId = await createTestUser(
      authUserId,
      uniqueEmail("inst-fresh"),
    );
    const inst = await createTestInstitution("Inst Fresh School");
    await createTestMembership(appId, inst.id, "active");

    // 1. Active institution → success
    const ctx = await resolveTenantContext(appId, inst.id);
    expect(ctx.institution.id).toBe(inst.id);

    // 2. Update institution to suspended
    await db
      .update(institutions)
      .set({ status: "suspended" })
      .where(eq(institutions.id, inst.id));

    // 3. Same request → must fail
    await expect(resolveTenantContext(appId, inst.id)).rejects.toThrow(
      InstitutionSuspendedError,
    );

    // Restore for cleanup
    await db
      .update(institutions)
      .set({ status: "active" })
      .where(eq(institutions.id, inst.id));
  });
});

describe("FK constraint integrity", () => {
  it("application_users_auth_user_id_users_id_fk exists after all tests", async () => {
    await assertFKExists(dbClient!);
  });
});
