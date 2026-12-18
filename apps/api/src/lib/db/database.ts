import { createDatabase, closeDatabase, parseDatabaseConfig } from "@education-template/database";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import { currentRequestDatabase } from "./request-db-context.js";

/**
 * Typed database instance.
 * Derived from the database package's createDatabase return type.
 */
type AppDatabase = PostgresJsDatabase<typeof schema>;

/**
 * Database singleton for the API.
 *
 * Created once at startup (lazy), shared across all requests.
 * Uses the existing packages/database infrastructure.
 * Never logs connection strings.
 *
 * Shutdown: call closeDb() during Fastify onClose to drain connections.
 */
let dbInstance: AppDatabase | null = null;
let clientInstance: ReturnType<typeof createDatabase>["client"] | null = null;

/**
 * Environment handed to parseDatabaseConfig for the application pool.
 *
 * Outside the test environment this is the process environment unchanged, so
 * DATABASE_URL (the development/production target) keeps driving the pool.
 *
 * Under Vitest the API under test and the integration fixtures must share one
 * database, and it must be the guarded test target - never the development
 * target. The suite therefore resolves to TEST_DATABASE_URL while
 * DATABASE_URL itself stays on the development target, which is what the
 * fail-closed guard in the API global setup validates.
 */
function databaseEnvironment(): Record<string, string | undefined> {
  const env = process.env as Record<string, string | undefined>;
  const runningUnderTest =
    env["NODE_ENV"] === "test" || env["VITEST"] !== undefined;
  const testTarget = env["TEST_DATABASE_URL"];
  if (!runningUnderTest || !testTarget) {
    return env;
  }
  return { ...env, DATABASE_URL: testTarget };
}

/**
 * Get or create the database instance.
 * Lazy initialization - first call creates the connection pool.
 * Safe to call multiple times - returns the same instance.
 */
export function getDb(): AppDatabase {
  const requestDatabase = currentRequestDatabase<AppDatabase>();
  if (requestDatabase) return requestDatabase;

  if (!dbInstance) {
    const config = parseDatabaseConfig(databaseEnvironment());
    const { db, client } = createDatabase(config);
    dbInstance = db as AppDatabase;
    clientInstance = client;
  }
  return dbInstance;
}

/**
 * Close database connections gracefully.
 * Called during Fastify onClose hook to drain the postgres.js connection pool.
 * Idempotent — safe to call multiple times.
 */
export async function closeDb(): Promise<void> {
  if (clientInstance) {
    const client = clientInstance;
    clientInstance = null;
    dbInstance = null;
    await closeDatabase(client);
  }
}
