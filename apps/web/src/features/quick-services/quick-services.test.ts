import { describe, expect, it } from "vitest";
import type { PermissionKey } from "@education-template/shared";
import { resolveQuickServices, type QuickServiceContext } from "./quick-services";

const allFeatures: QuickServiceContext["capabilities"] = {
  announcements: true,
  content: true,
  reports: true,
};

function resolve(permissions: string[], options: { roles?: string[]; features?: QuickServiceContext["capabilities"] } = {}) {
  const allowed = new Set(permissions);
  return resolveQuickServices({
    can: (permission: PermissionKey) => allowed.has(permission),
    roles: options.roles ?? [],
    capabilities: options.features ?? allFeatures,
  });
}

describe("resolveQuickServices", () => {
  it("uses only actions backed by granted capabilities and features", () => {
    const services = resolve([
      "reports.read",
      "content.read",
      "support.cases.create",
      "notifications.read",
    ]);
    expect(services.map(({ to }) => to)).toEqual([
      "/content",
      "/reports",
      "/notifications",
      "/support",
    ]);
  });

  it("uses the appropriate existing management destinations", () => {
    const services = resolve(
      [
        "assignments.read",
        "assignments.submit",
        "assignments.manage",
        "announcements.manage",
      ],
      { features: { ...allFeatures, announcements: true } },
    );
    expect(services.map(({ to }) => to)).toEqual([
      "/assignments",
      "/assignments/manage",
      "/academic/announcements/manage",
    ]);
  });

  it("does not offer routes for disabled features or an unknown role alone", () => {
    const services = resolve(
      ["reports.read", "content.read", "announcements.read"],
      { roles: ["admin"], features: { announcements: false, content: false, reports: false } },
    );
    expect(services).toEqual([]);
  });

  it("exposes the private attendance report only for students with the real report capability", () => {
    expect(
      resolve(["attendance.read"], { roles: ["student"] }).some(
        (service) => service.to === "/attendance/report",
      ),
    ).toBe(true);
    expect(
      resolve(["attendance.read"], { roles: ["teacher"] }).some(
        (service) => service.to === "/attendance/report",
      ),
    ).toBe(false);
  });
});
