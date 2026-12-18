/**
 * Global / non-tenant exposure registry (Phase 1 — Prompt 4).
 *
 * The tenant-ownership registry answers "who owns this row?". This registry
 * answers the complementary question for every table that is NOT tenant
 * scoped: "who may touch it, and through which physical layer?" Every
 * non-tenant table must carry an explicit entry here — there is no default,
 * no implicit grant and no "figure it out later" value. A new global-class
 * table without an exposure decision fails tests.
 *
 * ACCESS CLASSES
 *
 * - SELF_ONLY             the restricted role may SELECT, but RLS binds every
 *                         row comparison to the caller's own identity
 *                         (derived through the canonical auth-subject →
 *                         application-user mapping, never a client claim).
 *                         No INSERT / UPDATE / DELETE under any circumstance.
 * - READ_ONLY_CATALOG     the restricted role may SELECT static catalog
 *                         metadata with no row binding (reserved; not used by
 *                         any table today — authorization metadata is served
 *                         through API responses instead).
 * - BACKEND_ONLY          the restricted role holds no table privilege at all;
 *                         every application path reaches the table through the
 *                         privileged application backend.
 * - PLATFORM_BACKEND_ONLY as BACKEND_ONLY, plus the table belongs to the
 *                         platform authorization plane — a separate class so
 *                         platform-critical surfaces stay visibly distinct in
 *                         review.
 * - NO_RESTRICTED_ACCESS  reserved for tables that must stay unreadable even
 *                         if a future broad grant appears (not used today).
 *
 * PHYSICAL RLS STATE (`rls`) — chosen intentionally per table, never applied
 * mechanically:
 *
 * - SELF_POLICY           RLS enabled (without FORCE) + a self-bound SELECT
 *                         policy; the privilege layer carries SELECT only.
 * - ENABLED_NO_POLICY     RLS enabled (without FORCE) + zero permissive
 *                         policies: the owner/backend bypasses as before, but
 *                         any accidental privilege grant resolves to ZERO
 *                         rows instead of an enumeration.
 * - DISABLED              RLS not enabled; the table is protected solely by
 *                         the (absent) privilege grant. Chosen only where the
 *                         content is non-sensitive static metadata that the
 *                         application already returns to clients via API.
 *
 * Physical state asserted against the live database by
 * tests/global-identity-security.db.test.ts (exposure ↔ catalog
 * reconciliation): every entry's `rls` value must match pg_class/pg_policies.
 */

import { TENANT_OWNERSHIP_REGISTRY, isTenantScoped } from "./tenant-ownership.js";
import type { TenantOwnershipClass } from "./tenant-ownership.js";

/** Who may reach a non-tenant table, and through which application plane. */
export type GlobalExposureClass =
  | "SELF_ONLY"
  | "READ_ONLY_CATALOG"
  | "BACKEND_ONLY"
  | "PLATFORM_BACKEND_ONLY"
  | "NO_RESTRICTED_ACCESS";

/** Physical row-level-security state required for an exposure decision. */
export type GlobalRlsState = "SELF_POLICY" | "ENABLED_NO_POLICY" | "DISABLED";

export interface GlobalExposureDescriptor {
  /** Physical table name in the `public` schema. */
  readonly table: string;
  /** Must mirror the tenant-ownership registry classification. */
  readonly ownership: TenantOwnershipClass;
  /** Access class the restricted role receives (or explicitly does not). */
  readonly exposure: GlobalExposureClass;
  /** Physical RLS state the database must show for this table. */
  readonly rls: GlobalRlsState;
  /** Why this combination is correct — required for every entry. */
  readonly rationale: string;
}

/** Ownership classes this registry must cover (everything non tenant-scoped). */
export const NON_TENANT_OWNERSHIP_CLASSES: readonly TenantOwnershipClass[] = [
  "GLOBAL",
  "SYSTEM_CATALOG",
  "IDENTITY_GLOBAL",
  "PLATFORM_GLOBAL",
  "TENANT_ROOT",
];

/**
 * The exposure registry — one entry per non-tenant table in the Drizzle
 * schema. Exhaustive by construction: the coverage test fails in both
 * directions (missing entry or entry for a tenant-scoped / unknown table).
 */
export const GLOBAL_EXPOSURE_REGISTRY: readonly GlobalExposureDescriptor[] = [
  {
    table: "application_users",
    ownership: "IDENTITY_GLOBAL",
    exposure: "SELF_ONLY",
    rls: "SELF_POLICY",
    rationale:
      "restricted paths may read identity only for the row their own verified auth subject maps to; " +
      "writes and enumeration stay backend-only (self policy derives identity through " +
      "app_security.self_application_user_id, never a client-supplied claim)",
  },
  {
    table: "institutions",
    ownership: "TENANT_ROOT",
    exposure: "BACKEND_ONLY",
    rls: "ENABLED_NO_POLICY",
    rationale:
      "the tenant root defines every tenant; the restricted role holds no privilege, and zero-policy " +
      "RLS fail-closes the whole table to zero rows if a grant ever appears",
  },
  {
    table: "platform_administrators",
    ownership: "PLATFORM_GLOBAL",
    exposure: "PLATFORM_BACKEND_ONLY",
    rls: "ENABLED_NO_POLICY",
    rationale:
      "platform authorization plane: backend-only by privilege, and zero-policy RLS fail-closes any " +
      "accidental grant; platform-admin application state never widens tenant access",
  },
  {
    table: "permissions",
    ownership: "SYSTEM_CATALOG",
    exposure: "BACKEND_ONLY",
    rls: "DISABLED",
    rationale:
      "static non-sensitive capability metadata; clients receive authorization exclusively through " +
      "API responses, so the restricted role needs no table privilege and RLS would add no protection",
  },
  {
    table: "roles",
    ownership: "SYSTEM_CATALOG",
    exposure: "BACKEND_ONLY",
    rls: "DISABLED",
    rationale:
      "static system role definitions (student/teacher/admin); served via API, never read directly " +
      "by restricted paths — catalog visibility is not authorization",
  },
  {
    table: "role_permissions",
    ownership: "SYSTEM_CATALOG",
    exposure: "BACKEND_ONLY",
    rls: "DISABLED",
    rationale:
      "static role → permission mapping; served via API, backend-only in the database",
  },
];

/**
 * Expose the exposure for one table. Returns `undefined` for tenant-scoped or
 * unknown tables — callers that must be exhaustive use
 * {@link assertGlobalExposureCoverage} first.
 */
export function getGlobalExposure(
  table: string,
  registry: readonly GlobalExposureDescriptor[] = GLOBAL_EXPOSURE_REGISTRY,
): GlobalExposureDescriptor | undefined {
  return registry.find((descriptor) => descriptor.table === table);
}

/** Every table with an exposure decision, sorted for deterministic output. */
export function globalExposureTables(
  registry: readonly GlobalExposureDescriptor[] = GLOBAL_EXPOSURE_REGISTRY,
): readonly string[] {
  return registry.map((descriptor) => descriptor.table).sort();
}

/**
 * Tables the restricted role may hold SELECT on under SELF_ONLY /
 * READ_ONLY_CATALOG decisions, sorted. This derives the read-only grant set —
 * never a hand-maintained list.
 */
export function restrictedReadOnlyTables(
  registry: readonly GlobalExposureDescriptor[] = GLOBAL_EXPOSURE_REGISTRY,
): readonly string[] {
  return registry
    .filter(
      (descriptor) =>
        descriptor.exposure === "SELF_ONLY" ||
        descriptor.exposure === "READ_ONLY_CATALOG",
    )
    .map((descriptor) => descriptor.table)
    .sort();
}

/**
 * Non-tenant tables from the ownership registry, sorted — the exact set an
 * exposure entry must exist for.
 */
export function nonTenantTables(
  ownershipRegistry: readonly { table: string; ownership: TenantOwnershipClass }[] = TENANT_OWNERSHIP_REGISTRY,
): readonly string[] {
  return ownershipRegistry
    .filter((descriptor) => !isTenantScoped(descriptor.ownership))
    .map((descriptor) => descriptor.table)
    .sort();
}

/**
 * Fail-closed coverage check in both directions:
 *
 *   1. every non-tenant ownership-registry table has exactly one exposure
 *      entry, whose `ownership` mirrors the ownership registry;
 *   2. no exposure entry references a tenant-scoped or unknown table.
 *
 * Throws with the offending table name. Called by unit tests and by
 * provisioning helpers so an unclassified global table can never ship.
 */
export function assertGlobalExposureCoverage(
  ownershipRegistry: readonly { table: string; ownership: TenantOwnershipClass }[] = TENANT_OWNERSHIP_REGISTRY,
  exposureRegistry: readonly GlobalExposureDescriptor[] = GLOBAL_EXPOSURE_REGISTRY,
): void {
  const nonTenant = nonTenantTables(ownershipRegistry);
  const ownershipByTable = new Map(
    ownershipRegistry.map((descriptor) => [descriptor.table, descriptor.ownership]),
  );

  const seen = new Set<string>();
  for (const descriptor of exposureRegistry) {
    if (seen.has(descriptor.table)) {
      throw new Error(
        `global exposure registry: duplicate entry for table "${descriptor.table}"`,
      );
    }
    seen.add(descriptor.table);

    const ownership = ownershipByTable.get(descriptor.table);
    if (ownership === undefined) {
      throw new Error(
        `global exposure registry: entry "${descriptor.table}" is not a registry table`,
      );
    }
    if (isTenantScoped(ownership)) {
      throw new Error(
        `global exposure registry: tenant-scoped table "${descriptor.table}" (${ownership}) must not carry an exposure decision`,
      );
    }
    if (descriptor.ownership !== ownership) {
      throw new Error(
        `global exposure registry: "${descriptor.table}" declares ownership ` +
          `${descriptor.ownership} but the ownership registry says ${ownership}`,
      );
    }
    if (!NON_TENANT_OWNERSHIP_CLASSES.includes(descriptor.ownership)) {
      throw new Error(
        `global exposure registry: "${descriptor.table}" has ownership ${descriptor.ownership} ` +
          `outside the non-tenant class set`,
      );
    }
  }

  for (const table of nonTenant) {
    if (!seen.has(table)) {
      throw new Error(
        `global exposure registry: no exposure decision for non-tenant table "${table}"`,
      );
    }
  }
}
