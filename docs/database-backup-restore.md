# Database Backup and Restore — Education Platform

Operations documentation for Release Hardening V1 Phase P4 (plan §26, §48).
Provider-neutral: backup storage location, schedule, and retention are `PLAN INPUT` operator decisions (plan §81 item 4) and are never asserted as configured.

Related runbooks:

- Deployment (migrate-before-rollout ordering): [`deployment.md`](deployment.md)
- Rollback and recovery: [`rollback.md`](rollback.md)
- Authoritative phase contracts: [`../RELEASE-HARDENING-PLAN.md`](../RELEASE-HARDENING-PLAN.md)

## 1. Scope and Safety Rules

- This repository contains **no backup automation and no restore automation**. Nothing here runs against a live/production database (plan §48).

```
BACKUP STORAGE / SCHEDULE / RETENTION PROVIDER: NOT YET FROZEN (PLAN INPUT)
```
- All commands are standard PostgreSQL client tools (`pg_dump`, `pg_restore`, `psql`). The Replit development package is PostgreSQL 16; install client tools matching the explicitly selected target server major before a production operation.
- Data at risk includes learner, school, assessment, attendance, membership, notification, and audit records. Treat backups as a release prerequisite.
- **Never** restore over a live database as a routine operation. Restore drills always target a disposable database (section 3). Replacing a live database is a manual operator decision made under [`rollback.md`](rollback.md).

```
AUTOMATIC PRODUCTION RESTORE:
FORBIDDEN
```

Nothing in this repository, in CI, or in any deployment step may restore a backup onto a production/live database. A production restore is an explicit operator decision, taken under [`rollback.md`](rollback.md) section 5, after a data-loss/corruption analysis. Every other restore in this document targets a **new / disposable / non-production** database.

## 2. Taking a Backup

Custom format (`-Fc`): compressed, selective-restore capable, and the format required by this runbook.

```bash
pg_dump -Fc -f <backup-file>.dump "<postgresql-connection-string>"
```

- The connection string points at the single application database (the one migrations run against). Do not print or commit the connection string.
- **Credential safety:** keep the password out of the command line — supply it through a `~/.pgpass` file or the `PGPASSWORD` environment variable of the operator's session, never inline in the URL, never in shell history, never in a committed script. No backup command in this repository embeds credentials.
- Store `<backup-file>.dump` in operator-controlled storage (object store / offline volume — `PLAN INPUT`).
- Suggested naming: `education-platform-<YYYY-MM-DDTHHMMSSZ>.dump` (UTC).

`PLAN INPUT` — fill in before the first release (record the answers in the release checklist):

| Input | Value |
|---|---|
| Backup storage location | _PLAN INPUT_ |
| Schedule (e.g. daily + pre-deploy) | _PLAN INPUT_ |
| Retention window | _PLAN INPUT_ |
| Who is on call for restore | _PLAN INPUT_ |

```
RETENTION:
OPERATOR / PROVIDER POLICY REQUIRED
```

No retention period, compliance window, or archival policy is defined by this repository — one must be chosen by the operator/provider and recorded above. Do not invent a period here.

Recommended default posture (operator decision, not configuration): take a backup **immediately before every migration run** in addition to the scheduled baseline.

**Backup success verification:** a `pg_dump` exit code of `0` proves the dump was written, **not** that it can be restored. Recoverability is only claimed after the restore drill in section 3–4 succeeds against that backup file. A backup that has never been restored is unverified.

## 3. Restore Drill (disposable database)

Run this drill on a schedule the operator chooses (record the drill date in the release checklist, plan §51) and after any change to the backup procedure.

1. Create a disposable target database:

   ```sql
   CREATE DATABASE education_restore_drill;
   ```

2. Restore the dump into it:

   ```bash
   pg_restore -d education_restore_drill --no-owner <backup-file>.dump
   ```

3. Run the verification sentinels (section 4) against `education_restore_drill`.
4. Drop the disposable database when finished:

   ```sql
   DROP DATABASE education_restore_drill WITH (FORCE);
   ```

The drill succeeds only if every sentinel matches. Record: date, backup file used, sentinel results.

Full verification chain (this is the recoverability evidence the release checklist asks for):

```
backup taken
  → restored into a NEW / disposable / non-production database
  → migration / schema verification (journal count, distinct-hash count, newest-file hash, table count)
  → representative integrity checks (permission sentinels, per-role mapping breakdown)
  → drill recorded (date, file, results)
```

A drill performed against production, or against the live database, does not count — and is forbidden (section 1).

## 4. Post-Restore Verification Sentinels

Run via `psql` (or any client) against the restored database. Expected values must come from the release and backup-point record; the old Release Hardening V1 numeric pins are not current baselines. The current repository source journal contains 47 entries, but that does not prove a restored environment has applied all 47.

| Sentinel | Query | Expected |
|---|---|---|
| Permission count | `SELECT count(*) FROM permissions;` | Match the release baseline recorded with the backup |
| Role-mapping count | `SELECT count(*) FROM role_permissions;` | Match the release baseline recorded with the backup |
| Applied migration journal | `SELECT count(*) FROM drizzle.__drizzle_migrations;` | Match the backup's recorded release inventory |
| Journal distinctness | `SELECT count(DISTINCT hash) FROM drizzle.__drizzle_migrations;` | Match the applied migration count |
| Release migration present | `SELECT count(*) FROM drizzle.__drizzle_migrations WHERE hash = '<recorded release migration hash>';` | `1` for the migration recorded at the backup point |
| Public table count | `SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE';` | Match the release baseline recorded with the backup |
| Per-role mapping breakdown | `SELECT r.key, count(*) FROM role_permissions rp JOIN roles r ON r.id=rp.role_id GROUP BY r.key ORDER BY r.key;` | Match the release baseline recorded with the backup |

Notes on the journal sentinels:

- The table stores **no `tag` column** (`id, hash, created_at` only) — tags exist only in `packages/database/drizzle/meta/_journal.json`. **There is no `SELECT tag ...` query; do not write one.**
- **Never identify "the latest migration" with `ORDER BY id DESC`.** Row order is insertion order, not journal order: in the Release Hardening Phase-4 validation database the newest row (`id = 21`) carries the hash of `0002_sweet_ricochet` with `created_at = 1700000000000`. Verify by hash (as above) or by the runner, not by position.
- Authoritative tag-level verification is hash-based, exactly like the runner: a no-op re-run of `db:migrate` against the restored database must report zero applied and a skipped count equal to the release's applied migration inventory. If it prints a non-zero `applied` count or fails, check the backup's recorded release point before proceeding.

Any mismatch means the restore is incomplete or from the wrong point in time — do not promote it; take a fresh backup and repeat.

After promoting a restored database to service, re-run migrations as a one-off (`db:migrate`, exit code checked — plan §43) in case newer migrations exist, then run the deployment smoke check ([`deployment.md`](deployment.md) section 7).

### Local development restore validation

On 2026-10-30, the local development environment completed a synthetic restore drill using the guarded loopback test database and PostgreSQL 16.9 client tools. The custom-format dump was restored into a newly created disposable database, compared against the source, checked for migration-journal distinctness and RLS catalog state, and then removed along with the temporary dump.

| Sentinel | Result |
|---|---:|
| Applied / distinct migrations | 47 / 47 |
| Public tables | 62 |
| RLS-enabled public tables | 59 |
| Policies | 225 |
| Functions / user triggers | 1 / 2 |
| Restricted-role no-context read from `academic_cohorts` | 0 rows, blocked as expected |

On 2026-10-30, two additional restore runs were completed from one custom-format
dump of the local development database. Each was restored into its own newly
created disposable loopback database. Both matched the source for applied and
distinct migration counts, public tables, RLS-enabled tables, policies,
functions, and user triggers; the restricted-role no-context read returned
zero rows in both restores. Both scratch databases and the temporary dump were
removed after verification.

On 2026-10-31, a further custom-format restore was created from the local
development database into a disposable loopback database. All 62 public table
row counts and the migration, RLS, policy, function, and trigger sentinels
matched the source. `pnpm local:verify` then ran against the restored database
and passed all 42 checks, including API health/readiness, local persona
authentication, authorization, tenant lifecycle/audit, user-directory
restrictions, and realtime tenant isolation. The temporary database and dump
were removed. This validates the current local application against a synthetic
restore, not a production provider backup or real school data.

After the final Phase-12 report/attendance fixes on 2026-10-31, another separate
restored local copy passed all 42 `pnpm local:verify` checks. Its temporary
database and dump were removed after the run.

On 2026-10-31, a separate restored local copy passed two bounded API/report
load rounds at concurrency 5. Each round returned HTTP 200 for all 30 requests;
P95 was 67.0 ms and 60.8 ms, and maximum latency was 81.5 ms and 61.2 ms. The
requests included report reads, search terms containing SQL wildcard/escape
characters, and grade/attendance CSV exports. Missing tenant context returned
the expected HTTP 400. The scratch database and dump were removed after the
test. This small synthetic run is not a production load or capacity claim.

On 2026-11-03, a custom-format restore drill used a fresh isolated local test
database and PostgreSQL 16.9 client tools. All 62 public-table row counts
matched the source; 47 migration entries and hashes were present, including
the recorded hash for migration 0047. The restored catalogs matched at 62
public tables, 59 RLS-enabled tables, 225 policies, 1 public function, and 2
user triggers. System catalog counts were 3 roles, 31 permissions, and 58 role
mappings. The restricted role had no login or elevated attributes, and its
no-context read of `academic_cohorts` returned zero rows. The disposable source
and restore databases and temporary dump were removed after verification.

This confirms a **local synthetic restore only**. It does not configure or prove a production backup, provider retention, point-in-time recovery, or recovery from real school data. Those remain operator/provider decisions.

## 5. What Is Not Covered (PLAN INPUT / out of scope for V1)

- Point-in-time recovery / continuous archiving (requires WAL shipping configuration — operator infrastructure decision).
- Backup of the identity-provider-managed `auth` schema and hosted auth data (owned by that provider).
- Backup of the web artifact (rebuildable from source: `pnpm install --frozen-lockfile && pnpm run build`).
- Encryption-at-rest and key management for backup files (storage-provider concern).
- Automated verification jobs — the drill is a manual operator exercise recorded in the release checklist.
