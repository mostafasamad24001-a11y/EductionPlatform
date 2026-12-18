/**
 * Database fixtures for the institution-lifecycle half of `pnpm local:verify`.
 *
 * Phase 7 walks the real HTTP surface (create -> suspend -> reactivate ->
 * archive) against a throwaway institution, so nothing about that walk may
 * survive into the frozen demo baselines the next run counts. This CLI owns
 * the sweep: it removes the lifecycle target tenant and every audit row it
 * generated, keyed by slug so the sweep stays idempotent even when an aborted
 * run never got far enough to learn the institution id.
 *
 * Local development only — the target is DATABASE_URL, guarded to loopback
 * and non-production names before any statement runs.
 *
 * Usage (from the workspace root):
 *   pnpm --filter @education-template/database exec tsx scripts/lifecycle-smoke.ts cleanup-demo-state
 *   pnpm --filter @education-template/database exec tsx scripts/lifecycle-smoke.ts count-audit <slug>
 *
 * Commands:
 *   cleanup-demo-state
 *       Idempotent sweep: deletes the lifecycle target's audit rows (the
 *       append-only guard is disabled for the length of one transaction and
 *       re-enabled before COMMIT), its memberships, and the institution
 *       itself. Prints `auditRowsRemoved=`, `membershipsRemoved=`,
 *       `institutionsRemoved=`.
 *   count-audit <slug>
 *       Prints `platformAuditRows=` and `tenantAuditRows=` for the institution
 *       with the given slug (0/0 when the institution does not exist), so a
 *       caller can prove every lifecycle step committed its platform-actor
 *       audit row in the same transaction.
 *
 * Output never contains a connection string or a credential.
 */
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { loadEnvFile } from "../src/env/local-env.js";
import {
  TestDatabaseGuardError,
  assertLocalDevelopmentDatabaseUrl,
} from "../src/env/test-database-guard.js";

const ROOT_ENV_FILE = fileURLToPath(new URL("../../../.env", import.meta.url));

/** Slug of the throwaway lifecycle tenant — also the sweep key. */
const LIFECYCLE_SLUG = "lifecycle-smoke-target";

/** Guard that makes `audit_logs` append-only (drizzle/0020_neat_agent_brand.sql). */
const AUDIT_APPEND_ONLY_TRIGGER = "audit_logs_append_only_trigger";

class LifecycleFixtureError extends Error {
  readonly check: string;
  constructor(check: string, message: string) {
    super(message);
    this.name = "LifecycleFixtureError";
    this.check = check;
  }
}

function abort(check: string, message: string): never {
  throw new LifecycleFixtureError(check, message);
}

/** Redact any connection string before it can reach stdout/stderr. */
function sanitize(message: string): string {
  return message.replace(/(postgres(?:ql)?:\/\/)\S+/gi, "$1[redacted]");
}

async function cleanupDemoState(db: postgres.TransactionSql): Promise<void> {
  // `audit_logs` is append-only, so the DELETE below needs the BEFORE DELETE
  // guard out of the way. One transaction: if any step fails, PostgreSQL rolls
  // back the disabled guard together with the deletes and the table is still
  // protected when the connection closes.
  await db.unsafe(`ALTER TABLE audit_logs DISABLE TRIGGER ${AUDIT_APPEND_ONLY_TRIGGER}`);
  const auditRemoved = await db.unsafe(
    `DELETE FROM audit_logs WHERE institution_id IN
       (SELECT id FROM institutions WHERE slug = $1)`,
    [LIFECYCLE_SLUG],
  );
  await db.unsafe(`ALTER TABLE audit_logs ENABLE TRIGGER ${AUDIT_APPEND_ONLY_TRIGGER}`);

  const membershipsRemoved = await db`
    DELETE FROM institution_memberships
    WHERE institution_id IN (SELECT id FROM institutions WHERE slug = ${LIFECYCLE_SLUG})`;
  const institutionsRemoved = await db`
    DELETE FROM institutions WHERE slug = ${LIFECYCLE_SLUG}`;

  console.log(`auditRowsRemoved=${auditRemoved.count}`);
  console.log(`membershipsRemoved=${membershipsRemoved.count}`);
  console.log(`institutionsRemoved=${institutionsRemoved.count}`);
}

async function countAudit(db: postgres.Sql, slug: string): Promise<void> {
  if (slug.trim() === "") {
    abort("args", "count-audit requires a slug");
  }
  const rows = await db<{ platform: string; tenant: string }[]>`
    SELECT
      count(*) FILTER (WHERE a.actor_platform_administrator_id IS NOT NULL) AS platform,
      count(*) FILTER (WHERE a.actor_platform_administrator_id IS NULL) AS tenant
    FROM audit_logs a
    JOIN institutions i ON i.id = a.institution_id
    WHERE i.slug = ${slug}`;
  const row = rows[0];
  if (row === undefined) abort("count-audit", "count query returned no row");
  console.log(`platformAuditRows=${row.platform}`);
  console.log(`tenantAuditRows=${row.tenant}`);
}

async function main(): Promise<void> {
  if (!loadEnvFile(ROOT_ENV_FILE)) {
    abort("env-file", "root .env not found - run: pnpm local:bootstrap");
  }
  // Fail closed before touching anything: loopback dev target only.
  assertLocalDevelopmentDatabaseUrl(process.env);

  const databaseUrl = process.env["DATABASE_URL"];
  if (databaseUrl === undefined || databaseUrl.trim() === "") {
    abort("env", "DATABASE_URL is required");
  }

  const [, , command, ...args] = process.argv;
  if (command === undefined) {
    abort("args", "expected command: cleanup-demo-state | count-audit <slug>");
  }

  const db = postgres(databaseUrl.trim(), { max: 1, onnotice: () => {} });
  try {
    if (command === "cleanup-demo-state") {
      await db.begin((tx) => cleanupDemoState(tx));
    } else if (command === "count-audit") {
      const slug = args[0];
      if (slug === undefined) {
        abort("args", "count-audit requires a slug");
      }
      await countAudit(db, slug);
    } else {
      abort("args", `unknown command "${command}"`);
    }
  } finally {
    await db.end();
  }
}

main().catch((error: unknown) => {
  const check =
    error instanceof LifecycleFixtureError
      ? error.check
      : error instanceof TestDatabaseGuardError
        ? "local-contract"
        : "internal";
  const detail = error instanceof Error ? error.message : "unexpected fixture error";
  console.error(`LIFECYCLE SMOKE FAIL [${check}]: ${sanitize(detail)}`);
  process.exitCode = 1;
});
