/**
 * Database integration test helper.
 *
 * SAFETY (fail-closed, see src/env/test-database-guard.ts):
 * - TEST_DATABASE_URL is required explicitly; it is NEVER taken from DATABASE_URL.
 * - DB_TEST_CONFIRMATION must equal "development".
 * - TEST_DATABASE_URL must be a different database than DATABASE_URL /
 *   DATABASE_MIGRATION_URL after normalisation (host, port and database name),
 *   and must itself be loopback-local and non-production.
 *
 * Usage:
 *   pnpm db:test     (values resolved from the root .env)
 */
import { config as dotenvConfig } from "dotenv";
import { fileURLToPath } from "node:url";

// Resolved from this module, not from process.cwd(): this helper is imported
// both by `pnpm db:test` (cwd packages/database) and by the API suite
// (cwd apps/api).
dotenvConfig({
  path: fileURLToPath(new URL("../../../.env", import.meta.url)),
});
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../src/schema/index.js";
import { assertSafeTestDatabaseUrl } from "../src/env/test-database-guard.js";

const REQUIRED_CONFIRMATION = "development";

function getTestDatabaseUrl(): string {
  const url = process.env["TEST_DATABASE_URL"];
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL is required for database integration tests. " +
        "This prevents accidental execution against production databases. " +
        "Set TEST_DATABASE_URL to a safe development/test database URL."
    );
  }
  return url;
}

function getTestConfirmation(): string {
  assertSafeTestDatabaseUrl(process.env);
  return REQUIRED_CONFIRMATION;
}

let _client: ReturnType<typeof postgres> | null = null;
let _db: PostgresJsDatabase<typeof schema> | null = null;

/**
 * Get a Drizzle database connection for testing.
 * Creates a new connection on first call, reuses it for subsequent calls.
 */
export function getTestDb(): PostgresJsDatabase<typeof schema> {
  if (!_db) {
    getTestConfirmation();
    const url = getTestDatabaseUrl();
    console.log("database integration environment detected");
    _client = postgres(url);
    _db = drizzle(_client, { schema });
  }
  return _db;
}

/**
 * Close the database connection after tests complete.
 */
export async function closeTestDb(): Promise<void> {
  if (_client) {
    await _client.end();
    _client = null;
    _db = null;
  }
}

/**
 * Generate a random UUID for test isolation.
 */
export function randomUuid(): string {
  return crypto.randomUUID();
}

/**
 * Generate a unique email for test isolation.
 */
export function uniqueEmail(prefix: string = "test"): string {
  return `${prefix}-${randomUuid().slice(0, 8)}@test.example.com`;
}

/**
 * Generate a unique slug for test isolation.
 */
export function uniqueSlug(prefix: string = "test"): string {
  return `${prefix}-${randomUuid().slice(0, 8)}`;
}

/**
 * Drizzle wraps Postgres.js failures in DrizzleQueryError.cause. Database
 * contract tests need to assert the driver SQLSTATE/constraint, not the
 * wrapper's generic "Failed query" message.
 */
export function getPostgresDriverError(error: unknown): unknown {
  const seen = new Set<object>();
  let current = error;

  for (let depth = 0; depth < 8; depth += 1) {
    if (typeof current !== "object" || current === null || seen.has(current)) {
      return error;
    }
    seen.add(current);
    const candidate = current as { code?: unknown; cause?: unknown };
    if (
      typeof candidate.code === "string" &&
      /^[0-9A-Z]{5}$/.test(candidate.code)
    ) {
      return current;
    }
    current = candidate.cause;
  }

  return error;
}

/** Re-throws a wrapped driver error directly so existing rejection matchers inspect SQLSTATE. */
export function withPostgresDriverError<T>(promise: PromiseLike<T>): Promise<T> {
  return Promise.resolve(promise).catch((error: unknown) => {
    throw getPostgresDriverError(error);
  });
}
