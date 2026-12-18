/**
 * Prompt 12 — future-object default privilege hardening.
 *
 * Creates real objects in the disposable TEST_DATABASE_URL using both actual
 * object-creation identities: the migrator login with SET ROLE to the designated
 * owner, and the migrator login directly in a temporary schema it owns. The
 * suite then inspects effective privileges for PUBLIC, an unprivileged probe
 * login, and the approved restricted runtime path.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";

import { closeTestDb, getTestDb } from "./helpers.js";

const OWNER_ROLE = "education_platform_owner";
const MIGRATOR_ROLE = "education_platform_migrator";
const RUNTIME_ROLE = "education_platform_runtime";
const RESTRICTED_ROLE = "education_platform_restricted";
const PROBE_ROLE = "p12_default_probe";
const PROBE_PASSWORD = randomUUID();
const PROBE_SCHEMA = "p12_default_probe_schema";
const TABLE = "public.p12_default_probe_table";
const SEQUENCE = "public.p12_default_probe_seq";
const FUNCTION = "public.p12_default_probe_fn";
const VIEW = "public.p12_default_probe_view";
const TYPE = "public.p12_default_probe_type";
const MIGRATOR_FUNCTION = `${PROBE_SCHEMA}.p12_migrator_probe_fn`;

type SqlClient = ReturnType<typeof postgres>;
type ReservedClient = Awaited<ReturnType<SqlClient["reserve"]>>;

function roleUrl(role: string): string {
  const url = new URL(process.env["TEST_DATABASE_URL"] ?? "");
  url.username = role;
  url.password = role === PROBE_ROLE ? PROBE_PASSWORD : (process.env["TEST_DATABASE_ROLE_PASSWORD"] ?? "");
  return url.toString();
}

let admin: SqlClient | undefined;
let creatorSql: SqlClient | undefined;
let creator: ReservedClient | undefined;

beforeAll(async () => {
  getTestDb();
  admin = postgres(process.env["TEST_DATABASE_URL"] ?? "", {
    max: 1,
    prepare: false,
    onnotice: () => {},
  });

  await admin.unsafe(`DROP ROLE IF EXISTS "${PROBE_ROLE}"`);
  await admin.unsafe(`CREATE ROLE "${PROBE_ROLE}" LOGIN NOINHERIT NOSUPERUSER
    NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${PROBE_PASSWORD}'`);
  await admin.unsafe(`DROP SCHEMA IF EXISTS "${PROBE_SCHEMA}" CASCADE`);
  await admin.unsafe(
    `CREATE SCHEMA "${PROBE_SCHEMA}" AUTHORIZATION "${MIGRATOR_ROLE}"`,
  );

  creatorSql = postgres(roleUrl(MIGRATOR_ROLE), {
    max: 1,
    prepare: false,
    onnotice: () => {},
  });
  creator = await creatorSql.reserve();

  await creator.unsafe(`SET ROLE "${OWNER_ROLE}"`);
  await creator.unsafe(`DROP VIEW IF EXISTS ${VIEW}`);
  await creator.unsafe(`DROP FUNCTION IF EXISTS ${FUNCTION}()`);
  await creator.unsafe(`DROP TYPE IF EXISTS ${TYPE}`);
  await creator.unsafe(`DROP SEQUENCE IF EXISTS ${SEQUENCE}`);
  await creator.unsafe(`DROP TABLE IF EXISTS ${TABLE}`);

  await creator.unsafe(`CREATE TABLE ${TABLE} (id uuid PRIMARY KEY, note text)`);
  await creator.unsafe(`CREATE SEQUENCE ${SEQUENCE}`);
  await creator.unsafe(`CREATE TYPE ${TYPE} AS ENUM ('left', 'right')`);
  await creator.unsafe(`
    CREATE FUNCTION ${FUNCTION}() RETURNS text
    LANGUAGE sql STABLE AS $fn$ SELECT 'owner-created' $fn$
  `);
  await creator.unsafe(`CREATE VIEW ${VIEW} AS SELECT id, note FROM ${TABLE}`);

  await creator.unsafe('RESET ROLE');
  await creator.unsafe(`
    CREATE FUNCTION ${MIGRATOR_FUNCTION}() RETURNS text
    LANGUAGE sql STABLE AS $fn$ SELECT 'migrator-created' $fn$
  `);
});

afterAll(async () => {
  if (creator) {
    try {
      await creator.unsafe('RESET ROLE');
    } catch {
      // The reserved session is released below; no persistent state is relied on.
    }
    creator.release();
  }
  await creatorSql?.end();

  if (admin) {
    await admin.unsafe(`DROP SCHEMA IF EXISTS "${PROBE_SCHEMA}" CASCADE`);
    await admin.unsafe(`DROP VIEW IF EXISTS ${VIEW}`);
    await admin.unsafe(`DROP FUNCTION IF EXISTS ${FUNCTION}()`);
    await admin.unsafe(`DROP TYPE IF EXISTS ${TYPE}`);
    await admin.unsafe(`DROP SEQUENCE IF EXISTS ${SEQUENCE}`);
    await admin.unsafe(`DROP TABLE IF EXISTS ${TABLE}`);
    await admin.unsafe(`DROP ROLE IF EXISTS "${PROBE_ROLE}"`);
    await admin.end();
  }
  await closeTestDb();
});

describe("Prompt 12 default privilege hardening", () => {
  it("installs explicit no-PUBLIC defaults for both object-creation identities", async () => {
    const rows = await admin!`
      SELECT
        (SELECT count(*)::int
           FROM pg_default_acl d
           JOIN pg_roles r ON r.oid = d.defaclrole
          WHERE r.rolname = ${OWNER_ROLE} AND d.defaclobjtype = 'f') AS owner_function_rows,
        (SELECT count(*)::int
           FROM pg_default_acl d
           JOIN pg_roles r ON r.oid = d.defaclrole
          WHERE r.rolname = ${MIGRATOR_ROLE} AND d.defaclobjtype = 'f') AS migrator_function_rows,
        (SELECT count(*)::int
           FROM pg_default_acl d
           JOIN pg_roles r ON r.oid = d.defaclrole
          CROSS JOIN LATERAL aclexplode(d.defaclacl) x
          WHERE r.rolname IN (${OWNER_ROLE}, ${MIGRATOR_ROLE})
            AND x.grantee = 0) AS public_default_grants
    `;
    expect(rows[0]?.owner_function_rows).toBeGreaterThanOrEqual(1);
    expect(rows[0]?.migrator_function_rows).toBeGreaterThanOrEqual(1);
    expect(rows[0]?.public_default_grants).toBe(0);
  });

  it("denies PUBLIC and an unprivileged login on every newly created object", async () => {
    const rows = await admin!`
      SELECT
        has_table_privilege('public', to_regclass(${TABLE}), 'SELECT') AS public_table_select,
        has_table_privilege('public', to_regclass(${VIEW}), 'SELECT') AS public_view_select,
        has_sequence_privilege('public', to_regclass(${SEQUENCE}), 'USAGE') AS public_sequence_usage,
        has_function_privilege('public', to_regprocedure(${FUNCTION} || '()'), 'EXECUTE') AS public_function_execute,
        has_type_privilege('public', to_regtype(${TYPE}), 'USAGE') AS public_type_usage,
        has_function_privilege('public', to_regprocedure(${MIGRATOR_FUNCTION} || '()'), 'EXECUTE') AS public_migrator_function_execute,
        has_table_privilege(to_regrole(${PROBE_ROLE}), to_regclass(${TABLE}), 'SELECT') AS probe_table_select,
        has_sequence_privilege(to_regrole(${PROBE_ROLE}), to_regclass(${SEQUENCE}), 'USAGE') AS probe_sequence_usage,
        has_function_privilege(to_regrole(${PROBE_ROLE}), to_regprocedure(${FUNCTION} || '()'), 'EXECUTE') AS probe_function_execute,
        has_function_privilege(to_regrole(${PROBE_ROLE}), to_regprocedure(${MIGRATOR_FUNCTION} || '()'), 'EXECUTE') AS probe_migrator_function_execute
    `;
    expect(rows[0]).toEqual({
      public_table_select: false,
      public_view_select: false,
      public_sequence_usage: false,
      public_function_execute: false,
      public_type_usage: false,
      public_migrator_function_execute: false,
      probe_table_select: false,
      probe_sequence_usage: false,
      probe_function_execute: false,
      probe_migrator_function_execute: false,
    });
  });

  it("allows only deliberately granted access through the restricted runtime", async () => {
    await admin.unsafe(`GRANT SELECT ON ${TABLE} TO "${RESTRICTED_ROLE}"`);
    await admin.unsafe(`GRANT SELECT ON ${VIEW} TO "${RESTRICTED_ROLE}"`);
    await admin.unsafe(`GRANT USAGE ON SEQUENCE ${SEQUENCE} TO "${RESTRICTED_ROLE}"`);
    await admin.unsafe(`GRANT EXECUTE ON FUNCTION ${FUNCTION}() TO "${RESTRICTED_ROLE}"`);

    const runtime = postgres(roleUrl(RUNTIME_ROLE), {
      max: 1,
      prepare: false,
      onnotice: () => {},
    });
    try {
      await runtime.begin(async (tx) => {
        await tx.unsafe(`SET LOCAL ROLE "${RESTRICTED_ROLE}"`);
        const identities = await tx`
          SELECT session_user::text AS session_user, current_user::text AS current_user
        `;
        expect(identities[0]?.session_user).toBe(RUNTIME_ROLE);
        expect(identities[0]?.current_user).toBe(RESTRICTED_ROLE);

        const tableRead = await tx.unsafe(
          `SELECT count(*)::int AS n FROM ${TABLE}`,
        );
        expect(tableRead[0]?.n).toBe(0);

        const viewRead = await tx.unsafe(
          `SELECT count(*)::int AS n FROM ${VIEW}`,
        );
        expect(viewRead[0]?.n).toBe(0);

        const functionRead = await tx.unsafe(
          `SELECT ${FUNCTION}()::text AS value`,
        );
        expect(functionRead[0]?.value).toBe("owner-created");

        const sequenceRead = await tx`
          SELECT nextval(to_regclass(${SEQUENCE}))::bigint AS value
        `;
        expect(Number(sequenceRead[0]?.value)).toBeGreaterThan(0);
      });
    } finally {
      await runtime.end();
    }

    const probeBlocked = await admin!`
      SELECT has_table_privilege(${PROBE_ROLE}, ${TABLE}::regclass, 'SELECT') AS still_denied
    `;
    expect(probeBlocked[0]?.still_denied).toBe(false);
  });
});
