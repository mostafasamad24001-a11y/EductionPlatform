/**
 * Restricted-role provisioning for Row-Level Security.
 *
 * Creates and reconciles ONE cluster-level PostgreSQL role that represents a
 * non-privileged database principal for RLS testing and future restricted
 * database paths:
 *
 *   education_platform_restricted  NOLOGIN, no superuser, no createdb,
 *                                  no createrole, no bypassrls, no replication,
 *                                  owns zero relations, member of no role.
 *
 * WHY THIS LIVES IN TOOLING AND NOT IN A MIGRATION (permanent rule): roles are
 * cluster-level objects, not database state. A migration replayed against a
 * fresh database must not depend on cluster provisioning, so migration 0022
 * enables RLS with policies scoped `TO PUBLIC` and never names a role. This
 * module is the single repository-owned place that knows the role exists; it
 * is idempotent and drift-reconciling:
 *
 *   1. create the role when missing (race-safe on 42710)
 *   2. reconcile unsafe attributes (LOGIN / SUPERUSER / CREATEDB / CREATEROLE /
 *      BYPASSRLS / REPLICATION) back to their safe values
 *   3. refuse to proceed if the role owns any relation
 *   4. revoke everything reachable, then grant the exact minimum: schema USAGE,
 *      SELECT/INSERT/UPDATE/DELETE on the registry's DIRECT_TENANT and
 *      TRANSITIVE_TENANT tables (every table with tenant RLS policies),
 *      SELECT-only on tables whose global exposure decision is SELF_ONLY /
 *      READ_ONLY_CATALOG (identity, self-bound by RLS), EXECUTE on the
 *      app_security helpers — and nothing else (no sequences exist;
 *      public-schema functions, schema CREATE and database TEMP are
 *      explicitly revoked)
 *
 * The tenant-ownership registry stays the authority for tenant tables and the
 * global-exposure registry for non-tenant tables: both granted sets are
 * derived, so a newly classified DIRECT_TENANT / TRANSITIVE_TENANT table or a
 * newly decided SELF_ONLY exposure automatically enters the grant set on the
 * next provisioning run, and BACKEND_ONLY / PLATFORM_BACKEND_ONLY tables
 * automatically stay ungranted.
 *
 * The role is intentionally NOT a member of any role and never receives
 * privileges on tenant-root, platform or system-catalog tables, and no write
 * privilege on any identity table. RLS is defense-in-depth; application RBAC
 * remains the primary layer.
 */

import { sql, type SQLWrapper } from "drizzle-orm";
import { restrictedReadOnlyTables } from "./global-exposure.js";
import { TENANT_OWNERSHIP_REGISTRY } from "./tenant-ownership.js";

/** The single restricted role provisioned by this module and by the CLI. */
export const RESTRICTED_ROLE_NAME = "education_platform_restricted";

/** Unquoted PostgreSQL identifier: lowercase letter/underscore first. */
const SAFE_IDENTIFIER = /^[a-z_][a-z0-9_]{0,62}$/;

/**
 * Minimal executor accepted by the provisioning helpers — the same shape as
 * the security-context helpers, satisfied by Drizzle and its transactions.
 */
export interface RestrictedRoleExecutor {
  execute<TRow extends Record<string, unknown>>(
    query: SQLWrapper | string,
  ): PromiseLike<TRow[]>;
}

export interface RestrictedRoleOptions {
  /** Override the role name (tests may provision an isolated variant). */
  readonly role?: string;
}

export interface RestrictedRoleReport {
  readonly role: string;
  /** True when the role had to be created by this call. */
  readonly created: boolean;
  /** Unsafe role attributes found on an existing role and reconciled. */
  readonly reconciledAttributes: readonly string[];
  /** Tenant tables (direct + transitive) granted SELECT/INSERT/UPDATE/DELETE. */
  readonly grantedTables: number;
  /** Non-tenant tables granted SELECT only (SELF_ONLY / READ_ONLY_CATALOG). */
  readonly grantedReadOnlyTables: number;
  /** app_security functions granted EXECUTE. */
  readonly grantedFunctions: number;
}

type RoleAttributesRow = {
  rolcanlogin: boolean;
  rolsuper: boolean;
  rolcreatedb: boolean;
  rolcreaterole: boolean;
  rolbypassrls: boolean;
  rolreplication: boolean;
};

function assertIdentifier(kind: string, value: string): string {
  if (!SAFE_IDENTIFIER.test(value)) {
    throw new TypeError(`${kind} must match ${String(SAFE_IDENTIFIER)}`);
  }
  return value;
}

/**
 * The DIRECT_TENANT table set from the classification registry, sorted for
 * deterministic statements and reports. Derived from the registry — never a
 * hand-maintained list.
 */
export function directTenantTables(
  registry: readonly { table: string; ownership: string }[] = TENANT_OWNERSHIP_REGISTRY,
): readonly string[] {
  return registry
    .filter((descriptor) => descriptor.ownership === "DIRECT_TENANT")
    .map((descriptor) => assertIdentifier("table name", descriptor.table))
    .sort();
}

/**
 * The TRANSITIVE_TENANT table set (tables owning rows through a parent-chain
 * membership lookup rather than a direct institution_id column), sorted for
 * deterministic statements and reports.
 */
export function transitiveTenantTables(
  registry: readonly { table: string; ownership: string }[] = TENANT_OWNERSHIP_REGISTRY,
): readonly string[] {
  return registry
    .filter((descriptor) => descriptor.ownership === "TRANSITIVE_TENANT")
    .map((descriptor) => assertIdentifier("table name", descriptor.table))
    .sort();
}

/**
 * Every registry table carrying tenant RLS policies — the exact granted set
 * for the restricted role. This is the only source of granted tables; never a
 * hand-maintained list.
 */
export function tenantRlsTables(
  registry: readonly { table: string; ownership: string }[] = TENANT_OWNERSHIP_REGISTRY,
): readonly string[] {
  return [
    ...directTenantTables(registry),
    ...transitiveTenantTables(registry),
  ].sort();
}

/** Quote a validated identifier for interpolation into raw SQL. */
function id(value: string): string {
  return `"${value}"`;
}

/**
 * Create (if needed) and reconcile the restricted role, then apply the
 * minimum privilege set derived from the tenant-ownership registry.
 *
 * Safe to call repeatedly against the same cluster. Throws when the role owns
 * relations — ownership can never be repaired implicitly.
 */
export async function ensureRestrictedRole(
  db: RestrictedRoleExecutor,
  options: RestrictedRoleOptions = {},
): Promise<RestrictedRoleReport> {
  const role = assertIdentifier(
    "role name",
    options.role ?? RESTRICTED_ROLE_NAME,
  );
  const quotedRole = id(role);

  const before = await db.execute<RoleAttributesRow>(
    sql`select "rolcanlogin", "rolsuper", "rolcreatedb", "rolcreaterole", "rolbypassrls", "rolreplication" from "pg_roles" where "rolname" = ${role}`,
  );

  let created = false;
  if (before.length === 0) {
    try {
      await db.execute(
        sql.raw(
          `create role ${quotedRole} nologin nosuperuser nocreatedb nocreaterole nobypassrls noreplication`,
        ),
      );
      created = true;
    } catch (error) {
      // 42710 duplicate_object: another provisioner won the race — continue
      // with reconciliation instead of failing a safe, idempotent step.
      if ((error as { code?: string }).code !== "42710") {
        throw error;
      }
    }
  }

  const current = await db.execute<RoleAttributesRow>(
    sql`select "rolcanlogin", "rolsuper", "rolcreatedb", "rolcreaterole", "rolbypassrls", "rolreplication" from "pg_roles" where "rolname" = ${role}`,
  );
  const attributes = current[0];
  if (!attributes) {
    throw new Error(`role ${role} disappeared while being provisioned`);
  }

  const reconciledAttributes: string[] = [];
  if (attributes.rolcanlogin) reconciledAttributes.push("LOGIN");
  if (attributes.rolsuper) reconciledAttributes.push("SUPERUSER");
  if (attributes.rolcreatedb) reconciledAttributes.push("CREATEDB");
  if (attributes.rolcreaterole) reconciledAttributes.push("CREATEROLE");
  if (attributes.rolbypassrls) reconciledAttributes.push("BYPASSRLS");
  if (attributes.rolreplication) reconciledAttributes.push("REPLICATION");
  if (reconciledAttributes.length > 0) {
    await db.execute(
      sql.raw(
        `alter role ${quotedRole} nologin nosuperuser nocreatedb nocreaterole nobypassrls noreplication`,
      ),
    );
  }

  // Ownership check: a restricted role that owns relations would silently
  // bypass RLS (owner bypass without FORCE), so refuse instead of guessing.
  const owned = await db.execute<{ name: string }>(sql`
    select n.nspname || '.' || c.relname as name
      from "pg_class" as "c"
      join "pg_namespace" as "n" on "n"."oid" = "c"."relnamespace"
      join "pg_roles" as "r" on "r"."oid" = "c"."relowner"
     where "r"."rolname" = ${role}
       and "n"."nspname" not in ('pg_catalog', 'information_schema')
       and "n"."nspname" not like 'pg\_%'
     order by 1`);
  if (owned.length > 0) {
    throw new Error(
      `${role} owns database relations (${owned
        .map((row) => row.name)
        .join(", ")}); refusing to provision a restricted role that owns data`,
    );
  }

  // Minimum privileges: revoke first (idempotent, heals drift), then grant.
  await db.execute(sql.raw(`revoke all on schema public from ${quotedRole}`));
  await db.execute(sql.raw(`revoke all on schema app_security from ${quotedRole}`));
  await db.execute(
    sql.raw(`revoke all on all tables in schema public from ${quotedRole}`),
  );
  await db.execute(
    sql.raw(`revoke all on all sequences in schema public from ${quotedRole}`),
  );
  await db.execute(
    sql.raw(`revoke all on all functions in schema public from ${quotedRole}`),
  );
  await db.execute(
    sql.raw(`revoke all on all functions in schema app_security from ${quotedRole}`),
  );
  const databaseName = await db.execute<{ name: string }>(
    sql`select current_database() as name`,
  );
  const currentDb = databaseName[0]?.name;
  if (currentDb === undefined) {
    throw new Error("could not resolve the current database name");
  }
  await db.execute(
    sql.raw(`revoke temp on database ${id(assertIdentifier("database name", currentDb))} from ${quotedRole}`),
  );

  await db.execute(sql.raw(`grant usage on schema public to ${quotedRole}`));
  await db.execute(sql.raw(`grant usage on schema app_security to ${quotedRole}`));

  const tables = tenantRlsTables();
  for (const table of tables) {
    await db.execute(
      sql.raw(
        `grant select, insert, update, delete on "public"."${table}" to ${quotedRole}`,
      ),
    );
  }

  // Exposure-driven read-only grants: SELF_ONLY / READ_ONLY_CATALOG tables
  // receive SELECT and nothing else (the self policy binds the rows).
  const readOnlyTables = restrictedReadOnlyTables();
  for (const table of readOnlyTables) {
    await db.execute(
      sql.raw(`grant select on "public"."${table}" to ${quotedRole}`),
    );
  }

  const functions = await db.execute<{ n: number }>(sql`
    select count(*)::int as n
      from "pg_proc" as "p"
      join "pg_namespace" as "n" on "n"."oid" = "p"."pronamespace"
     where "n"."nspname" = 'app_security'`);
  await db.execute(
    sql.raw(`grant execute on all functions in schema app_security to ${quotedRole}`),
  );

  return {
    role,
    created,
    reconciledAttributes,
    grantedTables: tables.length,
    grantedReadOnlyTables: readOnlyTables.length,
    grantedFunctions: functions[0]?.n ?? 0,
  };
}
