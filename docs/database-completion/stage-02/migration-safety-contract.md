# Migration Safety Contract

**Scope:** the local canonical migration runner and its verified synthetic
history states. This contract does not approve a production migration or the
affected historical development database.

## Canonical source and ordering

- `packages/database/drizzle/meta/_journal.json` is the canonical executable
  journal. Its array order determines execution order.
- Journal version and dialect must remain Drizzle version `7` and PostgreSQL.
  Entries require unique tags, the expected increasing indices, supported
  metadata, and exactly one regular `.sql` file per tag. Extra or missing SQL
  files fail before the runner opens a database connection.
- The historical `0033` → `0035` gap is preserved. The journal index gap at
  `34` is an established exception; no `0034` migration is inferred or created.
- Existing timestamp anomalies are accepted only at the documented pairs:
  duplicate timestamps for `0029`/`0030`, a decrease at `0042`/`0043`, and a
  decrease at `0044`/`0045`. Other regressions or duplicate timestamps are
  rejected. New entries must advance beyond the prior maximum timestamp.

## Migration identity and aliases

The runner reads each SQL file as UTF-8 text and computes SHA-256 over that
string exactly as read. It does not normalize whitespace, line endings, or
invalid UTF-8 replacement characters. This intentionally matches the historic
runner behavior.

The alias map is scoped by migration tag. Every alias must be a lowercase
64-character SHA-256 value, cannot conflict with another migration identity,
and cannot be assigned to multiple tags. The declared alias for
`0041_notification_retry_scheduling` is identical to that file's current
runner hash. It is retained for compatibility, but does **not** establish a
distinct historical SQL fingerprint. No authentic older SQL artifact is
available to support a different alias.

Do not edit already-applied migration SQL or journal entries. If an actual
historical hash is later established and its schema effects are equivalent,
add only that exact tag/hash mapping with evidence and a regression test. If
the schema meaning differs, use an authorized forward-only corrective
migration.

## Ledger validation and bootstrap

The supported ledger is `drizzle.__drizzle_migrations` with the existing
`id SERIAL PRIMARY KEY`, `hash TEXT NOT NULL`, and `created_at BIGINT NOT NULL`
shape. The runner does not rebuild or replace a malformed ledger.

Before choosing pending SQL, the runner validates all ledger rows:

- Hashes must be well-formed and recognized as a current migration or a
  tag-scoped declared alias.
- Records must describe one ordered, contiguous prefix of the canonical
  journal. Unknown, duplicate, out-of-order, missing-earlier, malformed, or
  metadata-inconsistent rows fail closed.
- `created_at` must match that migration's journal `when`; it is not used to
  infer execution order. Ledger IDs must be positive and increasing but may
  contain gaps.

An absent ledger is initialized only on a clean database with no application
objects. The supported local bootstrap may contain the repository's minimal
`auth.users` identity shim. A pre-existing application schema with no ledger,
an empty ledger, a malformed ledger, or unexplained objects in `drizzle` is
not treated as a fresh install. Rejection does not delete or rewrite history.

The protected historical database with its unresolved fingerprint remains
upgrade-blocked. No fingerprint from that database is added to the alias map.

## Locking, transactions, and failures

The runner validates the checked-in source before connecting. It then reserves
one PostgreSQL backend session and acquires the session-level advisory lock
with bounded polling. The default wait is 30 seconds; the optional
`MIGRATION_LOCK_TIMEOUT_MS` accepts 50–300,000 milliseconds. Timeout happens
before ledger initialization or migration SQL.

The reserved session remains in use for preflight, lock ownership, migration
SQL, ledger insertion, commit, and rollback. Each migration's SQL and its
ledger record are in one transaction. A failed SQL statement or ledger insert
rolls back both. The runner closes the reserved session even when explicit
unlock fails, which releases the session lock.

Diagnostics contain a safe category, migration tag where known, SQLSTATE, and
error type. They do not print SQL, row contents, or connection URLs. If a
`COMMIT` response is ambiguous, the runner stops and requires schema/ledger
reconciliation before retry; it does not automatically replay the migration.
After a confirmed transaction rollback, an operator may correct the cause and
retry. A migration is not assumed to be automatically reversible.

The reserved-session lock requires a direct or session-mode migration
connection. Transaction-mode pooler compatibility has not been established.

## Verified scope and limitations

Fresh installation, four synthetic canonical-prefix upgrades, repeats,
fail-closed malformed-history cases, SQL and ledger rollback, interruption,
retry, and overlapping runner behavior are verified only against disposable
local PostgreSQL. SQL-owned `attendance_alerts` and
`attendance_risk_policies` remain SQL-owned.

Snapshot predecessor references remain incomplete; the custom runner does not
read snapshots. Drizzle schema-generation compatibility is not established.
No production migration history, hosted connection mode, TLS configuration,
privilege model, backup, or recovery capability is verified by this contract.
