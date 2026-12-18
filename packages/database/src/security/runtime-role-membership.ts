import { sql, type SQLWrapper } from "drizzle-orm";
import { DATABASE_ROLE_NAMES } from "../roles/database-role-contract.js";
import { RESTRICTED_ROLE_NAME } from "./restricted-role.js";

export interface RuntimeRoleMembershipExecutor {
  execute<TRow extends Record<string, unknown>>(
    query: SQLWrapper | string,
  ): PromiseLike<TRow[]>;
}

interface RoleState extends Record<string, unknown> {
  rolname: string;
  rolcanlogin: boolean;
  rolsuper: boolean;
  rolcreatedb: boolean;
  rolcreaterole: boolean;
  rolreplication: boolean;
  rolbypassrls: boolean;
  rolinherit: boolean;
}

interface MembershipState extends Record<string, unknown> {
  granted_role: string;
  member_role: string;
  admin_option: boolean;
  inherit_option: boolean;
  set_option: boolean;
}

/**
 * Allow the runtime login to SET ROLE to the isolated RLS role without
 * inheriting its grants. This does not give the runtime login any table
 * privileges until the API has verified identity and starts a request-local
 * transaction.
 *
 * Unexpected memberships or role attributes fail closed instead of being
 * silently rewritten.
 */
export async function ensureRuntimeRestrictedRoleMembership(
  db: RuntimeRoleMembershipExecutor,
): Promise<{ created: boolean }> {
  const names = await db.execute<RoleState>(sql`
    select
      "role"."rolname",
      "role"."rolcanlogin",
      "role"."rolsuper",
      "role"."rolcreatedb",
      "role"."rolcreaterole",
      "role"."rolreplication",
      "role"."rolbypassrls",
      "role"."rolinherit"
    from "pg_roles" as "role"
    where "role"."rolname" in (
      ${DATABASE_ROLE_NAMES.runtime},
      ${RESTRICTED_ROLE_NAME}
    )
    order by "role"."rolname"`);
  const runtime = names.find(
    (role) => role.rolname === DATABASE_ROLE_NAMES.runtime,
  );
  const restricted = names.find(
    (role) => role.rolname === RESTRICTED_ROLE_NAME,
  );
  if (
    !runtime ||
    !restricted ||
    !runtime.rolcanlogin ||
    runtime.rolsuper ||
    runtime.rolcreatedb ||
    runtime.rolcreaterole ||
    runtime.rolreplication ||
    runtime.rolbypassrls ||
    runtime.rolinherit ||
    restricted.rolcanlogin ||
    restricted.rolsuper ||
    restricted.rolcreatedb ||
    restricted.rolcreaterole ||
    restricted.rolreplication ||
    restricted.rolbypassrls
  ) {
    throw new Error(
      "Runtime and restricted database roles must exist with their approved non-administrative attributes.",
    );
  }

  const memberships = await db.execute<MembershipState>(sql`
    select
      "granted"."rolname" as "granted_role",
      "member"."rolname" as "member_role",
      "membership"."admin_option",
      "membership"."inherit_option",
      "membership"."set_option"
    from "pg_auth_members" as "membership"
    inner join "pg_roles" as "granted"
      on "granted"."oid" = "membership"."roleid"
    inner join "pg_roles" as "member"
      on "member"."oid" = "membership"."member"
    where "granted"."rolname" = ${RESTRICTED_ROLE_NAME}
       or "member"."rolname" = ${DATABASE_ROLE_NAMES.runtime}
    order by 1, 2`);

  const expected = memberships.find(
    (membership) =>
      membership.granted_role === RESTRICTED_ROLE_NAME &&
      membership.member_role === DATABASE_ROLE_NAMES.runtime,
  );
  const unexpected = memberships.filter(
    (membership) =>
      membership.granted_role !== RESTRICTED_ROLE_NAME ||
      membership.member_role !== DATABASE_ROLE_NAMES.runtime,
  );
  if (unexpected.length > 0) {
    throw new Error(
      "Unexpected membership involving the runtime or restricted database role; refusing to modify role boundaries.",
    );
  }
  if (
    expected &&
    (expected.admin_option ||
      expected.inherit_option ||
      !expected.set_option)
  ) {
    throw new Error(
      "Runtime-to-restricted membership has unsafe options; refusing to modify role boundaries.",
    );
  }
  if (expected) return { created: false };

  await db.execute(
    sql`grant "education_platform_restricted" to "education_platform_runtime"
      with admin false, inherit false, set true`,
  );

  return { created: true };
}
