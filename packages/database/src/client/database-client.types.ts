/**
 * Database client type definitions.
 *
 * The database client uses postgres.js (postgres) as the PostgreSQL driver
 * with Drizzle ORM as the query builder/schema layer.
 *
 * Prepared statements behavior:
 * - postgres.js uses prepared statements by default (prepare: true).
 * - Supabase's Supavisor transaction-mode pooler does NOT support prepared statements.
 * - When connecting via Supavisor transaction-mode (port 6543), set prepare: false.
 * - Session-mode connections (port 5432) and direct connections support prepared statements.
 * - This is controlled via the USE_PREPARED_STATEMENTS environment variable.
 */

export interface DatabaseClientConfig {
  /** Full PostgreSQL connection string. */
  connectionString: string;
  /** Whether to enable prepared statements. Disable for transaction-mode poolers. */
  prepareStatements: boolean;
  /** Maximum open connections in this API process (postgres.js default: 10). */
  maxConnections: number;
  /** Seconds before an idle pooled connection is closed. */
  idleTimeoutSeconds: number;
  /** Seconds allowed for a connection attempt. */
  connectTimeoutSeconds: number;
  /** Optional connection recycling limit, in seconds. */
  maxLifetimeSeconds?: number;
  /** Production requires hostname and certificate verification. */
  sslMode?: "verify-full";
  /** Optional server-side limits. Unset defaults preserve long report queries. */
  connectionParameters: {
    statement_timeout?: number;
    lock_timeout?: number;
    idle_in_transaction_session_timeout?: number;
  };
}

const DEFAULT_POOL_MAX = 10;
const DEFAULT_IDLE_TIMEOUT_SECONDS = 30;
const DEFAULT_CONNECT_TIMEOUT_SECONDS = 10;

function readInteger(
  env: Record<string, string | undefined>,
  key: string,
  defaultValue: number,
  minimum: number,
  maximum: number,
): number {
  const raw = env[key]?.trim();
  if (!raw) return defaultValue;
  if (!/^\d+$/.test(raw)) {
    throw new Error(`${key} must be an integer between ${minimum} and ${maximum}.`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${key} must be an integer between ${minimum} and ${maximum}.`);
  }
  return value;
}

function readOptionalInteger(
  env: Record<string, string | undefined>,
  key: string,
  minimum: number,
  maximum: number,
): number | undefined {
  const raw = env[key]?.trim();
  if (!raw) return undefined;
  if (!/^\d+$/.test(raw)) {
    throw new Error(`${key} must be an integer between ${minimum} and ${maximum}.`);
  }
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new Error(`${key} must be an integer between ${minimum} and ${maximum}.`);
  }
  return value;
}

function validateConnectionUrl(connectionString: string, production: boolean): void {
  let url: URL;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL must be a valid PostgreSQL connection URL.");
  }
  if (
    (url.protocol !== "postgres:" && url.protocol !== "postgresql:") ||
    !url.hostname ||
    !url.pathname.replace(/^\//, "")
  ) {
    throw new Error("DATABASE_URL must include a PostgreSQL scheme, host, and database name.");
  }
  if (!production) return;

  const host = url.hostname.toLowerCase();
  const isLoopback =
    host === "localhost" ||
    host === "::1" ||
    host === "[::1]" ||
    /^127(?:\.\d{1,3}){3}$/.test(host);
  if (isLoopback) {
    throw new Error("DATABASE_URL must point to a remote production database.");
  }
  if (url.searchParams.get("sslmode")?.toLowerCase() === "disable") {
    throw new Error("DATABASE_URL must not disable TLS in production.");
  }
}

/**
 * Parse database configuration from environment variables.
 *
 * This is the application runtime configuration. Runtime always uses
 * DATABASE_URL; migration credentials are deliberately excluded so elevated
 * migration access cannot silently become the request-serving connection.
 *
 * USE_PREPARED_STATEMENTS controls prepared statement behavior:
 * - "true" or unset: prepared statements enabled (default, good for session-mode/direct)
 * - "false": prepared statements disabled (required for Supavisor transaction-mode)
 */
export function parseDatabaseConfig(env: Record<string, string | undefined>): DatabaseClientConfig {
  const connectionString = env["DATABASE_URL"]?.trim();
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is required for the application runtime. " +
        "DATABASE_MIGRATION_URL is migration-only and is never a runtime fallback.",
    );
  }

  const production = env["NODE_ENV"]?.trim() === "production";
  validateConnectionUrl(connectionString, production);

  const prepareValue = env["USE_PREPARED_STATEMENTS"]?.trim().toLowerCase();
  if (prepareValue !== undefined && prepareValue !== "" && prepareValue !== "true" && prepareValue !== "false") {
    throw new Error("USE_PREPARED_STATEMENTS must be true or false.");
  }

  const connectionParameters: DatabaseClientConfig["connectionParameters"] = {};
  const statementTimeout = readOptionalInteger(env, "DATABASE_STATEMENT_TIMEOUT_MS", 1, 3_600_000);
  const lockTimeout = readOptionalInteger(env, "DATABASE_LOCK_TIMEOUT_MS", 1, 300_000);
  const idleTransactionTimeout = readOptionalInteger(
    env,
    "DATABASE_IDLE_IN_TRANSACTION_TIMEOUT_MS",
    1,
    3_600_000,
  );
  if (statementTimeout !== undefined) connectionParameters.statement_timeout = statementTimeout;
  if (lockTimeout !== undefined) connectionParameters.lock_timeout = lockTimeout;
  if (idleTransactionTimeout !== undefined) {
    connectionParameters.idle_in_transaction_session_timeout = idleTransactionTimeout;
  }

  const maxLifetimeSeconds = readOptionalInteger(env, "DATABASE_MAX_LIFETIME_SECONDS", 1, 86_400);
  return {
    connectionString,
    prepareStatements: prepareValue !== "false",
    maxConnections: readInteger(env, "DATABASE_POOL_MAX", DEFAULT_POOL_MAX, 1, 100),
    idleTimeoutSeconds: readInteger(env, "DATABASE_IDLE_TIMEOUT_SECONDS", DEFAULT_IDLE_TIMEOUT_SECONDS, 1, 3_600),
    connectTimeoutSeconds: readInteger(env, "DATABASE_CONNECT_TIMEOUT_SECONDS", DEFAULT_CONNECT_TIMEOUT_SECONDS, 1, 120),
    ...(maxLifetimeSeconds === undefined ? {} : { maxLifetimeSeconds }),
    ...(production ? { sslMode: "verify-full" as const } : {}),
    connectionParameters,
  };
}
