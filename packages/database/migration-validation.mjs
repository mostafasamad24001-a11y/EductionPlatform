import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const SHA256_HEX = /^[a-f0-9]{64}$/;
const TAG_PATTERN = /^\d{4}_[a-z0-9]+(?:_[a-z0-9]+)*$/;

const HISTORICAL_TIMESTAMP_EXCEPTIONS = new Map([
  ['0029_kindly_aurora->0030_academic_year_rollover', 'equal'],
  ['0042_support_requests->0043_soft_quicksilver', 'decrease'],
  ['0044_audit_check_phase8->0045_default_year_trigger_repair', 'decrease'],
]);

export class MigrationSafetyError extends Error {
  constructor(category, message) {
    super(message);
    this.name = 'MigrationSafetyError';
    this.category = category;
  }
}

function reject(category, message) {
  throw new MigrationSafetyError(category, message);
}

function sha256Utf8(text) {
  return createHash('sha256').update(text, 'utf8').digest('hex');
}

function validateTimestampOrder(previous, current, maximumTimestamp) {
  if (current.when > maximumTimestamp) return;

  const exceptionKey = `${previous?.tag ?? ''}->${current.tag}`;
  const exception = HISTORICAL_TIMESTAMP_EXCEPTIONS.get(exceptionKey);
  const isExpectedException =
    (exception === 'equal' && current.when === previous.when) ||
    (exception === 'decrease' && current.when < previous.when);

  if (!isExpectedException) {
    reject(
      'MIGRATION_SOURCE_INVALID',
      `Journal timestamp order is unsupported at ${current.tag}.`,
    );
  }
}

/**
 * Load and validate the canonical journal/files before opening a database
 * connection. Migration fingerprints intentionally match the runner contract:
 * SHA-256 of the UTF-8-decoded SQL string, without normalization.
 */
export function loadMigrationSource(drizzleDir, legacyHashes = {}) {
  let journal;
  try {
    journal = JSON.parse(
      readFileSync(resolve(drizzleDir, 'meta', '_journal.json'), 'utf8'),
    );
  } catch {
    reject('MIGRATION_SOURCE_INVALID', 'The canonical migration journal is unreadable.');
  }

  if (
    journal === null ||
    typeof journal !== 'object' ||
    journal.version !== '7' ||
    journal.dialect !== 'postgresql' ||
    !Array.isArray(journal.entries) ||
    journal.entries.length === 0
  ) {
    reject(
      'MIGRATION_SOURCE_INVALID',
      'The canonical migration journal has an unsupported structure.',
    );
  }

  const tags = new Set();
  const migrations = [];
  let maximumTimestamp = -1;
  let previous;

  for (let index = 0; index < journal.entries.length; index += 1) {
    const entry = journal.entries[index];
    if (
      entry === null ||
      typeof entry !== 'object' ||
      !Number.isSafeInteger(entry.idx) ||
      entry.idx !== (index < 34 ? index : index + 1) ||
      entry.version !== '7' ||
      !Number.isSafeInteger(entry.when) ||
      entry.when <= 0 ||
      typeof entry.tag !== 'string' ||
      !TAG_PATTERN.test(entry.tag) ||
      Number(entry.tag.slice(0, 4)) !== entry.idx ||
      typeof entry.breakpoints !== 'boolean'
    ) {
      reject(
        'MIGRATION_SOURCE_INVALID',
        `The canonical journal entry at position ${index} is invalid.`,
      );
    }
    if (tags.has(entry.tag)) {
      reject(
        'MIGRATION_SOURCE_INVALID',
        `The canonical journal repeats migration tag ${entry.tag}.`,
      );
    }
    validateTimestampOrder(previous, entry, maximumTimestamp);
    tags.add(entry.tag);

    const filePath = resolve(drizzleDir, `${entry.tag}.sql`);
    let sqlContent;
    try {
      if (!statSync(filePath).isFile()) {
        reject(
          'MIGRATION_SOURCE_INVALID',
          `The canonical SQL file for ${entry.tag} is not a regular file.`,
        );
      }
      sqlContent = readFileSync(filePath, 'utf8');
    } catch (error) {
      if (error instanceof MigrationSafetyError) throw error;
      reject(
        'MIGRATION_SOURCE_INVALID',
        `The canonical SQL file for ${entry.tag} is missing or unreadable.`,
      );
    }
    if (sqlContent.trim() === '') {
      reject(
        'MIGRATION_SOURCE_INVALID',
        `The canonical SQL file for ${entry.tag} is empty.`,
      );
    }

    migrations.push({
      position: index,
      idx: entry.idx,
      tag: entry.tag,
      when: entry.when,
      sqlContent,
      hash: sha256Utf8(sqlContent),
    });
    maximumTimestamp = Math.max(maximumTimestamp, entry.when);
    previous = entry;
  }

  let sqlEntries;
  try {
    sqlEntries = readdirSync(drizzleDir, { withFileTypes: true }).filter((entry) =>
      entry.name.endsWith('.sql'),
    );
  } catch {
    reject('MIGRATION_SOURCE_INVALID', 'The canonical migration directory is unreadable.');
  }

  const journalFiles = new Set(migrations.map((migration) => `${migration.tag}.sql`));
  for (const file of sqlEntries) {
    if (!file.isFile() || !journalFiles.has(file.name)) {
      reject(
        'MIGRATION_SOURCE_INVALID',
        `The migration directory contains an unjournaled SQL file: ${file.name}.`,
      );
    }
  }
  if (sqlEntries.length !== migrations.length) {
    reject(
      'MIGRATION_SOURCE_INVALID',
      'The migration journal and SQL file inventory do not match.',
    );
  }

  const canonicalOwners = new Map();
  for (const migration of migrations) {
    if (canonicalOwners.has(migration.hash)) {
      reject(
        'MIGRATION_SOURCE_INVALID',
        `Migration SQL fingerprints are duplicated at ${migration.tag}.`,
      );
    }
    canonicalOwners.set(migration.hash, migration.position);
  }

  if (
    legacyHashes === null ||
    typeof legacyHashes !== 'object' ||
    Array.isArray(legacyHashes)
  ) {
    reject('MIGRATION_SOURCE_INVALID', 'The historical hash alias map is invalid.');
  }

  const migrationByTag = new Map(migrations.map((migration) => [migration.tag, migration]));
  const identityByHash = new Map(
    migrations.map((migration) => [migration.hash, migration.position]),
  );
  const aliasOwners = new Map();

  for (const [tag, aliases] of Object.entries(legacyHashes)) {
    const migration = migrationByTag.get(tag);
    if (!migration || !Array.isArray(aliases)) {
      reject(
        'MIGRATION_SOURCE_INVALID',
        `The historical hash aliases are not scoped to a canonical migration: ${tag}.`,
      );
    }

    const seenForTag = new Set();
    for (const alias of aliases) {
      if (typeof alias !== 'string' || !SHA256_HEX.test(alias)) {
        reject(
          'MIGRATION_SOURCE_INVALID',
          `The historical hash alias for ${tag} is malformed.`,
        );
      }
      if (seenForTag.has(alias)) {
        reject(
          'MIGRATION_SOURCE_INVALID',
          `The historical hash alias for ${tag} is duplicated.`,
        );
      }
      seenForTag.add(alias);

      const canonicalOwner = canonicalOwners.get(alias);
      if (canonicalOwner !== undefined && canonicalOwner !== migration.position) {
        reject(
          'MIGRATION_SOURCE_INVALID',
          `The historical hash alias for ${tag} conflicts with another migration.`,
        );
      }
      const existingAliasOwner = aliasOwners.get(alias);
      if (existingAliasOwner !== undefined && existingAliasOwner !== migration.position) {
        reject(
          'MIGRATION_SOURCE_INVALID',
          `A historical hash alias is assigned to multiple migrations.`,
        );
      }

      aliasOwners.set(alias, migration.position);
      // A declared value equal to its current hash is preserved as a no-op
      // compatibility entry; it does not establish a distinct historical hash.
      identityByHash.set(alias, migration.position);
    }
  }

  return {
    journal,
    migrations,
    identityByHash,
    canonicalOwners,
    aliasOwners,
    distinctHistoricalAliasCount: [...aliasOwners.entries()].filter(
      ([hash, owner]) => migrations[owner]?.hash !== hash,
    ).length,
  };
}

/**
 * Validate ledger rows as an ordered, contiguous canonical prefix. IDs may
 * contain gaps, but must be positive and ordered. created_at is checked against
 * the journal metadata for each identity; it is never used to determine order.
 */
export function validateAppliedLedger(migrations, identityByHash, rows) {
  if (!Array.isArray(rows)) {
    reject('UNTRUSTED_LEDGER', 'The migration ledger could not be read safely.');
  }

  let previousId = 0;
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    const id = Number(row?.id);
    if (!Number.isSafeInteger(id) || id <= previousId) {
      reject(
        'UNTRUSTED_LEDGER',
        'The migration ledger contains invalid or unordered record identities.',
      );
    }
    previousId = id;

    if (typeof row.hash !== 'string' || !SHA256_HEX.test(row.hash)) {
      reject(
        'UNTRUSTED_LEDGER',
        'The migration ledger contains a malformed fingerprint.',
      );
    }
    const canonicalIndex = identityByHash.get(row.hash);
    if (canonicalIndex === undefined) {
      reject(
        'UNKNOWN_MIGRATION_HASH',
        `The migration ledger contains an unsupported fingerprint (sha256 ${row.hash.slice(0, 12)}…).`,
      );
    }
    if (canonicalIndex !== index) {
      reject(
        'UNTRUSTED_LEDGER',
        'The migration ledger contains a duplicate, out-of-order, or incomplete history.',
      );
    }

    const expectedTimestamp = String(migrations[canonicalIndex]?.when);
    if (
      !/^-?\d+$/.test(String(row.created_at)) ||
      String(row.created_at) !== expectedTimestamp
    ) {
      reject(
        'UNTRUSTED_LEDGER',
        `The migration ledger metadata does not match ${migrations[canonicalIndex].tag}.`,
      );
    }
  }

  return rows.length;
}
