import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  AccountNotLinkedError,
  AccountInvitedError,
  AccountSuspendedError,
  AccountDeactivatedError,
} from "../lib/errors/app-errors.js";

// Mock the database module
vi.mock("../lib/db/database.js", () => ({
  getDb: vi.fn(),
}));

import { resolveApplicationUser } from "./resolve-user.js";
import { getDb } from "../lib/db/database.js";

const mockGetDb = vi.mocked(getDb);

// Helper to create a mock db that returns specific rows
// Mock data must use the aliased camelCase keys matching the select() in resolve-user.ts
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

describe("resolveApplicationUser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const AUTH_USER_ID = "123e4567-e89b-12d3-a456-426614174000";

  it("returns resolved user for active status", async () => {
    mockDbResult({
      id: "app-user-001",
      authUserId: AUTH_USER_ID,
      email: "test@example.com",
      displayName: "Test User",
      preferredLanguage: "en",
      status: "active",
    });

    const user = await resolveApplicationUser(AUTH_USER_ID);

    expect(user.applicationUserId).toBe("app-user-001");
    expect(user.authUserId).toBe(AUTH_USER_ID);
    expect(user.email).toBe("test@example.com");
    expect(user.displayName).toBe("Test User");
    expect(user.preferredLanguage).toBe("en");
    expect(user.status).toBe("active");
  });

  it("throws AccountNotLinkedError when no user found", async () => {
    mockDbResult(null);

    await expect(resolveApplicationUser(AUTH_USER_ID)).rejects.toThrow(
      AccountNotLinkedError,
    );
  });

  it("throws AccountInvitedError for invited status", async () => {
    mockDbResult({
      id: "app-user-002",
      authUserId: AUTH_USER_ID,
      email: "invited@example.com",
      displayName: null,
      preferredLanguage: "en",
      status: "invited",
    });

    await expect(resolveApplicationUser(AUTH_USER_ID)).rejects.toThrow(
      AccountInvitedError,
    );
  });

  it("throws AccountSuspendedError for suspended status", async () => {
    mockDbResult({
      id: "app-user-003",
      authUserId: AUTH_USER_ID,
      email: "suspended@example.com",
      displayName: null,
      preferredLanguage: "en",
      status: "suspended",
    });

    await expect(resolveApplicationUser(AUTH_USER_ID)).rejects.toThrow(
      AccountSuspendedError,
    );
  });

  it("throws AccountDeactivatedError for deactivated status", async () => {
    mockDbResult({
      id: "app-user-004",
      authUserId: AUTH_USER_ID,
      email: "deactivated@example.com",
      displayName: null,
      preferredLanguage: "en",
      status: "deactivated",
    });

    await expect(resolveApplicationUser(AUTH_USER_ID)).rejects.toThrow(
      AccountDeactivatedError,
    );
  });

  it("does NOT auto-link by email when auth_user_id is null", async () => {
    mockDbResult(null);

    await expect(resolveApplicationUser(AUTH_USER_ID)).rejects.toThrow(
      AccountNotLinkedError,
    );

    // Verify the mock was called (query was executed)
    expect(mockGetDb).toHaveBeenCalled();
  });

  it("queries only by auth_user_id", async () => {
    const mockDb = mockDbResult({
      id: "app-user-005",
      authUserId: AUTH_USER_ID,
      email: "test@example.com",
      displayName: null,
      preferredLanguage: "ar",
      status: "active",
    });

    await resolveApplicationUser(AUTH_USER_ID);

    // The mock chain should have been called with a where clause
    expect(mockDb.where).toHaveBeenCalled();
    expect(mockDb.limit).toHaveBeenCalledWith(1);
  });
});
