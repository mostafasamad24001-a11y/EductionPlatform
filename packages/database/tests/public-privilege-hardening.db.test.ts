/**
 * Prompt 12 — PUBLIC privilege hardening (real PostgreSQL integration).
 *
 * Uses TEST_DATABASE_URL (fail-closed guard in ./helpers.ts) and a disposable
 * low-privilege LOGIN role created only for this suite. It proves that a
 * successful connection does not imply access to application objects, that
 * PUBLIC EXECUTE was removed from every application function, and that the
 * approved restricted runtime path still works.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import postgres from "postgres";

import { closeTestDb, getTestDb } from "./helpers.js";

const PROBE_ROLE = "p12_public_probe";
const PROBE_PASSWORD = randomUUID();
const RUNTIME_ROLE = "education_platform_runtime";
const RESTRICTED_ROLE = "education_platform_restricted";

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
  getTestDb(); // enforces the local, non-production test-target contract
  admin = postgres(process.env["TEST_DATABASE_URL"] ?? "", {
    max: 1,
    prepare: false,
    onnotice: () => {},
  });

  // The role is cluster-level, but this entire cluster is disposable and was
  // verified by the Prompt 12 marker/identity checks before this suite ran.
  await admin.unsafe(`DROP ROLE IF EXISTS "${PROBE_ROLE}"`);
  await admin.unsafe(
    `CREATE ROLE "${PROBE_ROLE}" LOGIN NOINHERIT NOSUPERUSER NOCREATEDB ` +
      `NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD '${PROBE_PASSWORD}'`,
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
    await admin.unsafe(`DROP OWNED BY "${PROBE_ROLE}"`);
    await admin.unsafe(`DROP ROLE IF EXISTS "${PROBE_ROLE}"`);
    await admin.end();
  }
  await closeTestDb();
});

describe("Prompt 12 PUBLIC privilege hardening", () => {
  it("retains no PUBLIC privileges on application-owned objects", async () => {
    const rows = await admin!`
      SELECT
        (SELECT count(*)::int FROM pg_proc p
           JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname IN ('app_security', 'public')
            AND has_function_privilege('public', p.oid, 'EXECUTE')) AS public_functions,
        (SELECT count(*)::int FROM pg_class c
           JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname IN ('public', 'app_security', 'drizzle')
            AND c.relkind IN ('r', 'p', 'v', 'm', 'f')
            AND (has_table_privilege('public', c.oid, 'SELECT')
              OR has_table_privilege('public', c.oid, 'INSERT')
              OR has_table_privilege('public', c.oid, 'UPDATE')
              OR has_table_privilege('public', c.oid, 'DELETE'))) AS public_tables,
        (SELECT count(*)::int FROM pg_class c
           JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE c.relkind = 'S'
            AND (has_sequence_privilege('public', c.oid, 'USAGE')
              OR has_sequence_privilege('public', c.oid, 'SELECT')
              OR has_sequence_privilege('public', c.oid, 'UPDATE'))) AS public_sequences,
        (SELECT has_schema_privilege('public', 'app_security', 'USAGE')) AS app_security_usage,
        (SELECT has_schema_privilege('public', 'public', 'CREATE')) AS public_schema_create,
        (SELECT has_database_privilege('public', current_database(), 'CREATE')) AS database_create
    `;
    expect(rows[0]).toEqual({
      public_functions: 0,
      public_tables: 0,
      public_sequences: 0,
      app_security_usage: false,
      public_schema_create: false,
      database_create: false,
    });
  });

  it("allows a probe connection but rejects reads and writes", async () => {
    const identity = await probe!`SELECT current_user::text AS role`;
    expect(identity[0]?.role).toBe(PROBE_ROLE);

    const read = await probe!`SELECT 1 FROM public.permissions LIMIT 1`.catch(
      (error: unknown) => error,
    );
    expect(sqlState(read)).toBe("42501");

    const write = await probe!`
      UPDATE public.permissions SET description = 'p12 probe' WHERE key = 'audit.read'
    `.catch((error: unknown) => error);
    expect(sqlState(write)).toBe("42501");
  });

  it("rejects PUBLIC execution of invoker and SECURITY DEFINER functions", async () => {
    const invoker = await probe!`SELECT app_security.request_role()`.catch(
      (error: unknown) => error,
    );
    expect(sqlState(invoker)).toBe("42501");

    const definer = await probe!`SELECT app_security.platform_admin_count_active()`.catch(
      (error: unknown) => error,
    );
    expect(sqlState(definer)).toBe("42501");

    const unchanged = await admin!`
      SELECT count(*)::int AS n FROM public.permissions WHERE description = 'p12 probe'
    `;
    expect(unchanged[0]?.n).toBe(0);
  });

  it("rejects object creation in restricted schemas", async () => {
    const inPublic = await probe!`CREATE TABLE public.p12_probe_table (id integer)`
      .catch((error: unknown) => error);
    expect(sqlState(inPublic)).toBe("42501");

    const inAppSecurity = await probe!
      `CREATE TABLE app_security.p12_probe_table (id integer)`
      .catch((error: unknown) => error);
    expect(sqlState(inAppSecurity)).toBe("42501");

    const tableExists = await admin!`
      SELECT count(*)::int AS n FROM pg_class
       WHERE relname = 'p12_probe_table'
    `;
    expect(tableExists[0]?.n).toBe(0);
  });

  it("preserves authorized restricted-runtime function and table access", async () => {
    const runtime = postgres(roleUrl(RUNTIME_ROLE), {
      max: 1,
      prepare: false,
      onnotice: () => {},
    });
    try {
      await runtime.begin(async (tx) => {
        await tx`SELECT set_config('request.jwt.claims', '{"sub":"p12-runtime","role":"authenticated"}', true)`;
        await tx.unsafe(`SET LOCAL ROLE "${RESTRICTED_ROLE}"`);

        const session = await tx`
          SELECT session_user::text AS session_user, current_user::text AS current_user
        `;
        expect(session[0]?.session_user).toBe(RUNTIME_ROLE);
        expect(session[0]?.current_user).toBe(RESTRICTED_ROLE);

        const role = await tx`SELECT app_security.request_role()::text AS role`;
        expect(role[0]?.role).toBe("authenticated");

        const identityRows = await tx`
          SELECT count(*)::int AS n FROM public.application_users
        `;
        expect(identityRows[0]?.n).toBeGreaterThanOrEqual(0);
      });
    } finally {
      await runtime.end();
    }
  });

  it("keeps the audit append-only trigger effective after hardening", async () => {
    const institutionId = randomUUID();
    const membershipId = randomUUID();
    const userId = randomUUID();
    const auditId = randomUUID();

    const rejected = await admin!
      .begin(async (tx) => {
        await tx`
          INSERT INTO public.institutions (id, name, slug)
          VALUES (${institutionId}, 'P12 audit fixture', ${`p12-audit-${institutionId}`})
        `;
        await tx`
          INSERT INTO public.application_users (id, email, display_name)
          VALUES (${userId}, ${`p12-audit-${userId}@example.test`}, 'P12 audit')
        `;
        await tx`
          INSERT INTO public.institution_memberships (id, user_id, institution_id, status)
          VALUES (${membershipId}, ${userId}, ${institutionId}, 'active')
        `;
        await tx`
          INSERT INTO public.audit_logs
            (id, institution_id, actor_membership_id, actor_roles, action, target_entity, target_entity_id)
          VALUES
            (${auditId}, ${institutionId}, ${membershipId}, ARRAY['admin']::text[],
             'room.create', 'room', ${randomUUID()})
        `;
        await tx`
          UPDATE public.audit_logs SET target_label = 'mutated' WHERE id = ${auditId}
        `;
      })
      .catch((error: unknown) => error);

    const msg = String((rejected as any)?.message ?? (rejected as any)?.cause?.message ?? rejected);
    expect(msg).toMatch(/append-only/);

    const preserved = await admin!`
      SELECT count(*)::int AS n FROM public.audit_logs WHERE id = ${auditId}
    `;
    expect(preserved[0]?.n).toBe(0); // the deliberate failure rolled back the fixture
  });
});
