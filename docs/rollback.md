# Rollback and Recovery — Education Platform

Operations documentation for Release Hardening V1 Phase P4 (plan §27, §49).
Provider-neutral: this runbook describes the decision sequence, not a provider's rollback mechanism (plan §81, §63).

Related runbooks:

- Deployment (what "known-good" means here): [`deployment.md`](deployment.md)
- Backup and restore (data recovery): [`database-backup-restore.md`](database-backup-restore.md)
- Authoritative phase contracts: [`../RELEASE-HARDENING-PLAN.md`](../RELEASE-HARDENING-PLAN.md)

## 1. Principles

1. **App rollback = redeploy the previous known-good artifact.** The artifact version and its environment contract are recorded in the release checklist entry at deploy time (plan §51). The repository itself carries no version tags yet — recording the version is a checklist discipline (plan §62: no build number assigned in V1).
2. **Database rollback = forward-fix only.** The migration set is up-only: the current source journal has 47 entries and no down-migrations. A deployed database may be at an earlier release point. The sole sanctioned schema rollback path is a new fix-forward migration. Never edit, re-order, or delete an applied migration file or its journal entry — that corrupts hash-based idempotency for every environment that already applied it.
3. **Smoke re-gates every rollback.** A rollback is not complete until `scripts/smoke.mjs` exits `0` (plan §50).
4. **Redeploy, never hot-patch.** The previous artifact is rebuilt/redeployed from its recorded commit with the same build inputs (deployment.md §4.0 preflight applies again — including the CI-evidence check: the current tree has `REMOTE CI EVIDENCE: MISSING`). Never edit code, config, or build output directly on the production machine.
5. **Application rollback does not undo schema changes.** §3 reverts the code only; the database stays where the migration left it. Compatibility is decided in §2 branch B.

## 2. Decision Tree

Walk top to bottom; stop at the first branch that applies.

```
Bad release detected
│
├─ A. Deployment never got past the migration step?
│      (db:migrate exited non-zero — deployment.md §4.2)
│      → NO schema change is live except the partial state of the failing
│        migration; NO new API revision was rolled out
│      → §4 Schema forward-fix   (diagnose, fix-forward, re-run)
│        · if the failure left nothing to repair: simply fix the cause and
│          re-deploy; nothing is rolled back because nothing new shipped
│
├─ B. Migration ran (exit 0) but the API never became healthy / new code is bad?
│      → §3 Application rollback — BUT check schema compatibility first:
│         · migration is BACKWARD-COMPATIBLE with the previous artifact
│           (no removed/renamed column, no narrowed type, no dropped table)
│             → §3 Application rollback (schema stays; next release fixes code)
│         · migration is NOT backward-compatible with the previous artifact
│             → §3 alone will break the old app → §4 Schema forward-fix
│               (repair/extend the schema so the previous artifact runs again)
│
├─ C. API healthy but behavior/feature is wrong (no schema involvement)?
│      → §3 Application rollback
│
├─ D. Schema migration is bad or failed mid-run?
│      → §4 Schema forward-fix
│           (runner stops at first failure, exit 1 — later migrations were
│            NOT applied; nothing after the failing tag is guaranteed)
│
├─ E. Writes were accepted after the migration and those writes are bad?
│      → schema itself may be fine — the DATA is the problem
│      → §5 Data recovery ONLY if the bad data cannot be identified and
│        corrected; otherwise correct/annotate the data under §4's discipline
│        (repair statements go in a new migration or an explicit operator
│        script — never by editing applied migrations)
│
└─ F. Data corruption / data loss suspected?
     → §5 Data recovery (restore drill, then re-point)
```

```
IF THE TREE LEADS TO §5 (RESTORE):

  RESTORE = DATA LOSS
  everything written after the most recent verified backup
  is lost — including audit-log rows, which stop at backup time

  → prefer forward-fix (§4) over restore whenever the data can be repaired
  → restore requires an explicit operator decision with a named owner,
    and a recorded data-loss window (§5 step 5)
  → AUTOMATIC PRODUCTION RESTORE: FORBIDDEN
    (database-backup-restore.md section 1)
```

**Pre-migration failure vs post-migration failure (summary):**

| When it failed | Schema state | First move |
|---|---|---|
| Before/while `db:migrate` ran | partial — only up to the failing tag | §4 forward-fix (or re-run if nothing applied) |
| After migrate, before API rollout | new schema live, old artifact still running | decide by backward compatibility (branch B) |
| After rollout | new schema + new artifact live | §3 and/or §4 per branch B/D |
| Anytime, with suspect writes | schema fine, data suspect | branch E, then §5 only if unrecoverable in place |

There is **no down-migration path** (the current source journal has 47 entries and no down files). "Roll back the database" always means either a forward-fix migration (§4) or a restore (§5); identify the deployed release point before acting.

## 3. Application Rollback

1. **Stop the rollout** of the bad artifact (abort the deployment; do not continue scaling it).
2. **Redeploy the previous known-good artifact**: previous `apps/api/dist/` + previous `apps/web/dist/` (or rebuild them from the previously recorded commit with the same build inputs).
3. **Restore that version's environment contract** — keys from [`deployment.md`](deployment.md) section 2 as they were for that version. If the bad release introduced an env-key change, remove/add it accordingly; a startup error naming a key is the expected fail-closed behavior.
4. **Verify**, in order:
   - `GET /api/v1/health` → 200 `{"status":"ok"}`
   - `GET /api/v1/health/ready` → 200 `{"status":"ready"}` (503 means the database path is broken — stop and check `DATABASE_URL`/connectivity)
   - `SMOKE_API_BASE_URL=<api>/api/v1 SMOKE_WEB_URL=<web> node scripts/smoke.mjs` → exit `0`
5. **Record the rollback** (what was deployed back, when, why) in the release checklist entry.

## 4. Schema Forward-Fix (the only schema rollback path)

1. Re-run the failed migration's log output: the runner names the failing tag (`FAIL <tag>: <sanitized error>`) and guarantees **no migration after the failure was applied** (exit-code contract, plan §43; locked by tests in `packages/database/tests/migrate-runner.db.test.ts`).
2. Diagnose the failure against a disposable copy of the database first (restore a backup into a drill database per [`database-backup-restore.md`](database-backup-restore.md) section 3 — never experiment on the live database).
3. Write a **new migration** (next journal index) that repairs the state — e.g. `IF NOT EXISTS` guards, column/table fixes, or data repairs. Generate it with the project's normal schema-generation flow (`pnpm --filter @education-template/database run db:generate` after schema edits) so journal and SQL stay consistent.
4. Deploy the fix as a normal one-off `db:migrate` run with the exit code checked, then re-verify permission and role sentinels against the target release baseline and compare the applied migration journal with that release's manifest before running smoke.

### Dangerous commands — prohibited as rollback steps

- `DROP TABLE` / `DROP SCHEMA` / `DELETE FROM` on application data as a "rollback".
- Editing or deleting files under `packages/database/drizzle/` or rows in `drizzle.__drizzle_migrations`.
- Re-running historical seed CLIs to "undo" changes.
- Restoring a backup **over** the live database outside an explicit data-recovery decision (§5).

## 5. Data Recovery (corruption suspected)

1. Stop writes (scale the API down / take it out of rotation) to prevent further damage.
2. Take a forensic copy of the current database before touching anything (`pg_dump -Fc` — [`database-backup-restore.md`](database-backup-restore.md) section 2).
3. Restore the most recent good backup **into a fresh disposable database** and run the verification sentinels (section 4 of that runbook).
4. Only after sentinels pass, re-point the deployment to the restored database (update `DATABASE_MIGRATION_URL`/`DATABASE_URL`), run `db:migrate` (exit checked), start the API, and re-run smoke (exit `0`).
5. Record what data window was lost (between backup time and corruption detection) — audit logs in the restored copy end at the backup time.

## 6. Verification Checklist (complete every rollback)

- [ ] Previous artifact running; startup errors = none
- [ ] `GET /api/v1/health` → 200 `ok`
- [ ] `GET /api/v1/health/ready` → 200 `ready`
- [ ] `node scripts/smoke.mjs` → exit `0` (all named checks pass)
- [ ] Migration journal state understood against the exact release manifest — row count + distinct-hash count, release migration hash present, and/or a no-op `db:migrate` with zero applied migrations (no `tag` column exists, and `ORDER BY id DESC` does **not** identify the latest migration) — no hand-edits
- [ ] Permission sentinels match the release baseline recorded for the target database
- [ ] Rollback recorded (version, time, reason, data impact if any)
- [ ] Decision-tree branch used recorded (§2 branch A–F)
- [ ] If §5 ran: forensic copy retained + data-loss window recorded (§5 step 5)
- [ ] A new backup taken after the rollback, so the next restore point reflects the rolled-back state
