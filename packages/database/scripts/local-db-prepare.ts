/**
 * Idempotent local development database provisioning.
 *
 * Run from the repository root:  pnpm local:db:prepare
 * (this script is the create step; the root script then runs db:migrate and
 *  db:seed:system)
 *
 * Pass --database=TEST_DATABASE_URL to provision the disposable test target
 * instead of the development target (used by CI, which migrates it separately).
 *
 * Steps, all safe to repeat:
 *   1. load the workspace-root .env (process environment wins)
 *   2. fail closed if the local contract is unsafe - in particular refuse to
 *      create a database that the test suite already points at
 *   3. CREATE DATABASE when it does not exist yet (identifier validated)
 *   4. ensure the `auth` schema and `auth.users` table exist, because
 *      migration 0002 adds a foreign key to them before anything else runs
 *
 * Output never contains a connection string or a credential.
 */
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { loadEnvFile } from "../src/env/local-env.js";
import {
  TestDatabaseGuardError,
  assertLocalDevelopmentDatabaseUrl,
  assertSafeTestDatabaseUrl,
} from "../src/env/test-database-guard.js";

const ROOT_ENV_FILE = fileURLToPath(new URL("../../../.env", import.meta.url));

/** Unquoted PostgreSQL identifier: lowercase letter/underscore first. */
const SAFE_IDENTIFIER = /^[a-z_][a-z0-9_]{0,62}$/;

class LocalDbError extends Error {
  readonly check: string;
  constructor(check: string, message: string) {
    super(message);
    this.name = "LocalDbError";
    this.check = check;
  }
}

function abort(check: string, message: string): never {
  throw new LocalDbError(check, message);
}

/** Redact any connection string before it can reach stdout/stderr. */
function sanitize(message: string): string {
  return message.replace(/(postgres(?:ql)?:\/\/)\S+/gi, "$1[redacted]");
}

function requireEnvUrl(key: TargetKey): string {
  const value = process.env[key];
  if (value === undefined || value.trim() === "") {
    abort("env", `${key} is required`);
  }
  return value.trim();
}

/**
 * Which half of the split-database contract to provision:
 *   DATABASE_URL      (default) - the development target
 *   TEST_DATABASE_URL           - the disposable test target (CI)
 * Both halves are always validated; only the provisioned target changes.
 */
type TargetKey = "DATABASE_URL" | "TEST_DATABASE_URL";

function targetKeyOf(): TargetKey {
  const arg = process.argv.find((value) => value.startsWith("--database="));
  if (arg === undefined) {
    return "DATABASE_URL";
  }
  const key = arg.slice("--database=".length);
  if (key === "DATABASE_URL" || key === "TEST_DATABASE_URL") {
    return key;
  }
  abort("args", "--database must be DATABASE_URL or TEST_DATABASE_URL");
}

function databaseNameOf(url: string, key: TargetKey): string {
  const name = decodeURIComponent(new URL(url).pathname.replace(/^\//, ""));
  if (!SAFE_IDENTIFIER.test(name)) {
    abort("identifier", `${key} database name must match [a-z_][a-z0-9_]*`);
  }
  return name;
}

function maintenanceUrlOf(url: string): string {
  const parsed = new URL(url);
  parsed.pathname = "/postgres";
  return parsed.toString();
}

async function main(): Promise<void> {
  if (!loadEnvFile(ROOT_ENV_FILE)) {
    abort("env-file", "root .env not found - run: cp .env.example .env");
  }

  // Fail closed before any DDL: local, non-production, and not the test DB.
  assertLocalDevelopmentDatabaseUrl(process.env);
  assertSafeTestDatabaseUrl(process.env);

  const targetKey = targetKeyOf();
  const targetUrl = requireEnvUrl(targetKey);
  const dbName = databaseNameOf(targetUrl, targetKey);

  const admin = postgres(maintenanceUrlOf(targetUrl), {
    max: 1,
    onnotice: () => {},
  });
  let created = false;
  try {
    const rows = await admin.unsafe(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [dbName],
    );
    if (rows.length === 0) {
      // dbName already matched SAFE_IDENTIFIER, so quoting is safe.
      await admin.unsafe(`CREATE DATABASE "${dbName}"`);
      created = true;
    }
  } finally {
    await admin.end();
  }
  console.log(
    `LOCAL DB PASS [database]: ${created ? "created" : "already present"}`,
  );

  const db = postgres(targetUrl, { max: 1, onnotice: () => {} });
  try {
    // Migration 0002 declares application_users.auth_user_id -> auth.users.id,
    // and 0005/0019 reference auth.users too. The identity schema is managed
    // outside this migration set, so it has to exist first.
    await db.unsafe("CREATE SCHEMA IF NOT EXISTS auth;");
    await db.unsafe(
      "CREATE TABLE IF NOT EXISTS auth.users (id uuid PRIMARY KEY DEFAULT gen_random_uuid());",
    );
  } finally {
    await db.end();
  }
  console.log("LOCAL DB PASS [auth-schema]: auth.users ready");

  console.log(`LOCAL DB OK: ${targetKey} ready for migration`);
}

main().catch((error: unknown) => {
  const check =
    error instanceof LocalDbError
      ? error.check
      : error instanceof TestDatabaseGuardError
        ? "local-contract"
        : "internal";
  const detail =
    error instanceof Error ? error.message : "unexpected provisioning error";
  console.error(`LOCAL DB FAIL [${check}]: ${sanitize(detail)}`);
  process.exitCode = 1;
});
