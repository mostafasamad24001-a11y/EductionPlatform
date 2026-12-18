# Prompt 08 — Migration Failure, Recovery, and Concurrency

All failure fixtures used disposable local databases and a temporary copy of
the current migration runner. The runner code and canonical SQL were copied
unchanged; only temporary journals or test-only SQL were used where stated.
No scenario used the protected database or real academic records.

## Failure and recovery matrix

| Scenario | Actual observation | Database and ledger after failure | Result |
|---|---|---|---|
| Legacy NULL before 0001 | Runner exited 1; SQLSTATE `23502` | Source row remained, `preferred_language` remained nullable, ledger stayed at 1 | Transaction stopped cleanly |
| Invalid preferred language before 0003 | Runner exited 1; SQLSTATE `23514` | Invalid source row remained, new check absent, ledger stayed at 3 | Transaction stopped cleanly |
| Duplicate composite-key pair before 0004 | Runner exited 1; SQLSTATE `23505` | Both source rows remained, new primary key absent, ledger stayed at 4 | Transaction stopped cleanly |
| Test-only SQL failure after a valid DDL/data change | Runner exited 1; SQLSTATE `22012` | Test table and row rolled back; no ledger row; later fixture migration did not run | Atomicity verified for this transaction |
| Ledger insert rejected after migration SQL | Trigger raised SQLSTATE `23514`; first run failed | `assignment_attachments` remained with RLS disabled and zero policies; migration hash absent | SQL and ledger insertion rolled back together |
| Retry after ledger-insert failure | Injected trigger/function removed; unchanged runner retried | RLS enabled, four policies, one migration hash | Retry succeeded |
| Process interrupted during test-only `pg_sleep` migration | Exact child process received SIGTERM and exited 143 | No ledger row or created test table remained after connection close | Retry applied one migration and one row |

The ledger-insertion trigger was verified absent after the retry. No injected
trigger, function, or policy change remains in the retained positive databases.

## Malformed applied-history matrix

| Synthetic history | Actual runner behavior | Final synthetic ledger | Finding |
|---|---|---:|---|
| Prefix 0046 plus one unknown 64-character hash | Exited 0, ignored the unknown hash, applied 0047, and left the unknown row in place | 48 rows, 48 distinct hashes | Unsafe continuation; DB-MIG-003 |
| Prefix 0046 with a duplicate 0046 hash | Exited 0 and applied 0047; duplicates collapse when runner reads hashes into a `Set` | 48 rows, 47 distinct hashes | Duplicate history accepted; DB-MIG-003 |
| Prefix 0046 missing 0042 while 0043–0046 remain | Tried to replay 0042 and failed with SQLSTATE `42P07` because its relation already existed | 45 rows; no 0042 or 0047 row | Stops on SQL error, but lacks a clear non-prefix preflight; DB-MIG-003 |

These are synthetic observations only. They neither identify nor explain the
unknown fingerprint in DB-MIG-002. That affected historical database remains
upgrade-blocked.

## Actual overlapping-runner test

A test-only migration held the canonical runner's session advisory lock while
sleeping. Two independent processes ran at the same time against one isolated
database. PostgreSQL activity showed process one executing the migration with
the lock granted and process two waiting on the same advisory lock. After the
first committed, the second skipped the migration.

- First runner: one migration applied.
- Second runner: zero applied, one skipped.
- Result: one test row and one migration ledger entry.
- Repeat invocation: zero applied and one skipped.

The test bounded the held migration and both processes completed. The canonical
runner has no runner-specific lock-wait deadline; a permanently held lock can
still make a waiting process block without a defined timeout. This operational
hardening remains open for Prompt 09.

## Ambiguous commit limitation

No network partition was induced around `COMMIT`. Source inspection shows that
if the database commits but the client loses the commit response, the current
process may report failure while the database has both migration changes and
the ledger entry. A later invocation reads the ledger and skips that hash.
This is source-level classification, not a runtime test.

## Prompt 09 acceptance tests

1. For DB-MIG-003, a disposable prefix-0046 database containing one unknown
   hash must fail closed before any pending migration SQL. The runner must
   identify the unknown safely and leave the schema and ledger unchanged.
2. A duplicate canonical hash and a non-prefix ledger must each fail during
   preflight with a clear diagnostic, with no schema or ledger changes.
3. Preserve positive known-prefix behavior and test any actual recognized
   alias separately. Do not invent a distinct 0041 historical digest; no
   authentic artifact is currently available.
4. Keep DB-MIG-002 blocked until its original history is proven. Never use the
   synthetic fixtures to change or approve the protected ledger.
5. Decide an operational lock-wait bound and test it without changing the
   approved production connection or touching a shared database.

No Prompt 09 implementation or migration-source modification was started.
