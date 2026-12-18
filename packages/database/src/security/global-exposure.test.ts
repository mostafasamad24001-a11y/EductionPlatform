import { describe, expect, it } from "vitest";

import {
  GLOBAL_EXPOSURE_REGISTRY,
  NON_TENANT_OWNERSHIP_CLASSES,
  assertGlobalExposureCoverage,
  getGlobalExposure,
  globalExposureTables,
  nonTenantTables,
  restrictedReadOnlyTables,
} from "./global-exposure.js";
import {
  TENANT_OWNERSHIP_REGISTRY,
  isTenantScoped,
} from "./tenant-ownership.js";
import type { GlobalExposureDescriptor } from "./global-exposure.js";
import type { TenantOwnershipClass } from "./tenant-ownership.js";

describe("global exposure registry", () => {
  it("covers every non-tenant ownership table exactly once", () => {
    assertGlobalExposureCoverage();

    expect(nonTenantTables()).toEqual([
      "application_users",
      "institutions",
      "permissions",
      "platform_administrators",
      "role_permissions",
      "roles",
    ]);
    expect(GLOBAL_EXPOSURE_REGISTRY).toHaveLength(6);
    expect(globalExposureTables()).toEqual([...nonTenantTables()].sort());
  });

  it("carries a rationale and a valid class pair for every entry", () => {
    const validExposure = [
      "SELF_ONLY",
      "READ_ONLY_CATALOG",
      "BACKEND_ONLY",
      "PLATFORM_BACKEND_ONLY",
      "NO_RESTRICTED_ACCESS",
    ];
    const validRls = ["SELF_POLICY", "ENABLED_NO_POLICY", "DISABLED"];

    for (const entry of GLOBAL_EXPOSURE_REGISTRY) {
      expect(entry.rationale.length).toBeGreaterThan(0);
      expect(validExposure).toContain(entry.exposure);
      expect(validRls).toContain(entry.rls);
      expect(NON_TENANT_OWNERSHIP_CLASSES).toContain(entry.ownership);
      expect(isTenantScoped(entry.ownership)).toBe(false);

      // Self-bound reads are the only exposure that pairs with a policy;
      // everything else is either zero-policy RLS or plain privileges.
      if (entry.exposure === "SELF_ONLY") {
        expect(entry.rls).toBe("SELF_POLICY");
      } else if (entry.rls === "SELF_POLICY") {
        throw new Error(`${entry.table}: SELF_POLICY requires SELF_ONLY`);
      }
    }
  });

  it("classifies the identity and platform planes as intended", () => {
    expect(getGlobalExposure("application_users")).toMatchObject({
      ownership: "IDENTITY_GLOBAL",
      exposure: "SELF_ONLY",
      rls: "SELF_POLICY",
    });
    expect(getGlobalExposure("platform_administrators")).toMatchObject({
      ownership: "PLATFORM_GLOBAL",
      exposure: "PLATFORM_BACKEND_ONLY",
      rls: "ENABLED_NO_POLICY",
    });
    expect(getGlobalExposure("institutions")).toMatchObject({
      ownership: "TENANT_ROOT",
      exposure: "BACKEND_ONLY",
      rls: "ENABLED_NO_POLICY",
    });
    for (const table of ["permissions", "roles", "role_permissions"]) {
      expect(getGlobalExposure(table)).toMatchObject({
        ownership: "SYSTEM_CATALOG",
        exposure: "BACKEND_ONLY",
        rls: "DISABLED",
      });
    }
    expect(getGlobalExposure("no_such_table")).toBeUndefined();
  });

  it("derives the restricted read-only grant set from the exposure classes", () => {
    expect(restrictedReadOnlyTables()).toEqual(["application_users"]);
  });

  it("fails closed when a non-tenant table has no exposure decision", () => {
    const missing = GLOBAL_EXPOSURE_REGISTRY.filter(
      (entry) => entry.table !== "roles",
    );
    expect(() =>
      assertGlobalExposureCoverage(TENANT_OWNERSHIP_REGISTRY, missing),
    ).toThrowError(/no exposure decision for non-tenant table "roles"/);
  });

  it("fails closed on duplicates, tenant-scoped and unknown entries", () => {
    const duplicate = [
      ...GLOBAL_EXPOSURE_REGISTRY,
      GLOBAL_EXPOSURE_REGISTRY[0]!,
    ];
    expect(() =>
      assertGlobalExposureCoverage(TENANT_OWNERSHIP_REGISTRY, duplicate),
    ).toThrowError(/duplicate entry for table "application_users"/);

    const tenantScoped: GlobalExposureDescriptor[] = [
      {
        table: "rooms",
        ownership: "DIRECT_TENANT" as TenantOwnershipClass,
        exposure: "BACKEND_ONLY",
        rls: "DISABLED",
        rationale: "tenant-scoped table must not appear here",
      },
    ];
    expect(() =>
      assertGlobalExposureCoverage(TENANT_OWNERSHIP_REGISTRY, tenantScoped),
    ).toThrowError(/tenant-scoped table "rooms"/);

    const unknown: GlobalExposureDescriptor[] = [
      {
        table: "not_a_table",
        ownership: "GLOBAL" as TenantOwnershipClass,
        exposure: "BACKEND_ONLY",
        rls: "DISABLED",
        rationale: "not in the ownership registry",
      },
    ];
    expect(() =>
      assertGlobalExposureCoverage(TENANT_OWNERSHIP_REGISTRY, unknown),
    ).toThrowError(/"not_a_table" is not a registry table/);
  });

  it("fails closed when an entry's ownership drifts from the ownership registry", () => {
    const drifted = GLOBAL_EXPOSURE_REGISTRY.map((entry) =>
      entry.table === "permissions"
        ? { ...entry, ownership: "DIRECT_TENANT" as TenantOwnershipClass }
        : entry,
    );
    expect(() =>
      assertGlobalExposureCoverage(TENANT_OWNERSHIP_REGISTRY, drifted),
    ).toThrowError(
      /"permissions" declares ownership DIRECT_TENANT but the ownership registry says SYSTEM_CATALOG/,
    );
  });
});
