/**
 * PostgREST-style request roles for the local claim simulation
 * (Phase 1, Prompt 5).
 *
 * Two cluster-level, namespaced, NOLOGIN roles model the request roles a
 * trusted PostgREST-style gateway assumes after verifying a token:
 *
 *   education_platform_authenticated  the full restricted privilege set
 *                                     (tenant DML, identity SELECT-only,
 *                                     app_security EXECUTE) - it acts for a
 *                                     verified 'authenticated' request.
 *   education_platform_anon           SELECT on four representative tables
 *                                     only (one per exposure class), zero
 *                                     DML anywhere - it acts for an 'anon'
 *                                     request and proves that RLS - not the
 *                                     privilege layer - returns zero rows.
 *
 * Pairing is structural: app_security.claim-bridge derives the DB role from
 * the claims `role` value, and migration 0025's session_request_role() reads
 * the SET LOCAL ROLE name suffix (`..._authenticated` / `..._anon`), so
 * claims/role mismatches fail closed (including inside SECURITY DEFINER
 * policy helpers).
 *
 * WHY THIS LIVES IN TOOLING AND NOT IN A MIGRATION (permanent rule): roles
 * are cluster-level objects; a fresh migration replay must succeed before any
 * role exists (policies are scoped TO PUBLIC and never name a role). These
 * roles are simulation/RLS principals only - they are NOLOGIN, own no
 * relations, are members of no role, and are never application RBAC
 * principals (student/teacher/admin stays in the application layer).
 *
 * Collision safety (fail safe, never take over): a same-named role that
 * already exists must already carry exactly the safe attributes (NOLOGIN,
 * no superuser / createdb / createrole / bypassrls / replication) and own no
 * relation - otherwise provisioning throws instead of adopting it.
 *
 * Idempotent: re-running revokes everything reachable and re-grants the exact
 * minimum, so drift heals on every run. Output never contains credentials.
 */

import { sql } from "drizzle-orm";
import { restrictedReadOnlyTables } from "./global-exposure.js";
import {
  type RestrictedRoleExecutor,
  tenantRlsTables,
} from "./restricted-role.js";

/** Request role for a verified 'authenticated' request. */
export const AUTHENTICATED_REQUEST_ROLE = "education_platform_authenticated";

/** Request role for an unauthenticated 'anon' request. */
export const ANON_REQUEST_ROLE = "education_platform_anon";

/** Claim `role` value -> namespaced database request role. */
export const REQUEST_ROLE_NAMES = {
  authenticated: AUTHENTICATED_REQUEST_ROLE,
  anon: ANON_REQUEST_ROLE,
} as const;

/** The two claim values the database treats as request semantics. */
export type RequestClaimRole = keyof typeof REQUEST_ROLE_NAMES;

/**
 * The four tables the anon request role may read: one representative per
 * exposure class (direct tenant, transitive tenant, identity self-bound,
 * platform-global). All four are RLS-enforced (tenant policy, tenant policy,
 * self policy, ENABLED_NO_POLICY), so a correctly paired anon request sees
 * zero rows on each while an ungranted table fails at the privilege layer -
 * the two layers stay distinguishable.
 */
export const ANON_REPRESENTATIVE_TABLES: readonly string[] = [
  "rooms", // DIRECT_TENANT (0022 policies)
  "invitations", // TRANSITIVE_TENANT (0023 policies)
  "application_users", // identity, SELF_POLICY (0024 policy)
  "platform_administrators", // platform-global, ENABLED_NO_POLICY (0024)
];

/** Unquoted PostgreSQL identifier: lowercase letter/underscore first. */
const SAFE_IDENTIFIER = /^[a-z_][a-z0-9_]{0,62}$/;

type RoleAttributesRow = {
  rolcanlogin: boolean;
  rolsuper: boolean;
  rolcreatedb: boolean;
  rolcreaterole: boolean;
  rolbypassrls: boolean;
  rolreplication: boolean;
};

export interface RequestRoleProvisionReport {
  readonly role: string;
  /** True when the role had to be created by this call. */
  readonly created: boolean;
  /** Tables granted SELECT/INSERT/UPDATE/DELETE (anon: 0 - SELECT only). */
  readonly grantedTables: number;
  /** Tables granted SELECT only. */
  readonly grantedReadOnlyTables: number;
  /** app_security functions granted EXECUTE. */
  readonly grantedFunctions: number;
}

export interface RequestSimulationRolesReport {
  readonly authenticated: RequestRoleProvisionReport;
  readonly anon: RequestRoleProvisionReport;
}

function assertIdentifier(kind: string, value: string): string {
  if (!SAFE_IDENTIFIER.test(value)) {
    throw new TypeError(`${kind} must match ${String(SAFE_IDENTIFIER)}`);
  }
  return value;
}

async function readAttributes(
  db: RestrictedRoleExecutor,
  role: string,
): Promise<RoleAttributesRow | undefined> {
  const rows = await db.execute<RoleAttributesRow>(
    sql`select "rolcanlogin", "rolsuper", "rolcreatedb", "rolcreaterole", "rolbypassrls", "rolreplication" from "pg_roles" where "rolname" = ${role}`,
  );
  return rows[0];
}

/**
 * Create the role when missing (race-safe on 42710). An existing role must
 * already be fully safe - unlike the reconciling restricted-role tooling,
 * this provisioner never adopts a same-named role with unsafe attributes.
 */
async function ensureSafeRole(
  db: RestrictedRoleExecutor,
  role: string,
): Promise<boolean> {
  const quotedRole = `"${role}"`;
  let attributes = await readAttributes(db, role);
  let created = false;

  if (attributes === undefined) {
    try {
      await db.execute(
        sql.raw(
          `create role ${quotedRole} nologin nosuperuser nocreatedb nocreaterole nobypassrls noreplication`,
        ),
      );
      created = true;
    } catch (error) {
      // 42710 duplicate_object: another provisioner won the race - fall
      // through to the strict inspection below instead of failing.
      if ((error as { code?: string }).code !== "42710") {
        throw error;
      }
    }
    attributes = await readAttributes(db, role);
  }

  if (attributes === undefined) {
    throw new Error(`role ${role} disappeared while being provisioned`);
  }

  const unsafe: string[] = [];
  if (attributes.rolcanlogin) unsafe.push("LOGIN");
  if (attributes.rolsuper) unsafe.push("SUPERUSER");
  if (attributes.rolcreatedb) unsafe.push("CREATEDB");
  if (attributes.rolcreaterole) unsafe.push("CREATEROLE");
  if (attributes.rolbypassrls) unsafe.push("BYPASSRLS");
  if (attributes.rolreplication) unsafe.push("REPLICATION");
  if (unsafe.length > 0) {
    throw new Error(
      `${role} already exists with unsafe attributes (${unsafe.join("/")}); ` +
        `refusing to take over a same-named role - rename or drop it first ` +
        `(this provisioner only ever creates or verifies NOLOGIN roles)`,
    );
  }

  return created;
}

/** Refuse if the role owns relations - ownership can never be repaired. */
async function assertOwnsNothing(
  db: RestrictedRoleExecutor,
  role: string,
): Promise<void> {
  const owned = await db.execute<{ name: string }>(sql`
    select n.nspname || '.' || c.relname as name
      from "pg_class" as "c"
      join "pg_namespace" as "n" on n."oid" = "c"."relnamespace"
      join "pg_roles" as "r" on r."oid" = "c"."relowner"
     where r."rolname" = ${role}
       and n.nspname not in ('pg_catalog', 'information_schema')
       and n.nspname not like 'pg\_%'
     order by 1`);
  if (owned.length > 0) {
    throw new Error(
      `${role} owns database relations (${owned
        .map((row) => row.name)
        .join(", ")}); refusing to provision a request role that owns data`,
    );
  }
}

/** Revoke everything reachable so re-grants are exact and drift heals. */
async function revokeEverything(
  db: RestrictedRoleExecutor,
  role: string,
): Promise<void> {
  const quotedRole = `"${role}"`;
  await db.execute(sql.raw(`revoke all on schema public from ${quotedRole}`));
  await db.execute(
    sql.raw(`revoke all on schema app_security from ${quotedRole}`),
  );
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
    sql.raw(
      `revoke all on all functions in schema app_security from ${quotedRole}`,
    ),
  );
  const databaseName = await db.execute<{ name: string }>(
    sql`select current_database() as name`,
  );
  const currentDb = databaseName[0]?.name;
  if (currentDb === undefined) {
    throw new Error("could not resolve the current database name");
  }
  await db.execute(
    sql.raw(
      `revoke temp on database "${assertIdentifier("database name", currentDb)}" from ${quotedRole}`,
    ),
  );
}

async function appSecurityFunctionCount(
  db: RestrictedRoleExecutor,
): Promise<number> {
  const rows = await db.execute<{ n: number }>(sql`
    select count(*)::int as n
      from "pg_proc" as "p"
      join "pg_namespace" as "n" on "n"."oid" = "p"."pronamespace"
     where "n"."nspname" = 'app_security'`);
  return rows[0]?.n ?? 0;
}

/**
 * Provision (or verify) both request roles with their exact minimum
 * privilege sets. Safe to call repeatedly; throws instead of adopting an
 * unsafe same-named role or one that owns relations.
 */
export async function ensureRequestSimulationRoles(
  db: RestrictedRoleExecutor,
): Promise<RequestSimulationRolesReport> {
  // Derived sets - the same registries the restricted role derives from.
  const tenantTables = tenantRlsTables();
  const readOnlyTables = restrictedReadOnlyTables();

  // Anon's representative reads must stay inside surfaces the registries
  // already classify: a typo here would silently grant a new table.
  const classified = new Set([
    ...tenantTables,
    ...readOnlyTables,
    "platform_administrators",
  ]);
  for (const table of ANON_REPRESENTATIVE_TABLES) {
    if (!classified.has(table)) {
      throw new Error(
        `anon representative table ${table} is not part of the tenant or ` +
          `global-exposure registries; refusing to grant an unclassified table`,
      );
    }
  }

  const functions = await appSecurityFunctionCount(db);

  const provision = async (
    role: string,
    grant: (quotedRole: string) => Promise<{ tables: number; readOnly: number }>,
  ): Promise<RequestRoleProvisionReport> => {
    assertIdentifier("request role name", role);
    const created = await ensureSafeRole(db, role);
    await assertOwnsNothing(db, role);
    await revokeEverything(db, role);

    const quotedRole = `"${role}"`;
    await db.execute(sql.raw(`grant usage on schema public to ${quotedRole}`));
    await db.execute(
      sql.raw(`grant usage on schema app_security to ${quotedRole}`),
    );
    const granted = await grant(quotedRole);
    await db.execute(
      sql.raw(
        `grant execute on all functions in schema app_security to ${quotedRole}`,
      ),
    );

    return {
      role,
      created,
      grantedTables: granted.tables,
      grantedReadOnlyTables: granted.readOnly,
      grantedFunctions: functions,
    };
  };

  const authenticated = await provision(AUTHENTICATED_REQUEST_ROLE, async (quotedRole) => {
    for (const table of tenantTables) {
      await db.execute(
        sql.raw(
          `grant select, insert, update, delete on "public"."${table}" to ${quotedRole}`,
        ),
      );
    }
    for (const table of readOnlyTables) {
      await db.execute(
        sql.raw(`grant select on "public"."${table}" to ${quotedRole}`),
      );
    }
    return { tables: tenantTables.length, readOnly: readOnlyTables.length };
  });

  const anon = await provision(ANON_REQUEST_ROLE, async (quotedRole) => {
    for (const table of ANON_REPRESENTATIVE_TABLES) {
      await db.execute(
        sql.raw(`grant select on "public"."${table}" to ${quotedRole}`),
      );
    }
    return { tables: 0, readOnly: ANON_REPRESENTATIVE_TABLES.length };
  });

  return { authenticated, anon };
}
