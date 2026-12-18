import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  parseInstitutionId,
  resolveTenantContext,
} from "./tenant-context.js";
import {
  InstitutionContextRequiredError,
  InvalidInstitutionContextError,
  InstitutionAccessDeniedError,
  InstitutionSuspendedError,
  InstitutionArchivedError,
  MembershipInvitedError,
  MembershipSuspendedError,
  MembershipArchivedError,
} from "../lib/errors/app-errors.js";

// ---------------------------------------------------------------------------
// parseInstitutionId — pure function, no DB
// ---------------------------------------------------------------------------

describe("parseInstitutionId", () => {
  it("valid UUID → normalized lowercase", () => {
    const result = parseInstitutionId(
      "550E8400-E29B-41D4-A716-446655440000",
    );
    expect(result).toBe("550e8400-e29b-41d4-a716-446655440000");
  });

  it("missing header → INSTITUTION_CONTEXT_REQUIRED", () => {
    expect(() => parseInstitutionId(undefined)).toThrow(
      InstitutionContextRequiredError,
    );
  });

  it("empty string → INSTITUTION_CONTEXT_REQUIRED", () => {
    expect(() => parseInstitutionId("")).toThrow(
      InstitutionContextRequiredError,
    );
  });

  it("whitespace only → INSTITUTION_CONTEXT_REQUIRED", () => {
    expect(() => parseInstitutionId("   ")).toThrow(
      InstitutionContextRequiredError,
    );
  });

  it("malformed UUID → INVALID_INSTITUTION_CONTEXT", () => {
    expect(() => parseInstitutionId("not-a-uuid")).toThrow(
      InvalidInstitutionContextError,
    );
  });

  it("UUID without dashes → INVALID_INSTITUTION_CONTEXT", () => {
    expect(() => parseInstitutionId("550e8400e29b41d4a716446655440000")).toThrow(
      InvalidInstitutionContextError,
    );
  });

  it("trailing whitespace around valid UUID → accepted", () => {
    const result = parseInstitutionId(
      "  550e8400-e29b-41d4-a716-446655440000  ",
    );
    expect(result).toBe("550e8400-e29b-41d4-a716-446655440000");
  });

  it("uppercase UUID → normalized to lowercase", () => {
    const result = parseInstitutionId(
      "550E8400-E29B-41D4-A716-446655440000",
    );
    expect(result).toBe("550e8400-e29b-41d4-a716-446655440000");
  });
});

// ---------------------------------------------------------------------------
// resolveTenantContext — mocked DB
// ---------------------------------------------------------------------------

const { mockGetDb } = vi.hoisted(() => ({
  mockGetDb: vi.fn(),
}));

vi.mock("../lib/db/database.js", () => ({
  getDb: (...args: unknown[]) => mockGetDb(...args),
}));

describe("resolveTenantContext", () => {
  const APP_USER_ID = "app-user-001";
  const INST_ID = "550e8400-e29b-41d4-a716-446655440000";

  function mockDbQuery(
    result: Record<string, unknown> | null,
    recheck: "active" | "role-lost" | "membership-revoked" = "active",
  ) {
    const execute = vi.fn();
    if (!result) {
      execute.mockResolvedValueOnce([]);
    } else {
      const tenantRow = {
        institution_id: result["institutionId"],
        institution_name: result["institutionName"],
        institution_slug: result["institutionSlug"],
        institution_status: result["institutionStatus"],
        membership_id: result["membershipId"],
        membership_status: result["membershipStatus"],
        enabled_features: ["announcements", "reports", "content"],
      };
      execute
        .mockResolvedValueOnce([tenantRow])
        .mockResolvedValueOnce([{ application_user_id: APP_USER_ID }])
        .mockResolvedValueOnce([{ request_role: "authenticated" }])
        .mockResolvedValueOnce([tenantRow])
        // applyValidatedTenantContext independently checks role + membership.
        .mockResolvedValueOnce([
          { request_role: recheck === "role-lost" ? null : "authenticated" },
        ])
        .mockResolvedValueOnce(recheck === "membership-revoked" ? [] : [tenantRow])
        .mockResolvedValueOnce([]);
    }
    mockGetDb.mockReturnValue({ execute });
    return execute;
  }

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("active institution + active membership → success", async () => {
    const execute = mockDbQuery({
      membershipId: "550e8400-e29b-41d4-a716-446655440001",
      membershipStatus: "active",
      institutionId: INST_ID,
      institutionName: "Test School",
      institutionSlug: "test-school",
      institutionStatus: "active",
    });

    const ctx = await resolveTenantContext(APP_USER_ID, INST_ID);

    expect(ctx.institution.id).toBe(INST_ID);
    expect(ctx.institution.name).toBe("Test School");
    expect(ctx.institution.slug).toBe("test-school");
    expect(ctx.membership.id).toBe("550e8400-e29b-41d4-a716-446655440001");
    expect(ctx.membership.status).toBe("active");
    expect(execute).toHaveBeenCalledTimes(7);
  });

  it.each(["role-lost", "membership-revoked"] as const)(
    "fails closed when the second validation detects %s",
    async (recheck) => {
      const execute = mockDbQuery({
        membershipId: "550e8400-e29b-41d4-a716-446655440001",
        membershipStatus: "active",
        institutionId: INST_ID,
        institutionName: "Test School",
        institutionSlug: "test-school",
        institutionStatus: "active",
      }, recheck);

      await expect(resolveTenantContext(APP_USER_ID, INST_ID))
        .rejects.toThrow(InstitutionAccessDeniedError);
      // No set_config: tenant authority was never installed.
      expect(execute).toHaveBeenCalledTimes(recheck === "role-lost" ? 5 : 6);
    },
  );

  it("no row (nonexistent institution or no membership) → INSTITUTION_ACCESS_DENIED", async () => {
    mockDbQuery(null);

    await expect(
      resolveTenantContext(APP_USER_ID, INST_ID),
    ).rejects.toThrow(InstitutionAccessDeniedError);
  });

  it("institution suspended → INSTITUTION_SUSPENDED", async () => {
    mockDbQuery({
      membershipId: "550e8400-e29b-41d4-a716-446655440001",
      membershipStatus: "active",
      institutionId: INST_ID,
      institutionName: "Suspended School",
      institutionSlug: "suspended-school",
      institutionStatus: "suspended",
    });

    await expect(
      resolveTenantContext(APP_USER_ID, INST_ID),
    ).rejects.toThrow(InstitutionSuspendedError);
  });

  it("institution archived → INSTITUTION_ARCHIVED", async () => {
    mockDbQuery({
      membershipId: "550e8400-e29b-41d4-a716-446655440001",
      membershipStatus: "active",
      institutionId: INST_ID,
      institutionName: "Archived School",
      institutionSlug: "archived-school",
      institutionStatus: "archived",
    });

    await expect(
      resolveTenantContext(APP_USER_ID, INST_ID),
    ).rejects.toThrow(InstitutionArchivedError);
  });

  it("membership invited → MEMBERSHIP_INVITED", async () => {
    mockDbQuery({
      membershipId: "550e8400-e29b-41d4-a716-446655440001",
      membershipStatus: "invited",
      institutionId: INST_ID,
      institutionName: "Test School",
      institutionSlug: "test-school",
      institutionStatus: "active",
    });

    await expect(
      resolveTenantContext(APP_USER_ID, INST_ID),
    ).rejects.toThrow(MembershipInvitedError);
  });

  it("membership suspended → MEMBERSHIP_SUSPENDED", async () => {
    mockDbQuery({
      membershipId: "550e8400-e29b-41d4-a716-446655440001",
      membershipStatus: "suspended",
      institutionId: INST_ID,
      institutionName: "Test School",
      institutionSlug: "test-school",
      institutionStatus: "active",
    });

    await expect(
      resolveTenantContext(APP_USER_ID, INST_ID),
    ).rejects.toThrow(MembershipSuspendedError);
  });

  it("membership archived → MEMBERSHIP_ARCHIVED", async () => {
    mockDbQuery({
      membershipId: "550e8400-e29b-41d4-a716-446655440001",
      membershipStatus: "archived",
      institutionId: INST_ID,
      institutionName: "Test School",
      institutionSlug: "test-school",
      institutionStatus: "active",
    });

    await expect(
      resolveTenantContext(APP_USER_ID, INST_ID),
    ).rejects.toThrow(MembershipArchivedError);
  });
});
