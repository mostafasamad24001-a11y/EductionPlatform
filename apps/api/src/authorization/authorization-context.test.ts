import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { resolveMembershipAuthorization } from "./authorization-context.js";

// ---------------------------------------------------------------------------
// Mock DB
// ---------------------------------------------------------------------------

const { mockGetDb } = vi.hoisted(() => ({
  mockGetDb: vi.fn(),
}));

vi.mock("../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
}));

describe("resolveMembershipAuthorization", () => {
  const MEMBERSHIP_ID = "membership-001";

  function mockDbQuery(rows: Array<{ roleKey: string; permissionKey: string }>) {
    const dbRows = rows.map(({ roleKey, permissionKey }) => ({
      role_key: roleKey,
      permission_key: permissionKey,
    }));
    mockGetDb.mockReturnValue({
      execute: vi.fn().mockResolvedValue(dbRows),
    });
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("student role → 9 unique permissions", async () => {
    mockDbQuery([
      { roleKey: "student", permissionKey: "users.read" },
      { roleKey: "student", permissionKey: "assignments.read" },
      { roleKey: "student", permissionKey: "assignments.submit" },
      { roleKey: "student", permissionKey: "assessments.read" },
      { roleKey: "student", permissionKey: "assessments.take" },
      { roleKey: "student", permissionKey: "grades.read_own" },
      { roleKey: "student", permissionKey: "content.read" },
      { roleKey: "student", permissionKey: "timetable.read" },
      { roleKey: "student", permissionKey: "notifications.read" },
    ]);

    const ctx = await resolveMembershipAuthorization(MEMBERSHIP_ID);

    expect(ctx.roles).toEqual(["student"]);
    expect(ctx.permissions.size).toBe(9);
    expect(ctx.permissions.has("users.read")).toBe(true);
    expect(ctx.permissions.has("assignments.submit")).toBe(true);
  });

  it("teacher role → 16 unique permissions", async () => {
    const teacherPerms = [
      "users.read",
      "institutions.read",
      "memberships.read",
      "attendance.read",
      "attendance.record",
      "assignments.read",
      "assignments.manage",
      "assessments.read",
      "assessments.manage",
      "grades.read_authorized",
      "grades.manage",
      "content.read",
      "content.manage",
      "timetable.read",
      "notifications.read",
      "reports.read",
    ];
    mockDbQuery(teacherPerms.map((pk) => ({ roleKey: "teacher", permissionKey: pk })));

    const ctx = await resolveMembershipAuthorization(MEMBERSHIP_ID);

    expect(ctx.roles).toEqual(["teacher"]);
    expect(ctx.permissions.size).toBe(16);
  });

  it("admin role → 21 unique permissions", async () => {
    const adminPerms = [
      "users.read",
      "users.manage",
      "institutions.read",
      "institutions.manage",
      "memberships.read",
      "memberships.manage",
      "attendance.read",
      "attendance.record",
      "assignments.read",
      "assignments.manage",
      "assessments.read",
      "assessments.manage",
      "grades.read_authorized",
      "grades.manage",
      "content.read",
      "content.manage",
      "timetable.read",
      "timetable.manage",
      "notifications.read",
      "notifications.manage",
      "reports.read",
    ];
    mockDbQuery(adminPerms.map((pk) => ({ roleKey: "admin", permissionKey: pk })));

    const ctx = await resolveMembershipAuthorization(MEMBERSHIP_ID);

    expect(ctx.roles).toEqual(["admin"]);
    expect(ctx.permissions.size).toBe(21);
  });

  it("student + teacher same membership → 19 unique permissions, 2 roles", async () => {
    const shared = ["users.read", "assignments.read", "assessments.read", "content.read", "timetable.read", "notifications.read"];
    const studentOnly = ["assignments.submit", "assessments.take", "grades.read_own"];
    const teacherOnly = [
      "institutions.read",
      "memberships.read",
      "attendance.read",
      "attendance.record",
      "assignments.manage",
      "assessments.manage",
      "grades.read_authorized",
      "grades.manage",
      "content.manage",
      "reports.read",
    ];

    const rows = [
      ...shared.map((pk) => ({ roleKey: "student", permissionKey: pk })),
      ...studentOnly.map((pk) => ({ roleKey: "student", permissionKey: pk })),
      ...shared.map((pk) => ({ roleKey: "teacher", permissionKey: pk })),
      ...teacherOnly.map((pk) => ({ roleKey: "teacher", permissionKey: pk })),
    ];
    mockDbQuery(rows);

    const ctx = await resolveMembershipAuthorization(MEMBERSHIP_ID);

    expect(ctx.roles.length).toBe(2);
    expect(ctx.roles).toContain("student");
    expect(ctx.roles).toContain("teacher");
    // shared + studentOnly + teacherOnly = 6 + 3 + 10 = 19
    expect(ctx.permissions.size).toBe(19);
  });

  it("zero roles → empty arrays/sets", async () => {
    mockDbQuery([]);

    const ctx = await resolveMembershipAuthorization(MEMBERSHIP_ID);

    expect(ctx.roles).toEqual([]);
    expect(ctx.permissions.size).toBe(0);
  });

  it("deduplicates roles from JOIN results", async () => {
    mockDbQuery([
      { roleKey: "student", permissionKey: "users.read" },
      { roleKey: "student", permissionKey: "content.read" },
    ]);

    const ctx = await resolveMembershipAuthorization(MEMBERSHIP_ID);

    expect(ctx.roles).toEqual(["student"]);
    expect(ctx.roles.length).toBe(1);
  });

  it("deduplicates permissions across roles (shared permissions)", async () => {
    mockDbQuery([
      { roleKey: "student", permissionKey: "users.read" },
      { roleKey: "teacher", permissionKey: "users.read" },
      { roleKey: "teacher", permissionKey: "content.manage" },
    ]);

    const ctx = await resolveMembershipAuthorization(MEMBERSHIP_ID);

    expect(ctx.permissions.size).toBe(2);
    expect(ctx.permissions.has("users.read")).toBe(true);
    expect(ctx.permissions.has("content.manage")).toBe(true);
  });

  it("unknown permission key from DB → throws (fail closed)", async () => {
    mockDbQuery([
      { roleKey: "student", permissionKey: "users.read" },
      { roleKey: "student", permissionKey: "unknown.permission" },
    ]);

    await expect(
      resolveMembershipAuthorization(MEMBERSHIP_ID),
    ).rejects.toThrow();
  });
});
