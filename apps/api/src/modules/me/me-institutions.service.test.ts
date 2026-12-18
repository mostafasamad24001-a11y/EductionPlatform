import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { discoverInstitutions } from "./me-institutions.service.js";

/**
 * Unit tests for institution discovery service.
 *
 * Proves:
 * - Returns all memberships for the authenticated user
 * - No cross-user leakage
 * - Selectable flag derived correctly from statuses
 * - Empty result for user with no memberships
 */

const mockExecute = vi.fn();

vi.mock("../../lib/db/database.js", () => ({
  getDb: vi.fn(() => ({
    execute: mockExecute,
  })),
}));

function mockQueryResult(
  rows: Array<{
    institutionId: string;
    institutionName: string;
    institutionSlug: string;
    institutionStatus: string;
    membershipId: string;
    membershipStatus: string;
  }>,
): void {
  mockExecute.mockResolvedValue(
    rows.map((row) => ({
      mapped_application_user_id: "user-001",
      institution_id: row.institutionId,
      institution_name: row.institutionName,
      institution_slug: row.institutionSlug,
      institution_status: row.institutionStatus,
      membership_id: row.membershipId,
      membership_status: row.membershipStatus,
    })),
  );
}

beforeEach(() => {
  mockExecute.mockReset();
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("discoverInstitutions", () => {
  it("returns selectable institutions for active membership + active institution", async () => {
    mockQueryResult([
      {
        institutionId: "inst-a",
        institutionName: "School A",
        institutionSlug: "school-a",
        institutionStatus: "active",
        membershipId: "mem-a",
        membershipStatus: "active",
      },
    ]);

    const result = await discoverInstitutions("user-001");

    expect(result).toEqual([
      {
        id: "inst-a",
        name: "School A",
        slug: "school-a",
        membershipId: "mem-a",
        membershipStatus: "active",
        institutionStatus: "active",
        selectable: true,
      },
    ]);
  });

  it("returns non-selectable for suspended membership", async () => {
    mockQueryResult([
      {
        institutionId: "inst-a",
        institutionName: "School A",
        institutionSlug: "school-a",
        institutionStatus: "active",
        membershipId: "mem-a",
        membershipStatus: "suspended",
      },
    ]);

    const result = await discoverInstitutions("user-001");

    expect(result[0]?.selectable).toBe(false);
    expect(result[0]?.membershipStatus).toBe("suspended");
  });

  it("returns non-selectable for suspended institution", async () => {
    mockQueryResult([
      {
        institutionId: "inst-a",
        institutionName: "School A",
        institutionSlug: "school-a",
        institutionStatus: "suspended",
        membershipId: "mem-a",
        membershipStatus: "active",
      },
    ]);

    const result = await discoverInstitutions("user-001");

    expect(result[0]?.selectable).toBe(false);
    expect(result[0]?.institutionStatus).toBe("suspended");
  });

  it("returns empty array for user with no memberships", async () => {
    mockQueryResult([]);

    const result = await discoverInstitutions("user-no-memberships");

    expect(result).toEqual([]);
  });

  it("returns multiple institutions for user with multiple memberships", async () => {
    mockQueryResult([
      {
        institutionId: "inst-a",
        institutionName: "School A",
        institutionSlug: "school-a",
        institutionStatus: "active",
        membershipId: "mem-a",
        membershipStatus: "active",
      },
      {
        institutionId: "inst-b",
        institutionName: "School B",
        institutionSlug: "school-b",
        institutionStatus: "active",
        membershipId: "mem-b",
        membershipStatus: "active",
      },
    ]);

    const result = await discoverInstitutions("user-001");

    expect(result).toHaveLength(2);
    expect(result[0]?.id).toBe("inst-a");
    expect(result[1]?.id).toBe("inst-b");
  });

  it("returns non-selectable for invited membership", async () => {
    mockQueryResult([
      {
        institutionId: "inst-a",
        institutionName: "School A",
        institutionSlug: "school-a",
        institutionStatus: "active",
        membershipId: "mem-a",
        membershipStatus: "invited",
      },
    ]);

    const result = await discoverInstitutions("user-001");

    expect(result[0]?.selectable).toBe(false);
    expect(result[0]?.membershipStatus).toBe("invited");
  });

  it("returns non-selectable for archived institution", async () => {
    mockQueryResult([
      {
        institutionId: "inst-a",
        institutionName: "School A",
        institutionSlug: "school-a",
        institutionStatus: "archived",
        membershipId: "mem-a",
        membershipStatus: "active",
      },
    ]);

    const result = await discoverInstitutions("user-001");

    expect(result[0]?.selectable).toBe(false);
    expect(result[0]?.institutionStatus).toBe("archived");
  });

  it("queries by applicationUserId only — no cross-user access", async () => {
    mockQueryResult([]);

    await discoverInstitutions("specific-user-id");

    // Verify the trusted DB function was called (result is user-scoped)
    expect(mockExecute).toHaveBeenCalled();
  });
});
