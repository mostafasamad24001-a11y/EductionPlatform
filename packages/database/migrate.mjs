/* eslint-disable no-undef */
/**
 * Hash-validated migration runner for PostgreSQL.
 *
 * One reserved backend session owns the advisory lock, preflight, transactional
 * migration SQL, and matching ledger writes. The endpoint must therefore be
 * direct or session-mode; a transaction-mode pooler is not supported.
 */
import postgres from 'postgres';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as dotenvConfig } from 'dotenv';
import { LEGACY_MIGRATION_HASHES } from './migration-hash-aliases.mjs';
import {
  loadMigrationSource,
  MigrationSafetyError,
  validateAppliedLedger,
} from './migration-validation.mjs';

if (process.env['NODE_ENV'] !== 'production') {
  dotenvConfig({ path: resolve(dirname(fileURLToPath(import.meta.url)), '../../.env') });
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const drizzleDir = resolve(__dirname, 'drizzle');
const MIGRATION_LOCK_KEY = 'education-template:drizzle-migrations';
const DEFAULT_LOCK_TIMEOUT_MS = 30_000;
const MAX_LOCK_TIMEOUT_MS = 300_000;
const MIN_LOCK_TIMEOUT_MS = 50;

function getDatabaseUrl() {
  const production = process.env['NODE_ENV'] === 'production';
  const objectRole = migrationObjectRole();
  if (objectRole && !process.env['DATABASE_MIGRATION_URL']?.trim()) {
    throw new MigrationSafetyError(
      'INVALID_CONFIGURATION',
      'DATABASE_MIGRATION_OBJECT_ROLE requires an explicit DATABASE_MIGRATION_URL.',
    );
  }
  const url = production
    ? process.env['DATABASE_MIGRATION_URL']
    : process.env['DATABASE_MIGRATION_URL'] || process.env['DATABASE_URL'];
  if (!url) {
    throw new Error(
      production
        ? 'DATABASE_MIGRATION_URL is required for production migrations.'
        : 'DATABASE_URL or DATABASE_MIGRATION_URL is required for local migrations.',
    );
  }
  if (production) validateProductionMigrationUrl(url);
  return url;
}

function migrationObjectRole() {
  const raw = process.env['DATABASE_MIGRATION_OBJECT_ROLE'];
  if (raw === undefined || raw.trim() === '') return null;
  const role = raw.trim();
  if (!/^[a-z_][a-z0-9_]{0,62}$/.test(role)) {
    throw new MigrationSafetyError(
      'INVALID_CONFIGURATION',
      'DATABASE_MIGRATION_OBJECT_ROLE must be a lowercase PostgreSQL role identifier.',
    );
  }
  return role;
}

async function setMigrationObjectRole(connection, role) {
  if (!role) return false;
  await connection.unsafe(`SET ROLE "${role}"`);
  const rows = await connection`SELECT current_user AS role_name`;
  if (rows[0]?.role_name !== role) {
    throw new MigrationSafetyError(
      'MIGRATION_ROLE',
      'The configured migration object role was not assumed.',
    );
  }
  return true;
}

function validateProductionMigrationUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('DATABASE_MIGRATION_URL must be a valid PostgreSQL URL.');
  }
  if (
    (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') ||
    !url.hostname ||
    !url.pathname.replace(/^\//, '')
  ) {
    throw new Error('DATABASE_MIGRATION_URL must include a PostgreSQL scheme, host, and database.');
  }
  const host = url.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '::1' ||
    host === '[::1]' ||
    /^127(?:\.\d{1,3}){3}$/.test(host)
  ) {
    throw new Error('DATABASE_MIGRATION_URL must point to a remote production database.');
  }
  if (url.searchParams.get('sslmode')?.toLowerCase() === 'disable') {
    throw new Error('DATABASE_MIGRATION_URL must not disable TLS in production.');
  }
}

function lockTimeoutMs() {
  const raw = process.env['MIGRATION_LOCK_TIMEOUT_MS'];
  if (raw === undefined || raw === '') return DEFAULT_LOCK_TIMEOUT_MS;
  if (!/^\d+$/.test(raw)) {
    throw new MigrationSafetyError(
      'INVALID_CONFIGURATION',
      'MIGRATION_LOCK_TIMEOUT_MS must be an integer from 50 to 300000.',
    );
  }
  const value = Number(raw);
  if (
    !Number.isSafeInteger(value) ||
    value < MIN_LOCK_TIMEOUT_MS ||
    value > MAX_LOCK_TIMEOUT_MS
  ) {
    throw new MigrationSafetyError(
      'INVALID_CONFIGURATION',
      'MIGRATION_LOCK_TIMEOUT_MS must be an integer from 50 to 300000.',
    );
  }
  return value;
}

function safeSqlState(error) {
  const code = error && typeof error === 'object' ? error.code : undefined;
  return typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code) ? code : undefined;
}

function safeErrorType(error) {
  const name = error instanceof Error ? error.name : '';
  return /^[A-Za-z][A-Za-z0-9]*Error$/.test(name) ? name : undefined;
}

function delay(milliseconds) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, milliseconds));
}

async function acquireMigrationLock(connection, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (true) {
    const rows = await connection`
      SELECT pg_try_advisory_lock(hashtextextended(${MIGRATION_LOCK_KEY}, 0)) AS acquired
    `;
    if (rows[0]?.acquired === true) return;
    if (Date.now() >= deadline) {
      throw new MigrationSafetyError(
        'MIGRATION_LOCK_TIMEOUT',
        `The migration lock was not acquired within ${timeoutMs} ms; no migration SQL was executed.`,
      );
    }
    await delay(Math.min(100, Math.max(1, deadline - Date.now())));
  }
}

async function databaseHasApplicationObjects(connection) {
  const [nonSystemSchemas, publicObjects] = await Promise.all([
    connection`
      SELECT nspname
      FROM pg_namespace
      WHERE nspname NOT LIKE 'pg\\_%' ESCAPE '\\'
        AND nspname NOT IN ('information_schema', 'public', 'auth', 'drizzle')
    `,
    connection`
      SELECT
        EXISTS (
          SELECT 1
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
          WHERE n.nspname = 'public'
            AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
        ) AS has_relations,
        EXISTS (
          SELECT 1
          FROM pg_type t
          JOIN pg_namespace n ON n.oid = t.typnamespace
          WHERE n.nspname = 'public'
            AND t.typrelid = 0
            AND t.typtype IN ('d', 'e', 'c', 'r')
        ) AS has_types,
        EXISTS (
          SELECT 1
          FROM pg_proc p
          JOIN pg_namespace n ON n.oid = p.pronamespace
          WHERE n.nspname = 'public'
        ) AS has_routines
    `,
  ]);
  return (
    nonSystemSchemas.length > 0 ||
    publicObjects[0]?.has_relations === true ||
    publicObjects[0]?.has_types === true ||
    publicObjects[0]?.has_routines === true
  );
}

async function assertCleanBootstrapState(connection) {
  if (await databaseHasApplicationObjects(connection)) {
    throw new MigrationSafetyError(
      'UNTRUSTED_LEDGER',
      'Application schema objects exist without a trustworthy migration ledger; no ledger was created.',
    );
  }

  const drizzleObjects = await connection`
    SELECT c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'drizzle'
      AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
  `;
  const drizzleFunctions = await connection`
    SELECT 1
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'drizzle'
    LIMIT 1
  `;
  if (drizzleObjects.length > 0 || drizzleFunctions.length > 0) {
    throw new MigrationSafetyError(
      'UNTRUSTED_LEDGER',
      'The drizzle schema contains objects but no migration ledger table.',
    );
  }

  const authObjects = await connection`
    SELECT c.relname, c.relkind
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'auth'
      AND c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
  `;
  if (
    authObjects.some((object) => object.relname !== 'users' || object.relkind !== 'r') ||
    authObjects.length > 1
  ) {
    throw new MigrationSafetyError(
      'UNTRUSTED_LEDGER',
      'The auth schema is not the supported local identity bootstrap.',
    );
  }
  if (authObjects.length === 1) {
    const [columns, primaryKeys, authFunctions] = await Promise.all([
      connection`
        SELECT column_name, data_type, is_nullable, column_default
        FROM information_schema.columns
        WHERE table_schema = 'auth' AND table_name = 'users'
        ORDER BY ordinal_position
      `,
      connection`
        SELECT count(*)::int AS count
        FROM pg_constraint c
        JOIN pg_class t ON t.oid = c.conrelid
        JOIN pg_namespace n ON n.oid = t.relnamespace
        WHERE n.nspname = 'auth'
          AND t.relname = 'users'
          AND c.contype = 'p'
          AND c.conkey = ARRAY[
            (SELECT a.attnum::smallint
             FROM pg_attribute a
             WHERE a.attrelid = t.oid AND a.attname = 'id' AND NOT a.attisdropped)
          ]::smallint[]
      `,
      connection`
        SELECT 1
        FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'auth'
        LIMIT 1
      `,
    ]);
    const column = columns[0];
    if (
      columns.length !== 1 ||
      column?.column_name !== 'id' ||
      column.data_type !== 'uuid' ||
      column.is_nullable !== 'NO' ||
      !String(column.column_default ?? '').includes('gen_random_uuid()') ||
      Number(primaryKeys[0]?.count) !== 1 ||
      authFunctions.length > 0
    ) {
      throw new MigrationSafetyError(
        'UNTRUSTED_LEDGER',
        'The auth.users object does not match the supported local identity bootstrap.',
      );
    }
  }
}

async function validateLedgerStructure(connection) {
  const columns = await connection`
    SELECT column_name, data_type, is_nullable, column_default, is_identity
    FROM information_schema.columns
    WHERE table_schema = 'drizzle' AND table_name = '__drizzle_migrations'
    ORDER BY ordinal_position
  `;
  const primaryKeys = await connection`
    SELECT c.contype,
           c.conkey = ARRAY[
             (SELECT a.attnum::smallint
              FROM pg_attribute a
              WHERE a.attrelid = c.conrelid
                AND a.attname = 'id'
                AND NOT a.attisdropped)
           ]::smallint[] AS is_id_primary_key
    FROM pg_constraint c
    JOIN pg_class t ON t.oid = c.conrelid
    JOIN pg_namespace n ON n.oid = t.relnamespace
    WHERE n.nspname = 'drizzle' AND t.relname = '__drizzle_migrations'
      AND c.contype = 'p'
  `;

  const expectedColumns =
    columns.length === 3 &&
    columns[0]?.column_name === 'id' &&
    columns[0]?.data_type === 'integer' &&
    columns[0]?.is_nullable === 'NO' &&
    (columns[0]?.is_identity === 'YES' ||
      String(columns[0]?.column_default ?? '').includes('nextval(')) &&
    columns[1]?.column_name === 'hash' &&
    columns[1]?.data_type === 'text' &&
    columns[1]?.is_nullable === 'NO' &&
    columns[2]?.column_name === 'created_at' &&
    columns[2]?.data_type === 'bigint' &&
    columns[2]?.is_nullable === 'NO';
  const expectedPrimaryKey =
    primaryKeys.length === 1 &&
    primaryKeys[0]?.contype === 'p' &&
    primaryKeys[0]?.is_id_primary_key === true;

  if (!expectedColumns || !expectedPrimaryKey) {
    throw new MigrationSafetyError(
      'UNTRUSTED_LEDGER',
      'The existing migration ledger structure is unsupported; it was not modified.',
    );
  }
}

async function prepareAndValidateLedger(
  connection,
  migrations,
  identityByHash,
  markAmbiguousCommit,
) {
  let transactionOpen = false;
  let ambiguousCommit = false;
  try {
    await connection.unsafe('BEGIN');
    transactionOpen = true;

    const schemas = await connection`
      SELECT 1 FROM pg_namespace WHERE nspname = 'drizzle'
    `;
    const ledgerObjects = await connection`
      SELECT c.relkind
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'drizzle' AND c.relname = '__drizzle_migrations'
    `;
    if (
      ledgerObjects.length > 0 &&
      (ledgerObjects.length !== 1 || ledgerObjects[0]?.relkind !== 'r')
    ) {
      throw new MigrationSafetyError(
        'UNTRUSTED_LEDGER',
        'The migration ledger name belongs to an unsupported database object.',
      );
    }

    if (ledgerObjects.length === 0) {
      await assertCleanBootstrapState(connection);
      if (schemas.length === 0) {
        await connection.unsafe('CREATE SCHEMA drizzle');
      }
      await connection.unsafe(`
        CREATE TABLE drizzle.__drizzle_migrations (
          id SERIAL PRIMARY KEY,
          hash TEXT NOT NULL,
          created_at BIGINT NOT NULL
        )
      `);
    } else {
      await validateLedgerStructure(connection);
    }

    const rows = await connection`
      SELECT id, hash, created_at
      FROM drizzle.__drizzle_migrations
      ORDER BY id
    `;
    const prefixLength = validateAppliedLedger(migrations, identityByHash, rows);
    const hasApplicationObjects = await databaseHasApplicationObjects(connection);
    if (prefixLength === 0 && hasApplicationObjects) {
      throw new MigrationSafetyError(
        'UNTRUSTED_LEDGER',
        'Application schema objects exist with an empty migration ledger; no migration was executed.',
      );
    }
    if (prefixLength > 0 && !hasApplicationObjects) {
      throw new MigrationSafetyError(
        'UNTRUSTED_LEDGER',
        'The migration ledger has applied entries but no application schema objects.',
      );
    }

    try {
      await connection.unsafe('COMMIT');
    } catch (error) {
      ambiguousCommit = true;
      markAmbiguousCommit();
      throw error;
    }
    transactionOpen = false;
    return prefixLength;
  } catch (error) {
    if (transactionOpen && !ambiguousCommit) {
      try {
        await connection.unsafe('ROLLBACK');
      } catch {
        // The original preflight error is more useful; closing also rolls back.
      }
    }
    throw error;
  }
}

function reportFailure(error, activeTag, activePhase, ambiguousCommitTag, ambiguousSetupCommit) {
  if (ambiguousCommitTag !== null) {
    console.error(
      `Migration commit outcome is ambiguous for ${ambiguousCommitTag}. Stop and reconcile the schema and ledger before any retry.`,
    );
    return;
  }
  if (ambiguousSetupCommit || error instanceof MigrationSafetyError && error.category === 'AMBIGUOUS_COMMIT') {
    console.error(
      'Migration ledger initialization outcome is ambiguous. Reconcile the schema and ledger before any retry.',
    );
    return;
  }
  if (error instanceof MigrationSafetyError) {
    console.error(`Migration safety check failed [${error.category}]: ${error.message}`);
    return;
  }
  const code = safeSqlState(error);
  const type = safeErrorType(error);
  const label = activeTag ? ` for ${activeTag}` : '';
  const phase = activePhase ? ` during ${activePhase}` : '';
  const diagnostic =
    `migration failed${phase}${code ? ` (SQLSTATE ${code})` : ''}${type ? ` (${type})` : ''}.`;
  if (activeTag) {
    console.error(`FAIL ${activeTag}: ${diagnostic}`);
  } else {
    console.error(`Migration operation failed${label}${phase}${code ? ` (SQLSTATE ${code})` : ''}${type ? ` (${type})` : ''}.`);
  }
}

async function main() {
  // Source validation is deliberately complete before a database connection is
  // opened, so malformed history cannot trigger migration-related writes.
  const source = loadMigrationSource(drizzleDir, LEGACY_MIGRATION_HASHES);
  const objectRole = migrationObjectRole();
  const url = getDatabaseUrl();
  const timeoutMs = lockTimeoutMs();
  const production = process.env['NODE_ENV'] === 'production';
  const sql = postgres(url, {
    max: 1,
    prepare: false,
    connect_timeout: 10,
    ...(production ? { ssl: 'verify-full' } : {}),
  });

  let connection;
  let lockAcquired = false;
  let roleApplied = false;
  let appliedCount = 0;
  let skippedCount = 0;
  let activeTag = null;
  let activePhase = 'connection';
  let ambiguousCommitTag = null;
  let ambiguousSetupCommit = false;
  let failure;
  let cleanupFailed = false;

  try {
    connection = await sql.reserve();
    activePhase = 'migration role selection';
    roleApplied = await setMigrationObjectRole(connection, objectRole);
    activePhase = 'lock acquisition';
    await acquireMigrationLock(connection, timeoutMs);
    lockAcquired = true;

    await connection.unsafe('SET client_min_messages = WARNING');
    activePhase = 'ledger preflight';
    try {
      skippedCount = await prepareAndValidateLedger(
        connection,
        source.migrations,
        source.identityByHash,
        () => {
          ambiguousSetupCommit = true;
        },
      );
    } catch (error) {
      if (ambiguousSetupCommit) {
        throw new MigrationSafetyError(
          'AMBIGUOUS_COMMIT',
          'Migration ledger initialization outcome is ambiguous.',
        );
      }
      throw error;
    }

    for (const migration of source.migrations.slice(skippedCount)) {
      activeTag = migration.tag;
      activePhase = 'transaction start';
      console.log(`APPLY ${migration.tag}...`);
      let transactionOpen = false;
      try {
        await connection.unsafe('BEGIN');
        transactionOpen = true;
        activePhase = 'migration SQL';
        await connection.unsafe(migration.sqlContent);
        activePhase = 'ledger insert';
        await connection`
          INSERT INTO drizzle.__drizzle_migrations (hash, created_at)
          VALUES (${migration.hash}, ${migration.when})
        `;
        activePhase = 'commit';
        await connection.unsafe('COMMIT');
        transactionOpen = false;
        appliedCount += 1;
        console.log(`  OK ${migration.tag}`);
      } catch (error) {
        if (activePhase === 'commit') {
          ambiguousCommitTag = migration.tag;
        } else if (transactionOpen) {
          try {
            await connection.unsafe('ROLLBACK');
            transactionOpen = false;
          } catch {
            // The reserved session is closed in finally, which also rolls back.
          }
        }
        throw error;
      }
    }
  } catch (error) {
    failure = error;
  } finally {
    if (connection && lockAcquired) {
      try {
        const rows = await connection`
          SELECT pg_advisory_unlock(hashtextextended(${MIGRATION_LOCK_KEY}, 0)) AS unlocked
        `;
        if (rows[0]?.unlocked !== true) cleanupFailed = true;
      } catch {
        // Closing the reserved backend session below releases the session lock.
        cleanupFailed = true;
      }
    }
    if (connection && roleApplied) {
      try {
        await connection.unsafe('RESET ROLE');
      } catch {
        cleanupFailed = true;
      }
    }
    if (connection) {
      try {
        connection.release();
      } catch {
        cleanupFailed = true;
      }
    }
    try {
      await sql.end({ timeout: 5 });
    } catch {
      cleanupFailed = true;
    }
  }

  if (failure) {
    reportFailure(
      failure,
      activeTag,
      activePhase,
      ambiguousCommitTag,
      ambiguousSetupCommit,
    );
    if (activeTag) {
      console.error(
        `Migration aborted at ${activeTag}: ${appliedCount} applied, ${skippedCount} skipped before failure`,
      );
    }
    if (cleanupFailed) console.error('Migration connection cleanup was incomplete.');
    process.exitCode = 1;
    return;
  }
  if (cleanupFailed) {
    console.error('Migration completed but connection or advisory-lock cleanup was incomplete.');
    process.exitCode = 1;
    return;
  }

  console.log(
    `\nDone: ${appliedCount} applied, ${skippedCount} skipped (already applied)`,
  );
}

main().catch((error) => {
  const code = safeSqlState(error);
  const type = safeErrorType(error);
  const safeMessage =
    error instanceof Error &&
    /^(DATABASE_URL|DATABASE_MIGRATION_URL) (is required|must )/.test(error.message)
      ? ` ${error.message}`
      : '';
  if (error instanceof MigrationSafetyError) {
    console.error(`Migration safety check failed [${error.category}]: ${error.message}`);
  } else {
    console.error(
      `Migration failed${safeMessage}${code ? ` (SQLSTATE ${code})` : ''}${type ? ` (${type})` : ''}.`,
    );
  }
  process.exitCode = 1;
});
