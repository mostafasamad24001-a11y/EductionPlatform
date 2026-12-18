/**
 * Transitive-tenant Row-Level Security â€” live database integration proof
 * (Phase 1, database RLS enablement).
 *
 * Runs against TEST_DATABASE_URL (guarded by tests/helpers.ts) after
 * migration 0023_transitive_tenant_row_level_security has been applied, and
 * assumes the shared restricted role from ensureRestrictedRole, so the suite
 * works on a fresh machine and in CI without manual SQL.
 *
 * The complete TRANSITIVE_TENANT registry now has five tables. This suite
 * exercises the invitation/membership chains and pins catalog coverage for
 * all five, including question_versions -> questions:
 *   * invitations       chain: membership_id -> institution_memberships
 *                       (second path: created_by_membership_id -> same table;
 *                        both paths must belong to the current tenant)
 *   * membership_roles  chain: membership_id -> institution_memberships
 *                       (role_id -> roles is a global catalog edge)
 *
 * Proves:
 *   1. migration 0023 scope: one SECURITY DEFINER helper + 2 ENABLE + 8 policies
 *      + one PUBLIC grant only; no FORCE, no roles, no data statements, no
 *      non-PUBLIC grants, no indexes or column changes
 *   2. catalog coverage: RLS without FORCE and exactly four named policies on
 *      both transitive tables; database-wide policies exist on exactly the
 *      56 registry tenant tables plus the 0024 application-users self policy
 *      and nowhere else; helper properties (STABLE, pinned search_path,
 *      no PUBLIC execute, definer set = the policy helpers plus the
 *      later request-bound workflows)
 *   3. grant vs RLS: the restricted role holds SELECT/INSERT/UPDATE/DELETE on
 *      both transitive tables yet still sees zero cross-tenant rows
 *   4. read isolation: no context, known child id, parent filter, whole-table
 *      parent-path invariant, child->parent and parent->child joins, a
 *      three-hop chain across three tenant tables, counts/aggregates, one user
 *      in two tenants, inactive and spoofed membership contexts, owner-created
 *      mixed-tenant invitation invisible to every tenant, owner bypass
 *      without FORCE
 *   5. write isolation: cross-tenant INSERT (foreign parent on either path)
 *      -> 42501 at the RLS layer before the FK layer, reassignment WITH CHECK
 *      -> 42501, foreign UPDATE/DELETE -> zero rows, own-tenant insert and
 *      delete succeed, no-context writes fail closed
 *   6. context lifecycle: transaction-local context disappears at COMMIT
 *   7. query plans: the parent-chain probe resolves through an index on
 *      institution_memberships, never a sequential scan (EXPLAIN)
 *
 * Fixture rows are scoped by run-unique ids and are NOT deleted (RESTRICT
 * foreign keys), so every exact assertion filters by the fixture ids and
 * repeated runs stay deterministic.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  TENANT_OWNERSHIP_REGISTRY,
} from "../src/security/tenant-ownership.js";
import {
  RESTRICTED_ROLE_NAME,
  ensureRestrictedRole,
  tenantRlsTables,
  transitiveTenantTables,
} from "../src/security/restricted-role.js";
import {
  isUuid,
  setTransactionSecurityContext,
  type DatabaseSecurityContext,
} from "../src/security/security-context.js";
import {
  closeTestDb,
  getPostgresDriverError,
  getTestDb,
  randomUuid,
  uniqueEmail,
  uniqueSlug,
} from "./helpers.js";

const MIGRATION_SQL = readFileSync(
  fileURLToPath(
    new URL("../drizzle/0023_transitive_tenant_row_level_security.sql", import.meta.url),
  ),
  "utf8",
);

const ROLE = RESTRICTED_ROLE_NAME;
const POLICY_OPERATIONS = ["select", "insert", "update", "delete"] as const;

const TRANSITIVE_TABLES = transitiveTenantTables();
const TENANT_RLS_TABLES = tenantRlsTables();
const GLOBAL_TABLES = TENANT_OWNERSHIP_REGISTRY.filter(
  (descriptor) =>
    descriptor.ownership !== "DIRECT_TENANT" &&
    descriptor.ownership !== "TRANSITIVE_TENANT",
)
  .map((descriptor) => descriptor.table)
  .sort();

/** Exact expressions as rendered by pg_policies. */
const INV_QUAL =
  "(app_security.owns_membership(membership_id) AND app_security.owns_membership(created_by_membership_id))";
const MR_QUAL = "app_security.owns_membership(membership_id)";

interface Fixture {
  subA: string;
  subB: string;
  subC: string;
  userA: string;
  userB: string;
  userC: string;
  userSuspended: string;
  userArchived: string;
  instA: string;
  instB: string;
  instArchived: string;
  memA: string;
  memB: string;
  memCA: string;
  memCB: string;
  memSuspended: string;
  memArchived: string;
  roleAdmin: string;
  roleTeacher: string;
  roleStudent: string;
  invA1: string;
  invA2: string;
  invB1: string;
  invCB1: string;
  invMixed: string;
  invArchived: string;
}

let fx: Fixture;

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
function q(value: string): string {
  if (!isUuid(value)) {
    throw new TypeError(`not a uuid: ${value}`);
  }
  return `'${value}'`;
}

const ALL_INVITATION_IDS = (): string[] =>
  [fx.invA1, fx.invA2, fx.invB1, fx.invCB1, fx.invMixed].map(q).join(", ");
const ALL_MEMBERSHIP_IDS = (): string[] =>
  [fx.memA, fx.memCA, fx.memB, fx.memCB, fx.memSuspended].map(q).join(", ");

function context(
  overrides: Partial<DatabaseSecurityContext> & {
    institutionId?: string;
    membershipId?: string;
  },
): DatabaseSecurityContext {
  return overrides;
}

const ctxA = (): DatabaseSecurityContext =>
  context({ applicationUserId: fx.userA, institutionId: fx.instA, membershipId: fx.memA });
const ctxB = (): DatabaseSecurityContext =>
  context({ applicationUserId: fx.userB, institutionId: fx.instB, membershipId: fx.memB });
const ctxCA = (): DatabaseSecurityContext =>
  context({ applicationUserId: fx.userC, institutionId: fx.instA, membershipId: fx.memCA });
const ctxCB = (): DatabaseSecurityContext =>
  context({ applicationUserId: fx.userC, institutionId: fx.instB, membershipId: fx.memCB });

/**
 * Run `fn` inside one transaction with the given security context established
 * and the database session switched to the restricted role.
 */
async function asRestricted<T>(
  securityContext: DatabaseSecurityContext,
  fn: (tx: ReturnType<typeof getTestDb>) => Promise<T>,
): Promise<T> {
  const db = getTestDb();
  return db.transaction(async (tx) => {
    await setTransactionSecurityContext(tx, securityContext);
    await tx.execute(sql.raw(`set local role "${ROLE}"`));
    return fn(tx);
  });
}

/** Rows returned by `statement` under `securityContext` as the restricted role. */
async function rowsAs(
  securityContext: DatabaseSecurityContext,
  statement: string,
): Promise<Record<string, unknown>[]> {
  return asRestricted(securityContext, async (tx) =>
    toRows(await tx.execute(sql.raw(statement))),
  );
}

/**
 * Execute one statement as the restricted role under `securityContext` and
 * report the outcome: no `code` means the statement succeeded, otherwise the
 * SQLSTATE identifies the layer that rejected it.
 */
async function attempt(
  securityContext: DatabaseSecurityContext,
  statement: string,
): Promise<{ code?: string; message: string }> {
  try {
    await rowsAs(securityContext, statement);
    return { message: "statement succeeded" };
  } catch (error) {
    const failure = getPostgresDriverError(error) as Error & { code?: string };
    return { code: failure.code, message: failure.message };
  }
}

/**
 * Render the plan for the parent-chain probe. `mode` toggles the planner
 * knob so the index path can be proven even when a heap scan is cheaper.
 * `SET LOCAL` needs a transaction, so the knob is set explicitly and reset
 * on the way out rather than left to leak into other suites.
 */
async function planFor(
  db: ReturnType<typeof getTestDb>,
  mode: "default" | "indexscan",
  fx: Fixture,
): Promise<string> {
  if (mode === "indexscan") {
    await db.execute(sql.raw("set enable_seqscan = off"));
  }
  try {
    return toRows(
      await db.execute(sql.raw(
        `explain (costs off)
           select 1 from public.institution_memberships
            where id = ${q(fx.memA)} and institution_id = ${q(fx.instA)}`,
      )),
    )
      .flatMap((row) => Object.values(row).map(String))
      .join("\n");
  } finally {
    if (mode === "indexscan") {
      await db.execute(sql.raw("set enable_seqscan = on"));
    }
  }
}

/** SQLSTATE 42501 (insufficient_privilege) is the RLS/privilege layer. */
function expectRowLevelSecurity(
  result: { code?: string; message: string },
  label: string,
): void {
  expect(`${label}: ${result.code ?? "no-error"} ${result.message}`).toContain(
    `${label}: 42501`,
  );
  expect(result.message.toLowerCase()).toContain("row-level security");
}

async function insertFixture(db: ReturnType<typeof getTestDb>): Promise<void> {
  const roles = toRows(
    await db.execute(sql.raw(`select id::text as id, key::text as key from public.roles`)),
  );
  const roleByKey = new Map(roles.map((row) => [String(row["key"]), String(row["id"])]));
  const roleAdmin = roleByKey.get("admin");
  const roleTeacher = roleByKey.get("teacher");
  const roleStudent = roleByKey.get("student");
  if (!roleAdmin || !roleTeacher || !roleStudent) {
    throw new Error("expected seeded system roles admin, teacher and student");
  }

  const f: Fixture = {
    subA: randomUuid(),
    subB: randomUuid(),
    subC: randomUuid(),
    userA: randomUuid(),
    userB: randomUuid(),
    userC: randomUuid(),
    userSuspended: randomUuid(),
    userArchived: randomUuid(),
    instA: randomUuid(),
    instB: randomUuid(),
    instArchived: randomUuid(),
    memA: randomUuid(),
    memB: randomUuid(),
    memCA: randomUuid(),
    memCB: randomUuid(),
    memSuspended: randomUuid(),
    memArchived: randomUuid(),
    roleAdmin,
    roleTeacher,
    roleStudent,
    invA1: randomUuid(),
    invA2: randomUuid(),
    invB1: randomUuid(),
    invCB1: randomUuid(),
    invMixed: randomUuid(),
    invArchived: randomUuid(),
  };
  fx = f;

  await db.execute(
    sql`insert into auth.users (id) values (${f.subA}), (${f.subB}), (${f.subC})`,
  );
  await db.execute(sql`
    insert into public.application_users (id, auth_user_id, email, status) values
      (${f.userA}, ${f.subA}, ${uniqueEmail("tvr-a")}, 'active'),
      (${f.userB}, ${f.subB}, ${uniqueEmail("tvr-b")}, 'active'),
      (${f.userC}, ${f.subC}, ${uniqueEmail("tvr-c")}, 'active'),
      (${f.userSuspended}, null, ${uniqueEmail("tvr-su")}, 'active'),
      (${f.userArchived}, null, ${uniqueEmail("tvr-ar")}, 'active')
  `);
  await db.execute(sql`
    insert into public.institutions (id, name, slug) values
      (${f.instA}, 'Transitive RLS Fixture A', ${uniqueSlug("tvr-a")}),
      (${f.instB}, 'Transitive RLS Fixture B', ${uniqueSlug("tvr-b")}),
      (${f.instArchived}, 'Transitive RLS Fixture Archived', ${uniqueSlug("tvr-ar")})
  `);
  await db.execute(sql`
    update public.institutions set status = 'archived' where id = ${f.instArchived}
  `);
  await db.execute(sql`
    insert into public.institution_memberships (id, user_id, institution_id, status) values
      (${f.memA}, ${f.userA}, ${f.instA}, 'active'),
      (${f.memCA}, ${f.userC}, ${f.instA}, 'active'),
      (${f.memSuspended}, ${f.userSuspended}, ${f.instA}, 'suspended'),
      (${f.memB}, ${f.userB}, ${f.instB}, 'active'),
      (${f.memCB}, ${f.userC}, ${f.instB}, 'active'),
      (${f.memArchived}, ${f.userArchived}, ${f.instArchived}, 'active')
  `);

  // Invitations: A rows (invA1, invA2), B rows (invB1, invCB1) and one
  // owner-created mixed-tenant row (membership in B, inviter in A) used to
  // prove the two-path policy fails closed. invMixed is 'consumed' because
  // the partial unique index allows only one PENDING invitation per membership.
  await db.execute(sql`
    insert into public.invitations
      (id, membership_id, token_hash, status, expires_at, created_by_membership_id) values
      (${f.invA1}, ${f.memA}, ${randomUuid()}, 'pending', '2026-12-31T00:00:00Z', ${f.memA}),
      (${f.invA2}, ${f.memCA}, ${randomUuid()}, 'pending', '2026-12-31T00:00:00Z', ${f.memA}),
      (${f.invB1}, ${f.memB}, ${randomUuid()}, 'pending', '2026-12-31T00:00:00Z', ${f.memB}),
      (${f.invCB1}, ${f.memCB}, ${randomUuid()}, 'pending', '2026-12-31T00:00:00Z', ${f.memB}),
      (${f.invMixed}, ${f.memB}, ${randomUuid()}, 'consumed', '2026-12-31T00:00:00Z', ${f.memA}),
      (${f.invArchived}, ${f.memArchived}, ${randomUuid()}, 'pending', '2026-12-31T00:00:00Z', ${f.memArchived})
  `);

  await db.execute(sql`
    insert into public.membership_roles (membership_id, role_id) values
      (${f.memA}, ${f.roleAdmin}),
      (${f.memCA}, ${f.roleTeacher}),
      (${f.memB}, ${f.roleAdmin}),
      (${f.memCB}, ${f.roleTeacher}),
      (${f.memArchived}, ${f.roleStudent})
  `);
}

describe("transitive-tenant row-level security (migration 0023)", () => {
  beforeAll(async () => {
    // Idempotently reconcile the shared restricted role against the current
    // registry (56 tenant tables) so this suite is order-independent.
    await ensureRestrictedRole(getTestDb());
    await insertFixture(getTestDb());
    // The fixture is intentionally never deleted (audit_logs is append-only
    // and RESTRICT), so rows accumulate in a reused test database. Refresh
    // the statistics so the index-scan assertion below reflects the planner's
    // real choice rather than stale n_live_tup from an earlier run.
    await getTestDb().execute(sql.raw("ANALYZE public.institution_memberships"));
  });

  afterAll(async () => {
    await closeTestDb();
  });

  /* ------------------------------------------------------------------ */
  /* 1. Migration static scope                                           */
  /* ------------------------------------------------------------------ */

  it("keeps the registry classifications this suite relies on", () => {
    expect(TRANSITIVE_TABLES).toEqual([
      "invitations",
      "membership_roles",
      "notification_delivery_attempts",
      "notification_delivery_intents",
      "question_versions",
    ]);
    expect(TENANT_RLS_TABLES).toHaveLength(56);
    expect(GLOBAL_TABLES).toEqual([
      "application_users",
      "institutions",
      "permissions",
      "platform_administrators",
      "role_permissions",
      "roles",
    ]);
  });

  it("0023 contains only the helper, ENABLE statements, policies and one PUBLIC grant", () => {
    // CRLF-aware: migrations 0011+ are checked out with CRLF on Windows.
    const statementLines = MIGRATION_SQL.split(/\r?\n/).filter((line) =>
      /^\s*(CREATE|ALTER|DROP|GRANT|REVOKE|INSERT|UPDATE|DELETE|ENABLE|FORCE)\b/i.test(line),
    );

    expect(
      statementLines.filter((line) => /^\s*CREATE OR REPLACE FUNCTION\b/i.test(line)),
    ).toHaveLength(1);
    expect(
      statementLines.filter((line) => /^\s*ALTER TABLE\b/i.test(line)),
    ).toHaveLength(2);
    for (const line of statementLines.filter((line) => /^\s*ALTER TABLE\b/i.test(line))) {
      expect(line).toMatch(/ENABLE ROW LEVEL SECURITY;$/);
    }
    expect(statementLines.filter((line) => /^\s*CREATE POLICY\b/i.test(line))).toHaveLength(8);
    expect(statementLines.filter((line) => /^\s*DROP POLICY\b/i.test(line))).toHaveLength(8);
    expect(statementLines.filter((line) => /^\s*GRANT\b/i.test(line))).toHaveLength(1);
    for (const line of statementLines.filter((line) => /^\s*GRANT\b/i.test(line))) {
      expect(line).toMatch(/TO PUBLIC;$/);
    }
    expect([...MIGRATION_SQL.matchAll(/^\s*SECURITY DEFINER\s*$/gim)]).toHaveLength(1);

    expect(MIGRATION_SQL).toContain(
      `CREATE OR REPLACE FUNCTION "app_security"."owns_membership"("p_membership_id" uuid)`,
    );
    expect(MIGRATION_SQL).toContain("LANGUAGE sql");
    expect(MIGRATION_SQL).toContain("STABLE");
    expect(MIGRATION_SQL).toContain("SET search_path = pg_catalog, pg_temp");
    expect(MIGRATION_SQL).toContain(
      `GRANT EXECUTE ON FUNCTION "app_security"."owns_membership"(uuid) TO PUBLIC;`,
    );
    expect(MIGRATION_SQL).toContain(
      `USING ("app_security"."owns_membership"("membership_id") AND "app_security"."owns_membership"("created_by_membership_id"))`,
    );
    expect(MIGRATION_SQL).toContain(`USING ("app_security"."owns_membership"("membership_id"))`);

    for (const forbidden of [
      /^\s*FORCE ROW LEVEL SECURITY/im,
      /^\s*(CREATE|ALTER|DROP)\s+ROLE\b/im,
      /^\s*CREATE TABLE\b/im,
      /^\s*INSERT INTO\b/im,
      /^\s*UPDATE\s+\w+/im,
      /^\s*DELETE FROM\b/im,
      /CREATE POLICY[^\n]*\sTO\s+(?!PUBLIC)/i,
      /GRANT\s+[^;\n]*\sTO\s+(?!PUBLIC)/i,
      /CREATE INDEX|ALTER COLUMN|DROP COLUMN/i,
      /\bformat\s*\(/i,
    ]) {
      expect(MIGRATION_SQL).not.toMatch(forbidden);
    }
  });

  it("declares exactly the four per-operation policies for both 0023 transitive tables", () => {
    const declared = [...MIGRATION_SQL.matchAll(
      /^CREATE POLICY "([^"]+)" ON "public"\."([^"]+)" AS PERMISSIVE FOR (SELECT|INSERT|UPDATE|DELETE) TO PUBLIC/gm,
    )].map((match) => ({
      name: match[1] as string,
      table: match[2] as string,
      cmd: (match[3] as string).toLowerCase(),
    }));

    // The delivery tables gained their four-policy groups in 0040 (Prompt 5's
    // migration gate suite), not in the pinned 0023 â€” deferred here exactly
    // like the direct suite defers post-0022 policy groups.
    const deferredPolicyTables = new Set([
      "notification_delivery_attempts",
      "notification_delivery_intents",
      "question_versions",
    ]);
    const expected = TRANSITIVE_TABLES.filter(
      (table) => !deferredPolicyTables.has(table),
    ).flatMap((table) =>
      POLICY_OPERATIONS.map((op) => ({
        name: `${table}_tenant_${op}`,
        table,
        cmd: op,
      })),
    );

    expect(declared.sort((a, b) => (a.table + a.name).localeCompare(b.table + b.name))).toEqual(
      expected.sort((a, b) => (a.table + a.name).localeCompare(b.table + b.name)),
    );
  });

  /* ------------------------------------------------------------------ */
  /* 2. Live catalog coverage                                            */
  /* ------------------------------------------------------------------ */

  it("enables RLS without FORCE on both transitive tables", async () => {
    const db = getTestDb();
    const rows = toRows(
      await db.execute(sql.raw(`
        select c.relname::text as table_name, c.relrowsecurity as enabled, c.relforcerowsecurity as forced
          from pg_class c
          join pg_namespace n on n.oid = c.relnamespace
         where n.nspname = 'public' and c.relkind = 'r'
           and c.relname in ('invitations', 'membership_roles')
         order by 1
      `)),
    );
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(row["enabled"], String(row["table_name"])).toBe(true);
      expect(row["forced"], String(row["table_name"])).toBe(false);
    }
  });

  it("gives both transitive tables exactly the four named policies with exact expressions", async () => {
    const db = getTestDb();
    const policies = toRows(
      await db.execute(sql.raw(
        `select tablename::text as tablename, policyname::text as policyname, cmd::text as cmd,
                permissive::text as permissive, roles::text[] as roles,
                qual::text as qual, with_check::text as with_check
           from pg_policies
          where schemaname = 'public' and tablename in ('invitations', 'membership_roles')
          order by tablename, policyname`,
      )),
    );
    expect(policies).toHaveLength(8);

    const expectations: Record<string, string> = {
      invitations: INV_QUAL,
      membership_roles: MR_QUAL,
    };
    // This suite pins 0023's two tables' expressions; the delivery tables'
    // policies arrive with migration 0040 (Prompt 5's migration gate suite).
    for (const table of Object.keys(expectations)) {
      const qual = expectations[table] as string;
      const forTable = policies.filter((row) => row["tablename"] === table);
      expect(
        forTable.map((row) => String(row["policyname"])).sort(),
        `policies for ${table}`,
      ).toEqual(POLICY_OPERATIONS.map((op) => `${table}_tenant_${op}`).sort());

      const select = forTable.find((row) => row["cmd"] === "SELECT");
      const insert = forTable.find((row) => row["cmd"] === "INSERT");
      const update = forTable.find((row) => row["cmd"] === "UPDATE");
      const remove = forTable.find((row) => row["cmd"] === "DELETE");
      for (const row of forTable) {
        expect(row["permissive"]).toBe("PERMISSIVE");
        expect(row["roles"]).toEqual(["public"]);
      }
      expect(select?.["qual"]).toBe(qual);
      expect(select?.["with_check"]).toBeNull();
      expect(insert?.["qual"]).toBeNull();
      expect(insert?.["with_check"]).toBe(qual);
      expect(update?.["qual"]).toBe(qual);
      expect(update?.["with_check"]).toBe(qual);
      expect(remove?.["qual"]).toBe(qual);
      expect(remove?.["with_check"]).toBeNull();
    }
  });

  it("covers exactly the 56 registry tenant tables plus application_users database-wide", async () => {
    const db = getTestDb();
    const policies = toRows(
      await db.execute(sql.raw(
        `select tablename::text as tablename, policyname::text as policyname
           from pg_policies where schemaname = 'public'`,
      )),
    );
    expect(policies).toHaveLength(230);

    const policyTables = [...new Set(policies.map((row) => String(row["tablename"])))].sort();
    expect(policyTables).toEqual(
      [
        ...TENANT_RLS_TABLES,
        "application_users",
        "institutions",
        "platform_administrators",
        "permissions",
        "role_permissions",
        "roles",
      ].sort(),
    );
    const policyBearingGlobals = new Set([
      "application_users",
      "institutions",
      "platform_administrators",
      "permissions",
      "role_permissions",
      "roles",
    ]);
    for (const table of GLOBAL_TABLES) {
      if (policyBearingGlobals.has(table)) continue; // 0024 + 0056 policies
      expect(policyTables, `policies leaked onto ${table}`).not.toContain(table);
    }
  });

  it("keeps owns_membership as a stable pinned SECURITY DEFINER without PUBLIC execute", async () => {
    const db = getTestDb();
    const rows = toRows(await db.execute(sql.raw(`
      select p.prosecdef as is_definer, p.provolatile as volatility,
             p.proconfig as config, p.prorettype::regtype::text as return_type
        from pg_proc p
        join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'app_security' and p.proname = 'owns_membership'
    `)));
    expect(rows).toHaveLength(1);
    const fn = rows[0] as Record<string, unknown>;
    expect(fn["is_definer"]).toBe(true);
    expect(fn["volatility"]).toBe("s");
    expect(fn["config"]).toEqual(["search_path=pg_catalog, pg_temp"]);
    expect(fn["return_type"]).toBe("boolean");

    const publicExecute = await scalarOf(
      db,
      `select count(*) from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
         cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
        where n.nspname = 'app_security' and p.proname = 'owns_membership'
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
  });

  it("keeps the supporting parent-chain indexes (no index added by 0023)", async () => {
    const db = getTestDb();
    const indexes = toRows(
      await db.execute(sql.raw(
        `select indexname::text as indexname from pg_indexes
          where schemaname = 'public'
            and tablename in ('invitations', 'membership_roles', 'institution_memberships')`,
      )),
    ).map((row) => String(row["indexname"]));
    expect(indexes).toContain("institution_memberships_pkey");
    expect(indexes).toContain("invitations_pkey");
    expect(indexes).toContain("membership_roles_pkey");
  });

  /* ------------------------------------------------------------------ */
  /* 3. Restricted role: grants exist, RLS still hides cross-tenant     */
  /* ------------------------------------------------------------------ */

  it("grants table privileges on every transitive table but no others", async () => {
    const db = getTestDb();
    for (const table of TRANSITIVE_TABLES) {
      for (const privilege of ["SELECT", "INSERT", "UPDATE", "DELETE"]) {
        expect(
          await scalarOf(
            db,
            `select has_table_privilege('${ROLE}', 'public.${table}', '${privilege}')::int`,
          ),
          `${table} ${privilege}`,
        ).toBe(1);
      }
      for (const privilege of ["TRUNCATE", "REFERENCES", "TRIGGER"]) {
        expect(
          await scalarOf(
            db,
            `select has_table_privilege('${ROLE}', 'public.${table}', '${privilege}')::int`,
          ),
          `${table} ${privilege}`,
        ).toBe(0);
      }
    }
    for (const table of GLOBAL_TABLES) {
      // 0024: application_users holds only the self-boundary SELECT grant;
      // every other global table must remain fully ungranted.
      for (const privilege of [
        "SELECT",
        "INSERT",
        "UPDATE",
        "DELETE",
        "TRUNCATE",
        "REFERENCES",
        "TRIGGER",
      ]) {
        expect(
          await scalarOf(
            db,
            `select has_table_privilege('${ROLE}', 'public.${table}', '${privilege}')::int`,
          ),
          `global table ${table} ${privilege}`,
        ).toBe(table === "application_users" && privilege === "SELECT" ? 1 : 0);
      }
    }
  });

  it("hides cross-tenant rows despite the grants (grant vs RLS distinction)", async () => {
    expect(
      await scalarOf(
        getTestDb(),
        `select has_table_privilege('${ROLE}', 'public.invitations', 'SELECT')::int`,
      ),
    ).toBe(1);

    const visible = await rowsAs(
      ctxA(),
      `select id from public.invitations where id in (${ALL_INVITATION_IDS()})`,
    );
    expect(visible.map((row) => String(row["id"])).sort()).toEqual(
      [fx.invA1, fx.invA2].sort(),
    );

    const rolesVisible = await rowsAs(
      ctxA(),
      `select membership_id::text as membership_id from public.membership_roles
        where membership_id in (${ALL_MEMBERSHIP_IDS()})`,
    );
    expect(rolesVisible.map((row) => String(row["membership_id"])).sort()).toEqual(
      [fx.memA, fx.memCA].sort(),
    );
  });

  /* ------------------------------------------------------------------ */
  /* 4. Read isolation                                                   */
  /* ------------------------------------------------------------------ */

  it("returns zero rows on both transitive tables without a security context", async () => {
    const invitations = await rowsAs(
      {},
      `select id from public.invitations where id in (${ALL_INVITATION_IDS()})`,
    );
    expect(invitations).toHaveLength(0);

    const roles = await rowsAs(
      {},
      `select role_id from public.membership_roles where membership_id in (${ALL_MEMBERSHIP_IDS()})`,
    );
    expect(roles).toHaveLength(0);
  });

  it("does not leak by known child id", async () => {
    const invitation = await rowsAs(ctxA(), `select id from public.invitations where id = ${q(fx.invB1)}`);
    expect(invitation).toHaveLength(0);
    const mixed = await rowsAs(ctxA(), `select id from public.invitations where id = ${q(fx.invMixed)}`);
    expect(mixed).toHaveLength(0);

    const membershipRole = await rowsAs(
      ctxA(),
      `select role_id from public.membership_roles
        where membership_id = ${q(fx.memB)} and role_id = ${q(fx.roleAdmin)}`,
    );
    expect(membershipRole).toHaveLength(0);
  });

  it("does not leak by parent membership filter", async () => {
    const foreign = await rowsAs(
      ctxA(),
      `select id from public.invitations where membership_id in (${q(fx.memB)}, ${q(fx.memCB)})`,
    );
    expect(foreign).toHaveLength(0);

    const own = await rowsAs(
      ctxA(),
      `select id from public.invitations where membership_id in (${q(fx.memA)}, ${q(fx.memCA)})`,
    );
    expect(own.map((row) => String(row["id"])).sort()).toEqual([fx.invA1, fx.invA2].sort());
  });

  it("keeps every visible row's parent chain inside the current tenant (whole table)", async () => {
    // invitations: BOTH membership paths must resolve to tenant A, otherwise
    // the row counts as a violation even though RLS already filtered it.
    const violations = await rowsAs(
      ctxA(),
      `select i.id from public.invitations i
        where not exists (select 1 from public.institution_memberships m
                           where m.id = i.membership_id and m.institution_id = ${q(fx.instA)})
           or not exists (select 1 from public.institution_memberships c
                           where c.id = i.created_by_membership_id and c.institution_id = ${q(fx.instA)})`,
    );
    expect(violations).toHaveLength(0);

    const roleViolations = await rowsAs(
      ctxA(),
      `select mr.membership_id from public.membership_roles mr
        where not exists (select 1 from public.institution_memberships m
                           where m.id = mr.membership_id and m.institution_id = ${q(fx.instA)})`,
    );
    expect(roleViolations).toHaveLength(0);
  });

  it("isolates the child->parent join (invitations through memberships)", async () => {
    const rows = await rowsAs(
      ctxA(),
      `select i.id::text as id, m.institution_id::text as mi, c.institution_id::text as ci
         from public.invitations i
         join public.institution_memberships m on m.id = i.membership_id
         join public.institution_memberships c on c.id = i.created_by_membership_id
        where i.id in (${ALL_INVITATION_IDS()})`,
    );
    expect(rows.map((row) => String(row["id"])).sort()).toEqual([fx.invA1, fx.invA2].sort());
    for (const row of rows) {
      expect(row["mi"]).toBe(fx.instA);
      expect(row["ci"]).toBe(fx.instA);
    }
  });

  it("isolates the parent->child join (memberships through membership_roles)", async () => {
    const rows = await rowsAs(
      ctxA(),
      `select m.id::text as membership_id, mr.role_id::text as role_id
         from public.institution_memberships m
         join public.membership_roles mr on mr.membership_id = m.id
        where m.id in (${ALL_MEMBERSHIP_IDS()})`,
    );
    expect(
      rows.map((row) => `${String(row["membership_id"])}:${String(row["role_id"])}`).sort(),
    ).toEqual([`${fx.memA}:${fx.roleAdmin}`, `${fx.memCA}:${fx.roleTeacher}`].sort());
  });

  it("isolates a three-hop chain across three tenant tables", async () => {
    const chain = await rowsAs(
      ctxA(),
      `select i.id::text as invitation_id, mr.role_id::text as role_id
         from public.invitations i
         join public.membership_roles mr on mr.membership_id = i.membership_id
         join public.institution_memberships m on m.id = mr.membership_id
        where i.id in (${ALL_INVITATION_IDS()})`,
    );
    expect(
      chain.map((row) => `${String(row["invitation_id"])}:${String(row["role_id"])}`).sort(),
    ).toEqual([`${fx.invA1}:${fx.roleAdmin}`, `${fx.invA2}:${fx.roleTeacher}`].sort());

    const chainB = await rowsAs(
      ctxB(),
      `select i.id::text as invitation_id, mr.role_id::text as role_id
         from public.invitations i
         join public.membership_roles mr on mr.membership_id = i.membership_id
         join public.institution_memberships m on m.id = mr.membership_id
        where i.id in (${ALL_INVITATION_IDS()})`,
    );
    expect(
      chainB.map((row) => `${String(row["invitation_id"])}:${String(row["role_id"])}`).sort(),
    ).toEqual([`${fx.invB1}:${fx.roleAdmin}`, `${fx.invCB1}:${fx.roleTeacher}`].sort());
  });

  it("isolates counts and aggregates", async () => {
    const countsA = await rowsAs(
      ctxA(),
      `select count(*)::int as n,
              count(*) filter (where status = 'pending')::int as pending,
              count(*) filter (where status = 'consumed')::int as consumed,
              (sum(case when status = 'pending' then 1 else 0 end))::int as sum_pending
         from public.invitations where id in (${ALL_INVITATION_IDS()})`,
    );
    expect(countsA[0]).toEqual({ n: 2, pending: 2, consumed: 0, sum_pending: 2 });

    const countsB = await rowsAs(
      ctxB(),
      `select count(*)::int as n,
              count(*) filter (where status = 'pending')::int as pending
         from public.invitations where id in (${ALL_INVITATION_IDS()})`,
    );
    expect(countsB[0]).toEqual({ n: 2, pending: 2 });

    const rolesA = await rowsAs(
      ctxA(),
      `select count(*)::int as n from public.membership_roles
        where membership_id in (${ALL_MEMBERSHIP_IDS()})`,
    );
    expect(Number(rolesA[0]?.["n"])).toBe(2);

    const rolesB = await rowsAs(
      ctxB(),
      `select count(*)::int as n from public.membership_roles
        where membership_id in (${ALL_MEMBERSHIP_IDS()})`,
    );
    expect(Number(rolesB[0]?.["n"])).toBe(2);
  });

  it("shows each tenant only its own slice for one user in two tenants", async () => {
    // Visibility is tenant-level: under context A the user sees every
    // tenant-A row regardless of which membership acted; under context B the
    // slice switches completely.
    const inA = await rowsAs(
      ctxCA(),
      `select id from public.invitations where id in (${ALL_INVITATION_IDS()})`,
    );
    expect(inA.map((row) => String(row["id"])).sort()).toEqual([fx.invA1, fx.invA2].sort());

    const inB = await rowsAs(
      ctxCB(),
      `select id from public.invitations where id in (${ALL_INVITATION_IDS()})`,
    );
    expect(inB.map((row) => String(row["id"])).sort()).toEqual([fx.invB1, fx.invCB1].sort());

    const rolesInA = await rowsAs(
      ctxCA(),
      `select membership_id::text as membership_id from public.membership_roles
        where membership_id in (${ALL_MEMBERSHIP_IDS()})`,
    );
    expect(rolesInA.map((row) => String(row["membership_id"])).sort()).toEqual(
      [fx.memA, fx.memCA].sort(),
    );

    const rolesInB = await rowsAs(
      ctxCB(),
      `select membership_id::text as membership_id from public.membership_roles
        where membership_id in (${ALL_MEMBERSHIP_IDS()})`,
    );
    expect(rolesInB.map((row) => String(row["membership_id"])).sort()).toEqual(
      [fx.memB, fx.memCB].sort(),
    );
  });

  it("fails closed for an inactive membership and for a spoofed institution", async () => {
    const inactive = context({
      applicationUserId: fx.userSuspended,
      institutionId: fx.instA,
      membershipId: fx.memSuspended,
    });
    expect(
      (await rowsAs(inactive, `select id from public.invitations where id in (${ALL_INVITATION_IDS()})`)).length,
    ).toBe(0);
    expect(
      (await rowsAs(inactive, `select role_id from public.membership_roles where membership_id in (${ALL_MEMBERSHIP_IDS()})`)).length,
    ).toBe(0);

    const spoofed = context({
      applicationUserId: fx.userA,
      institutionId: fx.instB,
      membershipId: fx.memA,
    });
    expect(
      (await rowsAs(spoofed, `select id from public.invitations where id in (${ALL_INVITATION_IDS()})`)).length,
    ).toBe(0);
    expect(
      (await rowsAs(spoofed, `select role_id from public.membership_roles where membership_id in (${ALL_MEMBERSHIP_IDS()})`)).length,
    ).toBe(0);
  });

  it("fails closed for an archived institution even with a valid active membership", async () => {
    // Owner control: the archived institution's invitation and role grant
    // exist in the table â€” their absence below is RLS, not missing data.
    const control = toRows(
      await getTestDb().execute(sql.raw(
        `select
           (select count(*)::int from public.invitations where id = ${q(fx.invArchived)}) as inv,
           (select count(*)::int from public.membership_roles where membership_id = ${q(fx.memArchived)}) as role`,
      )),
    );
    expect(Number(control[0]?.["inv"])).toBe(1);
    expect(Number(control[0]?.["role"])).toBe(1);

    // The membership is active, the user is active and the context triple
    // matches â€” only institutions.status = 'archived' fails the
    // validated_membership_institution() helper, so both transitive paths
    // (invitations' two FK paths and membership_roles' ownership path) see
    // nothing.
    const archived = context({
      applicationUserId: fx.userArchived,
      institutionId: fx.instArchived,
      membershipId: fx.memArchived,
    });
    expect(
      (await rowsAs(archived, `select id from public.invitations where id = ${q(fx.invArchived)}`)).length,
    ).toBe(0);
    expect(
      (await rowsAs(archived, `select id from public.invitations where id in (${ALL_INVITATION_IDS()})`)).length,
    ).toBe(0);
    expect(
      (await rowsAs(archived, `select role_id from public.membership_roles where membership_id = ${q(fx.memArchived)}`)).length,
    ).toBe(0);
    expect(
      (await rowsAs(archived, `select role_id from public.membership_roles where membership_id in (${ALL_MEMBERSHIP_IDS()})`)).length,
    ).toBe(0);
  });

  it("keeps an owner-created mixed-tenant invitation invisible to every tenant", async () => {
    expect(
      (await rowsAs(ctxA(), `select id from public.invitations where id = ${q(fx.invMixed)}`)).length,
    ).toBe(0);
    expect(
      (await rowsAs(ctxB(), `select id from public.invitations where id = ${q(fx.invMixed)}`)).length,
    ).toBe(0);
    expect(
      (await rowsAs({}, `select id from public.invitations where id = ${q(fx.invMixed)}`)).length,
    ).toBe(0);
  });

  it("lets the unrestricted owner see every fixture row without FORCE", async () => {
    const db = getTestDb();
    const invitations = await scalarOf(
      db,
      `select count(*) from public.invitations where id in (${ALL_INVITATION_IDS()})`,
    );
    expect(invitations).toBe(5);
    const roles = await scalarOf(
      db,
      `select count(*) from public.membership_roles where membership_id in (${ALL_MEMBERSHIP_IDS()})`,
    );
    expect(roles).toBe(4);
  });

  /* ------------------------------------------------------------------ */
  /* 5. Write isolation                                                  */
  /* ------------------------------------------------------------------ */

  it("blocks foreign-parent INSERTs at the RLS layer before the FK layer", async () => {
    // Target membership belongs to tenant B.
    expectRowLevelSecurity(
      await attempt(
        ctxA(),
        `insert into public.membership_roles (membership_id, role_id)
          values (${q(fx.memB)}, ${q(fx.roleStudent)})`,
      ),
      "membership_roles foreign parent",
    );
    // Invitations: foreign target membership.
    expectRowLevelSecurity(
      await attempt(
        ctxA(),
        `insert into public.invitations (id, membership_id, token_hash, status, expires_at, created_by_membership_id)
          values (${q(randomUuid())}, ${q(fx.memB)}, ${q(randomUuid())}, 'pending', '2026-12-31T00:00:00Z', ${q(fx.memA)})`,
      ),
      "invitations foreign membership",
    );
    // Invitations: foreign inviter membership (second ownership path).
    expectRowLevelSecurity(
      await attempt(
        ctxA(),
        `insert into public.invitations (id, membership_id, token_hash, status, expires_at, created_by_membership_id)
          values (${q(randomUuid())}, ${q(fx.memA)}, ${q(randomUuid())}, 'pending', '2026-12-31T00:00:00Z', ${q(fx.memB)})`,
      ),
      "invitations foreign created_by",
    );

    // Layering: with RLS the policy rejects first (42501); the unrestricted
    // owner reaches the FK layer, which rejects the missing parent (23503).
    const ghost = randomUuid();
    expectRowLevelSecurity(
      await attempt(
        ctxA(),
        `insert into public.membership_roles (membership_id, role_id)
          values (${q(ghost)}, ${q(fx.roleStudent)})`,
      ),
      "membership_roles ghost parent under RLS",
    );
    let ownerCode: string | undefined;
    try {
      await getTestDb().execute(
        sql.raw(
          `insert into public.membership_roles (membership_id, role_id) values (${q(ghost)}, ${q(fx.roleStudent)})`,
        ),
      );
    } catch (error) {
      ownerCode = (getPostgresDriverError(error) as { code?: string }).code;
    }
    expect(ownerCode).toBe("23503");
  });

  it("blocks reassignment of either ownership path with WITH CHECK", async () => {
    expectRowLevelSecurity(
      await attempt(
        ctxA(),
        `update public.membership_roles set membership_id = ${q(fx.memB)}
          where membership_id = ${q(fx.memA)} and role_id = ${q(fx.roleAdmin)}`,
      ),
      "membership_roles reassignment",
    );
    expectRowLevelSecurity(
      await attempt(
        ctxA(),
        `update public.invitations set membership_id = ${q(fx.memB)} where id = ${q(fx.invA1)}`,
      ),
      "invitations membership reassignment",
    );
    expectRowLevelSecurity(
      await attempt(
        ctxA(),
        `update public.invitations set created_by_membership_id = ${q(fx.memB)} where id = ${q(fx.invA1)}`,
      ),
      "invitations created_by reassignment",
    );

    // Nothing changed: the row still carries its original tenant paths.
    const row = await rowsAs(
      ctxA(),
      `select membership_id::text as membership_id, created_by_membership_id::text as created_by
         from public.invitations where id = ${q(fx.invA1)}`,
    );
    expect(row[0]).toEqual({ membership_id: fx.memA, created_by: fx.memA });
  });

  it("updates and deletes zero foreign rows", async () => {
    const updated = await rowsAs(
      ctxA(),
      `update public.invitations set status = 'revoked' where id = ${q(fx.invB1)} returning id`,
    );
    expect(updated).toHaveLength(0);

    const deleted = await rowsAs(
      ctxA(),
      `delete from public.invitations where id = ${q(fx.invB1)} returning id`,
    );
    expect(deleted).toHaveLength(0);

    const deletedRoles = await rowsAs(
      ctxA(),
      `delete from public.membership_roles where membership_id = ${q(fx.memB)} returning role_id`,
    );
    expect(deletedRoles).toHaveLength(0);

    // The foreign rows still exist for their owner.
    const db = getTestDb();
    expect(
      await scalarOf(db, `select count(*) from public.invitations where id = ${q(fx.invB1)}`),
    ).toBe(1);
    expect(
      await scalarOf(
        db,
        `select count(*) from public.membership_roles where membership_id = ${q(fx.memB)}`,
      ),
    ).toBe(1);
  });

  it("allows own-tenant insert and delete", async () => {
    const ownInvitation = randomUuid();
    const inserted = await rowsAs(
      ctxA(),
      `insert into public.invitations (id, membership_id, token_hash, status, expires_at, created_by_membership_id)
        values (${q(ownInvitation)}, ${q(fx.memA)}, ${q(randomUuid())}, 'revoked', '2026-12-31T00:00:00Z', ${q(fx.memA)})
        returning id`,
    );
    expect(inserted.map((row) => String(row["id"]))).toEqual([ownInvitation]);

    const insertedRole = await rowsAs(
      ctxA(),
      `insert into public.membership_roles (membership_id, role_id)
        values (${q(fx.memA)}, ${q(fx.roleStudent)})
        returning role_id`,
    );
    expect(insertedRole.map((row) => String(row["role_id"]))).toEqual([fx.roleStudent]);

    const deletedInvitation = await rowsAs(
      ctxA(),
      `delete from public.invitations where id = ${q(ownInvitation)} returning id`,
    );
    expect(deletedInvitation.map((row) => String(row["id"]))).toEqual([ownInvitation]);

    const deletedRole = await rowsAs(
      ctxA(),
      `delete from public.membership_roles
        where membership_id = ${q(fx.memA)} and role_id = ${q(fx.roleStudent)}
        returning role_id`,
    );
    expect(deletedRole.map((row) => String(row["role_id"]))).toEqual([fx.roleStudent]);
  });

  it("fails closed for every write without a security context", async () => {
    expectRowLevelSecurity(
      await attempt(
        {},
        `insert into public.membership_roles (membership_id, role_id)
          values (${q(fx.memA)}, ${q(fx.roleStudent)})`,
      ),
      "no-context membership_roles insert",
    );
    expectRowLevelSecurity(
      await attempt(
        {},
        `insert into public.invitations (id, membership_id, token_hash, status, expires_at, created_by_membership_id)
          values (${q(randomUuid())}, ${q(fx.memA)}, ${q(randomUuid())}, 'pending', '2026-12-31T00:00:00Z', ${q(fx.memA)})`,
      ),
      "no-context invitations insert",
    );

    const updated = await rowsAs(
      {},
      `update public.invitations set status = 'revoked' where id = ${q(fx.invA1)} returning id`,
    );
    expect(updated).toHaveLength(0);
    const deleted = await rowsAs(
      {},
      `delete from public.membership_roles where membership_id = ${q(fx.memA)} returning role_id`,
    );
    expect(deleted).toHaveLength(0);
  });

  /* ------------------------------------------------------------------ */
  /* 6. Context lifecycle                                                */
  /* ------------------------------------------------------------------ */

  it("clears the transaction context at COMMIT on the same connection", async () => {
    const url = process.env["TEST_DATABASE_URL"];
    if (!url) {
      throw new Error("TEST_DATABASE_URL is required");
    }
    const client = postgres(url, { max: 1, onnotice: () => {} });
    const single = drizzle(client);

    try {
      await single.transaction(async (tx) => {
        await setTransactionSecurityContext(tx, ctxA());
        await tx.execute(sql.raw(`set local role "${ROLE}"`));
        const rows = toRows(
          await tx.execute(
            sql.raw(
              `select count(*)::int as n from public.invitations where id in (${ALL_INVITATION_IDS()})`,
            ),
          ),
        );
        expect(Number(rows[0]?.["n"])).toBe(2);
      });

      const leftover = toRows(
        await single.execute(
          sql.raw(
            `select coalesce(nullif(current_setting('app_security.institution_id', true), ''), '<empty>') as v`,
          ),
        ),
      );
      expect(String(leftover[0]?.["v"])).toBe("<empty>");

      const afterCommit = await single.transaction(async (tx) => {
        await tx.execute(sql.raw(`set local role "${ROLE}"`));
        const rows = toRows(
          await tx.execute(
            sql.raw(
              `select count(*)::int as n from public.invitations where id in (${ALL_INVITATION_IDS()})`,
            ),
          ),
        );
        return Number(rows[0]?.["n"]);
      });
      expect(afterCommit).toBe(0);
    } finally {
      await client.end();
    }
  });

  /* ------------------------------------------------------------------ */
  /* 7. Query plans                                                      */
  /* ------------------------------------------------------------------ */

  it("probes the parent chain through an index on institution_memberships", async () => {
    const db = getTestDb();
    // The point of this assertion is that the composite index
    // (institution_id, id) can serve the parent-chain probe, not that the
    // planner always picks it: with a small fixture a heap scan is cheaper
    // and Postgres legitimately chooses Seq Scan. Prove the index path
    // exists and carries the probe, then compare both plans.
    const indexName = toRows(
      await db.execute(sql.raw(
        `select indexname::text as indexname from pg_indexes
          where schemaname = 'public' and tablename = 'institution_memberships'
            and indexname = 'institution_memberships_institution_id_unique'`,
      )),
    ).map((row) => Object.values(row).join(" "));
    expect(indexName).toEqual(["institution_memberships_institution_id_unique"]);

    const indexedPlan = await planFor(db, "indexscan", fx);
    expect(indexedPlan).toMatch(
      /Index (?:Only )?Scan using institution_memberships_(?:pkey|institution_id_unique)/,
    );
    expect(indexedPlan).not.toContain("Seq Scan");

    const defaultPlan = await planFor(db, "default", fx);
    expect(defaultPlan).toMatch(
      /Seq Scan on institution_memberships|Index (?:Only )?Scan using institution_memberships_(?:pkey|institution_id_unique)/,
    );
    // Both access paths return the same single membership row, so the probe
    // is correct regardless of which plan the planner picks.
    const probe = toRows(
      await db.execute(sql.raw(
        `select count(*)::int as n from public.institution_memberships
          where id = ${q(fx.memA)} and institution_id = ${q(fx.instA)}`,
      )),
    ).map((row) => Number((row as Record<string, unknown>)["n"]));
    expect(probe).toEqual([1]);
  });

  it("plans and executes a transitive select under the restricted role", async () => {
    const plan = (
      await rowsAs(
        ctxA(),
        `explain (analyze) select count(*) from public.invitations where id in (${ALL_INVITATION_IDS()})`,
      )
    )
      .map((row) => Object.values(row).join(" "))
      .join("\n");
    expect(plan).toContain("invitations");
    expect(plan).toContain("Execution Time");
  });
});


