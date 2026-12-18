import postgres from "postgres";
import { resolve } from "node:path";
import {
  DATABASE_ROLE_NAMES,
  ROLE_ARCHITECTURE_DEFINITIONS,
  RoleArchitectureError,
  expectedRequestRoleNames,
  parseRoleProvisioningTarget,
  quoteRoleIdentifier,
  type RoleProvisioningTarget,
} from "./database-role-contract.js";
import { RESTRICTED_ROLE_NAME } from "../security/restricted-role.js";

type RoleSqlClient = Pick<ReturnType<typeof postgres>, "unsafe">;

interface ServerIdentity {
  current_database: string;
  current_user: string;
  session_user: string;
  server_address: string;
  server_port: number;
  data_directory: string;
  cluster_name: string;
  server_version_num: number;
  admin_superuser: boolean;
}

interface RoleRow {
  rolname: string;
  rolcanlogin: boolean;
  rolsuper: boolean;
  rolcreatedb: boolean;
  rolcreaterole: boolean;
  rolreplication: boolean;
  rolbypassrls: boolean;
  rolinherit: boolean;
  rolconnlimit: number;
  rolvaliduntil: string | null;
}

interface DatabaseRow {
  datname: string;
  owner_name: string;
  datistemplate: boolean;
}

interface OwnershipAuditRow {
  unexpected_schema_owner: boolean;
  unexpected_relation_owner: boolean;
  unexpected_function_or_type_owner: boolean;
  unexpected_large_object_owner: boolean;
}

interface MembershipRow {
  granted_role: string;
  member_role: string;
  admin_option: boolean;
  inherit_option: boolean;
  set_option: boolean;
}

export interface RoleProvisioningResult {
  readonly createdRoles: readonly string[];
  readonly membershipCreated: boolean;
  readonly serverVersion: number;
  readonly roleNames: readonly string[];
}

const ALLOWED_APP_DATABASES = new Set([
  "education_platform_dev",
  "education_platform_test",
  "education_platform_migration_probe",
]);

function roleNamesForGuard(target: RoleProvisioningTarget): Set<string> {
  return new Set([
    target.marker.adminRole,
    ...Object.values(DATABASE_ROLE_NAMES),
    ...expectedRequestRoleNames(),
    RESTRICTED_ROLE_NAME,
  ]);
}

async function rows<T>(
  client: RoleSqlClient,
  query: string,
  parameters: readonly unknown[] = [],
): Promise<T[]> {
  return (await client.unsafe(query, [...parameters] as never[])) as unknown as T[];
}

async function inspectServer(
  client: RoleSqlClient,
  target: RoleProvisioningTarget,
): Promise<ServerIdentity> {
  const result = await rows<ServerIdentity>(
    client,
    `SELECT current_database() AS current_database,
            current_user AS current_user,
            session_user AS session_user,
            host(inet_server_addr()) AS server_address,
            inet_server_port() AS server_port,
            current_setting('data_directory') AS data_directory,
            current_setting('cluster_name') AS cluster_name,
            current_setting('server_version_num')::integer AS server_version_num,
            (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) AS admin_superuser`,
  );
  const identity = result[0];
  // PostgreSQL reports the data directory with forward slashes even on
  // Windows. Resolve both values so path separators cannot produce a false
  // mismatch while the absolute directory identity must still match exactly.
  const dataDirectoryMatches = identity
    ? resolve(identity.data_directory) === resolve(target.dataDirectory)
    : false;
  if (
    !identity ||
    identity.current_database !== "postgres" ||
    identity.current_user !== target.marker.adminRole ||
    identity.session_user !== target.marker.adminRole ||
    identity.server_address !== "127.0.0.1" ||
    identity.server_port !== target.marker.port ||
    !dataDirectoryMatches ||
    identity.cluster_name !== target.marker.clusterName ||
    identity.admin_superuser !== true ||
    identity.server_version_num < 150000
  ) {
    throw new RoleArchitectureError(
      "isolation",
      "Connected PostgreSQL server does not match the marked temporary cluster and administrator.",
    );
  }
  if (identity.server_version_num >= 160000) {
    return identity;
  }
  return identity;
}

async function inspectRoles(client: RoleSqlClient): Promise<RoleRow[]> {
  return rows<RoleRow>(
    client,
    `SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole,
            rolreplication, rolbypassrls, rolinherit, rolconnlimit,
            rolvaliduntil
       FROM pg_roles
      WHERE left(rolname, 3) <> 'pg_'
      ORDER BY rolname`,
  );
}

async function inspectDatabases(client: RoleSqlClient): Promise<DatabaseRow[]> {
  return rows<DatabaseRow>(
    client,
    `SELECT datname, pg_get_userbyid(datdba) AS owner_name, datistemplate
       FROM pg_database
      ORDER BY datname`,
  );
}

async function inspectMemberships(
  client: RoleSqlClient,
  serverVersion: number,
): Promise<MembershipRow[]> {
  if (serverVersion >= 160000) {
    return rows<MembershipRow>(
      client,
      `SELECT granted.rolname AS granted_role,
              member.rolname AS member_role,
              membership.admin_option,
              membership.inherit_option,
              membership.set_option
         FROM pg_auth_members AS membership
         JOIN pg_roles AS granted ON granted.oid = membership.roleid
         JOIN pg_roles AS member ON member.oid = membership.member
        ORDER BY granted.rolname, member.rolname`,
    );
  }
  return rows<MembershipRow>(
    client,
    `SELECT granted.rolname AS granted_role,
            member.rolname AS member_role,
            membership.admin_option,
            member.rolinherit AS inherit_option,
            TRUE AS set_option
       FROM pg_auth_members AS membership
       JOIN pg_roles AS granted ON granted.oid = membership.roleid
       JOIN pg_roles AS member ON member.oid = membership.member
      ORDER BY granted.rolname, member.rolname`,
  );
}

function assertRoleIsSafe(role: RoleRow, expectedLogin: boolean): void {
  if (
    role.rolcanlogin !== expectedLogin ||
    role.rolsuper ||
    role.rolcreatedb ||
    role.rolcreaterole ||
    role.rolreplication ||
    role.rolbypassrls ||
    role.rolinherit ||
    role.rolconnlimit !== -1 ||
    role.rolvaliduntil !== null
  ) {
    throw new RoleArchitectureError(
      "role-conflict",
      `Existing role ${role.rolname} does not match the required safe definition; refusing to change or adopt it.`,
    );
  }
}

function assertRequestRoleIsSafe(role: RoleRow): void {
  if (
    role.rolcanlogin ||
    role.rolsuper ||
    role.rolcreatedb ||
    role.rolcreaterole ||
    role.rolreplication ||
    role.rolbypassrls
  ) {
    throw new RoleArchitectureError(
      "request-role-conflict",
      `Existing request-simulation role ${role.rolname} has unexpected login or administrative attributes.`,
    );
  }
}

function assertRestrictedRoleIsSafe(role: RoleRow): void {
  if (
    role.rolcanlogin ||
    role.rolsuper ||
    role.rolcreatedb ||
    role.rolcreaterole ||
    role.rolreplication ||
    role.rolbypassrls
  ) {
    throw new RoleArchitectureError(
      "restricted-role-conflict",
      "The restricted RLS role has unexpected login or administrative attributes.",
    );
  }
}

function assertDatabaseInventory(
  databases: readonly DatabaseRow[],
  ownerRoleExists: boolean,
): void {
  for (const database of databases) {
    if (database.datname === "postgres" || database.datistemplate) continue;
    if (
      !ALLOWED_APP_DATABASES.has(database.datname) ||
      !ownerRoleExists ||
      database.owner_name !== DATABASE_ROLE_NAMES.owner
    ) {
      throw new RoleArchitectureError(
        "database-inventory",
        "The temporary cluster contains an unexpected database or an application database not owned by the designated object owner.",
      );
    }
  }
}

async function assertOwnershipInventory(
  target: RoleProvisioningTarget,
  databases: readonly DatabaseRow[],
): Promise<void> {
  const roleNames = Object.values(DATABASE_ROLE_NAMES);
  const ownerSchemas = ["public", "drizzle", "app_security"];
  for (const database of databases) {
    if (
      database.datname === "postgres" ||
      database.datistemplate ||
      !ALLOWED_APP_DATABASES.has(database.datname)
    ) {
      continue;
    }
    const databaseUrl = new URL(target.url);
    databaseUrl.pathname = `/${database.datname}`;
    const client = postgres(databaseUrl.toString(), {
      max: 1,
      prepare: false,
      connect_timeout: 5,
      onnotice: () => {},
    });
    try {
      const result = (await client.unsafe(
        `SELECT
           EXISTS (
             SELECT 1
               FROM pg_namespace AS namespace
               JOIN pg_roles AS role ON role.oid = namespace.nspowner
              WHERE role.rolname = ANY($1::text[])
                AND (
                  role.rolname <> $2
                  OR namespace.nspname <> ALL($3::text[])
                )
           ) AS unexpected_schema_owner,
           EXISTS (
             SELECT 1
               FROM pg_class AS relation
               JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
               JOIN pg_roles AS role ON role.oid = relation.relowner
              WHERE role.rolname = ANY($1::text[])
                AND left(namespace.nspname, 3) <> 'pg_'
                AND namespace.nspname <> 'information_schema'
                AND (
                  role.rolname <> $2
                  OR namespace.nspname <> ALL($3::text[])
                )
           ) AS unexpected_relation_owner,
           EXISTS (
             SELECT 1
               FROM pg_type AS object_type
               JOIN pg_namespace AS namespace ON namespace.oid = object_type.typnamespace
               JOIN pg_roles AS role ON role.oid = object_type.typowner
              WHERE role.rolname = ANY($1::text[])
                AND left(namespace.nspname, 3) <> 'pg_'
                AND namespace.nspname <> 'information_schema'
                AND (
                  role.rolname <> $2
                  OR namespace.nspname <> ALL($3::text[])
                )
           )
           OR EXISTS (
             SELECT 1
               FROM pg_proc AS routine
               JOIN pg_namespace AS namespace ON namespace.oid = routine.pronamespace
               JOIN pg_roles AS role ON role.oid = routine.proowner
              WHERE role.rolname = ANY($1::text[])
                AND left(namespace.nspname, 3) <> 'pg_'
                AND namespace.nspname <> 'information_schema'
                AND (
                  role.rolname <> $2
                  OR namespace.nspname <> ALL($3::text[])
                )
           ) AS unexpected_function_or_type_owner,
           EXISTS (
             SELECT 1
               FROM pg_largeobject_metadata AS large_object
               JOIN pg_roles AS role ON role.oid = large_object.lomowner
              WHERE role.rolname = ANY($1::text[])
           ) AS unexpected_large_object_owner`,
        [roleNames, DATABASE_ROLE_NAMES.owner, ownerSchemas],
      )) as OwnershipAuditRow[];
      const audit = result[0];
      if (
        !audit ||
        audit.unexpected_schema_owner ||
        audit.unexpected_relation_owner ||
        audit.unexpected_function_or_type_owner ||
        audit.unexpected_large_object_owner
      ) {
        throw new RoleArchitectureError(
          "ownership-conflict",
          `Existing ownership in ${database.datname} is outside the designated application-owner schemas; refusing blanket reassignment.`,
        );
      }
    } finally {
      await client.end({ timeout: 5 });
    }
  }
}

function assertMembershipInventory(
  memberships: readonly MembershipRow[],
): { ownerMembership: boolean; runtimeRestrictedMembership: boolean } {
  let ownerMembership = false;
  let runtimeRestrictedMembership = false;
  const applicationRoles = new Set([
    ...Object.values(DATABASE_ROLE_NAMES),
    ...expectedRequestRoleNames(),
    RESTRICTED_ROLE_NAME,
  ]);
  for (const membership of memberships) {
    if (
      !applicationRoles.has(membership.granted_role) &&
      !applicationRoles.has(membership.member_role)
    ) {
      continue;
    }
    const isExpectedOwnerMembership =
      membership.granted_role === DATABASE_ROLE_NAMES.owner &&
      membership.member_role === DATABASE_ROLE_NAMES.migrator &&
      membership.admin_option === false &&
      membership.inherit_option === false &&
      membership.set_option === true;
    const isExpectedRuntimeMembership =
      membership.granted_role === RESTRICTED_ROLE_NAME &&
      membership.member_role === DATABASE_ROLE_NAMES.runtime &&
      membership.admin_option === false &&
      membership.inherit_option === false &&
      membership.set_option === true;
    if (!isExpectedOwnerMembership && !isExpectedRuntimeMembership) {
      throw new RoleArchitectureError(
        "membership-conflict",
        `Unexpected membership involving ${membership.granted_role} and ${membership.member_role}; refusing to change role boundaries.`,
      );
    }
    if (isExpectedOwnerMembership) ownerMembership = true;
    if (isExpectedRuntimeMembership) runtimeRestrictedMembership = true;
  }
  return { ownerMembership, runtimeRestrictedMembership };
}

function assertRoleInventory(
  roles: readonly RoleRow[],
  target: RoleProvisioningTarget,
): void {
  const allowed = roleNamesForGuard(target);
  const unexpected = roles.find((role) => !allowed.has(role.rolname));
  if (unexpected) {
    throw new RoleArchitectureError(
      "role-inventory",
      `Unexpected non-system cluster role ${unexpected.rolname}; provider-managed or unrelated roles are not modified.`,
    );
  }
  for (const definition of ROLE_ARCHITECTURE_DEFINITIONS) {
    const role = roles.find((candidate) => candidate.rolname === definition.name);
    if (role) assertRoleIsSafe(role, definition.login);
  }
  for (const requestRole of expectedRequestRoleNames()) {
    const role = roles.find((candidate) => candidate.rolname === requestRole);
    if (role) assertRequestRoleIsSafe(role);
  }
  const restrictedRole = roles.find(
    (role) => role.rolname === RESTRICTED_ROLE_NAME,
  );
  if (restrictedRole) assertRestrictedRoleIsSafe(restrictedRole);
}

function roleCreationSql(name: string, login: boolean): string {
  const quoted = quoteRoleIdentifier(name);
  const loginClause = login ? "LOGIN" : "NOLOGIN";
  return `CREATE ROLE ${quoted} ${loginClause} NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`;
}

async function createMissingRoles(
  client: RoleSqlClient,
  roles: readonly RoleRow[],
): Promise<string[]> {
  const existingNames = new Set(roles.map((role) => role.rolname));
  const created: string[] = [];
  for (const definition of ROLE_ARCHITECTURE_DEFINITIONS) {
    if (existingNames.has(definition.name)) continue;
    await client.unsafe(roleCreationSql(definition.name, definition.login));
    created.push(definition.name);
  }
  return created;
}

export async function provisionRoleArchitecture(
  client: RoleSqlClient,
  target: RoleProvisioningTarget,
): Promise<RoleProvisioningResult> {
  const server = await inspectServer(client, target);
  const initialRoles = await inspectRoles(client);
  const initialRoleNames = new Set(initialRoles.map((role) => role.rolname));
  if (!initialRoleNames.has(target.marker.adminRole)) {
    throw new RoleArchitectureError(
      "administrator",
      "The cluster administrator role is missing from the marked temporary cluster.",
    );
  }
  assertRoleInventory(initialRoles, target);
  const initialDatabases = await inspectDatabases(client);
  assertDatabaseInventory(
    initialDatabases,
    initialRoleNames.has(DATABASE_ROLE_NAMES.owner),
  );
  await assertOwnershipInventory(target, initialDatabases);
  const initialMemberships = await inspectMemberships(
    client,
    server.server_version_num,
  );
  const membershipState = assertMembershipInventory(initialMemberships);

  const owner = initialRoles.find(
    (role) => role.rolname === DATABASE_ROLE_NAMES.owner,
  );
  const migrator = initialRoles.find(
    (role) => role.rolname === DATABASE_ROLE_NAMES.migrator,
  );
  if (membershipState.ownerMembership && (!owner || !migrator)) {
    throw new RoleArchitectureError(
      "membership-conflict",
      "The owner membership exists without both expected role definitions.",
    );
  }

  let createdRoles: string[] = [];
  let membershipCreated = false;
  await client.unsafe("BEGIN");
  try {
    createdRoles = await createMissingRoles(client, initialRoles);
    if (!membershipState.ownerMembership) {
      const ownerName = quoteRoleIdentifier(DATABASE_ROLE_NAMES.owner);
      const migratorName = quoteRoleIdentifier(DATABASE_ROLE_NAMES.migrator);
      const grant =
        server.server_version_num >= 160000
          ? `GRANT ${ownerName} TO ${migratorName} WITH INHERIT FALSE, SET TRUE, ADMIN FALSE`
          : `GRANT ${ownerName} TO ${migratorName}`;
      await client.unsafe(grant);
      membershipCreated = true;
    }
    await client.unsafe("COMMIT");
  } catch (error) {
    try {
      await client.unsafe("ROLLBACK");
    } catch {
      // Preserve the original safe failure; the connection closes in the CLI.
    }
    throw error;
  }

  const finalRoles = await inspectRoles(client);
  assertRoleInventory(finalRoles, target);
  const finalDatabases = await inspectDatabases(client);
  assertDatabaseInventory(finalDatabases, true);
  await assertOwnershipInventory(target, finalDatabases);
  const finalMemberships = await inspectMemberships(
    client,
    server.server_version_num,
  );
  const finalMembershipState = assertMembershipInventory(finalMemberships);
  if (
    finalMembershipState.runtimeRestrictedMembership &&
    !finalRoles.some((role) => role.rolname === RESTRICTED_ROLE_NAME)
  ) {
    throw new RoleArchitectureError(
      "membership-conflict",
      "The runtime restricted-role membership exists without its role definition.",
    );
  }
  const expectedRoleNames = ROLE_ARCHITECTURE_DEFINITIONS.map(
    (definition) => definition.name,
  );
  if (
    expectedRoleNames.some(
      (name) => !finalRoles.some((role) => role.rolname === name),
    )
  ) {
    throw new RoleArchitectureError(
      "verification",
      "One or more expected application roles are missing after provisioning.",
    );
  }

  return {
    createdRoles,
    membershipCreated,
    serverVersion: server.server_version_num,
    roleNames: expectedRoleNames,
  };
}

export async function provisionRoleArchitectureFromEnvironment(
  env: Record<string, string | undefined>,
): Promise<RoleProvisioningResult> {
  const target = parseRoleProvisioningTarget(env);
  const client = postgres(target.url, {
    max: 1,
    prepare: false,
    connect_timeout: 5,
    onnotice: () => {},
  });
  try {
    const connection = await client.reserve();
    try {
      return await provisionRoleArchitecture(connection, target);
    } finally {
      connection.release();
    }
  } finally {
    await client.end({ timeout: 5 });
  }
}
