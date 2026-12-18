# Future Migration Authoring Guide

This guide is for later authorized stages. It does not authorize a new
migration by itself.

## Source ownership and forward-only changes

- Keep `packages/database/drizzle/meta/_journal.json` and the SQL files as the
  canonical executable chain. Add a new journal entry and one correspondingly
  named SQL file; do not edit or renumber applied history.
- Preserve SQL ownership for `attendance_alerts` and
  `attendance_risk_policies`. Do not create duplicate Drizzle table DDL for
  those objects.
- Do not fill the existing `0034` numbering gap. New work appends after the
  current final migration and uses the next supported index/tag.
- Use a forward-only corrective migration when a deployed schema needs repair.
  Add a hash alias only for a proven, tag-specific historical SQL fingerprint
  whose effects are equivalent to the canonical migration.

## Journal and fingerprint requirements

- Keep the supported Drizzle version and PostgreSQL dialect.
- Use a unique increasing journal index and tag, a strictly increasing
  timestamp above the existing maximum, and the expected breakpoint metadata.
- Add one non-empty regular `.sql` file for each journal tag and no unjournaled
  SQL file.
- The runner identity is SHA-256 of the UTF-8-decoded SQL string. Do not
  normalize text to obtain a desired hash.
- Keep alias values lowercase 64-character hashes scoped to one tag. Do not
  alias a fingerprint based only on a matching row count or timestamp.
- Keep snapshot files consistent with the established Drizzle process. The
  missing historical predecessor references are unresolved; do not fabricate
  replacement snapshots. Verify schema generation in its authorized scope.

## Existing data and constraint changes

- Profile representative existing rows before adding `NOT NULL`, `CHECK`,
  unique, foreign-key, or enum constraints. Define the expected behavior for
  incompatible legacy values before writing the migration.
- Preserve tenant ownership and use institution-scoped relationships where
  required. Do not infer that a constraint is safe from a fresh database alone.
- Test updates and conversions with source-row manifests. Explicitly document
  intended transformations, newly created rows, and rows that must remain
  unchanged.
- Prefer staged constraint introduction when old data needs remediation:
  add/repair with explicit bounds, validate existing data, then enforce the
  constraint. Avoid silent data deletion or inferred defaults.

## Security, indexes, and transaction compatibility

- Role, grant, ownership, RLS, privileged-function, and trusted-context work
  belongs to its authorized security stage. Do not add broad `FORCE RLS` or
  cluster-wide role mutations as incidental migration cleanup.
- Review index size and locking consequences against representative queries.
  Use `CREATE INDEX CONCURRENTLY` only with an explicitly supported,
  non-transactional execution design; the current runner wraps each migration
  in a transaction.
- Keep migrations compatible with the runner's single reserved session and
  transaction boundaries. Do not add transaction-control statements or
  non-transactional DDL without a separate runner design and failure test.

## Required verification for a new migration

Before declaring a migration complete:

1. Validate the journal and exact file-to-journal mapping.
2. Apply the full chain to a new clean disposable database.
3. Rebuild representative supported prefixes from source fixtures and upgrade
   them through the current runner.
4. Compare the final schema against the fresh-install schema.
5. Verify original rows/columns with data manifests, plus expected
   transformations and constraints.
6. Repeat the runner and verify it applies nothing twice.
7. Exercise SQL failure, ledger-write failure, retry, and concurrency when the
   migration changes transactional behavior or shared schema.
8. Run the complete relevant repository quality gates and update the
   compatibility, findings, and operational records.

Never treat local verification as production approval.
