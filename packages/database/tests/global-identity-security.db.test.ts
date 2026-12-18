/**
 * Global / identity / platform / catalog exposure â€” live database proof
 * (Phase 1 Prompt 4, migration 0024_identity_self_boundary).
 *
 * Runs against TEST_DATABASE_URL (guarded by tests/helpers.ts) after
 * 0024_identity_self_boundary has been applied and the restricted role has
 * been provisioned from the tenant-ownership + global-exposure registries.
 *
 * Proves:
 *   1. exposure registry contract: every non-tenant registry table carries an
 *      explicit typed decision; coverage fails closed in both directions
 *   2. physical reconciliation: exposure decisions match pg_class/pg_policies
 *      exactly (self policy, zero-policy tables, untouched catalogs)
 *   3. migration 0024 static scope: one helper, one grant, three ENABLEs, one
 *      SELECT policy â€” no FORCE, no roles, no writes, no columns, no indexes
 *   4. helper hardening: SECURITY DEFINER, STABLE, pinned search_path, zero
 *      arguments (no probing other rows), no context-setter function exists
 *   5. PUBLIC / schema / default-privilege audit: no PUBLIC table privilege,
 *      no schema CREATE for PUBLIC or the restricted role, empty default ACLs
 *   6. restricted-role grant reconciliation: exactly 56 tenant tables x4 plus
 *      SELECT on the SELF_ONLY identity table, nothing else
 *   7. self boundary at runtime: own row only, foreign known-id / email /
 *      count / alias probes blocked, mismatched subject+id pairs fail closed,
 *      JWT plane derives only through the canonical mapping, all writes denied
 *   8. identity never widens tenant scope; multi-layer join composition stays
 *      within one tenant
 *   9. platform plane: enumeration/self-grant denied, platform-admin state
 *      never bypasses tenant RLS; zero-policy RLS belt proven under drift
 *  10. system catalogs + tenant root: every operation denied (backend-only)
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  GLOBAL_EXPOSURE_REGISTRY,
  assertGlobalExposureCoverage,
  globalExposureTables,
  nonTenantTables,
  restrictedReadOnlyTables,
} from "../src/security/global-exposure.js";
import {
  RESTRICTED_ROLE_NAME,
  ensureRestrictedRole,
  type RestrictedRoleReport,
  tenantRlsTables,
} from "../src/security/restricted-role.js";
import {
  setTransactionSecurityContext,
  type DatabaseSecurityContext,
} from "../src/security/security-context.js";
import {
  closeTestDb,
  getPostgresDriverError,
  getTestDb,
  randomUuid,
  uniqueEmail,
} from "./helpers.js";

const MIGRATION_SQL = readFileSync(
  fileURLToPath(
    new URL("../drizzle/0024_identity_self_boundary.sql", import.meta.url),
  ),
  "utf8",
);

const ROLE = RESTRICTED_ROLE_NAME;
const PROBE_ROLE = "education_platform_rls_probe_role";
const SELF_FN = "app_security.self_application_user_id()";
const SELF_QUAL = "(id = app_security.self_application_user_id())";

const TENANT_RLS_TABLES = tenantRlsTables();
/** Tables whose exposure decision carries a policy. */
const POLICY_TABLES = [
  ...TENANT_RLS_TABLES,
  "application_users",
  "institutions",
  "platform_administrators",
  "permissions",
  "role_permissions",
  "roles",
].sort();
/** Tables with RLS enabled. */
const RLS_ENABLED_TABLES = [...POLICY_TABLES].sort();
/** Global tables that stay physically untouched by 0024 (RLS disabled). */
const CATALOG_TABLES = ["permissions", "role_permissions", "roles"];
/** Zero-policy belt tables: RLS enabled, zero permissive policies. */
const ZERO_POLICY_TABLES = ["institutions", "platform_administrators"];

interface Fixture {
  authA: string;
  authB: string;
  authC: string;
  userA: string;
  userB: string;
  userC: string;
  userLocal: string;
  emailA: string;
  emailB: string;
  emailC: string;
  emailLocal: string;
  instA: string;
  instB: string;
  memA: string;
  memCA: string;
  memCB: string;
  roomA: string;
  roomB: string;
  invA: string;
  platformAdminId: string;
}

let fx: Fixture;
let roleReport: RestrictedRoleReport;

function toRows(raw: unknown): Record<string, unknown>[] {
  if (Array.isArray(raw)) {
    return raw as Record<string, unknown>[];
  }
  return (raw as { rows?: Record<string, unknown>[] }).rows ?? [];
}

async function scalarOf(
  executor: ReturnType<typeof getTestDb>,
  query: string,
): Promise<number> {
  const rows = toRows(await executor.execute(sql.raw(query)));
  const row = rows[0];
  if (!row) {
    throw new Error(`expected at least one row for: ${query}`);
  }
  return Number(Object.values(row)[0]);
}

/** Inline a generated UUID into a raw statement after structural validation. */
function uuid(value: string): string {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
    throw new TypeError(`not a uuid: ${value}`);
  }
  return `'${value}'`;
}

/** Inline a single-quoted SQL literal after escaping embedded quotes. */
function lit(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

/** Tenant context for the multi-layer composition tests. */
function ctxA(): DatabaseSecurityContext {
  return {
    applicationUserId: fx.userA,
    institutionId: fx.instA,
    membershipId: fx.memA,
  };
}

function ctxC(tenant: "A" | "B"): DatabaseSecurityContext {
  return tenant === "A"
    ? { applicationUserId: fx.userC, institutionId: fx.instA, membershipId: fx.memCA }
    : { applicationUserId: fx.userC, institutionId: fx.instB, membershipId: fx.memCB };
}

/**
 * Run `fn` inside one transaction with the given security context established
 * and the database session switched to the restricted role.
 */
async function asRestricted<T>(
  context: DatabaseSecurityContext,
  fn: (tx: ReturnType<typeof getTestDb>) => Promise<T>,
): Promise<T> {
  const db = getTestDb();
  return db.transaction(async (tx) => {
    await setTransactionSecurityContext(tx, context);
    await tx.execute(sql.raw(`set local role "${ROLE}"`));
    return fn(tx);
  });
}

/** Rows produced by `statement` under `context` as the restricted role. */
async function rowsAs(
  context: DatabaseSecurityContext,
  statement: string,
): Promise<Record<string, unknown>[]> {
  return asRestricted(context, async (tx) =>
    toRows(await tx.execute(sql.raw(statement))),
  );
}

/** Scalar count under `context` as the restricted role. */
async function countAs(
  context: DatabaseSecurityContext,
  statement: string,
): Promise<number> {
  const rows = await rowsAs(context, statement);
  const row = rows[0];
  if (!row) {
    throw new Error(`expected one row for: ${statement}`);
  }
  return Number(Object.values(row)[0]);
}

/**
 * Execute one statement as the restricted role under `context` and report the
 * outcome: no `code` means the statement succeeded, otherwise the SQLSTATE
 * identifies the layer that rejected it.
 */
async function attempt(
  context: DatabaseSecurityContext,
  statement: string,
): Promise<{ code?: string; message: string }> {
  try {
    await rowsAs(context, statement);
    return { message: "statement succeeded" };
  } catch (error) {
    const failure = getPostgresDriverError(error) as Error & { code?: string };
    return { code: failure.code, message: failure.message };
  }
}

/** SQLSTATE 42501 (insufficient_privilege) is the privilege/RLS layer. */
function expectPrivilegeDenied(
  result: { code?: string; message: string },
  label: string,
): void {
  expect(`${label}: ${result.code ?? "no-error"}`).toBe(`${label}: 42501`);
}

/** Establish a local context AND a JWT claims source (JWT plane wins). */
async function rowsWithJwt(
  claims: string,
  context: DatabaseSecurityContext,
  statement: string,
): Promise<Record<string, unknown>[]> {
  const db = getTestDb();
  return db.transaction(async (tx) => {
    await setTransactionSecurityContext(tx, context);
    await tx.execute(
      sql`select set_config('app_security.jwt_claims', ${claims}, true)`,
    );
    await tx.execute(sql.raw(`set local role "${ROLE}"`));
    return toRows(await tx.execute(sql.raw(statement)));
  });
}

async function insertFixture(db: ReturnType<typeof getTestDb>): Promise<void> {
  const f: Fixture = {
    authA: randomUuid(),
    authB: randomUuid(),
    authC: randomUuid(),
    userA: randomUuid(),
    userB: randomUuid(),
    userC: randomUuid(),
    userLocal: randomUuid(),
    emailA: uniqueEmail("glob-a"),
    emailB: uniqueEmail("glob-b"),
    emailC: uniqueEmail("glob-c"),
    emailLocal: uniqueEmail("glob-local"),
    instA: randomUuid(),
    instB: randomUuid(),
    memA: randomUuid(),
    memCA: randomUuid(),
    memCB: randomUuid(),
    roomA: randomUuid(),
    roomB: randomUuid(),
    invA: randomUuid(),
    platformAdminId: randomUuid(),
  };

  await db.execute(
    sql`insert into auth.users (id) values (${f.authA}), (${f.authB}), (${f.authC})`,
  );
  await db.execute(sql`
    insert into public.application_users (id, auth_user_id, email, status) values
      (${f.userA}, ${f.authA}, ${f.emailA}, 'active'),
      (${f.userB}, ${f.authB}, ${f.emailB}, 'active'),
      (${f.userC}, ${f.authC}, ${f.emailC}, 'active'),
      (${f.userLocal}, null, ${f.emailLocal}, 'active')
  `);
  await db.execute(sql`
    insert into public.institutions (id, name, slug) values
      (${f.instA}, 'Global Exposure A', ${randomUuid()}),
      (${f.instB}, 'Global Exposure B', ${randomUuid()})
  `);
  await db.execute(sql`
    insert into public.institution_memberships (id, user_id, institution_id, status) values
      (${f.memA}, ${f.userA}, ${f.instA}, 'active'),
      (${f.memCA}, ${f.userC}, ${f.instA}, 'active'),
      (${f.memCB}, ${f.userC}, ${f.instB}, 'active')
  `);
  await db.execute(sql`
    insert into public.rooms (id, institution_id, name) values
      (${f.roomA}, ${f.instA}, 'Global Exposure Room A'),
      (${f.roomB}, ${f.instB}, 'Global Exposure Room B')
  `);
  await db.execute(sql`
    insert into public.invitations
      (id, membership_id, token_hash, status, expires_at, created_by_membership_id) values
      (${f.invA}, ${f.memA}, ${randomUuid()}, 'pending', '2026-12-31T00:00:00Z', ${f.memA})
  `);
  await db.execute(sql`
    insert into public.platform_administrators (id, user_id, status)
    values (${f.platformAdminId}, ${f.userA}, 'active')
  `);

  fx = f;
}

describe("global / identity exposure (migration 0024)", () => {
  beforeAll(async () => {
    const db = getTestDb();
    assertGlobalExposureCoverage();
    roleReport = await ensureRestrictedRole(db);
    await insertFixture(db);
  });

  afterAll(async () => {
    const db = getTestDb();
    try {
      // Active platform administrators are platform-wide state: other
      // suites assert global exclusivity, so this file's fixture admin must
      // not outlive the run (scoped fixture rows may accumulate; this one
      // may not).
      if (fx) {
        await db.execute(
          sql`delete from public.platform_administrators where user_id = ${fx.userA}`,
        );
      }
    } finally {
      await closeTestDb();
    }
  });

  /* ------------------------------------------------------------------ */
  /* 1. Exposure registry contract                                       */
  /* ------------------------------------------------------------------ */

  it("carries an explicit decision for every non-tenant registry table", () => {
    expect(GLOBAL_EXPOSURE_REGISTRY).toHaveLength(6);
    expect([...globalExposureTables()]).toEqual([
      "application_users",
      "institutions",
      "permissions",
      "platform_administrators",
      "role_permissions",
      "roles",
    ]);
    expect([...nonTenantTables()]).toEqual([...globalExposureTables()]);
    expect([...restrictedReadOnlyTables()]).toEqual(["application_users"]);
    // Throws when coverage drifts â€” the fail-closed direction change.
    expect(() => assertGlobalExposureCoverage()).not.toThrow();
  });

  /* ------------------------------------------------------------------ */
  /* 2. Physical reconciliation (exposure -> pg_class/pg_policies)       */
  /* ------------------------------------------------------------------ */

  it("reconciles every exposure decision with the live database", async () => {
    const db = getTestDb();

    const rlsState = toRows(
      await db.execute(sql.raw(`
        select c.relname::text as table_name, c.relrowsecurity as enabled,
               c.relforcerowsecurity as forced
          from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind = 'r'
         order by 1
      `)),
    );

    const enabled = rlsState
      .filter((row) => row["enabled"] === true)
      .map((row) => String(row["table_name"]));
    expect(enabled.sort()).toEqual(RLS_ENABLED_TABLES);
    expect(enabled).toHaveLength(62);
    for (const row of rlsState) {
      expect(`${String(row["table_name"])}:${String(row["forced"])}`).toBe(
        `${String(row["table_name"])}:false`,
      );
    }

    const selfPolicy = toRows(
      await db.execute(sql.raw(
        `select policyname::text as name, permissive::text as permissive,
                roles::text[] as roles, cmd::text as cmd,
                qual::text as qual, with_check::text as with_check
           from pg_policies
          where schemaname = 'public' and tablename = 'application_users'`,
      )),
    );
    expect(selfPolicy).toHaveLength(1);
    expect(selfPolicy[0]).toEqual({
      name: "application_users_self_select",
      permissive: "PERMISSIVE",
      roles: ["public"],
      cmd: "SELECT",
      qual: SELF_QUAL,
      with_check: null,
    });

    const globalPolicies = toRows(
      await db.execute(sql.raw(
        `select tablename::text as table_name, policyname::text as name
           from pg_policies
          where schemaname = 'public'
            and tablename in ('institutions', 'platform_administrators',
                              'permissions', 'roles', 'role_permissions')`,
      )),
    );
    expect(
      globalPolicies
        .map((row) => `${String(row["table_name"])}:${String(row["name"])}`)
        .sort(),
    ).toEqual(
      [
        "institutions:institutions_deny_all",
        "permissions:permissions_deny_all",
        "platform_administrators:platform_administrators_deny_all",
        "role_permissions:role_permissions_deny_all",
        "roles:roles_deny_all",
      ].sort(),
    );

    const policyTables = toRows(
      await db.execute(sql.raw(
        `select distinct tablename::text as table_name from pg_policies where schemaname = 'public'`,
      )),
    )
      .map((row) => String(row["table_name"]))
      .sort();
    expect(policyTables).toEqual(POLICY_TABLES);
    expect(policyTables).toHaveLength(62);

    const policyCount = await scalarOf(
      db,
      `select count(*) from pg_policies where schemaname = 'public'`,
    );
    expect(policyCount).toBe(230);
  });

  /* ------------------------------------------------------------------ */
  /* 3. Migration 0024 static scope                                      */
  /* ------------------------------------------------------------------ */

  it("0024 contains only the helper, one grant, three ENABLEs and one SELECT policy", () => {
    // CRLF-aware: migrations 0011+ are checked out with CRLF on Windows.
    const statementLines = MIGRATION_SQL.split(/\r?\n/).filter((line) =>
      /^\s*(CREATE|ALTER|DROP|GRANT|REVOKE|INSERT|UPDATE|DELETE|ENABLE|FORCE)\b/i.test(
        line,
      ),
    );

    expect(
      statementLines.filter((line) => /CREATE OR REPLACE FUNCTION\b/i.test(line)),
    ).toHaveLength(1);
    expect(
      statementLines.filter((line) => /^GRANT EXECUTE\b/i.test(line)),
    ).toHaveLength(1);
    expect(
      statementLines.filter((line) => /ALTER TABLE\b.*ENABLE ROW LEVEL SECURITY/i.test(line)),
    ).toHaveLength(3);
    expect(
      statementLines.filter((line) => /DROP POLICY IF EXISTS\b/i.test(line)),
    ).toHaveLength(1);

    const createPolicies = statementLines.filter((line) =>
      /CREATE POLICY\b/i.test(line),
    );
    expect(createPolicies).toHaveLength(1);
    expect(createPolicies[0]).toContain("FOR SELECT");
    expect(createPolicies[0]).toContain("application_users_self_select");

    const forbidden: RegExp[] = [
      /\bFORCE ROW LEVEL SECURITY\b/i,
      /\bCREATE TABLE\b/i,
      /\bCREATE INDEX\b/i,
      /\bADD COLUMN\b/i,
      /education_platform/i,
      /CREATE POLICY.*(INSERT|UPDATE|DELETE)/i,
      /\bINSERT INTO\b/i,
      /\bDELETE FROM\b/i,
      /ALTER TABLE.*\bFORCE\b/i,
    ];
    for (const pattern of forbidden) {
      expect(MIGRATION_SQL).not.toMatch(pattern);
    }
  });

  /* ------------------------------------------------------------------ */
  /* 4. Helper + SECURITY DEFINER audit (function enumeration, metadata) */
  /* ------------------------------------------------------------------ */

  it("hardens self_application_user_id as a pinned zero-argument definer with no PUBLIC execute", async () => {
    const db = getTestDb();

    const rows = toRows(
      await db.execute(sql.raw(`
        select p.prosecdef as is_definer, p.provolatile as volatility,
               p.proconfig as config, p.prorettype::regtype::text as return_type,
               p.pronargs::int as nargs, l.lanname::text as language
          from pg_proc p
          join pg_namespace n on n.oid = p.pronamespace
          join pg_language l on l.oid = p.prolang
         where n.nspname = 'app_security' and p.proname = 'self_application_user_id'
      `)),
    );
    expect(rows).toHaveLength(1);
    const fn = rows[0] as Record<string, unknown>;
    expect(fn["is_definer"]).toBe(true);
    expect(fn["volatility"]).toBe("s");
    expect(fn["config"]).toEqual(["search_path=pg_catalog, pg_temp"]);
    expect(fn["return_type"]).toBe("uuid");
    // Zero arguments: the function cannot be aimed at another row (Â§53).
    expect(fn["nargs"]).toBe(0);
    // SQL language only â€” no dynamic SQL in a definer (Â§54).
    expect(fn["language"]).toBe("sql");

    const publicExecute = await scalarOf(
      db,
      `select count(*) from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
         cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        where n.nspname = 'app_security' and p.proname = 'self_application_user_id'
          and a.grantee = 0 and a.privilege_type = 'EXECUTE'`,
    );
    expect(publicExecute).toBe(0);

    const definers = toRows(
      await db.execute(sql.raw(
        `select p.proname::text as proname from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'app_security' and p.prosecdef order by 1`,
      )),
    ).map((row) => String(row["proname"]));
    expect(definers).toEqual([
      "due_work_assert_worker_role",
      "due_work_cancel_reminder",
      "due_work_claim_reminders",
      "due_work_claim_retries",
      "due_work_claim_stale_intents",
      "due_work_delivery_snapshot",
      "due_work_ensure_intent",
      "due_work_materialize_reminder",
      "due_work_notification",
      "due_work_park_uncertain",
      "due_work_recipients",
      "due_work_record_initial_result",
      "due_work_record_provider_result",
      "due_work_release_intent",
      "due_work_release_reminder",
      "due_work_reschedule_reminder",
      "due_work_reserve_initial_attempt",
      "due_work_reserve_reconciliation",
      "due_work_reserve_retry_attempt",
      "due_work_retry_snapshot",
      "due_work_suppress_retry",
      "ensure_default_year_is_current",
      "owns_membership",
      "platform_admin_count",
      "platform_admin_count_active",
      "platform_admin_find",
      "platform_admin_find_by_user",
      "platform_admin_find_for_update",
      "platform_admin_insert",
      "platform_admin_list",
      "platform_admin_lock_active_ids",
      "platform_admin_reactivate",
      "platform_admin_revoke",
      "platform_admin_user_for_share",
      "platform_audit_count",
      "platform_audit_find",
      "platform_audit_page",
      "platform_institution_audit_append",
      "platform_institution_count",
      "platform_institution_create",
      "platform_institution_find",
      "platform_institution_find_for_update",
      "platform_institution_has_config",
      "platform_institution_page",
      "platform_institution_transition",
      "platform_user_count",
      "platform_user_find",
      "platform_user_membership_counts",
      "platform_user_memberships",
      "platform_user_page",
      "request_membership_authorization",
      "request_my_institutions",
      "request_platform_admin_context",
      "request_tenant_context",
      "require_active_platform_admin",
      "self_application_user_id",
      "validated_membership_institution",
    ]);

    // Every definer pins its search_path (Â§54).
    const unpinned = await scalarOf(
      db,
      `select count(*) from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'app_security' and p.prosecdef
          and not (p.proconfig @> array['search_path=pg_catalog, pg_temp'])`,
    );
    expect(unpinned).toBe(0);
    const nonSqlDefiners = await scalarOf(
      db,
      `select count(*) from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
         join pg_language l on l.oid = p.prolang
        where n.nspname = 'app_security' and p.prosecdef and l.lanname <> 'sql'`,
    );
    // 50 PL/pgSQL workflow functions and 7 SQL helpers; all 57 are pinned.
    expect(nonSqlDefiners).toBe(50);
  });

  it("exposes no context-setter function (context writes stay backend-side)", async () => {
    const db = getTestDb();
    // The transaction context is written with set_config(...) by the trusted
    // backend/test harness directly â€” never through a database function, so
    // PUBLIC executing every app_security function cannot write a context.
    const setters = await scalarOf(
      db,
      `select count(*) from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'app_security' and p.prosrc like '%set_config%'`,
    );
    expect(setters).toBe(0);
  });

  /* ------------------------------------------------------------------ */
  /* 5. PUBLIC / schema / default-privilege audit                        */
  /* ------------------------------------------------------------------ */

  it("gives PUBLIC no table privilege and no schema CREATE anywhere", async () => {
    const db = getTestDb();

    const publicTableAcls = toRows(
      await db.execute(sql.raw(
        `select c.relname::text as table_name, a.privilege_type::text as privilege
           from pg_class c
           join pg_namespace n on n.oid = c.relnamespace
           cross join lateral aclexplode(coalesce(c.relacl, acldefault('r', c.relowner))) a
          where n.nspname = 'public' and c.relkind = 'r' and a.grantee = 0`,
      )),
    );
    expect(publicTableAcls).toEqual([]);

    expect(
      await scalarOf(db, `select has_schema_privilege('public', 'app_security', 'CREATE')::int`),
    ).toBe(0);
    expect(
      await scalarOf(
        db,
        `select has_schema_privilege('${ROLE}', 'app_security', 'CREATE')::int`,
      ),
    ).toBe(0);
    expect(
      await scalarOf(db, `select has_schema_privilege('public', 'public', 'CREATE')::int`),
    ).toBe(0);
    expect(
      await scalarOf(
        db,
        `select has_schema_privilege('${ROLE}', 'public', 'CREATE')::int`,
      ),
    ).toBe(0);
    expect(
      await scalarOf(
        db,
        `select has_schema_privilege('${ROLE}', 'auth', 'USAGE')::int`,
      ),
    ).toBe(0);

    const defaultAcls = toRows(
      await db.execute(sql.raw(
        `select pg_get_userbyid(d.defaclrole) as grantor,
                coalesce(d.defaclnamespace::regnamespace::text, '(global)') as schema_scope,
                d.defaclobjtype as object_type,
                x.grantee::regrole::text as grantee,
                x.privilege_type
           from pg_default_acl d
           cross join lateral aclexplode(d.defaclacl) x
          order by 1,2,3,4,5`,
      )),
    );
    expect(defaultAcls).toEqual([
      {
        grantor: "education_platform_migrator",
        schema_scope: "-",
        object_type: "T",
        grantee: "education_platform_migrator",
        privilege_type: "USAGE",
      },
      {
        grantor: "education_platform_migrator",
        schema_scope: "-",
        object_type: "f",
        grantee: "education_platform_migrator",
        privilege_type: "EXECUTE",
      },
      {
        grantor: "education_platform_owner",
        schema_scope: "-",
        object_type: "T",
        grantee: "education_platform_owner",
        privilege_type: "USAGE",
      },
      {
        grantor: "education_platform_owner",
        schema_scope: "-",
        object_type: "f",
        grantee: "education_platform_owner",
        privilege_type: "EXECUTE",
      },
    ]);
  });

  it("keeps PUBLIC execute off every app_security function", async () => {
    const db = getTestDb();
    const rows = toRows(
      await db.execute(sql.raw(
        `select p.proname::text as proname
           from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
          where n.nspname = 'app_security'
            and a.grantee = 0 and a.privilege_type = 'EXECUTE'
          order by 1`,
      )),
    );
    expect(rows.map((row) => String(row["proname"]))).toEqual([]);

    const publicSchemaExplicit = await scalarOf(
      db,
      `select count(*) from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
         cross join lateral aclexplode(p.proacl) a
        where n.nspname = 'public'
          and a.grantee = (select oid from pg_roles where rolname = '${ROLE}')`,
    );
    expect(publicSchemaExplicit).toBe(0);
  });

  /* ------------------------------------------------------------------ */
  /* 6. Restricted-role grant reconciliation                             */
  /* ------------------------------------------------------------------ */

  it("grants exactly the exposure-derived privilege set to the restricted role", async () => {
    const db = getTestDb();

    expect(roleReport.grantedTables).toBe(56);
    expect(roleReport.grantedReadOnlyTables).toBe(1);
    expect(roleReport.grantedFunctions).toBe(68);

    const privileges = toRows(
      await db.execute(sql.raw(
        `select c.relname::text as table_name,
                has_table_privilege('${ROLE}', c.oid, 'SELECT')::int as s,
                has_table_privilege('${ROLE}', c.oid, 'INSERT')::int as i,
                has_table_privilege('${ROLE}', c.oid, 'UPDATE')::int as u,
                has_table_privilege('${ROLE}', c.oid, 'DELETE')::int as d,
                has_table_privilege('${ROLE}', c.oid, 'TRUNCATE')::int as t,
                has_table_privilege('${ROLE}', c.oid, 'REFERENCES')::int as r,
                has_table_privilege('${ROLE}', c.oid, 'TRIGGER')::int as g
           from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind = 'r'
         order by 1`,
      )),
    );
    expect(privileges).toHaveLength(62);

    const dml = new Set(TENANT_RLS_TABLES);
    for (const row of privileges) {
      const table = String(row["table_name"]);
      const flag = (key: string): number => Number(row[key]);
      if (table === "application_users") {
        expect(`${table}:s=${flag("s")}`, `${table} SELECT`).toBe(`${table}:s=1`);
        for (const key of ["i", "u", "d", "t", "r", "g"]) {
          expect(`${table}:${key}=${flag(key)}`).toBe(`${table}:${key}=0`);
        }
      } else if (dml.has(table)) {
        for (const key of ["s", "i", "u", "d"]) {
          expect(`${table}:${key}=${flag(key)}`).toBe(`${table}:${key}=1`);
        }
        for (const key of ["t", "r", "g"]) {
          expect(`${table}:${key}=${flag(key)}`).toBe(`${table}:${key}=0`);
        }
      } else {
        for (const key of ["s", "i", "u", "d", "t", "r", "g"]) {
          expect(`${table}:${key}=${flag(key)}`).toBe(`${table}:${key}=0`);
        }
      }
    }

    // Role attributes and ownership invariants (Â§32).
    const attributes = toRows(
      await db.execute(sql.raw(
        `select rolcanlogin::int as canlogin, rolsuper::int as super,
                rolcreatedb::int as createdb, rolcreaterole::int as createrole,
                rolbypassrls::int as bypassrls, rolreplication::int as replication
           from pg_roles where rolname = '${ROLE}'`,
      )),
    );
    expect(attributes).toHaveLength(1);
    expect(attributes[0]).toEqual({
      canlogin: 0,
      super: 0,
      createdb: 0,
      createrole: 0,
      bypassrls: 0,
      replication: 0,
    });
    const owned = await scalarOf(
      db,
      `select count(*) from pg_class c
         join pg_namespace n on n.oid = c.relnamespace
         join pg_roles r on r.oid = c.relowner
        where r.rolname = '${ROLE}'`,
    );
    expect(owned).toBe(0);
    const memberships = await scalarOf(
      db,
      `select count(*) from pg_auth_members m
         join pg_roles p on p.oid = m.member
        where p.rolname = '${ROLE}'`,
    );
    expect(memberships).toBe(0);
  });

  /* ------------------------------------------------------------------ */
  /* 7. Self boundary at runtime                                         */
  /* ------------------------------------------------------------------ */

  it("hides every identity row without a context and reveals only the caller's own row", async () => {
    const none = await countAs(
      {},
      `select count(*) from public.application_users`,
    );
    expect(none).toBe(0);

    const own = await countAs(
      { applicationUserId: fx.userA },
      `select count(*) from public.application_users`,
    );
    expect(own).toBe(1);

    const ownRow = await rowsAs(
      { applicationUserId: fx.userA },
      `select id::text as id, email::text as email from public.application_users`,
    );
    expect(ownRow).toHaveLength(1);
    expect(String(ownRow[0]?.["id"])).toBe(fx.userA);
    expect(String(ownRow[0]?.["email"])).toBe(fx.emailA);
  });

  it("derives the caller through the canonical auth-subject mapping alone", async () => {
    const bySubject = await rowsAs(
      { authSubject: fx.authA },
      `select id::text as id from public.application_users`,
    );
    expect(bySubject).toHaveLength(1);
    expect(String(bySubject[0]?.["id"])).toBe(fx.userA);

    const consistent = await rowsAs(
      { applicationUserId: fx.userA, authSubject: fx.authA },
      `select id::text as id from public.application_users`,
    );
    expect(consistent).toHaveLength(1);
    expect(String(consistent[0]?.["id"])).toBe(fx.userA);
  });

  it("fails closed on every mismatched subject/identity pair (claim spoofing)", async () => {
    const spoofedForeignId = await countAs(
      { applicationUserId: fx.userB, authSubject: fx.authA },
      `select count(*) from public.application_users`,
    );
    expect(spoofedForeignId).toBe(0);

    const spoofedSubject = await countAs(
      { applicationUserId: fx.userA, authSubject: fx.authB },
      `select count(*) from public.application_users`,
    );
    expect(spoofedSubject).toBe(0);

    const unmappedSubject = await countAs(
      { authSubject: randomUuid() },
      `select count(*) from public.application_users`,
    );
    expect(unmappedSubject).toBe(0);

    const localOnlyWithForeignSubject = await countAs(
      { applicationUserId: fx.userLocal, authSubject: fx.authA },
      `select count(*) from public.application_users`,
    );
    expect(localOnlyWithForeignSubject).toBe(0);

    // A trusted local-only identity (no auth link yet) still reads itself.
    const localOnly = await countAs(
      { applicationUserId: fx.userLocal },
      `select count(*) from public.application_users`,
    );
    expect(localOnly).toBe(1);
  });

  it("blocks known-id, email, count, ordering and alias enumeration probes", async () => {
    const db = getTestDb();

    const ownerTotal = await scalarOf(
      db,
      `select count(*) from public.application_users`,
    );
    expect(ownerTotal).toBeGreaterThan(1);

    const restrictedCount = await countAs(
      { applicationUserId: fx.userA },
      `select count(*) from public.application_users`,
    );
    expect(restrictedCount).toBe(1);

    const foreignById = await countAs(
      { applicationUserId: fx.userA },
      `select count(*) from public.application_users where id = ${uuid(fx.userB)}`,
    );
    expect(foreignById).toBe(0);

    const foreignByEmail = await countAs(
      { applicationUserId: fx.userA },
      `select count(*) from public.application_users where lower(email) = lower(${lit(fx.emailB)})`,
    );
    expect(foreignByEmail).toBe(0);

    const ownByEmail = await countAs(
      { applicationUserId: fx.userA },
      `select count(*) from public.application_users where lower(email) = lower(${lit(fx.emailA)})`,
    );
    expect(ownByEmail).toBe(1);

    const ordered = await rowsAs(
      { applicationUserId: fx.userA },
      `select email::text as email from public.application_users order by email asc limit 100`,
    );
    expect(ordered).toHaveLength(1);
    expect(String(ordered[0]?.["email"])).toBe(fx.emailA);

    const aliasedSelf = await countAs(
      { applicationUserId: fx.userA },
      `select count(*) from public.application_users a where a.id = ${uuid(fx.userA)}`,
    );
    expect(aliasedSelf).toBe(1);

    const aliasedForeign = await countAs(
      { applicationUserId: fx.userA },
      `select count(*) from public.application_users a where a.id = ${uuid(fx.userB)}`,
    );
    expect(aliasedForeign).toBe(0);
  });

  it("derives identity under a JWT source only through the canonical mapping", async () => {
    const countQuery = `select count(*) from public.application_users`;

    const byJwtSub = await rowsWithJwt(
      JSON.stringify({ sub: fx.authA, role: "authenticated" }),
      {},
      countQuery,
    );
    expect(Number(Object.values(byJwtSub[0] ?? {})[0])).toBe(1);

    const unknownSub = await rowsWithJwt(
      JSON.stringify({ sub: randomUuid(), role: "authenticated" }),
      {},
      countQuery,
    );
    expect(Number(Object.values(unknownSub[0] ?? {})[0])).toBe(0);

    const missingSub = await rowsWithJwt(
      JSON.stringify({ role: "authenticated" }),
      {},
      countQuery,
    );
    expect(Number(Object.values(missingSub[0] ?? {})[0])).toBe(0);

    const nonStringSub = await rowsWithJwt(
      JSON.stringify({ sub: 123, role: "authenticated" }),
      {},
      countQuery,
    );
    expect(Number(Object.values(nonStringSub[0] ?? {})[0])).toBe(0);

    const malformed = await rowsWithJwt("not-json", {}, countQuery);
    expect(Number(Object.values(malformed[0] ?? {})[0])).toBe(0);

    // Mismatched pair under JWT: fail closed even though the token is valid.
    const mismatched = await rowsWithJwt(
      JSON.stringify({ sub: fx.authA, role: "authenticated" }),
      { applicationUserId: fx.userB },
      countQuery,
    );
    expect(Number(Object.values(mismatched[0] ?? {})[0])).toBe(0);

    // Agreed pair under JWT: one row, the caller's own.
    const agreed = await rowsWithJwt(
      JSON.stringify({ sub: fx.authA, role: "authenticated" }),
      { applicationUserId: fx.userA },
      `select id::text as id from public.application_users`,
    );
    expect(agreed).toHaveLength(1);
    expect(String(agreed[0]?.["id"])).toBe(fx.userA);
  });

  it("denies every write against application_users at the privilege layer", async () => {
    const insert = await attempt(
      { applicationUserId: fx.userA },
      `insert into public.application_users (email) values (${lit(uniqueEmail("evil"))})`,
    );
    expectPrivilegeDenied(insert, "identity insert");

    const update = await attempt(
      { applicationUserId: fx.userA },
      `update public.application_users set display_name = 'x' where id = ${uuid(fx.userA)}`,
    );
    expectPrivilegeDenied(update, "identity update");

    const remove = await attempt(
      { applicationUserId: fx.userA },
      `delete from public.application_users where id = ${uuid(fx.userA)}`,
    );
    expectPrivilegeDenied(remove, "identity delete");

    const truncate = await attempt(
      { applicationUserId: fx.userA },
      `truncate public.application_users`,
    );
    expectPrivilegeDenied(truncate, "identity truncate");
  });

  /* ------------------------------------------------------------------ */
  /* 8. Identity never widens tenant scope                               */
  /* ------------------------------------------------------------------ */

  it("keeps self identity separate from tenant scope", async () => {
    const withoutTenant = await countAs(
      { applicationUserId: fx.userA },
      `select count(*) from public.rooms`,
    );
    expect(withoutTenant).toBe(0);

    const withTenant = await countAs(
      ctxA(),
      `select count(*) from public.rooms`,
    );
    expect(withTenant).toBe(1);
  });

  it("composes identity, membership, tenant parent and transitive child in one query", async () => {
    const rows = await rowsAs(
      ctxA(),
      `select u.id::text as user_id, m.id::text as membership_id,
              r.id::text as room_id, i.id::text as invitation_id
         from public.application_users u
         join public.institution_memberships m on m.user_id = u.id
         join public.rooms r on r.institution_id = m.institution_id
         join public.invitations i on i.membership_id = m.id
        where u.id = ${uuid(fx.userA)}`,
    );
    expect(rows).toHaveLength(1);
    expect(String(rows[0]?.["user_id"])).toBe(fx.userA);
    expect(String(rows[0]?.["membership_id"])).toBe(fx.memA);
    expect(String(rows[0]?.["room_id"])).toBe(fx.roomA);
    expect(String(rows[0]?.["invitation_id"])).toBe(fx.invA);

    const foreign = await rowsAs(
      ctxA(),
      `select u.id::text as user_id
         from public.application_users u
         join public.institution_memberships m on m.user_id = u.id
        where u.id = ${uuid(fx.userB)}`,
    );
    expect(foreign).toEqual([]);
  });

  it("keeps a multi-institution identity inside the acting tenant slice", async () => {
    const atA = await rowsAs(
      ctxC("A"),
      `select u.id::text as user_id, m.id::text as membership_id, r.id::text as room_id
         from public.application_users u
         join public.institution_memberships m on m.user_id = u.id
         join public.rooms r on r.institution_id = m.institution_id
        where u.id = ${uuid(fx.userC)}`,
    );
    expect(atA).toHaveLength(1);
    expect(String(atA[0]?.["membership_id"])).toBe(fx.memCA);
    expect(String(atA[0]?.["room_id"])).toBe(fx.roomA);

    const atB = await rowsAs(
      ctxC("B"),
      `select u.id::text as user_id, m.id::text as membership_id, r.id::text as room_id
         from public.application_users u
         join public.institution_memberships m on m.user_id = u.id
         join public.rooms r on r.institution_id = m.institution_id
        where u.id = ${uuid(fx.userC)}`,
    );
    expect(atB).toHaveLength(1);
    expect(String(atB[0]?.["membership_id"])).toBe(fx.memCB);
    expect(String(atB[0]?.["room_id"])).toBe(fx.roomB);
  });

  /* ------------------------------------------------------------------ */
  /* 9. Platform authorization plane                                     */
  /* ------------------------------------------------------------------ */

  it("denies every operation on the platform administrator plane", async () => {
    const context: DatabaseSecurityContext = {
      ...ctxA(),
      platformAdmin: true,
    };

    const select = await attempt(
      context,
      `select count(*) from public.platform_administrators`,
    );
    expectPrivilegeDenied(select, "platform select");

    const insert = await attempt(
      context,
      `insert into public.platform_administrators (user_id) values (${uuid(fx.userB)})`,
    );
    expectPrivilegeDenied(insert, "platform insert");

    const update = await attempt(
      context,
      `update public.platform_administrators set status = 'revoked' where user_id = ${uuid(fx.userA)}`,
    );
    expectPrivilegeDenied(update, "platform update");

    const remove = await attempt(
      context,
      `delete from public.platform_administrators where user_id = ${uuid(fx.userA)}`,
    );
    expectPrivilegeDenied(remove, "platform delete");
  });

  it("never lets platform-admin state widen tenant or identity access", async () => {
    const tenantOnly = await countAs(
      { applicationUserId: fx.userA, institutionId: fx.instA, membershipId: fx.memA, platformAdmin: true },
      `select count(*) from public.rooms where institution_id = ${uuid(fx.instB)}`,
    );
    expect(tenantOnly).toBe(0);

    const tenantRow = await countAs(
      { applicationUserId: fx.userA, institutionId: fx.instA, membershipId: fx.memA, platformAdmin: true },
      `select count(*) from public.rooms where institution_id = ${uuid(fx.instA)}`,
    );
    expect(tenantRow).toBe(1);

    const noTenant = await countAs(
      { applicationUserId: fx.userA, platformAdmin: true },
      `select count(*) from public.rooms`,
    );
    expect(noTenant).toBe(0);

    const identity = await countAs(
      { applicationUserId: fx.userA, platformAdmin: true },
      `select count(*) from public.application_users`,
    );
    expect(identity).toBe(1);
  });

  it("refuses self-grants and privilege changes from the restricted session", async () => {
    const grant = await attempt(
      {},
      `grant select on public.platform_administrators to "${ROLE}"`,
    );
    expectPrivilegeDenied(grant, "self grant");

    const alter = await attempt(
      {},
      `alter role "${ROLE}" bypassrls`,
    );
    expectPrivilegeDenied(alter, "attribute change");

    const stillDenied = await attempt(
      {},
      `select count(*) from public.platform_administrators`,
    );
    expectPrivilegeDenied(stillDenied, "still denied after attempts");
  });

  it("fail-closes zero-policy tables even when an accidental grant appears", async () => {
    const db = getTestDb();
    await ensureRestrictedRole(db, { role: PROBE_ROLE });
    const probe = `"${PROBE_ROLE}"`;

    try {
      await db.execute(
        sql.raw(`grant select on public.institutions, public.platform_administrators to ${probe}`),
      );

      const ownerInstitutions = await scalarOf(
        db,
        `select count(*) from public.institutions`,
      );
      expect(ownerInstitutions).toBeGreaterThan(0);

      const ownerAdmins = await scalarOf(
        db,
        `select count(*) from public.platform_administrators`,
      );
      expect(ownerAdmins).toBeGreaterThan(0);

      const probeInstitutions = await db.transaction(async (tx) => {
        await tx.execute(sql.raw(`set local role ${probe}`));
        const rows = toRows(
          await tx.execute(sql.raw(`select count(*) from public.institutions`)),
        );
        return Number(Object.values(rows[0] ?? {})[0]);
      });
      expect(probeInstitutions).toBe(0);

      const probeAdmins = await db.transaction(async (tx) => {
        await tx.execute(sql.raw(`set local role ${probe}`));
        const rows = toRows(
          await tx.execute(
            sql.raw(`select count(*) from public.platform_administrators`),
          ),
        );
        return Number(Object.values(rows[0] ?? {})[0]);
      });
      expect(probeAdmins).toBe(0);
    } finally {
      await db.execute(
        sql.raw(
          `revoke select on public.institutions, public.platform_administrators from ${probe}`,
        ),
      );
    }

    expect(
      await scalarOf(
        db,
        `select has_table_privilege('${PROBE_ROLE}', 'public.institutions', 'SELECT')::int`,
      ),
    ).toBe(0);
    expect(
      await scalarOf(
        db,
        `select has_table_privilege('${PROBE_ROLE}', 'public.platform_administrators', 'SELECT')::int`,
      ),
    ).toBe(0);
  });

  /* ------------------------------------------------------------------ */
  /* 10. System catalogs + tenant root: backend-only                     */
  /* ------------------------------------------------------------------ */

  it("denies every operation on system catalogs and the tenant root", async () => {
    const context = ctxA();
    for (const table of [...CATALOG_TABLES, "institutions"]) {
      const select = await attempt(
        context,
        `select count(*) from public.${table}`,
      );
      expectPrivilegeDenied(select, `${table} select`);

      const insert = await attempt(
        context,
        `insert into public.${table} default values`,
      );
      expectPrivilegeDenied(insert, `${table} insert`);

      // role_permissions has no single-column id key; use its real key column.
      const key = table === "role_permissions" ? "role_id" : "id";
      const update = await attempt(
        context,
        `update public.${table} set ${key} = ${key} where false`,
      );
      expectPrivilegeDenied(update, `${table} update`);

      const remove = await attempt(
        context,
        `delete from public.${table} where false`,
      );
      expectPrivilegeDenied(remove, `${table} delete`);
    }
  });
});


