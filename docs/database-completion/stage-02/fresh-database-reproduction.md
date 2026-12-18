# Fresh Database Reproduction — Prompt 07/40

This is a secret-free procedure for reproducing the **local disposable** installation. It does not authorize any migration on the protected `education_platform_dev` database, a remote database, production, or Supabase.

## Requirements and safety

- A local loopback PostgreSQL 16 server with the repository's approved isolated-database preparation capability.
- A newly allocated database name, distinct from the protected development database and from every production or hosted target.
- The checked-in local guard and canonical preparation script. Do not create PostgreSQL roles or edit migration files to make the run succeed.
- Use placeholders below only for local disposable targets. Do not print, save, or commit actual connection credentials.
- The preparation role and migration role used in the verified run were the existing local `runner` superuser. No cluster role or membership was created, altered, or dropped. This is not evidence for production role readiness.

## Allocate and bootstrap

Choose a new target name and verify it does not exist before running the existing preparation flow:

```sh
pnpm --filter @education-template/database run local:db:prepare -- --database=TEST_DATABASE_URL
```

Provide the command's expected `TEST_DATABASE_URL` value through the existing local environment flow and set `DB_TEST_CONFIRMATION=development`. Do not let the script fall back to the default `.env` target. The verified invocation created only the named fresh database and the local auth compatibility schema/table: `auth.users`, initially empty. It did not install an extension or create a PostgreSQL role.

For migration execution, explicitly point both application and migration variables at the newly created disposable database:

```sh
DATABASE_URL=<fresh-local-database> \
DATABASE_MIGRATION_URL=<same-fresh-local-database> \
pnpm --filter @education-template/database run db:migrate
```

Do not execute until the actual server, port, database name, role category, clean starting catalog, and distinctness from the protected development database have been verified. The custom runner processes the current journal array in order and computes hashes from the UTF-8-decoded SQL string.

## Verify and seed

1. Query the fresh target's read-only catalogs for schemas, tables, columns, constraints, indexes, functions, triggers, policies, RLS flags, extensions, and ledger hashes.
2. Re-run the exact migration command against the same disposable target. Compare the ledger and schema inventory; the expected result from this verification was `0 applied, 47 skipped`.
3. Run `pnpm --filter @education-template/database run db:check`. Record the three known timestamp warnings instead of changing migration metadata.
4. Run `pnpm --filter @education-template/database run db:seed:system` on the disposable target before the full database integration suite; the suite expects the canonical 3 roles, 31 permissions, and 58 mappings. Optionally run `db:seed:demo` only on the disposable target; it contains synthetic local records, not imported production data.
5. For database integration tests, set `TEST_DATABASE_URL` to an explicitly guarded local disposable target and ensure it differs from `DATABASE_URL` and `DATABASE_MIGRATION_URL`. Set `DB_TEST_CONFIRMATION=development`. Read each test file's setup and cleanup before running it; do not use suites that create/drop cluster roles for this stage.
6. For bounded local app verification, use local authentication, local storage, disabled external email/notification providers, a throwaway local signing value, and ports confirmed unused before binding. Set `DATABASE_URL` to the disposable target. Do not contact hosted services.

The verified migration ledger is recorded in [`fresh-migration-ledger-reconciliation.md`](fresh-migration-ledger-reconciliation.md), and the object counts and column inventory are in [`fresh-database-schema-catalog.md`](fresh-database-schema-catalog.md).

## Cleanup

The original Prompt 07 evidence database `campus_db_fresh_prompt07_20261126` and post-reconciliation database `campus_db_prompt07_reconcile_20261126c` are preserved. The temporary failed-test database created during reconciliation was removed after its disposable identity was verified. If either preserved evidence target is later cleaned up, first confirm the exact name and that it is not in use. Never drop a pre-existing database, alter shared roles, or remove the historical unknown ledger row.
