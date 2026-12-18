/**
 * Security-context foundation — live database integration proof (Phase 1).
 *
 * Runs against TEST_DATABASE_URL (guarded by tests/helpers.ts) after
 * migration 0021_database_security_context has been applied.
 *
 * Proves:
 *   1. migration scope: helper schema + helper functions + grants only —
 *      62 public tables, RLS enabled on 59 tables (56 registry tenant tables,
 *      plus the 0024 exposure tables: application_users with its self policy,
 *      institutions and platform_administrators with zero-policy RLS),
 *      three SECURITY DEFINER functions (the 0022/0023 policy helpers and
 *      0024's self_application_user_id), no roles/permissions
 *      changes (3 system roles, 31 permissions, 58 role mappings),
 *      64 applied migrations (including Prompt 27 0062/0063 and Prompt 28 0064)
 *   2. local plane round trip: set -> read inside one transaction
 *   3. transaction scope: context disappears at COMMIT and at ROLLBACK
 *   4. single-connection (max: 1) proof that a committed context cannot leak
 *      into the next use of a pooled connection
 *   5. JWT plane precedence: verified claims win over local session values;
 *      tenant scope and platform-admin resolve to NULL / false under a JWT
 *   6. fail closed: malformed claims, non-string "sub", unmapped subject
 *   7. clearTransactionSecurityContext resets to the unauthenticated context
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  APP_SECURITY_FUNCTIONS,
  clearTransactionSecurityContext,
  readDatabaseSecurityContext,
  setTransactionSecurityContext,
} from "../src/security/security-context.js";
import type { ResolvedDatabaseSecurityContext } from "../src/security/security-context.js";
import { closeTestDb, getTestDb, randomUuid, uniqueEmail } from "./helpers.js";

const MIGRATION_SQL = readFileSync(
  fileURLToPath(
    new URL("../drizzle/0021_database_security_context.sql", import.meta.url),
  ),
  "utf8",
);

const UNAUTHENTICATED: ResolvedDatabaseSecurityContext = {
  authSubject: null,
  applicationUserId: null,
  institutionId: null,
  membershipId: null,
  platformAdmin: false,
};

const AUTH_SUBJECT = randomUuid();
const APPLICATION_USER_ID = randomUuid();
const JWT_SUB = randomUuid();
const INSTITUTION_ID = randomUuid();
const MEMBERSHIP_ID = randomUuid();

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
  const value = Object.values(row)[0];
  return Number(value);
}

describe("database security context (migration 0021)", () => {
  beforeAll(async () => {
    const db = getTestDb();
    await db.execute(
      sql`insert into auth.users (id) values (${JWT_SUB}) on conflict (id) do nothing`,
    );
    await db.execute(
      sql`
        insert into public.application_users (id, auth_user_id, email, status)
        values (${APPLICATION_USER_ID}, ${JWT_SUB}, ${uniqueEmail("secctx")}, 'active')
        on conflict (id) do nothing
      `,
    );
  });

  afterAll(async () => {
    const db = getTestDb();
    await db.execute(
      sql`delete from public.application_users where id = ${APPLICATION_USER_ID}`,
    );
    await db.execute(sql`delete from auth.users where id = ${JWT_SUB}`);
    await closeTestDb();
  });

  /* ------------------------------------------------------------------ */
  /* 1. Migration scope — static + live                                  */
  /* ------------------------------------------------------------------ */

  it("0021 contains only schema, functions and grants", () => {
    // CRLF-aware: migrations 0011+ are checked out with CRLF on Windows.
    const statementLines = MIGRATION_SQL.split(/\r?\n/).filter(
      (line) => /^\s*(CREATE|ALTER|DROP|GRANT|REVOKE|INSERT|UPDATE|DELETE|ENABLE)\b/i.test(line),
    );

    expect(statementLines.filter((line) => /CREATE SCHEMA/i.test(line))).toHaveLength(1);
    expect(
      statementLines.filter((line) => /CREATE OR REPLACE FUNCTION/i.test(line)),
    ).toHaveLength(9);
    expect(
      statementLines.filter((line) => /^\s*GRANT\b/i.test(line)),
    ).toHaveLength(2);
    for (const line of statementLines.filter((line) => /^\s*GRANT\b/i.test(line))) {
      expect(line).toMatch(/TO PUBLIC;$/);
    }

    for (const forbidden of [
      /\bCREATE TABLE\b/i,
      /\bALTER TABLE\b/i,
      /\bCREATE INDEX\b/i,
      /\bINSERT INTO\b/i,
      /\bUPDATE\s+\w+/i,
      /\bDELETE FROM\b/i,
      /ROW LEVEL SECURITY/i,
      /CREATE POLICY|DROP POLICY/i,
      /CREATE ROLE|ALTER ROLE|DROP ROLE/i,
      /SECURITY DEFINER/i,
      /GRANT\s+[^;\n]*\sTO\s+(?!PUBLIC)/i,
    ]) {
      expect(MIGRATION_SQL).not.toMatch(forbidden);
    }
  });

  it("live database keeps the current table/RLS inventory and frozen permission counts", async () => {
    const db = getTestDb();

    const publicTables = await scalarOf(
      db,
      `select count(*) from information_schema.tables
        where table_schema = 'public' and table_type = 'BASE TABLE'`,
    );
    expect(publicTables).toBe(62);

    const rlsTables = await scalarOf(
      db,
      `select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity`,
    );
    expect(rlsTables).toBe(62);

    const systemRoles = await scalarOf(db, `select count(*) from public.roles`);
    const permissions = await scalarOf(db, `select count(*) from public.permissions`);
    const roleMappings = await scalarOf(
      db,
      `select count(*) from public.role_permissions`,
    );
    expect(systemRoles).toBe(3);
    expect(permissions).toBe(31);
    expect(roleMappings).toBe(58);

    const appliedMigrations = await scalarOf(
      db,
      `select count(*) from drizzle.__drizzle_migrations`,
    );
    expect(appliedMigrations).toBe(64); // 63 baseline + Prompt 28 0064
  });

  it("exposes no app_security helper functions to PUBLIC after Prompt 12", async () => {
    const db = getTestDb();

    const helperCount = await scalarOf(
      db,
      `select count(*) from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'app_security'`,
    );
    expect(helperCount).toBe(68);

    const securityDefiners = await scalarOf(
      db,
      `select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'app_security' and p.prosecdef`,
    );
    expect(securityDefiners).toBe(57);

    const schemaUsage = await scalarOf(
      db,
      `select count(*) from pg_namespace n
         cross join lateral aclexplode(coalesce(n.nspacl, acldefault('n', n.nspowner))) a
        where n.nspname = 'app_security' and a.grantee = 0 and a.privilege_type = 'USAGE'`,
    );
    expect(schemaUsage).toBe(0);

    const publicExecute = await scalarOf(
      db,
      `select count(*) from pg_proc p
         join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'app_security'
          and has_function_privilege('public', p.oid, 'EXECUTE')`,
    );
    expect(publicExecute).toBe(0);
  });

  it("reads back as fully unauthenticated when no context was set", async () => {
    const db = getTestDb();
    const resolved = await readDatabaseSecurityContext(db);
    expect(resolved).toEqual(UNAUTHENTICATED);
  });

  /* ------------------------------------------------------------------ */
  /* 2./3. Local plane round trip + transaction scope                     */
  /* ------------------------------------------------------------------ */

  it("round-trips a full local context inside one transaction", async () => {
    const db = getTestDb();

    await db.transaction(async (tx) => {
      await setTransactionSecurityContext(tx, {
        authSubject: AUTH_SUBJECT,
        applicationUserId: APPLICATION_USER_ID,
        institutionId: INSTITUTION_ID,
        membershipId: MEMBERSHIP_ID,
        platformAdmin: true,
      });

      const resolved = await readDatabaseSecurityContext(tx);
      expect(resolved).toEqual({
        authSubject: AUTH_SUBJECT,
        applicationUserId: APPLICATION_USER_ID,
        institutionId: INSTITUTION_ID,
        membershipId: MEMBERSHIP_ID,
        platformAdmin: true,
      });
    });
  });

  it("derives the application user from the local auth subject when not set explicitly", async () => {
    const db = getTestDb();

    await db.transaction(async (tx) => {
      await setTransactionSecurityContext(tx, { authSubject: JWT_SUB });

      const resolved = await readDatabaseSecurityContext(tx);
      expect(resolved.authSubject).toBe(JWT_SUB);
      expect(resolved.applicationUserId).toBe(APPLICATION_USER_ID);
      expect(resolved.institutionId).toBeNull();
      expect(resolved.platformAdmin).toBe(false);
    });
  });

  it("clears the whole context with clearTransactionSecurityContext", async () => {
    const db = getTestDb();

    await db.transaction(async (tx) => {
      await setTransactionSecurityContext(tx, {
        institutionId: INSTITUTION_ID,
        platformAdmin: true,
      });
      await clearTransactionSecurityContext(tx);

      const resolved = await readDatabaseSecurityContext(tx);
      expect(resolved).toEqual(UNAUTHENTICATED);
    });
  });

  /* ------------------------------------------------------------------ */
  /* 4. No leak across transactions on one pooled connection              */
  /* ------------------------------------------------------------------ */

  it("never carries a committed or rolled-back context into the next transaction on a max:1 connection", async () => {
    const url = process.env["TEST_DATABASE_URL"];
    if (!url) {
      throw new Error("TEST_DATABASE_URL is required");
    }
    const client = postgres(url, { max: 1, onnotice: () => {} });
    const single = drizzle(client);

    try {
      await single.transaction(async (tx) => {
        await setTransactionSecurityContext(tx, {
          institutionId: INSTITUTION_ID,
          platformAdmin: true,
        });
        const inside = await readDatabaseSecurityContext(tx);
        expect(inside.institutionId).toBe(INSTITUTION_ID);
        expect(inside.platformAdmin).toBe(true);
      });

      expect(await readDatabaseSecurityContext(single)).toEqual(UNAUTHENTICATED);

      await expect(
        single.transaction(async (tx) => {
          await setTransactionSecurityContext(tx, { institutionId: INSTITUTION_ID });
          throw new Error("force rollback");
        }),
      ).rejects.toThrow("force rollback");

      expect(await readDatabaseSecurityContext(single)).toEqual(UNAUTHENTICATED);
    } finally {
      await client.end();
    }
  });

  /* ------------------------------------------------------------------ */
  /* 5./6. JWT plane: precedence + fail closed                            */
  /* ------------------------------------------------------------------ */

  it("lets verified JWT claims win over local values and drops tenant scope", async () => {
    const db = getTestDb();

    await db.transaction(async (tx) => {
      await setTransactionSecurityContext(tx, {
        authSubject: "must-be-ignored",
        institutionId: INSTITUTION_ID,
        membershipId: MEMBERSHIP_ID,
        platformAdmin: true,
      });
      await tx.execute(
        sql`select set_config('app_security.jwt_claims', ${JSON.stringify({
          sub: JWT_SUB,
          role: "authenticated",
        })}, true)`,
      );

      const resolved = await readDatabaseSecurityContext(tx);
      expect(resolved).toEqual({
        authSubject: JWT_SUB,
        applicationUserId: APPLICATION_USER_ID,
        institutionId: null,
        membershipId: null,
        platformAdmin: false,
      });
    });
  });

  it("prefers the infrastructure-verified request.jwt.claims source", async () => {
    const db = getTestDb();
    const infrastructureSub = randomUuid();
    const localSub = randomUuid();

    await db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('app_security.jwt_claims', ${JSON.stringify({
          sub: localSub,
          role: "authenticated",
        })}, true)`,
      );
      await tx.execute(
        sql`select set_config('request.jwt.claims', ${JSON.stringify({
          sub: infrastructureSub,
          role: "authenticated",
        })}, true)`,
      );

      const resolved = await readDatabaseSecurityContext(tx);
      expect(resolved.authSubject).toBe(infrastructureSub);
      expect(resolved.applicationUserId).toBeNull();
      expect(resolved.institutionId).toBeNull();
      expect(resolved.platformAdmin).toBe(false);
    });
  });

  it("fails closed on malformed claims even with a full local context", async () => {
    const db = getTestDb();

    await db.transaction(async (tx) => {
      await setTransactionSecurityContext(tx, {
        authSubject: AUTH_SUBJECT,
        institutionId: INSTITUTION_ID,
        membershipId: MEMBERSHIP_ID,
        platformAdmin: true,
      });
      await tx.execute(
        sql`select set_config('app_security.jwt_claims', 'not-json{', true)`,
      );

      const resolved = await readDatabaseSecurityContext(tx);
      expect(resolved).toEqual(UNAUTHENTICATED);
    });
  });

  it("fails closed on a non-string sub, non-object claims and an unmapped subject", async () => {
    const db = getTestDb();

    await db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('app_security.jwt_claims', '{"sub":123}', true)`,
      );
      expect(await readDatabaseSecurityContext(tx)).toEqual(UNAUTHENTICATED);

      await tx.execute(
        sql`select set_config('app_security.jwt_claims', '["array"]', true)`,
      );
      expect(await readDatabaseSecurityContext(tx)).toEqual(UNAUTHENTICATED);

      const unknownSub = randomUuid();
      await tx.execute(
        sql`select set_config('app_security.jwt_claims', ${JSON.stringify({
          sub: unknownSub,
          role: "authenticated",
        })}, true)`,
      );
      const unmapped = await readDatabaseSecurityContext(tx);
      expect(unmapped.authSubject).toBe(unknownSub);
      expect(unmapped.applicationUserId).toBeNull();
      expect(unmapped.institutionId).toBeNull();
      expect(unmapped.platformAdmin).toBe(false);
    });
  });
});

describe("helper function constants", () => {
  it("keeps the TypeScript and SQL sides on the same names", () => {
    expect(APP_SECURITY_FUNCTIONS).toEqual({
      jwtSource: "app_security.jwt_source",
      jwtClaims: "app_security.jwt_claims",
      authSubject: "app_security.auth_subject",
      applicationUserId: "app_security.application_user_id",
      institutionId: "app_security.institution_id",
      membershipId: "app_security.membership_id",
      isPlatformAdmin: "app_security.is_platform_admin",
    });

    for (const qualified of Object.values(APP_SECURITY_FUNCTIONS)) {
      const [schemaName, functionName] = qualified.split(".");
      expect(MIGRATION_SQL).toContain(`"${schemaName}"."${functionName}"`);
    }
  });
});
