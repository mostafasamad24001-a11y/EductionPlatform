# Migration Operations Runbook

This runbook applies to explicitly authorized local disposable databases. It
does not authorize the protected historical database, a hosted target, or
production.

## Safe local execution

1. **Name and prove the target.** Use a new disposable database name on the
   verified loopback PostgreSQL service. Set `DATABASE_MIGRATION_URL`
   explicitly; do not rely on a fallback or a shell's implicit `.env` values.
   Keep `DATABASE_URL`, `DATABASE_MIGRATION_URL`, and `TEST_DATABASE_URL`
   distinct when running the test-preparation workflow.
2. **Check provenance and configuration.** Run the repository's local
   environment check with explicit local targets. Never print or paste
   connection URLs. Do not use `education_platform_dev` or a hosted target.
3. **Prepare only a clean disposable database.** For the test target, use
   `pnpm test:prepare`. The preparation command provisions the selected test
   database, creates the documented local `auth.users` shim, runs the canonical
   migration runner, and seeds system rows. It does not seed a demo tenant.
4. **Inspect history before and after.** The runner validates the complete
   journal/files and current ledger before pending migration SQL. On success,
   compare the ordered ledger hashes and journal metadata, then verify the
   expected schema and application health.
5. **Repeat intentionally.** A clean repeat must apply zero migrations and
   skip the full recognized prefix. Record the exact disposable target and
   results in the relevant verification report.

## Failed migration handling

- Stop on any nonzero exit. Do not bypass the journal/ledger preflight.
- Capture only the safe category, tag, SQLSTATE, and sanitized error type.
- For a SQL or ledger-insert failure, verify the failed migration has no ledger
  row and its transactional schema/data effects are absent. Retry only after
  the rollback and target identity are confirmed.
- For a process interruption, inspect the ledger and schema before retry.
- For an ambiguous `COMMIT` response, do **not** assume either success or
  failure. Reconcile the target's ledger and actual schema under the same
  migration identity before any retry. The runner stops rather than replaying.
- A migration that commits is not automatically reversible. Use a separately
  reviewed forward correction when evidence requires one; restore from backup
  only through an authorized recovery procedure.

## Unsupported history

- Do not delete, rewrite, reorder, or replace an unknown ledger record.
- Do not invent a hash alias or create a placeholder for the missing `0034`
  number.
- Do not run pending SQL against an unknown, duplicate, malformed,
  out-of-order, or non-prefix ledger.
- Preserve the original target and record only safe diagnostics. Investigate
  provenance from trusted source artifacts, then verify any proposed
  compatibility mapping on an isolated database.
- The unresolved historical database remains upgrade-blocked until its
  fingerprint is identified and compatibility is independently established.

## Prerequisites for any future production migration

Production execution requires a separately authorized operation and verified:

- Actual production ledger and fingerprint reconciliation.
- PostgreSQL/provider version and migration execution privileges.
- Dedicated migration and runtime role separation.
- Direct/session-mode connection behavior, TLS validation, and session-lock
  compatibility.
- Existing-data preflight and a supported migration path.
- A current backup, recovery plan, and owner-approved recovery objectives.
- A reviewed execution window, explicit approval, and post-migration checks.

No production procedure was executed as part of this local work.
