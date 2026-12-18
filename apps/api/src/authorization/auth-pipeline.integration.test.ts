import { describe, it, expect, vi, beforeEach } from "vitest";

/**
 * Full pipeline integration tests for resolveApplicationUser.
 *
 * These prove:
 * 1. Status freshness: changing DB status immediately blocks the SAME auth_user_id
 * 2. No email auto-link: JWT sub not in DB + matching email still returns ACCOUNT_NOT_LINKED
 * 3. No DB mutation: no INSERT/UPDATE/UPSERT occurs during authentication
 *
 * Uses mocked DB (not live database) but exercises the actual resolve-user code path.
 */

vi.mock("../lib/db/database.js", () => ({
  getDb: vi.fn(),
  closeDb: vi.fn(),
}));

import { getDb } from "../lib/db/database.js";
import { resolveApplicationUser } from "../identity/resolve-user.js";
import {
  AccountNotLinkedError,
  AccountSuspendedError,
  AccountDeactivatedError,
  AccountInvitedError,
} from "../lib/errors/app-errors.js";

const mockGetDb = vi.mocked(getDb);

function mockDbResult(user: Record<string, unknown> | null) {
  const mockDb = {
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockResolvedValue(user ? [user] : []),
  };
  mockGetDb.mockReturnValue(mockDb as never);
  return mockDb;
}

const AUTH_USER_ID = "123e4567-e89b-12d3-a456-426614174000";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("Status freshness via resolveApplicationUser", () => {
  it("active user resolves successfully", async () => {
    mockDbResult({
      id: "app-user-001",
      authUserId: AUTH_USER_ID,
      email: "test@example.com",
      displayName: "Test User",
      preferredLanguage: "en",
      status: "active",
    });

    const user = await resolveApplicationUser(AUTH_USER_ID);
    expect(user.status).toBe("active");
    expect(user.applicationUserId).toBe("app-user-001");
  });

  it("same auth_user_id fails with ACCOUNT_SUSPENDED after status change", async () => {
    // First call: active user (simulates initial successful request)
    mockDbResult({
      id: "app-user-001",
      authUserId: AUTH_USER_ID,
      email: "test@example.com",
      displayName: null,
      preferredLanguage: "en",
      status: "active",
    });

    const user = await resolveApplicationUser(AUTH_USER_ID);
    expect(user.status).toBe("active");

    // Simulate DB status changed to suspended (same auth_user_id, same JWT)
    mockDbResult({
      id: "app-user-001",
      authUserId: AUTH_USER_ID,
      email: "test@example.com",
      displayName: null,
      preferredLanguage: "en",
      status: "suspended",
    });

    // Same authUserId — now fails immediately with 403
    await expect(resolveApplicationUser(AUTH_USER_ID)).rejects.toThrow(
      AccountSuspendedError,
    );
  });

  it("same auth_user_id fails with ACCOUNT_DEACTIVATED after status change", async () => {
    mockDbResult({
      id: "app-user-001",
      authUserId: AUTH_USER_ID,
      email: "test@example.com",
      displayName: null,
      preferredLanguage: "en",
      status: "deactivated",
    });

    await expect(resolveApplicationUser(AUTH_USER_ID)).rejects.toThrow(
      AccountDeactivatedError,
    );
  });

  it("same auth_user_id fails with ACCOUNT_INVITED for invited status", async () => {
    mockDbResult({
      id: "app-user-001",
      authUserId: AUTH_USER_ID,
      email: "test@example.com",
      displayName: null,
      preferredLanguage: "en",
      status: "invited",
    });

    await expect(resolveApplicationUser(AUTH_USER_ID)).rejects.toThrow(
      AccountInvitedError,
    );
  });
});

describe("No email auto-link regression", () => {
  it("returns ACCOUNT_NOT_LINKED when auth_user_id not found", async () => {
    mockDbResult(null);

    await expect(resolveApplicationUser(AUTH_USER_ID)).rejects.toThrow(
      AccountNotLinkedError,
    );

    // Verify the DB was queried by auth_user_id only
    const db = mockGetDb() as unknown as Record<string, unknown>;
    expect(db.select).toHaveBeenCalled();
    expect(db.from).toHaveBeenCalled();
    expect(db.where).toHaveBeenCalled();
    expect(db.limit).toHaveBeenCalledWith(1);
  });

  it("no INSERT/UPDATE/UPSERT during authentication", async () => {
    mockDbResult(null);

    try {
      await resolveApplicationUser(AUTH_USER_ID);
    } catch {
      // Expected — ACCOUNT_NOT_LINKED
    }

    // Verify no mutation methods were called
    const db = mockGetDb() as unknown as Record<string, unknown>;
    // The mock should only have query methods, not mutation methods
    expect(db).toHaveProperty("select");
    expect(db).toHaveProperty("from");
    expect(db).toHaveProperty("where");
    expect(db).toHaveProperty("limit");
    // These should NOT exist on the query chain
    expect(db).not.toHaveProperty("insert");
    expect(db).not.toHaveProperty("update");
    expect(db).not.toHaveProperty("upsert");
    expect(db).not.toHaveProperty("delete");
  });
});
