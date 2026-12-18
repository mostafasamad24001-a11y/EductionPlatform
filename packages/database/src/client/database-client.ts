import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import type { DatabaseClientConfig } from "./database-client.types.js";
import * as schema from "../schema/index.js";

/**
 * Create a Drizzle database instance.
 *
 * Uses postgres.js as the PostgreSQL driver. The returned object provides:
 * - Drizzle query builder for type-safe SQL
 * - Transaction support via db.transaction()
 * - Schema references for type inference
 *
 * Connection lifecycle:
 * - The postgres.js client manages connection pooling internally.
 * - Call `closeDatabase()` to gracefully shut down connections.
 *
 * Prepared statements:
 * - Enabled by default (better performance for repeated queries).
 * - Must be disabled when using Supavisor transaction-mode pooler.
 * - Controlled by the `prepareStatements` config option.
 */
export function createDatabase(config: DatabaseClientConfig) {
  const client = postgres(config.connectionString, {
    prepare: config.prepareStatements,
    max: config.maxConnections,
    idle_timeout: config.idleTimeoutSeconds,
    connect_timeout: config.connectTimeoutSeconds,
    ...(config.maxLifetimeSeconds === undefined
      ? {}
      : { max_lifetime: config.maxLifetimeSeconds }),
    ...(config.sslMode === undefined ? {} : { ssl: config.sslMode }),
    connection: config.connectionParameters,
  });

  const db = drizzle(client, { schema });

  return { db, client };
}

/**
 * Close the postgres.js client, draining all connections.
 *
 * Required for:
 * - Graceful application shutdown
 * - Test cleanup (prevents Vitest from hanging)
 * - Script termination
 */
export async function closeDatabase(client: postgres.Sql): Promise<void> {
  await client.end();
}
