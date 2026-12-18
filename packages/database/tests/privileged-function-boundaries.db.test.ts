/**
 * Prompt 12 — privileged function execution boundaries.
 *
 * Uses real PostgreSQL identities in TEST_DATABASE_URL. A low-privilege login
 * probes direct, indirect, and migration-only paths; the approved runtime login
 * assumes the restricted role for positive controls and object-resolution
 * sentinel checks.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";

import { closeTestDb, getTestDb } from "./helpers.js";

const PROBE_ROLE = "p12_function_probe";
const PROBE_PASSWORD = randomUUID();
const RUNTIME_ROLE = "education_platform_runtime";
const RESTRICTED_ROLE = "education_platform_restricted";
const OWNER_ROLE = "education_platform_owner";

type SqlClient = ReturnType<typeof postgres>;

function roleUrl(role: string): string {
  const url = new URL(process.env["TEST_DATABASE_URL"] ?? "");
  url.username = role;
  url.password = role === PROBE_ROLE ? PROBE_PASSWORD : (process.env["TEST_DATABASE_ROLE_PASSWORD"] ?? "");
  return url.toString();
}

function sqlState(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; depth < 8; depth += 1) {
    if (typeof current !== "object" || current === null) return undefined;
    const candidate = current as { code?: unknown; cause?: unknown };
    if (
      typeof candidate.code === "string" &&
      /^[0-9A-Z]{5}$/.test(candidate.code)
    ) {
      return candidate.code;
    }
    current = candidate.cause;
  }
  return undefined;
}

let admin: SqlClient | undefined;
let probe: SqlClient | undefined;

beforeAll(async () => {
  getTestDb();
  admin = postgres(process.env["TEST_DATABASE_URL"] ?? "", {
    max: 1,
    prepare: false,
    onnotice: () => {},
  });
  await admin.unsafe(`DROP ROLE IF EXISTS "${PROBE_ROLE}"`);
  await admin.unsafe(
    `CREATE ROLE "${PROBE_ROLE}" LOGIN NOINHERIT NOSUPERUSER NOCREATEDB
     NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${PROBE_PASSWORD}'`,
  );
  probe = postgres(roleUrl(PROBE_ROLE), {
    max: 1,
    prepare: false,
    onnotice: () => {},
  });
});

afterAll(async () => {
  await probe?.end();
  if (admin) {
    await admin.unsafe(`DROP ROLE IF EXISTS "${PROBE_ROLE}"`);
    await admin.end();
  }
  await closeTestDb();
});

describe("Prompt 12 privileged function boundaries", () => {
  it("verifies function ownership, pinned search paths and no dynamic SQL", async () => {
    const rows = await admin!`
      SELECT
        (SELECT count(*)::int FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'app_security'
            AND pg_get_userbyid(p.proowner) <> ${OWNER_ROLE}) AS wrong_owner,
        (SELECT count(*)::int FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'app_security' AND p.prosecdef
            AND NOT coalesce(p.proconfig, '{}'::text[])
                  @> ARRAY['search_path=pg_catalog, pg_temp']::text[]) AS unpinned_definers,
        (SELECT count(*)::int FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'app_security' AND p.prosecdef
            AND (p.prosrc ILIKE '%EXECUTE%' OR p.prosrc ILIKE '%format(%')) AS dynamic_sql_definers,
        (SELECT count(*)::int FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public'
            AND p.proname = 'audit_logs_append_only_fn'
            AND pg_get_userbyid(p.proowner) = ${OWNER_ROLE}
            AND coalesce(p.proconfig, '{}'::text[])
                @> ARRAY['search_path=pg_catalog, pg_temp']::text[]) AS pinned_audit_trigger
    `;
    expect(rows[0]).toEqual({
      wrong_owner: 0,
      unpinned_definers: 0,
      dynamic_sql_definers: 0,
      pinned_audit_trigger: 1,
    });
  });

  it("applies grants to exact function identities and never to PUBLIC", async () => {
    const rows = await admin!`
      SELECT
        (SELECT count(*)::int FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname IN ('app_security', 'public')
            AND has_function_privilege('public', p.oid, 'EXECUTE')) AS public_execute,
        has_function_privilege('public', to_regprocedure('app_security.owns_membership(uuid)'), 'EXECUTE') AS public_overload,
        has_function_privilege(to_regrole(${RESTRICTED_ROLE}), to_regprocedure('app_security.owns_membership(uuid)'), 'EXECUTE') AS restricted_overload,
        has_function_privilege(to_regrole(${RESTRICTED_ROLE}), to_regprocedure('app_security.request_role()'), 'EXECUTE') AS restricted_request_role,
        has_function_privilege(to_regrole(${RESTRICTED_ROLE}), to_regprocedure('public.audit_logs_append_only_fn()'), 'EXECUTE') AS restricted_audit_trigger,
        (SELECT count(*)::int FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'app_security'
            AND has_function_privilege(to_regrole(${RESTRICTED_ROLE}), p.oid, 'EXECUTE')) AS restricted_executable_count
    `;
    expect(rows[0]).toEqual({
      public_execute: 0,
      public_overload: false,
      restricted_overload: true,
      restricted_request_role: true,
      restricted_audit_trigger: false,
      restricted_executable_count: 68,
    });
  });

  it("rejects direct, indirect and migration-only privileged paths", async () => {
    const identity = await probe!`SELECT current_user::text AS role`;
    expect(identity[0]?.role).toBe(PROBE_ROLE);

    const attempts: Array<[string, Promise<unknown>]> = [
      [
        "security-invoker function",
        probe!`SELECT app_security.request_role()`.catch((error: unknown) => error),
      ],
      [
        "security-definer function",
        probe!`SELECT app_security.platform_admin_count_active()`.catch(
          (error: unknown) => error,
        ),
      ],
      [
        "overloaded membership helper",
        probe!`SELECT app_security.owns_membership('00000000-0000-0000-0000-000000000000'::uuid)`
          .catch((error: unknown) => error),
      ],
      [
        "migration ledger read",
        probe!`SELECT count(*) FROM drizzle.__drizzle_migrations`.catch(
          (error: unknown) => error,
        ),
      ],
      [
        "migration ledger write",
        probe!`INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
                VALUES (repeat('0', 64), 1)`.catch((error: unknown) => error),
      ],
      [
        "unauthorized function creation",
        probe!`CREATE FUNCTION public.p12_probe_fn() RETURNS text
                LANGUAGE sql AS $fn$ SELECT 'x' $fn$`.catch(
          (error: unknown) => error,
        ),
      ],
      [
        "unauthorized trigger creation",
        probe!`CREATE TRIGGER p12_probe_trigger BEFORE UPDATE ON public.institutions
                FOR EACH ROW EXECUTE FUNCTION public.audit_logs_append_only_fn()`
          .catch((error: unknown) => error),
      ],
    ];

    for (const [label, attempt] of attempts) {
      const result = await attempt;
      expect(sqlState(result), label).toBe("42501");
    }

    const unchanged = await admin!`
      SELECT
        (SELECT count(*)::int FROM drizzle.__drizzle_migrations) AS ledger_rows,
        (SELECT count(*)::int FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public' AND p.proname = 'p12_probe_fn') AS probe_functions,
        (SELECT count(*)::int FROM pg_trigger
          WHERE tgname = 'p12_probe_trigger') AS probe_triggers
    `;
    expect(unchanged[0]?.probe_functions).toBe(0);
    expect(unchanged[0]?.probe_triggers).toBe(0);
    expect(Number(unchanged[0]?.ledger_rows)).toBeGreaterThanOrEqual(55);
  });

  it("preserves authorized execution without granting escalation", async () => {
    const sub = randomUUID();
    const runtime = postgres(roleUrl(RUNTIME_ROLE), {
      max: 1,
      prepare: false,
      onnotice: () => {},
    });
    try {
      await runtime.begin(async (tx) => {
        await tx`SELECT set_config('request.jwt.claims', ${JSON.stringify({ sub, role: "authenticated" })}, true)`;
        await tx.unsafe(`SET LOCAL ROLE "${RESTRICTED_ROLE}"`);

        const role = await tx`SELECT app_security.request_role()::text AS role`;
        expect(role[0]?.role).toBe("authenticated");

        const uuid = await tx`
          SELECT app_security.safe_uuid(${sub})::text AS value
        `;
        expect(uuid[0]?.value).toBe(sub);

        const boundaries = await tx`
          SELECT
            pg_has_role(current_user, 'education_platform_migrator', 'MEMBER') AS migrator_member,
            has_schema_privilege(current_user, 'drizzle', 'USAGE') AS drizzle_usage,
            has_table_privilege(current_user, (
              SELECT c.oid FROM pg_class c
                JOIN pg_namespace n ON n.oid = c.relnamespace
               WHERE n.nspname = 'drizzle' AND c.relname = '__drizzle_migrations'
            ), 'SELECT') AS ledger_select
        `;
        expect(boundaries[0]).toEqual({
          migrator_member: false,
          drizzle_usage: false,
          ledger_select: false,
        });
      });
    } finally {
      await runtime.end();
    }
  });

  it("prevents caller search_path and temporary objects from altering resolution", async () => {
    const sub = randomUUID();
    const fakeUserId = randomUUID();
    const runtime = postgres(roleUrl(RUNTIME_ROLE), {
      max: 1,
      prepare: false,
      onnotice: () => {},
    });
    try {
      await runtime.begin(async (tx) => {
        await tx.unsafe(`SET LOCAL search_path = pg_temp, public`);
        await tx`SELECT set_config('request.jwt.claims', ${JSON.stringify({ sub, role: "authenticated" })}, true)`;
        await tx.unsafe(`SET LOCAL ROLE "${RESTRICTED_ROLE}"`);
        await tx.unsafe(`
          CREATE TEMP TABLE application_users (
            id uuid,
            auth_user_id uuid
          ) ON COMMIT DROP
        `);
        await tx`INSERT INTO application_users (id, auth_user_id) VALUES (${fakeUserId}, ${sub})`;

        const resolved = await tx`
          SELECT app_security.self_application_user_id()::text AS id
        `;
        expect(resolved[0]?.id ?? null).toBeNull();

        const direct = await tx`
          SELECT app_security.application_user_id()::text AS id
        `;
        expect(direct[0]?.id ?? null).toBeNull();
      });
    } finally {
      await runtime.end();
    }
  });
});
