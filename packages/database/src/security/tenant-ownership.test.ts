import { describe, expect, it } from "vitest";

import * as schema from "../schema/index.js";
import {
  TENANT_OWNERSHIP_CLASSES,
  TENANT_OWNERSHIP_REGISTRY,
  auditTenantOwnership,
  getTenantOwnership,
  isTenantScoped,
  resolveTenantOwnershipAnchor,
} from "./tenant-ownership.js";
import type { TenantOwnershipDescriptor } from "./tenant-ownership.js";

const findEntry = (table: string): TenantOwnershipDescriptor => {
  const entry = TENANT_OWNERSHIP_REGISTRY.find((item) => item.table === table);
  if (!entry) throw new Error(`registry entry missing for ${table}`);
  return entry;
};

/**
 * Phase 8 (migrations 0038/0039) created these tenant tables in the PHYSICAL
 * database without Drizzle definitions: the migration chain carries no
 * snapshots for 0038/0039, so adding schema definitions now would make
 * db:generate emit CREATE TABLE for tables that already exist. They are
 * registered so the live RLS/ownership suites (direct-tenant-rls,
 * transitive-tenant-rls, global-identity-security) verify their four tenant
 * policies and grants against the real database — which they do, green.
 * Stale detection stays strict for every other entry: these two names are
 * the only schemaless exemptions.
 */
const SCHEMALESS_PHASE8_TABLES = new Set([
  "attendance_alerts",
  "attendance_risk_policies",
]);

describe("tenant ownership registry", () => {
  it("classifies every schema table exactly once with no problems", () => {
    const audit = auditTenantOwnership(schema);

    expect(audit.unclassified).toEqual([]);
    expect(
      audit.stale.filter((table) => !SCHEMALESS_PHASE8_TABLES.has(table)),
    ).toEqual([]);
    expect(audit.invalid).toEqual([]);
    expect(audit.tables).toHaveLength(60);
    expect(TENANT_OWNERSHIP_REGISTRY).toHaveLength(62);
    expect([...audit.tables].sort()).toEqual(
      TENANT_OWNERSHIP_REGISTRY
        .filter((entry) => !audit.stale.includes(entry.table))
        .map((entry) => entry.table)
        .sort(),
    );
  });

  it("uses only declared ownership classes with rationales", () => {
    for (const entry of TENANT_OWNERSHIP_REGISTRY) {
      expect(TENANT_OWNERSHIP_CLASSES).toContain(entry.ownership);
      expect(entry.rationale.length).toBeGreaterThan(0);
    }
  });

  it("keeps the expected ownership class distribution", () => {
    const counts = new Map<string, number>();
    for (const entry of TENANT_OWNERSHIP_REGISTRY) {
      counts.set(entry.ownership, (counts.get(entry.ownership) ?? 0) + 1);
    }

    expect(Object.fromEntries(counts)).toEqual({
      TENANT_ROOT: 1,
      IDENTITY_GLOBAL: 1,
      PLATFORM_GLOBAL: 1,
      SYSTEM_CATALOG: 3,
      DIRECT_TENANT: 51,
      TRANSITIVE_TENANT: 5,
    });
  });

  it("resolves the institution anchor for every tenant-scoped class", () => {
    expect(resolveTenantOwnershipAnchor("invitations")).toEqual({
      table: "institution_memberships",
      column: "institution_id",
    });
    expect(resolveTenantOwnershipAnchor("membership_roles")).toEqual({
      table: "institution_memberships",
      column: "institution_id",
    });
    expect(resolveTenantOwnershipAnchor("subjects")).toEqual({
      table: "subjects",
      column: "institution_id",
    });
    expect(resolveTenantOwnershipAnchor("audit_logs")).toEqual({
      table: "audit_logs",
      column: "institution_id",
    });
    expect(resolveTenantOwnershipAnchor("question_versions")).toEqual({
      table: "questions",
      column: "institution_id",
    });
    expect(resolveTenantOwnershipAnchor("institutions")).toEqual({
      table: "institutions",
      column: "id",
    });

    expect(resolveTenantOwnershipAnchor("permissions")).toBeUndefined();
    expect(resolveTenantOwnershipAnchor("application_users")).toBeUndefined();
    expect(resolveTenantOwnershipAnchor("platform_administrators")).toBeUndefined();
    expect(resolveTenantOwnershipAnchor("no_such_table")).toBeUndefined();
  });

  it("marks only directly and transitively owned tables as tenant scoped", () => {
    expect(isTenantScoped("DIRECT_TENANT")).toBe(true);
    expect(isTenantScoped("TRANSITIVE_TENANT")).toBe(true);
    expect(isTenantScoped("TENANT_ROOT")).toBe(false);
    expect(isTenantScoped("IDENTITY_GLOBAL")).toBe(false);
    expect(isTenantScoped("PLATFORM_GLOBAL")).toBe(false);
    expect(isTenantScoped("SYSTEM_CATALOG")).toBe(false);
    expect(isTenantScoped("GLOBAL")).toBe(false);

    expect(getTenantOwnership("invitations")?.ownership).toBe(
      "TRANSITIVE_TENANT",
    );
    expect(getTenantOwnership("no_such_table")).toBeUndefined();
  });

  it("fails closed when a schema table is missing from the registry", () => {
    const withoutOne = TENANT_OWNERSHIP_REGISTRY.filter(
      (entry) => entry.table !== "subjects",
    );
    const audit = auditTenantOwnership(schema, withoutOne);

    expect(audit.unclassified).toContain("subjects");
    expect(audit.invalid).toEqual([]);
    expect(
      audit.stale.filter((table) => !SCHEMALESS_PHASE8_TABLES.has(table)),
    ).toEqual([]);
  });

  it("reports registry entries that no longer exist in the schema", () => {
    const withGhost: TenantOwnershipDescriptor[] = [
      ...TENANT_OWNERSHIP_REGISTRY,
      {
        table: "removed_next_phase",
        ownership: "DIRECT_TENANT",
        institutionColumn: "institution_id",
        rationale: "stale entry used to prove detection",
      },
    ];
    const audit = auditTenantOwnership(schema, withGhost);

    expect(
      audit.stale.filter((table) => !SCHEMALESS_PHASE8_TABLES.has(table)),
    ).toEqual(["removed_next_phase"]);
    expect(audit.unclassified).toEqual([]);
  });

  it("rejects structurally invalid descriptors", () => {
    const unknownClass = auditTenantOwnership(schema, [
      {
        table: "subjects",
        ownership: "UNKNOWN" as never,
        rationale: "must be rejected",
      },
    ]);
    expect(unknownClass.invalid.join(" ")).toContain(
      "is not a valid classification",
    );
    expect(unknownClass.unclassified).toContain("subjects");

    const brokenChain = auditTenantOwnership(schema, [
      ...TENANT_OWNERSHIP_REGISTRY.map((entry) =>
        entry.table === "invitations"
          ? {
              ...entry,
              parentChain: [
                {
                  fromColumn: "not_a_column",
                  toTable: "institution_memberships",
                  toColumn: "id",
                },
              ],
            }
          : entry,
      ),
    ]);
    expect(brokenChain.invalid.join(" ")).toContain(
      "does not exist on the table",
    );
    expect(brokenChain.unclassified).toEqual([]);

    const missingChain = auditTenantOwnership(schema, [
      ...TENANT_OWNERSHIP_REGISTRY.map((entry) =>
        entry.table === "invitations"
          ? { table: entry.table, ownership: entry.ownership, rationale: entry.rationale }
          : entry,
      ),
    ]);
    expect(missingChain.invalid.join(" ")).toContain(
      "TRANSITIVE_TENANT requires a non-empty parentChain",
    );

    const duplicate = auditTenantOwnership(schema, [
      ...TENANT_OWNERSHIP_REGISTRY,
      findEntry("subjects"),
    ]);
    expect(duplicate.invalid.join(" ")).toContain("duplicate registry entry");
  });

  it("rejects a chain that targets an unclassified table", () => {
    const audit = auditTenantOwnership(schema, [findEntry("invitations")]);

    expect(audit.invalid.join(" ")).toContain("which is not classified");
    expect(audit.unclassified).toContain("institution_memberships");
  });

  it("rejects a chain that does not terminate on a tenant-scoped table", () => {
    const registry: TenantOwnershipDescriptor[] = [
      {
        table: "permissions",
        ownership: "TRANSITIVE_TENANT",
        parentChain: [
          { fromColumn: "id", toTable: "roles", toColumn: "id" },
        ],
        rationale: "permission -> role is not an ownership relationship",
      },
      ...TENANT_OWNERSHIP_REGISTRY.filter(
        (entry) => entry.table !== "permissions",
      ),
    ];

    const audit = auditTenantOwnership(schema, registry);

    expect(audit.invalid.join(" ")).toContain(
      "which is not tenant-scoped",
    );
    expect(resolveTenantOwnershipAnchor("permissions", registry)).toBeUndefined();
  });

  it("rejects a cyclic ownership chain", () => {
    const registry = TENANT_OWNERSHIP_REGISTRY.map((entry) => {
      if (entry.table === "invitations") {
        return entry;
      }
      if (entry.table === "institution_memberships") {
        return {
          table: entry.table,
          ownership: "TRANSITIVE_TENANT" as const,
          parentChain: [
            { fromColumn: "id", toTable: "invitations", toColumn: "id" },
          ],
          rationale: "cycle used to prove detection",
        };
      }
      return entry;
    });

    const audit = auditTenantOwnership(schema, registry);
    expect(audit.invalid.join(" ")).toContain("cycles at");
    expect(resolveTenantOwnershipAnchor("invitations", registry)).toBeUndefined();
  });

  it("rejects ownership columns declared on global classifications", () => {
    const audit = auditTenantOwnership(schema, [
      ...TENANT_OWNERSHIP_REGISTRY.map((entry) =>
        entry.table === "permissions"
          ? { ...entry, institutionColumn: "institution_id" }
          : entry,
      ),
    ]);

    expect(audit.invalid.join(" ")).toContain(
      "must not declare ownership columns",
    );
  });
});
