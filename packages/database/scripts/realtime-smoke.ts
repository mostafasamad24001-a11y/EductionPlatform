/**
 * Database fixtures for the realtime half of `pnpm local:verify`.
 *
 * The demo universe deliberately ships exactly ONE institution, so proving
 * tenant isolation over the real HTTP transport needs a second tenant on
 * demand. This CLI creates that throwaway institution, and restores the two
 * pieces of demo state the smoke mutates so a second `pnpm local:verify` run
 * still sees the frozen baseline (audit rows, notification read flags, the
 * smoke session slot, and the sandbox itself).
 *
 * Local development only — the target is DATABASE_URL, guarded to loopback
 * and non-production names before any statement runs.
 *
 * Usage (from the workspace root):
 *   pnpm --filter @education-template/database exec tsx scripts/realtime-smoke.ts create-sandbox <applicationUserId>
 *   pnpm --filter @education-template/database exec tsx scripts/realtime-smoke.ts restore-demo-state
 *
 * Commands:
 *   create-sandbox <applicationUserId>
 *       Drops any sandbox left behind by an aborted run, then inserts an
 *       active institution + an active membership for the given user.
 *       Prints `sandboxInstitutionId=` and `sandboxMembershipId=`.
 *   restore-demo-state
 *       Idempotent sweep: removes the sandbox, un-reads the seeded demo
 *       notifications, deletes every audit row the demo seed does not own,
 *       and removes the smoke session slot. `audit_logs` is append-only, so
 *       the BEFORE DELETE guard is disabled for the length of the sweep and
 *       re-enabled before COMMIT (one transaction, all-or-nothing).
 *
 * Output never contains a connection string or a credential.
 */
import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { loadEnvFile } from "../src/env/local-env.js";
import {
  TestDatabaseGuardError,
  assertLocalDevelopmentDatabaseUrl,
} from "../src/env/test-database-guard.js";
import { DEMO_INSTITUTION_ID, demoAuditLogs } from "../src/seeds/demo-data.js";

const ROOT_ENV_FILE = fileURLToPath(new URL("../../../.env", import.meta.url));

/** Slug of the throwaway second tenant — also the sweep key. */
const SANDBOX_SLUG = "realtime-smoke-sandbox";
const SANDBOX_NAME = "Realtime Smoke Sandbox";

/** Guard that makes `audit_logs` append-only (drizzle/0020_neat_agent_brand.sql). */
const AUDIT_APPEND_ONLY_TRIGGER = "audit_logs_append_only_trigger";

/** The slot `local-verify` creates its smoke session in (Term 1, no clash). */
const SMOKE_SESSION_DATE = "2025-09-22";
const SMOKE_SESSION_START = "14:00:00";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The audit rows the demo seed owns; anything else for the tenant is debris. */
const SEEDED_AUDIT_IDS: readonly string[] = demoAuditLogs
  .map((row) => row.id)
  .filter((id): id is string => typeof id === "string");

class SmokeFixtureError extends Error {
  readonly check: string;
  constructor(check: string, message: string) {
    super(message);
    this.name = "SmokeFixtureError";
    this.check = check;
  }
}

function abort(check: string, message: string): never {
  throw new SmokeFixtureError(check, message);
}

/** Redact any connection string before it can reach stdout/stderr. */
function sanitize(message: string): string {
  return message.replace(/(postgres(?:ql)?:\/\/)\S+/gi, "$1[redacted]");
}

async function createSandbox(
  db: postgres.TransactionSql,
  applicationUserId: string,
): Promise<void> {
  if (!UUID_PATTERN.test(applicationUserId)) {
    abort("args", "create-sandbox requires a UUID application user id");
  }

  // An aborted earlier run must not leave a stale tenant behind: phase 4 of
  // the next verification run counts `institutions` and expects exactly one.
  // Audit rows reference the tenant with ON DELETE restrict, so they go first,
  // which needs the append-only guard out of the way for this transaction.
  await db.unsafe(`ALTER TABLE audit_logs DISABLE TRIGGER ${AUDIT_APPEND_ONLY_TRIGGER}`);
  await db.unsafe(
    `DELETE FROM audit_logs WHERE institution_id IN (SELECT id FROM institutions WHERE slug = $1)`,
    [SANDBOX_SLUG],
  );
  await db.unsafe(`ALTER TABLE audit_logs ENABLE TRIGGER ${AUDIT_APPEND_ONLY_TRIGGER}`);
  await db`DELETE FROM institution_memberships
           WHERE institution_id IN (SELECT id FROM institutions WHERE slug = ${SANDBOX_SLUG})`;
  await db`DELETE FROM institutions WHERE slug = ${SANDBOX_SLUG}`;

  const owner = await db<{ id: string }[]>`
    SELECT id FROM application_users WHERE id = ${applicationUserId}`;
  if (owner.length === 0) {
    abort("owner", "application user id does not exist");
  }

  const institution = await db<{ id: string }[]>`
    INSERT INTO institutions (id, name, slug, status, default_language, timezone)
    VALUES (${randomUUID()}, ${SANDBOX_NAME}, ${SANDBOX_SLUG}, 'active', 'en', 'UTC')
    RETURNING id`;
  const institutionId = institution[0]?.id;
  if (institutionId === undefined) abort("sandbox", "institution insert returned no row");

  const membership = await db<{ id: string }[]>`
    INSERT INTO institution_memberships (id, user_id, institution_id, status)
    VALUES (${randomUUID()}, ${applicationUserId}, ${institutionId}, 'active')
    RETURNING id`;
  const membershipId = membership[0]?.id;
  if (membershipId === undefined) abort("sandbox", "membership insert returned no row");

  console.log(`sandboxInstitutionId=${institutionId}`);
  console.log(`sandboxMembershipId=${membershipId}`);
}

async function restoreDemoState(db: postgres.TransactionSql): Promise<void> {
  // `audit_logs` is append-only, so every DELETE below needs the BEFORE DELETE
  // guard out of the way. This whole sweep is one transaction: if any step
  // fails, PostgreSQL rolls back the disabled guard together with the deletes
  // and the table is still protected when the connection closes.
  await db.unsafe(`ALTER TABLE audit_logs DISABLE TRIGGER ${AUDIT_APPEND_ONLY_TRIGGER}`);

  // 1. Audit rows — the seed owns four fixed ids; every row this smoke wrote
  //    (notification.mark_read, scheduled_session.create/delete) is extra and
  //    would push the frozen `auditLogs: 4` count out of range. Sandbox rows
  //    must go too: they hold ON DELETE restrict references onto the tenant.
  const placeholders = SEEDED_AUDIT_IDS.map((_, index) => `$${index + 2}`).join(", ");
  const auditRemoved = await db.unsafe(
    `DELETE FROM audit_logs WHERE institution_id = $1 AND id NOT IN (${placeholders})`,
    [DEMO_INSTITUTION_ID, ...SEEDED_AUDIT_IDS],
  );
  const sandboxAuditRemoved = await db.unsafe(
    `DELETE FROM audit_logs WHERE institution_id IN
       (SELECT id FROM institutions WHERE slug = $1)`,
    [SANDBOX_SLUG],
  );

  await db.unsafe(`ALTER TABLE audit_logs ENABLE TRIGGER ${AUDIT_APPEND_ONLY_TRIGGER}`);

  // 2. Sandbox tenant — sweep by slug so this stays idempotent even when the
  //    caller never got far enough to learn the sandbox id.
  const sandboxMemberships = await db`
    DELETE FROM institution_memberships
    WHERE institution_id IN (SELECT id FROM institutions WHERE slug = ${SANDBOX_SLUG})`;
  const sandboxInstitutions = await db`
    DELETE FROM institutions WHERE slug = ${SANDBOX_SLUG}`;

  // 3. Read flags — the demo seed uses ON CONFLICT DO NOTHING, so it cannot
  //    put an already-read recipient back to unread on the next run.
  const unreadReset = await db`
    UPDATE notification_recipients
    SET read_at = NULL
    WHERE institution_id = ${DEMO_INSTITUTION_ID} AND read_at IS NOT NULL`;

  // 4. Smoke session slot — a leftover row would break `scheduledSessions: 4`.
  const sessionRemoved = await db`
    DELETE FROM scheduled_sessions
    WHERE institution_id = ${DEMO_INSTITUTION_ID}
      AND date = ${SMOKE_SESSION_DATE}
      AND start_time = ${SMOKE_SESSION_START}`;

  console.log(
    `sandboxMembershipsRemoved=${sandboxMemberships.count}`,
    `sandboxInstitutionsRemoved=${sandboxInstitutions.count}`,
    `unreadFlagsCleared=${unreadReset.count}`,
    `auditRowsRemoved=${auditRemoved.count + sandboxAuditRemoved.count}`,
    `smokeSessionsRemoved=${sessionRemoved.count}`,
  );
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
    abort("args", "expected command: create-sandbox | restore-demo-state");
  }

  const db = postgres(databaseUrl.trim(), { max: 1, onnotice: () => {} });
  try {
    if (command === "create-sandbox") {
      const applicationUserId = args[0];
      if (applicationUserId === undefined) {
        abort("args", "create-sandbox requires an application user id");
      }
      await db.begin((tx) => createSandbox(tx, applicationUserId));
    } else if (command === "restore-demo-state") {
      await db.begin((tx) => restoreDemoState(tx));
    } else {
      abort("args", `unknown command "${command}"`);
    }
  } finally {
    await db.end();
  }
}

main().catch((error: unknown) => {
  const check =
    error instanceof SmokeFixtureError
      ? error.check
      : error instanceof TestDatabaseGuardError
        ? "local-contract"
        : "internal";
  const detail = error instanceof Error ? error.message : "unexpected fixture error";
  console.error(`REALTIME SMOKE FAIL [${check}]: ${sanitize(detail)}`);
  process.exitCode = 1;
});
