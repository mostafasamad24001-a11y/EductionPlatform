import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import { application_users, platform_administrators } from "@education-template/database/schema";
import {
  closeTestDb,
  getTestDb,
  randomUuid,
  uniqueEmail,
} from "@education-template/database/tests/helpers";
import { platformAdminService } from "./platform-admin.service.js";
import { PlatformAdminAlreadyActiveError } from "../../lib/errors/app-errors.js";
import { getPostgresError, mapPgError } from "../../lib/errors/map-pg-error.js";
import {
  cleanupDisposableAuthUsersFromDb,
  createTrustedRequestDbProxy,
  insertDisposableAuthUser,
  type TrustedRequestIdentity,
} from "../../test-helpers/live-db.fixture.js";

/**
 * Platform administrator lifecycle concurrency proofs — plan §38.3.
 *
 * Real PostgreSQL via getTestDb(); the service reads the same handle through
 * the mocked `getDb`. Concurrency is genuine: every race is issued with
 * Promise.all / Promise.allSettled into the real transactional code. No sleep,
 * no sequential await ordering, no artificial delay.
 *
 * @see PLATFORM-ADMIN-PLAN.md §10 (concurrency model), §17 (transactions)
 */
let db: PostgresJsDatabase<typeof schema>;
let trustedDb: PostgresJsDatabase<typeof schema>;

const { trustedIdentity } = vi.hoisted(() => ({
  trustedIdentity: { current: null as TrustedRequestIdentity | null },
}));

vi.mock("../../lib/db/database.js", () => ({
  getDb: () => trustedDb,
  closeDb: vi.fn(),
}));

const userIds: string[] = [];
const authUserIds: string[] = [];
const userAuthSubjects = new Map<string, string>();
let operatorUserId: string;

beforeAll(async () => {
  db = getTestDb();
  trustedDb = createTrustedRequestDbProxy(
    db,
    () => {
      if (!trustedIdentity.current) {
        throw new Error("Trusted request identity was not established");
      }
      return trustedIdentity.current;
    },
  );
  // This file proves platform-wide "last active administrator" semantics, so
  // it must own the active set. Earlier live-DB files can leave active rows in
  // the shared disposable database when their cleanup is interrupted; revoke
  // them as fixture setup rather than waiting for them to disappear.
  await revokeAllActiveRows();
  const operator = await createAdmin("active");
  operatorUserId = operator.userId;
});

beforeEach(async () => {
  // Test 3 intentionally revokes every active row it owns. Re-arm the operator
  // before each later test so a failure there cannot cascade into the rest.
  await reactivateOperator();
  useOperator();
});

afterAll(async () => {
  if (userIds.length) {
    await db
      .delete(platform_administrators)
      .where(inArray(platform_administrators.user_id, userIds));
    await db.delete(application_users).where(inArray(application_users.id, userIds));
  }
  await cleanupDisposableAuthUsersFromDb(
    db as Parameters<typeof cleanupDisposableAuthUsersFromDb>[0],
    authUserIds,
  );
  await closeTestDb();
});

function useTrustedUser(userId: string): void {
  const authUserId = userAuthSubjects.get(userId);
  if (!authUserId) throw new Error("No trusted identity for platform administrator");
  trustedIdentity.current = { authUserId };
}

function useOperator(): void {
  useTrustedUser(operatorUserId);
}

async function reactivateOperator(): Promise<void> {
  await db
    .update(platform_administrators)
    .set({ status: "active", revoked_at: null, updated_at: new Date() })
    .where(eq(platform_administrators.user_id, operatorUserId));
}

async function createUser(): Promise<string> {
  const id = randomUuid();
  const authSubjectId = await insertDisposableAuthUser(
    db as Parameters<typeof insertDisposableAuthUser>[0],
  );
  await db
    .insert(application_users)
    .values({
      id,
      auth_user_id: authSubjectId,
      email: uniqueEmail("pa-conc"),
      status: "active",
    });
  userIds.push(id);
  authUserIds.push(authSubjectId);
  userAuthSubjects.set(id, authSubjectId);
  return id;
}

async function createAdmin(
  status: "active" | "revoked" = "active",
): Promise<{ adminId: string; userId: string }> {
  const userId = await createUser();
  const adminId = randomUuid();
  await db.insert(platform_administrators).values({
    id: adminId,
    user_id: userId,
    status,
    revoked_at: status === "revoked" ? new Date() : null,
  });
  return { adminId, userId };
}

async function countActiveFor(userIdsToCheck: string[]): Promise<number> {
  const rows = await db
    .select({ status: platform_administrators.status })
    .from(platform_administrators)
    .where(inArray(platform_administrators.user_id, userIdsToCheck));
  return rows.filter((row) => row.status === "active").length;
}

async function revokeAllActiveRows(): Promise<void> {
  await db
    .update(platform_administrators)
    .set({ status: "revoked", revoked_at: new Date(), updated_at: new Date() })
    .where(eq(platform_administrators.status, "active"));
}

/**
 * Deactivate every administrator this file created in an earlier test so a
 * later test can own the platform-wide active set.
 */
async function deactivateOwnActiveRows(): Promise<void> {
  if (userIds.length === 0) return;
  await db
    .update(platform_administrators)
    .set({ status: "revoked", revoked_at: new Date(), updated_at: new Date() })
    .where(
      and(
        inArray(platform_administrators.user_id, userIds),
        eq(platform_administrators.status, "active"),
      ),
    );
}

/**
 * The last-admin invariant is a platform-wide count, so the reciprocal-race
 * test is only meaningful while it owns the ENTIRE active set. Other API test
 * files (`platform-admin.live-db.integration.test.ts`) keep live active
 * fixtures in the same database while they run, so wait for the set to become
 * exclusive before issuing the race. This establishes the precondition — it is
 * not part of the race itself, which is still issued as a single Promise.all
 * with no ordering and no delay between the two calls.
 */
async function waitForExclusiveActiveSet(
  exemptUserIds: string[],
  timeoutMs = 8000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const active = await db
      .select({ id: platform_administrators.id, userId: platform_administrators.user_id })
      .from(platform_administrators)
      .where(eq(platform_administrators.status, "active"));
    const external = active.filter((row) => !exemptUserIds.includes(row.userId));
    if (external.length === 0) return;
    if (Date.now() > deadline) {
      throw new Error(
        `platform-wide active set not exclusive within ${timeoutMs}ms ` +
          `(${external.length} external active administrator(s) present)`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

function reasonOf(result: PromiseSettledResult<unknown>): { code?: string } {
  if (result.status !== "rejected") return {};
  const err = result.reason as { code?: string } | undefined;
  return { code: err?.code };
}

function lostActiveAdminStatus(result: PromiseSettledResult<unknown>): boolean {
  if (result.status !== "rejected") return false;
  const cause = (result.reason as { cause?: Error } | undefined)?.cause;
  return cause?.message === "active platform administrator required";
}

describe("platform administrator concurrency", () => {
  it("1: parallel grant of the same never-granted user → one created, one 409", async () => {
    const userId = await createUser();
    useOperator();

    const results = await Promise.allSettled([
      platformAdminService.grant({ applicationUserId: userId }),
      platformAdminService.grant({ applicationUserId: userId }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    const created = (fulfilled[0] as PromiseFulfilledResult<{ created: boolean }>)
      .value;
    expect(created.created).toBe(true);
    expect(reasonOf(rejected[0]!)).toEqual({
      code: "PLATFORM_ADMIN_ALREADY_ACTIVE",
    });

    const rows = await db
      .select({ id: platform_administrators.id })
      .from(platform_administrators)
      .where(inArray(platform_administrators.user_id, [userId]));
    expect(rows.length).toBe(1);
  });

  it("2: parallel revoke of the same target → one 200, one 409 ALREADY_REVOKED", async () => {
    const target = await createAdmin("active");
    const caller = await createAdmin("active");
    useOperator();

    const results = await Promise.allSettled([
      platformAdminService.revoke(target.adminId, caller.userId),
      platformAdminService.revoke(target.adminId, caller.userId),
    ]);

    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    const rejected = results.filter((r) => r.status === "rejected");
    expect(rejected.length).toBe(1);
    expect(reasonOf(rejected[0]!)).toEqual({
      code: "PLATFORM_ADMIN_ALREADY_REVOKED",
    });

    const rows = await db
      .select({ status: platform_administrators.status })
      .from(platform_administrators)
      .where(inArray(platform_administrators.user_id, [target.userId]));
    expect(rows[0]?.status).toBe("revoked");
  });

  it("3: reciprocal revoke race → one wins, the other 409 LAST_ACTIVE, active count never 0", async () => {
    await deactivateOwnActiveRows();
    const a = await createAdmin("active");
    const b = await createAdmin("active");
    await waitForExclusiveActiveSet([a.userId, b.userId]);

    useTrustedUser(a.userId);
    const revokeByA = platformAdminService.revoke(b.adminId, a.userId);
    useTrustedUser(b.userId);
    const revokeByB = platformAdminService.revoke(a.adminId, b.userId);
    const results = await Promise.allSettled([revokeByA, revokeByB]);

    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    const rejected = results.filter((r) => r.status === "rejected");
    expect(rejected.length).toBe(1);
    // The loser is rejected either by the last-active invariant or by the
    // DB-side active-admin check after the winner revoked its caller row.
    expect(
      reasonOf(rejected[0]!).code === "PLATFORM_ADMIN_LAST_ACTIVE" ||
        lostActiveAdminStatus(rejected[0]!),
    ).toBe(true);

    expect(await countActiveFor([a.userId, b.userId])).toBe(1);

    const rows = await db
      .select({
        status: platform_administrators.status,
        revokedAt: platform_administrators.revoked_at,
      })
      .from(platform_administrators)
      .where(inArray(platform_administrators.user_id, [a.userId, b.userId]));
    expect(rows.length).toBe(2);
    const revoked = rows.filter((row) => row.status === "revoked");
    const active = rows.filter((row) => row.status === "active");
    expect(revoked.length).toBe(1);
    expect(active.length).toBe(1);
    expect(revoked[0]?.revokedAt).not.toBeNull();
    expect(active[0]?.revokedAt).toBeNull();

    await reactivateOperator();
    useOperator();
  });

  it("4: concurrent regrant of one revoked row → exactly one regrant, one 409, one row", async () => {
    const target = await createAdmin("revoked");
    useOperator();

    const results = await Promise.allSettled([
      platformAdminService.grant({ applicationUserId: target.userId }),
      platformAdminService.grant({ applicationUserId: target.userId }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);
    expect(reasonOf(rejected[0]!)).toEqual({
      code: "PLATFORM_ADMIN_ALREADY_ACTIVE",
    });

    const regrant = (fulfilled[0] as PromiseFulfilledResult<{
      created: boolean;
      administrator: { id: string };
    }>).value;
    expect(regrant.created).toBe(false);
    expect(regrant.administrator.id).toBe(target.adminId);

    const rows = await db
      .select({
        id: platform_administrators.id,
        status: platform_administrators.status,
        revokedAt: platform_administrators.revoked_at,
      })
      .from(platform_administrators)
      .where(inArray(platform_administrators.user_id, [target.userId]));
    expect(rows.length).toBe(1);
    expect(rows[0]?.id).toBe(target.adminId);
    expect(rows[0]?.status).toBe("active");
    expect(rows[0]?.revokedAt).toBeNull();
  });

  it("5: regrant concurrent with revoke → one row, never half-populated timestamps", async () => {
    const target = await createAdmin("active");
    const other = await createAdmin("active");
    useOperator();

    await Promise.allSettled([
      platformAdminService.grant({ applicationUserId: target.userId }),
      platformAdminService.revoke(target.adminId, other.userId),
    ]);

    const rows = await db
      .select({
        status: platform_administrators.status,
        revokedAt: platform_administrators.revoked_at,
        grantedAt: platform_administrators.granted_at,
      })
      .from(platform_administrators)
      .where(inArray(platform_administrators.user_id, [target.userId]));
    expect(rows.length).toBe(1);

    const row = rows[0]!;
    expect(["active", "revoked"]).toContain(row.status);
    expect(row.grantedAt).toBeInstanceOf(Date);
    if (row.status === "active") {
      expect(row.revokedAt).toBeNull();
    } else {
      expect(row.revokedAt).not.toBeNull();
    }
  });

  it("6: unique-index backstop maps the driver error to PLATFORM_ADMIN_ALREADY_ACTIVE", async () => {
    const userId = await createUser();
    await db.insert(platform_administrators).values({
      user_id: userId,
      status: "active",
    });

    let driverError: unknown;
    try {
      await db.insert(platform_administrators).values({
        user_id: userId,
        status: "active",
      });
    } catch (error) {
      driverError = error;
    }

    expect(getPostgresError(driverError)).toMatchObject({
      code: "23505",
      constraint_name: "platform_administrators_user_id_active_idx",
    });

    let mapped: unknown = undefined;
    try {
      mapPgError(driverError);
    } catch (error) {
      mapped = error;
    }
    expect(mapped).toBeInstanceOf(PlatformAdminAlreadyActiveError);
    expect(mapped).toMatchObject({
      code: "PLATFORM_ADMIN_ALREADY_ACTIVE",
      statusCode: 409,
    });
  });

  it("7: grant interleaved with revoke → one row per user, never a duplicate", async () => {
    const target = await createAdmin("active");
    const caller = await createAdmin("active");
    const fresh = await createUser();
    useOperator();

    const results = await Promise.allSettled([
      platformAdminService.grant({ applicationUserId: fresh }),
      platformAdminService.revoke(target.adminId, caller.userId),
    ]);

    expect(results.map((r) => r.status)).toEqual(["fulfilled", "fulfilled"]);

    const rows = await db
      .select({
        userId: platform_administrators.user_id,
        status: platform_administrators.status,
        revokedAt: platform_administrators.revoked_at,
      })
      .from(platform_administrators)
      .where(inArray(platform_administrators.user_id, [target.userId, fresh]));
    expect(rows.length).toBe(2);
    expect(new Set(rows.map((row) => row.userId)).size).toBe(2);

    const targetRow = rows.find((row) => row.userId === target.userId);
    expect(targetRow?.status).toBe("revoked");
    expect(targetRow?.revokedAt).not.toBeNull();

    const freshRow = rows.find((row) => row.userId === fresh);
    expect(freshRow?.status).toBe("active");
    expect(freshRow?.revokedAt).toBeNull();

    const duplicates = await db
      .select({ userId: platform_administrators.user_id })
      .from(platform_administrators)
      .where(inArray(platform_administrators.user_id, userIds));
    const perUser = new Map<string, number>();
    for (const row of duplicates) {
      perUser.set(row.userId, (perUser.get(row.userId) ?? 0) + 1);
    }
    expect([...perUser.values()].every((value) => value === 1)).toBe(true);
  });
});
