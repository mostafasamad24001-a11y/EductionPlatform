import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";
import {
  DATABASE_ROLE_NAMES,
  ROLE_ARCHITECTURE_MARKER,
  parseRoleProvisioningTarget,
} from "../src/roles/database-role-contract.js";
import { provisionRoleArchitectureFromEnvironment } from "../src/roles/role-provisioning.js";

const packageDirectory = process.cwd();
const migrationRunner = resolve(packageDirectory, "migrate.mjs");
const probeDatabase = "education_platform_migration_probe";
const requestSimulationRoles = [
  "education_platform_anon",
  "education_platform_authenticated",
  "education_platform_restricted",
  "education_platform_rls_probe_role",
];
const sentinelSchema = "p10_role_architecture_sentinel";

let admin: ReturnType<typeof postgres> | undefined;
let targetUrl: string;
let migrationUrl: string;
let adminProbeUrl: string;
let runtimeUrl: string;
let roleEnv: Record<string, string | undefined>;
let baselineSystemRoles: Array<Record<string, unknown>> = [];
let migrationProbeCreated = false;
const temporaryDirectories: string[] = [];

function requireIsolatedTarget(): void {
  const target = parseRoleProvisioningTarget(process.env);
  targetUrl = target.url;
  roleEnv = {
    DATABASE_ROLE_PROVISIONING_URL: target.url,
    DATABASE_ROLE_PROVISIONING_DATA_DIRECTORY:
      target.dataDirectory,
    NODE_ENV: "test",
  };

  const migration = new URL(target.url);
  migration.pathname = `/${probeDatabase}`;
  migration.username = DATABASE_ROLE_NAMES.migrator;
  migration.password = "";
  migrationUrl = migration.toString();

  const adminProbe = new URL(target.url);
  adminProbe.pathname = `/${probeDatabase}`;
  adminProbeUrl = adminProbe.toString();

  const runtime = new URL(migrationUrl);
  runtime.username = DATABASE_ROLE_NAMES.runtime;
  runtimeUrl = runtime.toString();
}

function runMigration(
  connectionUrl: string,
  objectRole: string,
): Promise<{ code: number; output: string }> {
  return new Promise((resolveResult, rejectResult) => {
    const child = spawn(process.execPath, [migrationRunner], {
      cwd: packageDirectory,
      env: {
        ...process.env,
        NODE_ENV: "test",
        DATABASE_MIGRATION_URL: connectionUrl,
        DATABASE_MIGRATION_OBJECT_ROLE: objectRole,
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      output += chunk.toString("utf8");
    });
    child.once("error", rejectResult);
    child.once("close", (code) => {
      resolveResult({ code: code ?? -1, output });
    });
  });
}

function createMismatchedMarkerDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), "p10-role-arch-mismatch-abcdef-"));
  temporaryDirectories.push(directory);
  writeFileSync(join(directory, "PG_VERSION"), "16\n");
  writeFileSync(
    join(directory, ROLE_ARCHITECTURE_MARKER),
    JSON.stringify({
      purpose: "education-platform-role-architecture",
      disposable: true,
      clusterName: "p10_role_arch_mismatch_abcdef",
      adminRole: "p10_cluster_admin",
      port: Number(new URL(targetUrl).port),
      dataDirectory: directory,
    }),
  );
  return directory;
}

beforeAll(async () => {
  requireIsolatedTarget();
  admin = postgres(targetUrl, { max: 1, prepare: false, onnotice: () => {} });
  baselineSystemRoles = await admin`
    SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole,
           rolreplication, rolbypassrls, rolinherit
      FROM pg_roles
     WHERE left(rolname, 3) = 'pg_' OR rolname = 'p10_cluster_admin'
     ORDER BY rolname
  `;
  await admin.unsafe(`CREATE SCHEMA ${sentinelSchema}`);
  await admin.unsafe(
    `CREATE TABLE ${sentinelSchema}.untouched (value text NOT NULL)`,
  );
  await admin.unsafe(
    `INSERT INTO ${sentinelSchema}.untouched (value) VALUES ('preserved')`,
  );
  const existingProbe = await admin`
    SELECT datname FROM pg_database WHERE datname = ${probeDatabase}
  `;
  if (existingProbe.length > 0) {
    throw new Error("The isolated role-architecture migration fixture already exists.");
  }

  const first = await provisionRoleArchitectureFromEnvironment(roleEnv);
  expect(first.createdRoles).toHaveLength(3);
  expect(first.membershipCreated).toBe(true);

  const second = await provisionRoleArchitectureFromEnvironment(roleEnv);
  expect(second.createdRoles).toHaveLength(0);
  expect(second.membershipCreated).toBe(false);

  await admin.unsafe(
    `CREATE DATABASE ${probeDatabase} OWNER "${DATABASE_ROLE_NAMES.owner}"`,
  );
  migrationProbeCreated = true;

  const fixture = postgres(adminProbeUrl, {
    max: 1,
    prepare: false,
    onnotice: () => {},
  });
  try {
    await fixture.unsafe("CREATE SCHEMA auth");
    await fixture.unsafe(
      "CREATE TABLE auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid())",
    );
    await fixture.unsafe(
      "GRANT USAGE ON SCHEMA auth TO education_platform_owner",
    );
    await fixture.unsafe(
      "GRANT SELECT, REFERENCES ON TABLE auth.users TO education_platform_owner",
    );
  } finally {
    await fixture.end();
  }
});

afterAll(async () => {
  if (admin) {
    await admin.unsafe(`DROP SCHEMA IF EXISTS ${sentinelSchema} CASCADE`);
  }
  if (migrationProbeCreated && admin) {
    await admin.unsafe(
      `DROP DATABASE IF EXISTS ${probeDatabase} WITH (FORCE)`,
    );
  }
  await admin?.end();
  for (const directory of temporaryDirectories) {
    rmSync(directory, { recursive: true, force: true });
  }
});

describe("isolated PostgreSQL role architecture", () => {
  it("provisions only the three explicitly designed login/owner roles and repeats safely", async () => {
    const roles = await admin!`
      SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole,
             rolreplication, rolbypassrls, rolinherit, rolconnlimit,
             rolvaliduntil
        FROM pg_roles
       WHERE rolname = ANY(${[
         DATABASE_ROLE_NAMES.owner,
         DATABASE_ROLE_NAMES.migrator,
         DATABASE_ROLE_NAMES.runtime,
       ]})
       ORDER BY rolname
    `;
    expect(roles).toHaveLength(3);
    for (const role of roles) {
      expect(role.rolsuper).toBe(false);
      expect(role.rolcreatedb).toBe(false);
      expect(role.rolcreaterole).toBe(false);
      expect(role.rolreplication).toBe(false);
      expect(role.rolbypassrls).toBe(false);
      expect(role.rolinherit).toBe(false);
      expect(role.rolconnlimit).toBe(-1);
      expect(role.rolvaliduntil).toBeNull();
    }
    expect(
      roles.find((role) => role.rolname === DATABASE_ROLE_NAMES.owner)?.rolcanlogin,
    ).toBe(false);
    expect(
      roles.find((role) => role.rolname === DATABASE_ROLE_NAMES.migrator)?.rolcanlogin,
    ).toBe(true);
    expect(
      roles.find((role) => role.rolname === DATABASE_ROLE_NAMES.runtime)?.rolcanlogin,
    ).toBe(true);

    const appRoles = await admin`
      SELECT rolname
        FROM pg_roles
       WHERE rolname = ANY(${[
         ...Object.values(DATABASE_ROLE_NAMES),
         ...requestSimulationRoles,
       ]})
    `;
    expect(appRoles.map((role) => role.rolname).sort()).toEqual(
      Object.values(DATABASE_ROLE_NAMES).sort(),
    );
    const preservedObject = await admin!.unsafe(
      `SELECT value FROM ${sentinelSchema}.untouched`,
    );
    expect(preservedObject).toEqual([{ value: "preserved" }]);
  });

  it("grants only explicit SET ROLE from the migration login to the non-login owner", async () => {
    const memberships = await admin`
      SELECT granted.rolname AS granted_role, member.rolname AS member_role,
             membership.admin_option, membership.inherit_option,
             membership.set_option
        FROM pg_auth_members AS membership
        JOIN pg_roles AS granted ON granted.oid = membership.roleid
        JOIN pg_roles AS member ON member.oid = membership.member
       WHERE granted.rolname = ANY(${Object.values(DATABASE_ROLE_NAMES)})
          OR member.rolname = ANY(${Object.values(DATABASE_ROLE_NAMES)})
       ORDER BY 1, 2
    `;
    expect(memberships).toEqual([
      {
        granted_role: DATABASE_ROLE_NAMES.owner,
        member_role: DATABASE_ROLE_NAMES.migrator,
        admin_option: false,
        inherit_option: false,
        set_option: true,
      },
    ]);

    const login = postgres(migrationUrl, { max: 1, prepare: false });
    try {
      const initial = await login`SELECT current_user AS current_user`;
      expect(initial[0]?.current_user).toBe(DATABASE_ROLE_NAMES.migrator);
      await expect(login.unsafe("CREATE DATABASE p10_forbidden_database")).rejects.toBeTruthy();
      await login.unsafe(`SET ROLE "${DATABASE_ROLE_NAMES.owner}"`);
      const assumed = await login`SELECT current_user AS current_user`;
      expect(assumed[0]?.current_user).toBe(DATABASE_ROLE_NAMES.owner);
      await login.unsafe("RESET ROLE");
      await expect(
        login.unsafe('SET ROLE "p10_cluster_admin"'),
      ).rejects.toBeTruthy();
    } finally {
      await login.end();
    }
    const forbiddenDatabase = await admin`
      SELECT datname FROM pg_database WHERE datname = 'p10_forbidden_database'
    `;
    expect(forbiddenDatabase).toHaveLength(0);
  });

  it("prevents runtime login from owning data or assuming migration/owner roles", async () => {
    const runtime = postgres(runtimeUrl, { max: 1, prepare: false });
    try {
      const identity = await runtime`SELECT current_user AS current_user`;
      expect(identity[0]?.current_user).toBe(DATABASE_ROLE_NAMES.runtime);
      await expect(
        runtime.unsafe(`SET ROLE "${DATABASE_ROLE_NAMES.owner}"`),
      ).rejects.toBeTruthy();
      await expect(
        runtime.unsafe(`SET ROLE "${DATABASE_ROLE_NAMES.migrator}"`),
      ).rejects.toBeTruthy();
      await expect(
        runtime.unsafe("SELECT * FROM public.institutions LIMIT 1"),
      ).rejects.toBeTruthy();
      await expect(
        runtime.unsafe("CREATE DATABASE p10_runtime_forbidden_database"),
      ).rejects.toBeTruthy();
    } finally {
      await runtime.end();
    }

    const forbiddenDatabase = await admin`
      SELECT datname FROM pg_database WHERE datname = 'p10_runtime_forbidden_database'
    `;
    expect(forbiddenDatabase).toHaveLength(0);
  });

  it("does not permit the NOLOGIN object owner to authenticate", async () => {
    const ownerUrl = new URL(migrationUrl);
    ownerUrl.username = DATABASE_ROLE_NAMES.owner;
    const owner = postgres(ownerUrl.toString(), {
      max: 1,
      prepare: false,
    });
    try {
      await expect(owner`SELECT 1`).rejects.toBeTruthy();
    } finally {
      await owner.end();
    }
  });

  it("rejects an application database target before provisioning", async () => {
    const wrongDatabaseUrl = new URL(targetUrl);
    wrongDatabaseUrl.pathname = `/${probeDatabase}`;
    await expect(
      provisionRoleArchitectureFromEnvironment({
        ...roleEnv,
        DATABASE_ROLE_PROVISIONING_URL: wrongDatabaseUrl.toString(),
      }),
    ).rejects.toThrow(/password-free loopback administrator URL/);

    const roles = await admin!`
      SELECT count(*)::int AS count
        FROM pg_roles
       WHERE rolname = ANY(${Object.values(DATABASE_ROLE_NAMES)})
    `;
    expect(roles[0]?.count).toBe(3);
  });

  it("rejects a live server whose data directory does not match the temporary marker", async () => {
    const mismatchedDirectory = createMismatchedMarkerDirectory();
    await expect(
      provisionRoleArchitectureFromEnvironment({
        ...roleEnv,
        DATABASE_ROLE_PROVISIONING_DATA_DIRECTORY: mismatchedDirectory,
      }),
    ).rejects.toThrow(/does not match the marked temporary cluster/);
    const roles = await admin!`
      SELECT count(*)::int AS count
        FROM pg_roles
       WHERE rolname = ANY(${Object.values(DATABASE_ROLE_NAMES)})
    `;
    expect(roles[0]?.count).toBe(3);
  });

  it("executes all migrations as the designated owner through the separate migration login", async () => {
    const firstRun = await runMigration(
      migrationUrl,
      DATABASE_ROLE_NAMES.owner,
    );
    expect(firstRun.code, firstRun.output).toBe(0);
    expect(firstRun.output).toMatch(/55 applied, 0 skipped/);
    expect(firstRun.output).not.toContain(targetUrl);

    const database = postgres(adminProbeUrl, {
      max: 1,
      prepare: false,
    });
    try {
      const schemaOwner = await database`
        SELECT r.rolname AS owner_name
          FROM pg_namespace AS n
          JOIN pg_roles AS r ON r.oid = n.nspowner
         WHERE n.nspname = 'drizzle'
      `;
      expect(schemaOwner[0]?.owner_name).toBe(DATABASE_ROLE_NAMES.owner);

      const ledger = await database`
        SELECT count(*)::int AS count,
               count(DISTINCT hash)::int AS distinct_hashes,
               min(created_at) IS NOT NULL AS timestamps_present
          FROM drizzle.__drizzle_migrations
      `;
      expect(ledger[0]).toEqual({
        count: 55,
        distinct_hashes: 55,
        timestamps_present: true,
      });

      const objectOwners = await database`
        SELECT count(DISTINCT tableowner)::int AS owner_count,
               min(tableowner) AS owner_name
          FROM pg_tables
         WHERE schemaname = 'public'
      `;
      expect(objectOwners[0]?.owner_count).toBe(1);
      expect(objectOwners[0]?.owner_name).toBe(DATABASE_ROLE_NAMES.owner);
    } finally {
      await database.end();
    }

    const repeat = await runMigration(
      migrationUrl,
      DATABASE_ROLE_NAMES.owner,
    );
    expect(repeat.code).toBe(0);
    expect(repeat.output).toMatch(
      /0 applied, 55 skipped \(already applied\)/,
    );
    const ownershipRepeat =
      await provisionRoleArchitectureFromEnvironment(roleEnv);
    expect(ownershipRepeat.createdRoles).toHaveLength(0);
    expect(ownershipRepeat.membershipCreated).toBe(false);
  }, 120000);

  it("does not fall back when runtime cannot assume the configured migration owner", async () => {
    const adminProbe = postgres(adminProbeUrl, {
      max: 1,
      prepare: false,
    });
    const before = await adminProbe`
      SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations
    `;
    const unauthorized = await runMigration(
      runtimeUrl,
      DATABASE_ROLE_NAMES.owner,
    );
    expect(unauthorized.code).toBe(1);
    expect(unauthorized.output).toContain("SQLSTATE 42501");
    expect(unauthorized.output).not.toContain(runtimeUrl);
    const after = await adminProbe`
      SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations
    `;
    expect(after[0]?.count).toBe(before[0]?.count);
    await adminProbe.end();
  });

  it("refuses unexpected non-system roles without modifying them", async () => {
    await admin!.unsafe("CREATE ROLE p10_unrelated_sentinel NOLOGIN");
    try {
      await expect(
        provisionRoleArchitectureFromEnvironment(roleEnv),
      ).rejects.toThrow(/Unexpected non-system cluster role/);
      const sentinel = await admin!`
        SELECT rolcanlogin, rolsuper, rolcreatedb, rolcreaterole
          FROM pg_roles
         WHERE rolname = 'p10_unrelated_sentinel'
      `;
      expect(sentinel).toEqual([
        {
          rolcanlogin: false,
          rolsuper: false,
          rolcreatedb: false,
          rolcreaterole: false,
        },
      ]);
    } finally {
      await admin!.unsafe("DROP ROLE p10_unrelated_sentinel");
    }
  });

  it("preserves system roles and rejects unsafe drift without silently repairing it", async () => {
    const systemBefore = await admin!`
      SELECT rolname, rolcanlogin, rolsuper, rolcreatedb, rolcreaterole,
             rolreplication, rolbypassrls, rolinherit
        FROM pg_roles
       WHERE left(rolname, 3) = 'pg_' OR rolname = 'p10_cluster_admin'
       ORDER BY rolname
    `;
    expect(systemBefore).toEqual(baselineSystemRoles);

    await admin!.unsafe(
      `ALTER ROLE "${DATABASE_ROLE_NAMES.runtime}" SUPERUSER`,
    );
    try {
      await expect(
        provisionRoleArchitectureFromEnvironment(roleEnv),
      ).rejects.toThrow(/does not match the required safe definition/);
      const drift = await admin!`
        SELECT rolsuper FROM pg_roles
         WHERE rolname = ${DATABASE_ROLE_NAMES.runtime}
      `;
      expect(drift[0]?.rolsuper).toBe(true);
    } finally {
      await admin!.unsafe(
        `ALTER ROLE "${DATABASE_ROLE_NAMES.runtime}" NOSUPERUSER`,
      );
    }

    const repaired = await admin!`
      SELECT rolsuper FROM pg_roles
       WHERE rolname = ${DATABASE_ROLE_NAMES.runtime}
    `;
    expect(repaired[0]?.rolsuper).toBe(false);
  });
});
