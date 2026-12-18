/**
 * Platform Administrator bootstrap — database integration tests.
 *
 * Frozen inventory: PLATFORM-ADMIN-PLAN.md §37 (10 tests).
 * Covers the operator seed contract (§6/§17.4) plus the two schema constraints
 * §31 explicitly requires us to prove.
 *
 * The five pre-existing lifecycle tests (create / duplicate / active->revoked /
 * revoked->active / invalid status) live in platform-admin.db.test.ts and are
 * intentionally not duplicated here.
 *
 * Every test owns its fixtures (unique email, per-user scoped assertions) so the
 * file is order-independent and safe alongside parallel test files.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq, isNull } from "drizzle-orm";
import {
  closeTestDb,
  getPostgresDriverError,
  getTestDb,
  randomUuid,
} from "./helpers.js";
import { application_users } from "../src/schema/application-users.js";
import { platform_administrators } from "../src/schema/platform-administrators.js";
import {
  PLATFORM_ADMIN_APPLICATION_USER_ID_ENV,
  PlatformAdminSeedError,
  readPlatformAdminApplicationUserId,
  runPlatformAdminSeed,
} from "../src/seeds/platform-admin-seed.js";
import type {
  PlatformAdminSeedErrorCode,
  PlatformAdminSeedResult,
} from "../src/seeds/platform-admin-seed.js";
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

function captureFailureSync(work: () => unknown): unknown {
  try {
    work();
    return undefined;
  } catch (err) {
    return err;
  }
}

async function captureFailure(work: () => PromiseLike<unknown>): Promise<unknown> {
  try {
    await work();
    return undefined;
  } catch (err) {
    return err;
  }
}

function expectSeedErrorCode(err: unknown, code: PlatformAdminSeedErrorCode): void {
  expect(err).toBeInstanceOf(PlatformAdminSeedError);
  expect((err as PlatformAdminSeedError).code).toBe(code);
}

function sqlErrorCode(err: unknown, code: string): void {
  expect(err).toBeInstanceOf(Error);
  expect(
    String((getPostgresDriverError(err) as { code?: unknown }).code),
  ).toBe(code);
}

async function createUser(status: "active" | "suspended"): Promise<string> {
  const [user] = await db
    .insert(application_users)
    .values({
      email: `pa-lifecycle-${randomUuid().slice(0, 8)}@test.example.com`,
      status,
    })
    .returning();
  createdUserIds.push(user.id);
  return user.id;
}

async function rowsForUser(userId: string): Promise<(typeof platform_administrators.$inferSelect)[]> {
  return db
    .select()
    .from(platform_administrators)
    .where(eq(platform_administrators.user_id, userId));
}

/** Mirrors the CLI composition: env read first, then the bootstrap transaction. */
function runSeedFromEnv(env: Record<string, string | undefined>): Promise<PlatformAdminSeedResult> {
  return runPlatformAdminSeed(db, readPlatformAdminApplicationUserId(env));
}

describe("Platform Administrator bootstrap lifecycle", () => {
  it("seed: missing PLATFORM_ADMIN_APPLICATION_USER_ID env -> PLATFORM_ADMIN_SEED_ENV_MISSING, no row written", async () => {
    const userId = await createUser("active");
    expect(await rowsForUser(userId)).toHaveLength(0);

    const err = captureFailureSync(() => runSeedFromEnv({}));
    expectSeedErrorCode(err, "PLATFORM_ADMIN_SEED_ENV_MISSING");

    expect(await rowsForUser(userId)).toHaveLength(0);
  });

  it("seed: malformed PLATFORM_ADMIN_APPLICATION_USER_ID env -> PLATFORM_ADMIN_SEED_INVALID_USER_ID, no row written", async () => {
    const userId = await createUser("active");

    const err = captureFailureSync(() =>
      runSeedFromEnv({ [PLATFORM_ADMIN_APPLICATION_USER_ID_ENV]: "not-a-uuid" }),
    );
    expectSeedErrorCode(err, "PLATFORM_ADMIN_SEED_INVALID_USER_ID");

    expect(await rowsForUser(userId)).toHaveLength(0);
  });

  it("seed: target application user missing -> PLATFORM_ADMIN_SEED_TARGET_MISSING, no row written", async () => {
    const missingUserId = randomUuid();

    const err = await captureFailure(() => runPlatformAdminSeed(db, missingUserId));
    expectSeedErrorCode(err, "PLATFORM_ADMIN_SEED_TARGET_MISSING");

    const [target] = await db
      .select()
      .from(application_users)
      .where(eq(application_users.id, missingUserId));
    expect(target).toBeUndefined();
    expect(await rowsForUser(missingUserId)).toHaveLength(0);
  });

  it("seed: target application user not active -> PLATFORM_ADMIN_SEED_TARGET_INACTIVE, no row written", async () => {
    const userId = await createUser("suspended");

    const err = await captureFailure(() => runPlatformAdminSeed(db, userId));
    expectSeedErrorCode(err, "PLATFORM_ADMIN_SEED_TARGET_INACTIVE");

    expect(await rowsForUser(userId)).toHaveLength(0);
  });

  it("seed: no existing row -> inserts an active platform administrator", async () => {
    const userId = await createUser("active");

    const result = await runPlatformAdminSeed(db, userId);

    expect(result.outcome).toBe("created");
    const rows = await rowsForUser(userId);
    expect(rows).toHaveLength(1);
    createdAdminIds.push(rows[0].id);
    expect(rows[0].id).toBe(result.administratorId);
    expect(rows[0].user_id).toBe(userId);
    expect(rows[0].status).toBe("active");
    expect(rows[0].granted_at).not.toBeNull();
    expect(rows[0].revoked_at).toBeNull();
  });

  it("seed: revoked row -> reactivates the same row (active, granted_at refreshed, revoked_at cleared)", async () => {
    const userId = await createUser("active");
    const staleGrantedAt = new Date(Date.now() - 120_000);
    const [seeded] = await db
      .insert(platform_administrators)
      .values({
        user_id: userId,
        status: "revoked",
        granted_at: staleGrantedAt,
        revoked_at: new Date(),
      })
      .returning();
    createdAdminIds.push(seeded.id);

    const result = await runPlatformAdminSeed(db, userId);

    expect(result.outcome).toBe("reactivated");
    expect(result.administratorId).toBe(seeded.id);

    const rows = await rowsForUser(userId);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(seeded.id);
    expect(rows[0].status).toBe("active");
    expect(rows[0].revoked_at).toBeNull();
    expect(rows[0].granted_at.getTime()).toBeGreaterThan(staleGrantedAt.getTime());
  });

  it("seed: already-active row -> no-op success (id, status and timestamps unchanged)", async () => {
    const userId = await createUser("active");
    const [seeded] = await db
      .insert(platform_administrators)
      .values({ user_id: userId })
      .returning();
    createdAdminIds.push(seeded.id);

    const before = (await rowsForUser(userId))[0];

    const result = await runPlatformAdminSeed(db, userId);

    expect(result.outcome).toBe("already-active");
    expect(result.administratorId).toBe(seeded.id);

    const after = (await rowsForUser(userId))[0];
    expect(after.id).toBe(before.id);
    expect(after.status).toBe("active");
    expect(after.granted_at.getTime()).toBe(before.granted_at.getTime());
    expect(after.revoked_at).toBeNull();
    expect(after.updated_at.getTime()).toBe(before.updated_at.getTime());
  });

  it("seed: second full run is idempotent (one row, same id, counts stable)", async () => {
    const userId = await createUser("active");

    const first = await runPlatformAdminSeed(db, userId);
    const second = await runPlatformAdminSeed(db, userId);

    expect(first.outcome).toBe("created");
    expect(second.outcome).toBe("already-active");
    expect(second.administratorId).toBe(first.administratorId);

    const rows = await rowsForUser(userId);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(first.administratorId);
    expect(rows[0].status).toBe("active");
    expect(rows[0].user_id).toBe(userId);
    createdAdminIds.push(rows[0].id);
  });

  it("schema: platform_administrators.user_id ON DELETE RESTRICT keeps the referenced row", async () => {
    const userId = await createUser("active");
    const [admin] = await db
      .insert(platform_administrators)
      .values({ user_id: userId })
      .returning();
    createdAdminIds.push(admin.id);

    const err = await captureFailure(() =>
      db.delete(application_users).where(eq(application_users.id, userId)),
    );
    // PostgreSQL 18 reports an ON DELETE RESTRICT failure as 23001
    // (restrict_violation); older versions reported 23503.
    sqlErrorCode(err, "23001");

    const [stillThere] = await db
      .select()
      .from(application_users)
      .where(eq(application_users.id, userId));
    expect(stillThere).toBeDefined();
    expect(await rowsForUser(userId)).toHaveLength(1);
  });

  it("schema: platform_administrators.user_id NOT NULL rejects a NULL insert", async () => {
    const err = await captureFailure(() =>
      db
        .insert(platform_administrators)
        .values({ user_id: null as unknown as string }),
    );
    sqlErrorCode(err, "23502");

    const nullRows = await db
      .select()
      .from(platform_administrators)
      .where(isNull(platform_administrators.user_id));
    expect(nullRows).toHaveLength(0);
  });
});
