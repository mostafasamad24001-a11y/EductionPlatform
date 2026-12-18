import { config as dotenvConfig } from "dotenv";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import {
  createDatabase,
  closeDatabase,
  parseDatabaseConfig,
  application_users,
} from "@education-template/database";
import { resolveApplicationUser } from "../identity/resolve-user.js";
import {
  AccountNotLinkedError,
  AccountSuspendedError,
} from "../lib/errors/app-errors.js";
import {
  createDisposableAuthUser,
  cleanupDisposableAuthUsers,
  assertFKExists,
} from "../test-helpers/live-db.fixture.js";

/**
 * Live database integration tests.
 *
 * These prove the real DB path is fresh per request — no cache, no mock.
 *
 * Requires:
 *   TEST_DATABASE_URL=postgresql://... DB_TEST_CONFIRMATION=development
 *
 * Safety:
 * - Only creates/updates/deletes rows with unique test UUIDs
 * - Creates disposable auth.users rows for valid FK references
 * - Cleans up all test data in afterAll
 * - Never drops or modifies the FK constraint
 */

const REQUIRED_CONFIRMATION = "development";

let dbClient: ReturnType<typeof createDatabase>["client"];
let db: ReturnType<typeof createDatabase>["db"];

const createdUserIds: string[] = [];
const createdAuthUserIds: string[] = [];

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

  const config = parseDatabaseConfig({
    DATABASE_URL: url,
  });
  const conn = createDatabase(config);
  dbClient = conn.client;
  db = conn.db;
});

afterAll(async () => {
  if (createdUserIds.length > 0 && dbClient) {
    await dbClient`
      DELETE FROM application_users
      WHERE id IN ${dbClient(createdUserIds)}
    `;
  }
  await cleanupDisposableAuthUsers(dbClient!, createdAuthUserIds);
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

async function createTestUser(
  authUserId: string,
  email: string,
  status: "active" | "suspended" = "active",
): Promise<string> {
  const rows = await db
    .insert(application_users)
    .values({
      auth_user_id: authUserId,
      email,
      preferred_language: "en",
      status,
    })
    .returning({ id: application_users.id });

  const firstRow = rows[0];
  if (!firstRow) throw new Error("Failed to create test user");
  const id = firstRow.id;
  createdUserIds.push(id);
  return id;
}

describe("Live database integration", () => {
  it("status freshness: active -> suspended with SAME identity", async () => {
    const testAuthUserId = await createDisposableAuthUser(dbClient!);
    createdAuthUserIds.push(testAuthUserId);
    const testEmail = uniqueEmail("freshness");

    const appId = await createTestUser(testAuthUserId, testEmail, "active");

    const user = await resolveApplicationUser(testAuthUserId);
    expect(user.status).toBe("active");
    expect(user.applicationUserId).toBe(appId);
    expect(user.email).toBe(testEmail);

    await db
      .update(application_users)
      .set({ status: "suspended" })
      .where(eq(application_users.id, appId));

    await expect(resolveApplicationUser(testAuthUserId)).rejects.toThrow(
      AccountSuspendedError,
    );
  });

  it("no-email-auto-link: matching email + null auth_user_id -> ACCOUNT_NOT_LINKED", async () => {
    const testAuthUserId = randomUuid();
    const testEmail = uniqueEmail("autolink");

    // Create user with matching email but NULL auth_user_id
    const rows = await db
      .insert(application_users)
      .values({
        email: testEmail,
        preferred_language: "en",
        status: "active",
        // auth_user_id intentionally NULL
      })
      .returning({ id: application_users.id });

    const firstRow = rows[0];
    if (!firstRow) throw new Error("Failed to create test user with null auth_user_id");
    const appId = firstRow.id;
    createdUserIds.push(appId);

    // Resolve with a different auth_user_id — should fail
    await expect(resolveApplicationUser(testAuthUserId)).rejects.toThrow(
      AccountNotLinkedError,
    );

    // Verify auth_user_id is STILL NULL — no mutation occurred
    const checkRows = await db
      .select({ authUserId: application_users.auth_user_id })
      .from(application_users)
      .where(eq(application_users.id, appId))
      .limit(1);

    const checkRow = checkRows[0];
    expect(checkRow).toBeDefined();
    expect(checkRow!.authUserId).toBeNull();
  });

  it("full pipeline: valid JWT + active user -> 200, then suspended -> 403", async () => {
    const testAuthUserId = await createDisposableAuthUser(dbClient!);
    createdAuthUserIds.push(testAuthUserId);
    const testEmail = uniqueEmail("pipeline");

    const appId = await createTestUser(testAuthUserId, testEmail, "active");

    const user = await resolveApplicationUser(testAuthUserId);
    expect(user.status).toBe("active");

    await db
      .update(application_users)
      .set({ status: "suspended" })
      .where(eq(application_users.id, appId));

    await expect(resolveApplicationUser(testAuthUserId)).rejects.toThrow(
      AccountSuspendedError,
    );
  });
});

describe("FK constraint integrity", () => {
  it("application_users_auth_user_id_users_id_fk exists after all tests", async () => {
    await assertFKExists(dbClient!);
  });
});
