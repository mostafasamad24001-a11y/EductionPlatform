/**
 * Fail-closed safety guard for database integration tests.
 *
 * Two independent conditions must hold before any test may open a connection:
 *
 * 1. TEST_DATABASE_URL is present and DB_TEST_CONFIRMATION is exactly
 *    "development" (the historical guard).
 * 2. The test target is actually a *different, local, non-production*
 *    database than the development target (the new guard). Identity is
 *    compared after normalisation so `localhost` vs `127.0.0.1`, an explicit
 *    vs default port, credentials, and URL casing cannot smuggle the
 *    development database in as the test database.
 *
 * Everything here is fail-closed: if a target cannot be parsed or compared,
 * the guard refuses rather than guessing.
 *
 * Error messages name the offending key only - never a value, never a
 * connection string, never a credential.
 */

export interface TestDatabaseEnvironment {
  TEST_DATABASE_URL?: string | undefined;
  DB_TEST_CONFIRMATION?: string | undefined;
  DATABASE_URL?: string | undefined;
  DATABASE_MIGRATION_URL?: string | undefined;
}

export interface DatabaseIdentity {
  /** "loopback" when the host resolves to a local address, otherwise "remote". */
  scope: "loopback" | "remote";
  /** Normalised host: every loopback alias collapses to "localhost". */
  host: string;
  /** Effective TCP port (postgresql default 5432 when the URL omits it). */
  port: number;
  /** Database name, lower-cased for comparison. */
  database: string;
}

export class TestDatabaseGuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TestDatabaseGuardError";
  }
}

const REQUIRED_CONFIRMATION = "development";
const DEFAULT_POSTGRES_PORT = 5432;
const PRODUCTION_DATABASE_NAME =
  /(^|[^a-z0-9])prod(uction)?([^a-z0-9]|$)/i;
/** Databases that must never be used as a dev/test target. */
const RESERVED_DATABASE_NAMES = new Set(["postgres", "template0", "template1"]);

function readPresent(
  env: TestDatabaseEnvironment,
  key: keyof TestDatabaseEnvironment,
): string | undefined {
  const raw = env[key];
  if (raw === undefined) {
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed === "" ? undefined : trimmed;
}

function parsePostgresUrl(key: string, value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new TestDatabaseGuardError(
      `${key} must be a valid PostgreSQL connection URL.`,
    );
  }
  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    throw new TestDatabaseGuardError(
      `${key} must use the postgresql:// scheme.`,
    );
  }
  if (url.hostname === "") {
    throw new TestDatabaseGuardError(`${key} must include a host.`);
  }
  if (url.pathname.replace(/^\//, "") === "") {
    throw new TestDatabaseGuardError(`${key} must include a database name.`);
  }
  return url;
}

function isLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (host === "localhost" || host === "::1" || host === "[::1]") {
    return true;
  }
  return /^127(\.\d{1,3}){3}$/.test(host);
}

/**
 * Canonical identity of a database target: host (loopback aliases collapsed),
 * effective port, and database name. Credentials, query parameters and URL
 * casing are deliberately excluded - they do not make it a different database.
 */
export function normalizeDatabaseIdentity(
  value: string,
  key = "database URL",
): DatabaseIdentity {
  const url = parsePostgresUrl(key, value);
  const rawHost = url.hostname.toLowerCase();
  const loopback = isLoopbackHost(rawHost);
  const portRaw = url.port;
  let port = DEFAULT_POSTGRES_PORT;
  if (portRaw !== "") {
    const parsed = Number.parseInt(portRaw, 10);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
      throw new TestDatabaseGuardError(`${key} must use a valid TCP port.`);
    }
    port = parsed;
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, "")).toLowerCase();
  return {
    scope: loopback ? "loopback" : "remote",
    host: loopback ? "localhost" : rawHost,
    port,
    database,
  };
}

/** Stable comparison key for a normalised identity. */
export function databaseIdentityKey(identity: DatabaseIdentity): string {
  return `${identity.host}:${identity.port}/${identity.database}`;
}

function identityKeyOf(key: string, value: string): string {
  return databaseIdentityKey(normalizeDatabaseIdentity(value, key));
}

function assertLocalNonProduction(
  key: string,
  identity: DatabaseIdentity,
): void {
  if (identity.scope !== "loopback") {
    throw new TestDatabaseGuardError(
      `${key} must point at a local loopback host; remote databases are refused.`,
    );
  }
  if (
    PRODUCTION_DATABASE_NAME.test(identity.database) ||
    RESERVED_DATABASE_NAMES.has(identity.database)
  ) {
    throw new TestDatabaseGuardError(
      `${key} must not name a production or maintenance database.`,
    );
  }
}

/**
 * Development half of the local contract: DATABASE_URL must be present,
 * parseable, loopback-local and not production-named.
 *
 * Used by the local setup scripts; never called by the API server.
 */
export function assertLocalDevelopmentDatabaseUrl(
  env: TestDatabaseEnvironment,
): DatabaseIdentity {
  const value = readPresent(env, "DATABASE_URL");
  if (value === undefined) {
    throw new TestDatabaseGuardError("DATABASE_URL is required.");
  }
  const identity = normalizeDatabaseIdentity(value, "DATABASE_URL");
  assertLocalNonProduction("DATABASE_URL", identity);
  return identity;
}

/**
 * Test half of the local contract. Throws TestDatabaseGuardError when the
 * environment is unsafe to run integration tests against.
 *
 * Returns the normalised identity of the test target so callers can report
 * it without ever handling the connection string.
 */
export function assertSafeTestDatabaseUrl(
  env: TestDatabaseEnvironment,
): DatabaseIdentity {
  const value = readPresent(env, "TEST_DATABASE_URL");
  if (value === undefined) {
    throw new TestDatabaseGuardError(
      "TEST_DATABASE_URL is required to run database integration tests.",
    );
  }

  const confirmation = readPresent(env, "DB_TEST_CONFIRMATION");
  if (confirmation !== REQUIRED_CONFIRMATION) {
    throw new TestDatabaseGuardError(
      "DB_TEST_CONFIRMATION must be set to 'development' to run database integration tests.",
    );
  }

  const identity = normalizeDatabaseIdentity(value, "TEST_DATABASE_URL");
  assertLocalNonProduction("TEST_DATABASE_URL", identity);
  const testKey = databaseIdentityKey(identity);

  for (const key of ["DATABASE_URL", "DATABASE_MIGRATION_URL"] as const) {
    const candidate = readPresent(env, key);
    if (candidate === undefined) {
      continue;
    }
    // Fail closed: an unparseable development target cannot be proven distinct.
    if (identityKeyOf(key, candidate) === testKey) {
      throw new TestDatabaseGuardError(
        `TEST_DATABASE_URL must resolve to a different database than ${key}.`,
      );
    }
  }

  return identity;
}
