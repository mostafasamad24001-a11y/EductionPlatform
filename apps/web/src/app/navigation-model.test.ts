import { describe, expect, it } from "vitest";
import {
  resolveNavigationModel,
  type NavigationModelContext,
} from "./navigation-model";

function makeContext(
  overrides: Partial<NavigationModelContext> = {},
): NavigationModelContext {
  const permissions = new Set<string>();
  return {
    hasTenant: true,
    tenantAuthorizationReady: true,
    can: (permission) => permissions.has(permission),
    featuresReady: true,
    features: {},
    platformAuthorizationReady: true,
    isPlatformAdmin: false,
    roles: [],
    ...overrides,
  };
}

function contextWithPermissions(
  permissions: readonly string[],
  overrides: Partial<NavigationModelContext> = {},
): NavigationModelContext {
  const permissionSet = new Set(permissions);
  return makeContext({
    can: (permission) => permissionSet.has(permission),
    ...overrides,
  });
}

describe("role-aware navigation model", () => {
  it("prioritizes learner tasks and only exposes destinations backed by permissions", () => {
    const groups = resolveNavigationModel(
      contextWithPermissions([
        "assignments.read",
        "assignments.submit",
        "assessments.read",
        "assessments.take",
        "grades.read_own",
        "timetable.read",
        "attendance.read",
        "notifications.read",
        "support.cases.create",
      ]),
    );

    expect(groups.map((group) => group.id)).toEqual(["workspace"]);
    expect(groups[0]?.items.map((item) => [item.id, item.to])).toEqual([
      ["dashboard", "/"],
      ["assignments", "/assignments"],
      ["assessments", "/assessments"],
      ["grades", "/grades"],
      ["timetable", "/timetable"],
      ["attendance", "/attendance"],
      ["notifications", "/notifications"],
      ["support", "/support"],
      ["appearance", "/preferences/appearance"],
    ]);
    expect(groups[0]?.items.some((item) => item.id === "tenantUsers")).toBe(
      false,
    );
  });

  it("prioritizes teaching operations and management routes for operational capabilities", () => {
    const groups = resolveNavigationModel(
      contextWithPermissions(
        [
          "timetable.read",
          "assignments.read",
          "assignments.manage",
          "assessments.read",
          "assessments.manage",
          "attendance.read",
          "attendance.record",
          "grades.read_authorized",
          "grades.manage",
          "academics.read",
          "content.read",
          "content.manage",
          "reports.read",
          "announcements.read",
          "notifications.read",
          "support.cases.create",
        ],
        {
        features: {
          announcements: true,
          reports: true,
          content: true,
        },
        },
      ),
    );

    expect(groups[0]?.items.map((item) => [item.id, item.to])).toEqual([
      ["dashboard", "/"],
      ["timetable", "/timetable"],
      ["calendar", "/calendar"],
      ["assignments", "/assignments/manage"],
      ["assessments", "/assessments/manage"],
      ["attendance", "/attendance"],
      ["grades", "/grades/manage"],
      ["notifications", "/notifications"],
      ["announcements", "/academic/announcements"],
      ["content", "/content/manage"],
      ["reports", "/reports"],
      ["support", "/support"],
      ["appearance", "/preferences/appearance"],
    ]);
    expect(groups.map((group) => group.id)).toEqual(["workspace", "academic"]);
  });

  it("does not expose offering-specific contextual links when no offering is in scope", () => {
    const groups = resolveNavigationModel(
      contextWithPermissions([
        "academics.read",
        "assignments.read",
        "assignments.manage",
        "assessments.read",
        "assessments.manage",
        "attendance.read",
        "attendance.record",
        "grades.read_authorized",
        "grades.manage",
        "timetable.read",
        "content.read",
        "content.manage",
        "reports.read",
        "announcements.read",
        "notifications.read",
        "support.cases.create",
      ]),
    );

    const destinations = groups.flatMap((group) =>
      group.items.map((item) => item.to),
    );
    expect(
      destinations.some((to) =>
        /\/academic\/participation\/offerings\/[^/]+/.test(to),
      ),
    ).toBe(false);
  });

  it("puts tenant administration first when its capabilities are present", () => {
    const groups = resolveNavigationModel(
      contextWithPermissions([
        "users.manage",
        "audit.read",
        "institutions.manage",
        "support.cases.manage",
        "academics.read",
      ]),
    );

    expect(groups.map((group) => group.id)).toEqual([
      "administration",
      "workspace",
      "academic",
    ]);
    expect(groups[0]?.items.map((item) => item.to)).toEqual([
      "/admin/users",
      "/admin/audit-logs",
      "/admin/settings",
      "/admin/security",
      "/admin/roles",
      "/admin/support",
    ]);
  });

  it("keeps a platform-only account on the separate global plane without tenant links", () => {
    const groups = resolveNavigationModel(
      contextWithPermissions(["users.manage", "academics.read"], {
        hasTenant: false,
        tenantAuthorizationReady: false,
        isPlatformAdmin: true,
      }),
    );

    expect(groups.map((group) => group.id)).toEqual(["platform", "workspace"]);
    expect(groups[0]?.items.map((item) => item.to)).toEqual([
      "/platform",
      "/platform/administrators",
      "/platform/institutions",
      "/platform/users",
    ]);
    expect(groups[1]?.items.map((item) => item.to)).toEqual(["/preferences/appearance"]);
  });

  it("does not reveal platform destinations from tenant permissions", () => {
    const groups = resolveNavigationModel(
      contextWithPermissions(
        ["users.manage", "audit.read", "academics.read"],
        { isPlatformAdmin: false },
      ),
    );

    expect(groups.some((group) => group.id === "platform")).toBe(false);
    expect(groups[0]?.id).toBe("administration");
  });

  it("fails closed for feature-gated destinations and selects the valid content route", () => {
    const permissions = [
      "announcements.read",
      "reports.read",
      "content.read",
      "content.manage",
    ];
    const disabled = resolveNavigationModel(contextWithPermissions(permissions));
    expect(disabled[0]?.items.map((item) => item.id)).toEqual(["dashboard", "appearance"]);

    const enabled = resolveNavigationModel(
      contextWithPermissions(permissions, {
        features: {
          announcements: true,
          reports: true,
          content: true,
        },
      }),
    );
    expect(
      enabled[0]?.items
        .filter((item) =>
          ["announcements", "reports", "content"].includes(item.id),
        )
        .map((item) => [item.id, item.to]),
    ).toEqual([
      ["announcements", "/academic/announcements"],
      ["content", "/content/manage"],
      ["reports", "/reports"],
    ]);
  });

  it("keeps the unprotected dashboard while hiding unresolved protected destinations", () => {
    const context = contextWithPermissions(
      ["academics.read", "reports.read"],
      {
        tenantAuthorizationReady: false,
        featuresReady: false,
        features: { reports: true },
      },
    );

    expect(
      resolveNavigationModel(context).flatMap((group) =>
        group.items.map((item) => item.id),
      ),
    ).toEqual(["dashboard", "appearance"]);
  });

  it("shows the read-only academic profile only to students with own-grade access", () => {
    const student = resolveNavigationModel(contextWithPermissions(
      ["grades.read_own"],
      { roles: ["student"] },
    ));
    expect(student.flatMap((group) => group.items).map((item) => item.to)).toContain("/academic-profile");

    const teacher = resolveNavigationModel(contextWithPermissions(
      ["grades.read_own"],
      { roles: ["teacher"] },
    ));
    expect(teacher.flatMap((group) => group.items).map((item) => item.to)).not.toContain("/academic-profile");
  });
});
