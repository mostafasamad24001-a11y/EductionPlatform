import { config as dotenvConfig } from "dotenv";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import {
  createDatabase,
  closeDatabase,
  parseDatabaseConfig,
  application_users,
  institutions,
  institution_memberships,
} from "@education-template/database";
import { discoverInstitutions } from "./me-institutions.service.js";
import {
  assertFKExists,
  cleanupDisposableAuthUsers,
  createDisposableAuthUser,
  createTrustedRequestDbProxy,
  type TrustedRequestIdentity,
} from "../../test-helpers/live-db.fixture.js";

/**
 * Live database integration tests for institution discovery.
 *
 * Proves:
 * - Real DB query returns only the authenticated user's memberships
 * - No cross-user leakage
 * - Selectable flag derived correctly from real status values
 * - Empty result for user with no memberships
 *
 * Requires:
 *   TEST_DATABASE_URL=postgresql://... DB_TEST_CONFIRMATION=development
 *
 * Safety:
 * - Only creates rows with unique test UUIDs
 * - Cleans up all test data in afterAll
 * - Uses the confirmed safe development database
 */

const REQUIRED_CONFIRMATION = "development";

let dbClient: ReturnType<typeof createDatabase>["client"];
let db: ReturnType<typeof createDatabase>["db"];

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
  // Clean up in reverse order of dependencies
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

async function createTestUser(
  authUserId: string,
  email: string,
): Promise<string> {
  await createDisposableAuthUser(dbClient!, authUserId);
  const rows = await db
    .insert(application_users)
    .values({
      auth_user_id: authUserId,
      email,
      preferred_language: "en",
      status: "active",
    })
    .returning({ id: application_users.id });

  const firstRow = rows[0];
  if (!firstRow) throw new Error("Failed to create test user");
  createdUserIds.push(firstRow.id);
  createdAuthUserIds.push(authUserId);
  trustedIdentity.current = { authUserId };
  return firstRow.id;
}

async function createTestInstitution(
  name: string,
  slug: string,
  status: "active" | "suspended" | "archived" = "active",
): Promise<string> {
  const rows = await db
    .insert(institutions)
    .values({
      name,
      slug,
      status,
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

vi.mock("../../lib/db/database.js", () => ({
  getDb: () =>
    createTrustedRequestDbProxy(db as Parameters<typeof createTrustedRequestDbProxy>[0], () => {
      if (!trustedIdentity.current) {
        throw new Error("Trusted request identity was not established");
      }
      return trustedIdentity.current;
    }),
  closeDb: vi.fn(),
}));

describe("Live institution discovery integration", () => {
  it("User A → institutions A and B (not C from User B)", async () => {
    // Create User A and User B
    const userAAuthId = randomUuid();
    const userBAuthId = randomUuid();
    const userAId = await createTestUser(userAAuthId, `user-a-${randomUuid().slice(0, 8)}@test.example.com`);
    const userBId = await createTestUser(userBAuthId, `user-b-${randomUuid().slice(0, 8)}@test.example.com`);

    // Create institutions A, B, C
    const instAId = await createTestInstitution(`Inst A ${randomUuid().slice(0, 8)}`, `inst-a-${randomUuid().slice(0, 8)}`);
    const instBId = await createTestInstitution(`Inst B ${randomUuid().slice(0, 8)}`, `inst-b-${randomUuid().slice(0, 8)}`);
    const instCId = await createTestInstitution(`Inst C ${randomUuid().slice(0, 8)}`, `inst-c-${randomUuid().slice(0, 8)}`);

    // User A → A, User A → B, User B → C
    await createTestMembership(userAId, instAId, "active");
    await createTestMembership(userAId, instBId, "active");
    await createTestMembership(userBId, instCId, "active");

    // Discover User A's institutions
    trustedIdentity.current = { authUserId: userAAuthId };
    const resultA = await discoverInstitutions(userAId);
    expect(resultA).toHaveLength(2);
    const idsA = resultA.map((r) => r.id).sort();
    expect(idsA).toContain(instAId);
    expect(idsA).toContain(instBId);
    expect(idsA).not.toContain(instCId);

    // Discover User B's institutions
    trustedIdentity.current = { authUserId: userBAuthId };
    const resultB = await discoverInstitutions(userBId);
    expect(resultB).toHaveLength(1);
    expect(resultB[0]?.id).toBe(instCId);
  });

  it("zero memberships → empty array", async () => {
    const userAuthId = randomUuid();
    const userId = await createTestUser(userAuthId, `user-empty-${randomUuid().slice(0, 8)}@test.example.com`);

    const result = await discoverInstitutions(userId);
    expect(result).toEqual([]);
  });

  it("mixed statuses → selectable flag matches active+active only", async () => {
    const userAuthId = randomUuid();
    const userId = await createTestUser(userAuthId, `user-mixed-${randomUuid().slice(0, 8)}@test.example.com`);

    const instActiveId = await createTestInstitution(`Active ${randomUuid().slice(0, 8)}`, `active-${randomUuid().slice(0, 8)}`, "active");
    const instSuspendedId = await createTestInstitution(`Suspended Membership ${randomUuid().slice(0, 8)}`, `suspended-mem-${randomUuid().slice(0, 8)}`, "active");

    await createTestMembership(userId, instActiveId, "active");
    await createTestMembership(userId, instSuspendedId, "suspended");

    const result = await discoverInstitutions(userId);
    expect(result).toHaveLength(2);

    const activeInst = result.find((r) => r.id === instActiveId);
    expect(activeInst?.selectable).toBe(true);
    expect(activeInst?.institutionStatus).toBe("active");
    expect(activeInst?.membershipStatus).toBe("active");

    const suspendedInst = result.find((r) => r.id === instSuspendedId);
    expect(suspendedInst?.selectable).toBe(false);
    expect(suspendedInst?.institutionStatus).toBe("active");
    expect(suspendedInst?.membershipStatus).toBe("suspended");
  });

  it("invited membership → not selectable", async () => {
    const userAuthId = randomUuid();
    const userId = await createTestUser(userAuthId, `user-invited-${randomUuid().slice(0, 8)}@test.example.com`);

    const instId = await createTestInstitution(`Invited ${randomUuid().slice(0, 8)}`, `invited-${randomUuid().slice(0, 8)}`, "active");
    await createTestMembership(userId, instId, "invited");

    const result = await discoverInstitutions(userId);
    expect(result).toHaveLength(1);
    expect(result[0]?.selectable).toBe(false);
    expect(result[0]?.membershipStatus).toBe("invited");
  });
});

describe("FK constraint integrity", () => {
  it("application_users_auth_user_id_users_id_fk exists after all tests", async () => {
    await assertFKExists(dbClient!);
  });
});
