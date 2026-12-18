# RELEASE HARDENING V1 — PHASE 4 CLOSURE REPORT (DEPLOYMENT + DATABASE OPERATIONS)

**Authority:** `RELEASE-HARDENING-PLAN.md` (§25, §26–§30, §43, §44, §46–§51, §64-P4, §67, §68, §71–§76, §80, §81, §83, §84)
**Phase:** Release Hardening V1 — Phase 4 of 6 (P1 config · P2 runtime · P3 CI · **P4 operations** · P5 documentation · P6 reconciliation)
**Executed:** 2026-09-29 — full local verification session on Windows, Node v24.16.0, pnpm 9.15.4
**Scope boundary:** P4 = deployment + database-operations layer ONLY (migration-runner exit-code defect, three ops runbooks, read-only smoke script, focused process tests). P3 remote-CI evidence and P5 documentation remain open and are NOT touched.
**No production activity of any kind was performed:** no deployment, no production migration, no production backup/restore, no production smoke, no real CI run.

---

## 1. Verdict Block

**RELEASE HARDENING V1 PHASE 4: CLOSED — OPERATIONS LAYER IN PLACE (runner fix + three runbooks + read-only smoke + 7 process tests), ALL LOCAL GATES GREEN.**

```
PHASE 3 — CI / REPRODUCIBILITY: NOT CLOSED — REMOTE CI EVIDENCE PENDING (PLAN §67)
PHASE 5 — DOCUMENTATION / RELEASE PROCESS: NOT IMPLEMENTED (P5 GAP REMAINS)

MIGRATION ENTRIES 21 · LATEST 0020_neat_agent_brand · 0021 ABSENT
PERMISSIONS 29 · ROLE MAPPINGS 55 (student 11 / teacher 18 / admin 26) · PUBLIC TABLES 45
FINAL TOTAL 3337/3337 PASS (247 FILES) · API 1598 (116) · DB 321 (25) · WEB 1418 (106)

PRODUCTION DEPLOYMENT: NO
PRODUCTION MIGRATION / BACKUP / RESTORE / SMOKE: NO
OFFICIAL BUILD NUMBER: NOT ASSIGNED
PRODUCTION READINESS CLAIM: NONE — "hardening gates and operations documentation in place" (plan §63)

BLOCKERS AFTER P4: 1 REMOTE CI EVIDENCE (P3) · 1 P5 DOCUMENTATION — P4 BLOCKER RESOLVED
```

## 2. Authority and Predecessor Records Read

Read directly (not paraphrased from memory) this session:

| Record | Use |
|---|---|
| `RELEASE-HARDENING-PLAN.md` §25, §26–§30 | runner defect scope, doc contracts, smoke contract, TEST GATEs |
| plan §43, §44 | migrate.mjs runner contract and CI ephemeral-DB contract |
| plan §46–§51 | P4 deliverable inventory and per-artifact TEST GATEs |
| plan §64 (P4 hard stops), §67, §68, §71–§76, §80, §81, §83, §84 | stops, entry gate, acceptance gate, regression strategy, security constraints, PLAN INPUT slots, baselines |
| `RELEASE_HARDENING_V1_IMPLEMENTATION_CLOSURE_REPORT.md` (Phase 6) | authoritative baseline 3330/245, defects D1–D3, blockers R1–R11 |
| `RELEASE_HARDENING_V1_PHASE1_CONFIG_CLOSURE_REPORT.md` / `_PHASE2_...` / `_PHASE3_...` | report structure, P1/P2 evidence, P3 NOT CLOSED |
| `BUILD_3.0A_CLOSURE_REPORT.md`, `AUDIT_LOG_V1_PHASE1_DATABASE_CLOSURE_REPORT.md` | historical journal hash-bookkeeping anomalies (context for §66) |
| `apps/api/src/config/env.ts`, `.env.example`, `apps/api/src/identity/require-supabase-identity.ts`, `.nvmrc`, root `package.json` | docs' claims checked against source |

## 3. Entry Gate and Sequencing (deviation disclosure)

Plan §71: *P4 begins after P3 green.* Plan §67 requires remote CI evidence before P3 closes, and **P3 is explicitly NOT CLOSED** (remote evidence pending — untouched by this phase).

**Disclosure:** P4 was executed under an explicit instruction to resolve only the P4 blocker (Blocker 2). Its entry gate was therefore not literally satisfied. Rationale: P4's outputs are local documentation, a CLI exit-code fix, and DB-level tests; none depends on or substitutes for remote CI. The local gates that *can* run (§76 regression set) were run in full. Remote CI remains a hard prerequisite before any real deployment — now stated as row 1 of the deployment preflight table. P5 was NOT started (hard stop §64-P5).

## 4. Starting Baseline Found (state at P4 start)

From the Phase-6 record and this session's pre-work snapshot `C:\Users\Lenovo\AppData\Local\Temp\opencode\p4_status_before.txt`:

- Tests: **3330/3330 passing, 245 files** (API 1598/116 · DB 314/23 · WEB 1418/106).
- Three ops documents: **absent** (P6 §9 recorded "ops docs missing" — a now-stale finding, see §65).
- `scripts/smoke.mjs`: **absent** (P6: "no scripts/smoke*").
- `packages/database/migrate.mjs`: **defective** (D2): honors `DATABASE_URL` over `DATABASE_MIGRATION_URL`, logs migration failures and continues, exits 0 after failures.
- Worktree already dirty from prior feature/hardening phases: **343 entries = 140 M / 1 D / 202 ??** (this includes an interrupted P4 attempt's `M migrate.mjs`, `?? scripts/`, `?? packages/database/tests/migrate-runner.db.test.ts`, `?? smoke.db.test.ts`, `?? docs/`).
- Migration state: 21 entries, latest `0020_neat_agent_brand`, `0021` ABSENT; 45 tables / 29 permissions / 55 role mappings.

## 5. What P4 Implemented

1. **Fixed** `packages/database/migrate.mjs` to the plan §43 contract (env precedence + fail-fast exit codes).
2. **Created** `docs/deployment.md`, `docs/database-backup-restore.md`, `docs/rollback.md` (plan §46 — three files, no more).
3. **Created** `scripts/smoke.mjs` (plan §29/§50 — read-only, Node built-ins only, exit 0/1).
4. **Created** `packages/database/tests/migrate-runner.db.test.ts` (4 cases) and `packages/database/tests/smoke.db.test.ts` (3 cases) = the 7 process-level cases required by plan §68/§75.
5. **Verified** every P4 gate locally and recorded this report.

## 6. Plan §68 Scope Reconciliation

| Plan §68 item | State | Where |
|---|---|---|
| migrate.mjs exit-code fix | done | §7, §73, §75 |
| `docs/deployment.md` | done (268 lines) | §9 |
| `docs/database-backup-restore.md` | done (130 lines) | §10 |
| `docs/rollback.md` | done (132 lines) | §11 |
| `scripts/smoke.mjs` | done (155 lines) | §12 |
| 7 process-level test cases | done (7/7) | §77 |
| full three suites + `db:check`/`db:generate` clean | done, all exit 0 | §25–§30 |
| smoke demonstration recorded | done (live + 4 failure demos + API-only) | §31 |
| NOT: migration/journal edits, `0021`, provider config, P5, P6 | none done | §56–§62 |

## 7. Migration Runner Fix (plan §25 defect + §43 contract)

Diff vs HEAD: **1 file, +27 / −7** (`git diff -- packages/database/migrate.mjs`).

| §43 contract clause | Before (HEAD) | After (working tree) |
|---|---|---|
| connection URL precedence | `process.env.DATABASE_URL \|\| process.env.DATABASE_MIGRATION_URL` (wrong — shared `DATABASE_URL` wins) | `process.env.DATABASE_MIGRATION_URL \|\| process.env.DATABASE_URL` (migration URL wins; realizes plan §43's `DATABASE_MIGRATION_URL ?? DATABASE_URL` notation for env strings, with empty-string fallback) |
| any failure → stop immediately → exit 1 | logged `FAIL …` and **continued** to next file | logs `FAIL <tag>: <msg>` then `Migration aborted at <tag>: N applied, M skipped before failure` and **exits 1** |
| missing/broken SQL file | logged and skipped, exit 0 | treated as failure, exit 1 |
| error text safety | raw message | `sanitizeErrorMessage()` — no connection-string/credential leakage |
| success | exit 0 | exit 0 (unchanged) |
| idempotent re-run | n/a | `Done: 0 applied, 21 skipped (already applied)`, exit 0 |

Out of scope by plan §25 and respected: no `.sql` file edits, no `_journal.json` edits, no down-migrations, no per-migration transaction wrapping.

## 8. Migration Runner Test Gate (plan §25 TEST GATE)

Plan §25 demanded: fresh apply green + idempotent re-run green + forced-failure run exits non-zero + DB suite unchanged + journal still 21 afterward.

| Sub-requirement | Evidence | Result |
|---|---|---|
| fresh apply green | `migrate-runner.db.test.ts` case 1: disposable DB, 21 applied, exit 0 | PASS |
| idempotent re-run green | same file case 2, **plus** live re-run against validation DB → `Done: 0 applied, 21 skipped (already applied)`, exit 0 | PASS |
| forced failure exits non-zero | same file case 3: injected failing migration → exit 1, failing tag named, **zero files applied after it** | PASS |
| DB suite unchanged | all pre-existing DB cases present and green; total 314 → **321** (+7 per §75; counts may rise, never fall — §76) | PASS |
| journal still 21 | same file case 4 asserts 21 entries / latest `0020` / no `0021` after runs | PASS |

## 9. Deployment Document (plan §28 / §46 / §47) — `docs/deployment.md` (268 lines)

Delivered sections: §1 Topology (explicit `DEPLOYMENT PROVIDER: NOT YET FROZEN` block, no Dockerfile/compose/IaC, separate static host for web, no provider named or recommended) · §2 Environment Contract (verified against `apps/api/src/config/env.ts` + `.env.example`) · §3 Target-DB prerequisites · §4 Deployment workflow with §4.0 preflight table (11 rows incl. **REMOTE CI EVIDENCE: MISSING → tree not deployment-authorized**, Node 24.16.0 / pnpm 9.15.4 pins, frozen-lockfile state, `db:check`/`db:generate` green, journal 21 / `0021` ABSENT, backup prerequisite, never print `DATABASE_URL`) · §4.1 migration ownership + `SINGLE MIGRATION EXECUTOR` (no distributed lock exists) · §4.2 migration failure contract (exit ≠ 0 → stop, no blind continuation, no retry loops, forward-fix only) · §4.3 post-migration verification (hash-based sentinels, `no tag column` warning, pin-drift note) · §4.4 fail-closed startup, exact-origin CORS (`*` rejected in every mode), graceful shutdown (SIGINT/SIGTERM → log → `app.close()` → exit 0, 10 s force timer) · §5 health/logging/observability · §6 edge/TLS/CSP responsibilities · §7 smoke contract (prohibition list, mandatory failures, `SUPABASE_URL` prerequisite for the 401 check) · §8 pointer to backup/rollback docs · §9 Seeds, Bootstrap and Dangerous Commands (4-row seed/fixture table, `AUTOMATIC Platform Admin seed during every deploy: NO`, no `db:reset`/`db:drop`/`db:push`/`truncate` scripts exist, `NEVER USE IN PRODUCTION` block).

TEST GATE §47: documented only, no new commands — satisfied (see §63 accuracy audit).

## 10. Backup and Restore Document (plan §26 / §48) — `docs/database-backup-restore.md` (130 lines)

- `AUTOMATIC PRODUCTION RESTORE: FORBIDDEN` block in §1; `BACKUP STORAGE / SCHEDULE / RETENTION PROVIDER: NOT YET FROZEN (PLAN INPUT)` declaration.
- `pg_dump`/`pg_restore` credential safety: `~/.pgpass` or `PGPASSWORD` env var; **never** a connection string inline in a command, shell history, CI log, or ticket.
- `RETENTION: OPERATOR / PROVIDER POLICY REQUIRED` block (plan deliberately leaves retention unset — §48).
- "Backup success ≠ recoverability"; every backup is followed by a restore drill into an isolated database.
- §4 full verification chain with corrected journal sentinels (count / distinct hash / `0020` hash present / 45 tables / 29 / 55) plus explicit **never `ORDER BY id DESC`** warnings.
- Repository contains **no backup automation and no restore automation** — stated in the doc (verified: no such scripts exist).

TEST GATE §48: no production or development backup/restore executed — satisfied by design (documented-only artifact).

## 11. Rollback Document (plan §27 / §49) — `docs/rollback.md` (132 lines)

- Principles: redeploys, never hot-patch (4); **app rollback does not undo schema** (5); down-migrations do not exist.
- Decision tree branches A–F: pre-migration failure · post-migration but backward-compatible · bad behavior needing code rollback · failed migration (partial apply) · bad writes (restore path) · data corruption.
- `RESTORE = DATA LOSS` warning block with mandatory data-loss-window documentation + post-restore backup.
- Pre/post-migration summary table (know exactly where the boundary is before acting).
- §6 checklist: branch A–F selection, data-loss window, post-rollback backup, hash-based journal verification, final smoke.

TEST GATE §49: no rollback executed — satisfied (documented-only artifact).

## 12. Smoke Script (plan §29 / §50) — `scripts/smoke.mjs` (155 lines)

- `SMOKE_API_BASE_URL` required (config check fails exit 1 naming it), `SMOKE_WEB_URL` optional (check prints `SKIP` and is excluded from failure).
- Checks: `[config]` URL validity → `[api-liveness]` `GET /health` = 200 + JSON `status:"ok"` + version string → `[api-readiness]` `GET /health/ready` = 200 + `status:"ready"` → `[api-auth-guard]` guarded admin route = **401** → `[web-root]` 200 with `id="root"` (optional).
- Node built-ins only (zero dependencies, no install risk); only `GET` requests; no credentials, no secret printed, no database access.
- Exit contract: `0` all pass · `1` with the failed check name on stderr.

TEST GATE §29 (live local deployment, exit 0; malformed base exits 1 with a named failure): **demonstrated — §31.**

## 13. Policy Notes Delivered (plan §17 / §22 / §34)

- §17 edge/CSP: responsibilities split edge ↔ app; no edge provider asserted (provider-neutral preserved).
- §22 observability: health/readiness/logging/audit expectations recorded as decisions, not as a monitoring product claim.
- §34 source maps: policy recorded in `deployment.md` §6 — `tsconfig.base.json` sets `sourceMap: true` + `declarationMap: true` so API `dist/` **does** emit `.js.map` files, but the API serves no static files (no static plugin) and any file-serving proxy in front of `dist/` must exclude `*.map`; verified this session that the production web build emits **0** `.map` files (Vite default off).

## 14. Preflight Subcontract — `deployment.md` §4.0

11-row table: remote CI evidence missing (fail-closed), node/pnpm pins, frozen lockfile, `db:check` + `db:generate` clean, journal 21 / `0021` ABSENT, backup exists before schema change, `DATABASE_URL` never printed, `0021` must not appear, permission/mapping sentinels, smoke script present, rollback doc read. Row 1 makes the doc self-gating: **the tree is not deployment-authorized until P3 remote evidence exists.**

## 15. Migration Ownership — `deployment.md` §4.1

Exactly one migration executor (documented procedure + CI job owns it); no advisory lock exists in the runner (scope-boundary truth, plan §25); parallel deploy of API replicas must be prevented by the deployment tool, not by the runner.

## 16. Migration Failure Contract — `deployment.md` §4.2

Exit ≠ 0 → stop the pipeline immediately → inspect `FAIL <tag>` → fix forward with a new migration → never edit an applied file → never retry-loop → never continue to API rollout. Mirrors §7's code behavior exactly (doc ↔ code consistency checked in §63).

## 17. Post-Migration Verification — `deployment.md` §4.3

Hash-based sentinels only: journal count 21, distinct hashes 21, `c678dcb4…827aee1d2` (SHA-256 of `0020_neat_agent_brand.sql`) present exactly once, no-op re-run prints `Done: 0 applied, 21 skipped`, tables 45 / permissions 29 / role mappings 55, plus health + readiness 200 after rollout. Includes the **no `tag` column / never `ORDER BY id DESC`** warning (see §66) and the pin-drift note (re-derive after any future migration).

## 18. Startup, Origin Agreement, Shutdown — `deployment.md` §4.4

Fail-closed config validation in production (names the key, never the value) · exact `API_CORS_ORIGIN` origin match, `*` rejected in every mode, "never fix CORS with a wildcard" · graceful shutdown on SIGINT/SIGTERM → log → `app.close()` → exit 0 with a 10 s force-exit timer.

## 19. Seeds, Bootstrap and Dangerous Commands — `deployment.md` §9

| Operation | Vehicle | Automated during deploy? |
|---|---|---|
| migrations + RBAC | `db:migrate` (migration-embedded) | yes, controlled |
| system roles/permissions seed | `db:seed:system` (idempotent) | optional, deliberate |
| platform admin bootstrap | `db:seed:platform-admin` (explicit CLI, operator-driven) | **NO** |
| dev/test fixtures | `db:seed:*` fixtures / DB tests | never in prod |

`AUTOMATIC Platform Admin seed during every deploy: NO` · audit of `package.json` scripts confirms no `db:reset`/`db:drop`/`db:push`/`truncate` script exists · `NEVER USE IN PRODUCTION` block lists destructive psql patterns to refuse.

## 20. Provider PLAN INPUT Slots — plan §81 inventory found in docs

All eight §81 slots are called out as `PLAN INPUT` (hosting, process manager, static host, TLS/edge, custom domain/DNS, backup tool + storage + schedule + retention, monitoring/alerting, secret manager) — in `deployment.md` §1/§2/§6 and `database-backup-restore.md` §1/§5. Provider-name scan across all three P4 docs: **0 matches** (vercel/netlify/render/fly/railway/aws/azure/gcp/kubernetes) — asserted as absent in §58.

## 21. Environment Contract Sync

`deployment.md` §2 enumerates 15 keys, each traced to a real consumer this session: the 8 read by `apps/api/src/config/env.ts` (`NODE_ENV`, `API_CORS_ORIGIN`, `API_PORT`, `API_HOST`, `LOG_LEVEL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` — every env.ts key present in §2), the 10 documented in `.env.example` (incl. the four `VITE_*` web keys), `DATABASE_MIGRATION_URL` (read by `migrate.mjs`), and `TEST_DATABASE_URL` / `DB_TEST_CONFIRMATION` (DB test guards). Root `.env` (git-ignored) keys: `DATABASE_URL`, `TEST_DATABASE_URL`, `DB_TEST_CONFIRMATION` — all point at `education_grades_validation` (local development only; never modified by this phase — §54).

## 22. Backup Safety Blocks — `database-backup-restore.md` §1–§2

`FORBIDDEN` automatic-restore block · credential rules (`~/.pgpass`/`PGPASSWORD`, never inline) · retention block · no credential or connection string appears anywhere in the three docs (scan for `postgres://`/`postgresql://`: **0 matches**; only the `<postgresql-connection-string>` placeholder form is used).

## 23. Restore Verification Chain — `database-backup-restore.md` §3–§4

Restore into an isolated DB → verify table count + journal sentinels + permission/mapping sentinels + spot-check critical rows → only then point an environment at it. "Backup success ≠ recoverability" — drill mandatory.

## 24. Rollback Decision Tree and Data-Loss Policy — `rollback.md` §2–§4

Branches A–F with entry conditions and actions (see §11) · `RESTORE = DATA LOSS` block · data-loss window must be written down before restore · post-restore backup required · app rollback ≠ schema rollback stated twice (principle 5 and §4).

## 25. Command Matrix (every gate executed this session — exit codes)

| # | Command | Exit |
|---|---|---|
| 1 | `pnpm --filter @education-template/shared run typecheck` | 0 |
| 2 | `pnpm --filter @education-template/shared run build` | 0 |
| 3 | `pnpm --filter @education-template/api run typecheck` | 0 |
| 4 | `pnpm --filter @education-template/api run lint` | 0 |
| 5 | `pnpm --filter @education-template/api run test` → 1598/1598, 116 files | 0 |
| 6 | `pnpm --filter @education-template/web run typecheck` | 0 |
| 7 | `pnpm --filter @education-template/web run lint` | 0 |
| 8 | `pnpm --filter @education-template/web run build` (chunk-size warning only) | 0 |
| 9 | `pnpm --filter @education-template/web run test` → 1418/1418, 106 files | 0 |
| 10 | `pnpm --filter @education-template/database run typecheck` | 0 |
| 11 | `pnpm --filter @education-template/database run db:check` → `Everything's fine` | 0 |
| 12 | `pnpm --filter @education-template/database run db:generate` → 45 tables, `No schema changes, nothing to migrate` | 0 |
| 13 | `pnpm --filter @education-template/database run db:test` → 321/321, 25 files | 0 |
| 14 | `pnpm run typecheck` (root) | 0 |
| 15 | `pnpm run lint` (root) | 0 |
| 16 | `pnpm run build` (root) | 0 |
| 17 | `pnpm --filter @education-template/database run db:migrate` (idempotent re-run) → `Done: 0 applied, 21 skipped (already applied)` | 0 |
| 18 | `node scripts/smoke.mjs` — 6 demonstrations (§31) → 0, 1, 1, 1, 1, 0 | as stated |
| 19 | defect probe (HEAD vs fixed runner, disposable DBs, §73) | 0 / 1 as stated |
| 20 | P4 docs link check (relative-link existence script) → 0 broken | 0 |
| 21 | sentinel SQL against local validation DB (tables/journal/permissions/mappings) | 0 |

Sequencing honored (plan §45/§76): API suite before DB suite, WEB after DB; full static gates after the change.

## 26. API Suite Result

`vitest` in `apps/api`: **1598/1598 passing, 116 files, none skipped.** Includes all P1 (env/config/CORS/security-headers) and P2 (shutdown, readiness, error-responses, logger options) tests — unchanged from the Phase-6 baseline: **no regression** (1598 = 1598).

## 27. DB Suite Result

`db:test` in `packages/database`: **321/321 passing, 25 files, 0 skipped.** Composition: 314 Phase-6 baseline cases (all still present — none deleted or weakened) + **7 new P4 process-level cases** (§77). Includes `rbac.db.test.ts` and `seed.db.test.ts` (pre-existing modifications from earlier phases, both green).

## 28. WEB Suite Result

`vitest` in `apps/web`: **1418/1418 passing, 106 files, 0 skipped.** Unchanged from baseline (1418 = 1418) — no regression. `vite build` succeeds (informational chunk-size warning only; not a lint/type failure).

## 29. Root and Static Gates

Root `pnpm run typecheck` / `run lint` / `run build` all exit 0. `pnpm install --frozen-lockfile` was **not** re-run this session (no manifest or lockfile content changed during P4 — §44/§45; frozen install was proven in P3/P6 records). Dependency delta for P4: **+0 added, +0 removed** (smoke script uses Node built-ins only; no package imports added).

## 30. Focused P4 Tests

`pnpm --filter @education-template/database run db:test -- migrate-runner smoke` → **7/7 in 2 files**, and the same 7 cases are included in the full 321-case DB run (no separate test identity, no double-counting).

## 31. Smoke Demonstration (plan §29 TEST GATE — recorded)

Local-only deployment: API via `node dist/server.js` on `localhost:3001` (dev mode, local `.env`), web via `pnpm --filter @education-template/web run preview` on `localhost:4173`. Both processes stopped and both ports released afterward. No production target was ever probed.

| Demo | Setup | Result |
|---|---|---|
| 1 live full | `SMOKE_API_BASE_URL=http://localhost:3001/api/v1 SMOKE_WEB_URL=http://localhost:4173` | **`SMOKE OK`, exit 0**, 4 checks pass (`api-liveness`, `api-readiness`, `api-auth-guard` = 401, `web-root`) |
| 2 missing var | `SMOKE_API_BASE_URL` unset | exit **1**, `SMOKE FAIL [config]` |
| 3 malformed base | `SMOKE_API_BASE_URL='not a url'` | exit **1**, `SMOKE FAIL [config]: SMOKE_API_BASE_URL is not a valid http(s) URL` (plan §29's literal malformed-URL path) |
| 4 unreachable API | base URL pointing at a dead port | exit **1**, `SMOKE FAIL [api-liveness]` |
| 5 dead web origin | valid API, dead `SMOKE_WEB_URL` | exit **1**, `SMOKE FAIL [web-root]` |
| 6 API only | no `SMOKE_WEB_URL` | exit **0**, `[web-root] SKIP` |

Operational finding recorded into `deployment.md` §7: the `401` check requires `SUPABASE_URL` to be configured (without it the identity guard throws → `500`, which smoke rightly fails). Demo 1 used the same placeholder-issuer pattern the API's own test suite uses (`https://test-project.supabase.co`) — no real provider, no network egress on the missing-token path, no secret.

## 32. Migration Runner Live Demonstrations

| Scenario | Where evidenced |
|---|---|
| fresh apply (21 files, exit 0) | DB test case 1 against a disposable DB |
| idempotent re-run | DB test case 2 **and** live re-run on the local validation DB → `Done: 0 applied, 21 skipped (already applied)` (§25 command 17) |
| forced failure → exit 1, nothing after the failing tag | DB test case 3, **and** the HEAD-vs-fixed probe in §73 |
| repository journal untouched (21 / `0020` / no `0021`) | DB test case 4, re-verified live (§41) |

## 33. Test Arithmetic

```
API  1598 + DB 321 + WEB 1418 = 3337 tests / (116 + 25 + 106) = 247 files
```

Every suite: `failed = 0`, `skipped = 0`; no todo entries reported.

## 34. Versus Plan §83 Baseline

| Suite | Plan §83 | Now | Δ |
|---|---|---|---|
| API | 1541 | 1598 | +57 (P1/P2 additions) |
| DB | 314 | 321 | +7 (P4) |
| WEB | 1414 | 1418 | +4 (P1/P2 additions) |
| **Total** | **3269 / 239 files** | **3337 / 247 files** | **+68 / +8** |

Counts rose only; no suite shrank (§76 satisfied).

## 35. Versus Phase-6 Baseline

Phase 6 recorded **3330/3330, 245 files**. P4 delta: **+7 tests, +2 files** — exactly the plan §75 P4 test package. API and WEB are byte-for-byte equal in counts (1598/116, 1418/106) — **zero regression attributable to P4**.

## 36. Skipped / Todo Audit

No skipped or todo tests were reported by any suite. No test was disabled, `.skip`ped, or `.only`-restricted by P4 (the two new test files contain no skip/only markers — grepped during §77 verification).

## 37. Flake Policy Check

No suite failed this session, therefore no result was ever re-run to replace a red outcome. No retries, no snapshot updates, no test modifications were performed by this phase.

## 38. Regression Strategy Execution (plan §76)

After the change: shared typecheck+build → API typecheck/lint/test → DB typecheck/`db:check`/`db:generate`/`db:test` → WEB typecheck/lint/build/test → root typecheck/lint/build. All exit 0 (§25). Order API → DB → WEB respected. File counts rose only.

## 39. Suite File Counts

116 (API, = baseline) + 25 (DB, 23 + 2 new) + 106 (WEB, = baseline) = **247**.

## 40. Gate Ordering and DB-Test Safety

DB tests run against dedicated development databases guarded by `DB_TEST_CONFIRMATION` (root `.env` — unchanged). No DB test touched an application schema: `db:check` and `db:generate` both report zero schema changes after all test runs.

## 41. Migration State (live-verified)

- `drizzle` journal entries: **21**; distinct hashes: **21**; latest `0020_neat_agent_brand`.
- `0021` ABSENT: 0 matching files, 0 journal entries, `db:generate` = `No schema changes`.
- `c678dcb4b56d4cc5dd60024a6f9a8e2481f7dc6111932b2e48e9884827aee1d2` present exactly once.
- Public base tables: **45**; `head%`/`prec%` tables: **0**.
- Migration files touched by P4: **0**.

## 42. Permission State

`permissions` = **29** (baseline 29, delta 0). No permission added/removed/renamed.

## 43. Role-Mapping State

`role_permissions` = **55** — student **11** / teacher **18** / admin **26** (baseline 55, delta 0). Roles: 3.

## 44. Dependency State

P4 added **no dependency** (smoke: Node built-ins; tests: existing `vitest`/`postgres`). `git diff --stat` shows P4 touched no `package.json`/`pnpm-lock.yaml` — those two files are modified in the worktree, but by **pre-existing, pre-P4 work** (root `test` script made sequential API→DB→WEB per §76; web gains `i18next`/`react-i18next` from an earlier feature phase). Both were already ` M` in the P4-start snapshot (`p4_status_before.txt`), and their content is unchanged by this phase (§80 shows the only status delta is the report file). `pnpm audit` was not re-run: P3 owns audit reporting and no dependency changed (lockfile content stable across P4).

## 45. Lockfile State

Working-tree `pnpm-lock.yaml` SHA-256 = `7389DA68A873876BC89AFA35B7F3D1B90734D345F1C5C0ED593891F159AA3822`, **unchanged across P4** (same value before and after). It differs from HEAD's `CFEB228706C52952259FBCE8B97AA3CEB3E44A6FC4E0DE5BD4254542367D9E51` only because of the pre-P4 dirty tree (§44) — not this phase.

## 46. Toolchain Pins

`.nvmrc` = 24.16.0; live `node -v` = **v24.16.0**; live `pnpm -v` = **9.15.4** — pins and reality agree, as documented in `deployment.md` §4.0.

## 47. Worktree and Git State

- HEAD = `2f856c3 "Replace project with production-ready version"`, branch `main`, **1 commit total** — unchanged.
- Staged changes: **0**. Commits created by P4: **0**. Pushes: **0**. Tags/releases: **0**.
- `git status --porcelain` counts: before **343 (140 M / 1 D / 202 ??)** → after **344 (140 M / 1 D / 203 ??)**. The single delta is this report file (`?? RELEASE_HARDENING_V1_PHASE4_OPERATIONS_CLOSURE_REPORT.md`); all other entries are unchanged — my edits changed content only inside already-untracked `docs/`, and no tracked file's status flipped.
- Full status captured at `C:\Users\Lenovo\AppData\Local\Temp\opencode\p4_status_before.txt`.

## 48. Secret Safety (plan §80)

No secret, key, token, or connection-string value was printed by any command, test, smoke run, or is present in the three docs (regex scan for `postgres://|postgresql://` across `docs/*.md`: 0 matches; `.env` values were loaded into process env only). Psql ran passwordless against `postgresql://postgres@127.0.0.1:55432/...` (local trust auth, no password embedded).

## 49. Credential Guidance in Backup Doc

`~/.pgpass` or `PGPASSWORD` are the only sanctioned credential carriers; inline URLs in commands/history/CI logs/tickets are forbidden; error paths must not echo credentials (runner uses `sanitizeErrorMessage()` — §7).

## 50. Network Egress

New code made exactly two kinds of network contact, both local: (a) smoke → the operator-supplied target URLs (localhost in every demonstration), (b) probe/tests → local PostgreSQL on `127.0.0.1:55432`. The placeholder `SUPABASE_URL` in demo 1 was **never contacted** (missing-token path rejects before any issuer/JWKS fetch). No external host was contacted; no CI/provider API was called.

## 51. Synthetic Test Data

Both new test files create disposable databases with synthetic names (`head_*`, `fixed_*`, `prec_*` prefixes) and drop them; no real/person data, no application tables read or written.

## 52. Smoke Read-Only Proof

`scripts/smoke.mjs` issues only `GET` (no method option anywhere), carries no credentials, touches no database, and lists in `deployment.md` §7 exactly what it must never do (grants, user/institution/announcement/assignment/grade/attendance writes, any POST/PUT/PATCH/DELETE, any credential use, any DB access).

## 53. No Platform-Admin Operations

Smoke's only interaction with an admin-gated route asserts `401` — it never authenticates, never creates users, never grants roles. `db:seed:platform-admin` was not run (documented as operator-only, §19).

## 54. Configuration Untouched by P4

`.env` (root, git-ignored): not edited. `.env.example`: not edited by P4 (it is `M` in the worktree from earlier phases — pre-existing). No `.env.*` file created. `DB_TEST_CONFIRMATION` guard unchanged.

## 55. Dangerous-Command Audit

Executed by this session: only the listed read/test/gate commands (§25) plus `DROP DATABASE IF EXISTS p4_probe_* WITH (FORCE)` **against four scratch databases this session itself created** for the §73 defect probe (local development server only). Zero destructive command was run against `education_grades_validation` or any application data. No `TRUNCATE`/`DELETE`/`UPDATE`/`ALTER`/`INSERT` against application tables anywhere in P4.

## 56. Hard Stop — No Migration or Journal Edits

`git status` shows no modification to `packages/database/drizzle/**` (tracked migration files and `_journal.json` untouched); no `0021` file or journal entry; `db:generate` confirms `No schema changes`. **Complied.**

## 57. Hard Stop — No Destructive Application-Data Commands

Per §55: the only `DROP DATABASE` statements targeted self-created probe databases. **Complied.**

## 58. Hard Stop — No Deployment-Provider Claims

Provider-name scan across the three P4 docs: **0 matches**. `DEPLOYMENT PROVIDER: NOT YET FROZEN` and `BACKUP STORAGE / SCHEDULE / RETENTION PROVIDER: NOT YET FROZEN` blocks are explicit. No Dockerfile/compose/provider config created (none exists in the repo). **Complied.**

## 59. Hard Stop — Smoke Performs No Writes

GET-only, credential-free, DB-free (§52); live demonstrations read only. **Complied.**

## 60. Hard Stop — No Version / Build Number

Root `package.json` version untouched by P4 (still `0.1.0`); no version or build-number field edited anywhere; no release artifact produced. **Complied.**

## 61. Hard Stop — No Commit / Push / Tag / Release

HEAD unchanged (`2f856c3`), staged = 0, commits/pushes/tags/releases by P4 = 0 (§47). **Complied.**

## 62. Hard Stop — No P5 / P6 Work

`README.md` not edited; no release checklist created; no docs index created; no source-code feature work in `apps/api`/`apps/web`; no P6 re-audit performed. **Complied.**

## 63. Documentation Accuracy Audit (doc ↔ source)

| Doc claim | Verified against | Match |
|---|---|---|
| env keys in `deployment.md` §2 | `apps/api/src/config/env.ts` (all 8 keys it reads appear in §2), `.env.example` (all 10 keys), `migrate.mjs` (`DATABASE_MIGRATION_URL`), DB tests (`TEST_DATABASE_URL`, `DB_TEST_CONFIRMATION`) — traced in §21 | yes |
| runner precedence `DATABASE_MIGRATION_URL \|\| DATABASE_URL` (realizes plan §43 `??` notation) | `packages/database/migrate.mjs:26` | yes |
| failure → abort → exit 1 message format | migrate.mjs + §73 probe output | yes |
| smoke checks / exit contract | `scripts/smoke.mjs` source + §31 demos | yes |
| no `db:reset`/`db:drop`/`db:push` script | root + package `package.json` scripts | yes |
| health/ready routes | API source (pre-existing routes; P1/P2-tested) | yes |
| sentinels 21/45/29/55 | live SQL this session (§41–§43) | yes |
| no backup/restore automation in repo | script inventory | yes |
| Node/pnpm pins | `.nvmrc`, root `package.json` `packageManager`, live versions | yes |

## 64. Cross-Link Check

Relative-link script over all three P4 docs: **0 broken links** (deployment ↔ backup ↔ rollback ↔ plan all resolve; `.env.example` referenced exists). External links: none.

## 65. Stale Predecessor Findings Reconciled

| Phase-6 record | Reality after P4 |
|---|---|
| P6 §9: "deployment doc missing / backup-restore missing / rollback missing" | all three present and gate-verified — **superseded** |
| P6 §9: "no `scripts/smoke*`" | `scripts/smoke.mjs` present, demonstrated — **superseded** |
| P6 D2: "migrate.mjs exits 0 after failure" | fixed and proven — **resolved (§73)** |
| P6 R2/R3/R11: P4 closure record absent | this report — **resolved** |
| P6 D1 / R1: remote CI evidence absent | **still open** (P3) |
| P6 D3 / R4: P5 docs (README sync, release checklist, docs index) absent | **still open** (P5) |

## 66. Local Validation-DB Journal Anomaly (disclosure)

The local validation DB's `drizzle.__drizzle_migrations` shows **row `id = 21` carrying the hash of `0002_sweet_ricochet`** with `created_at = 1700000000000`, while rows 1–20 follow journal order — i.e. `id` order ≠ journal order. Consistent with earlier manual hash bookkeeping recorded in `BUILD_3.0A_CLOSURE_REPORT.md` (0009 reconciliation) and `AUDIT_LOG_V1_PHASE1_DATABASE_CLOSURE_REPORT.md` (0020 bookkeeping), and (per the prior attempt's notes) with probe rows 22–23 that were added and then fully removed.

Consequences: (a) the earlier draft of the docs' sentinel query (`SELECT tag … ORDER BY id DESC`) was **wrong** and was corrected to hash-based checks — the table has no `tag` column at all; (b) `deployment.md` §4.3 and `database-backup-restore.md` §4 now carry explicit "never order by id/created_at" warnings. State remains hash-complete: 21 rows / 21 distinct hashes / no-op re-run `0 applied, 21 skipped`.

## 67. Limitations of This Phase's Evidence

- No remote CI (P3 open) — all evidence is local, Windows, single-machine.
- No production deployment, migration, backup, restore, rollback, or smoke — by hard stop.
- No provider exists — runbooks are provider-neutral by design; provider-specific steps are untested `PLAN INPUT` slots.
- No distributed-lock proof for concurrent migrations (the runner has none by design; §4.1 documents single-executor operation instead).
- `pnpm audit` not re-run (no dependency changed; P3 owns the reporting step).
- No backup drill executed (operator procedure, documented).

## 68. Deviations and Decisions

| # | Deviation / decision | Justification |
|---|---|---|
| D-a | P4 executed although P3 (its entry gate, plan §71) is not closed | explicit instruction to resolve Blocker 2 only; P4 needs no CI; disclosed in §3; P3 stays open |
| D-b | **2 test files exist beyond plan §72's 4-file P4 inventory** | plan §68/§75 require 7 process-level cases that cannot live inside a docs inventory; §76 explicitly permits file counts to rise — see §78 |
| D-c | P4 artifacts were partly produced by an interrupted earlier attempt, then verified/completed this session | all content re-verified against source and re-tested this session; report states only what this session proved |
| D-d | Sentinel queries corrected from `SELECT tag` to hash-based checks | table has no `tag` column; row order ≠ journal order (§66) — plan never specified `tag`, so no plan conflict |
| D-e | `deployment.md` contains a §9 Seeds/Dangerous-Commands section beyond plan §28's listed items | plan §64-P5/P6-era P4 requirement table listed "Platform Admin bootstrap runbook" under docs; additive and in-scope; no product feature |
| D-f | Explicit `NOT YET FROZEN` provider declarations added | makes plan §63/§81 provider-neutrality unmistakable |
| D-g | Operational finding added to §7 (`SUPABASE_URL` required for a 401 answer) | discovered during the mandated smoke demonstration; real failure mode; documented rather than code-changed |

---

## 69. Acceptance Gate

Plan §68: *"Deployment + database-operations layer … verified … full three suites + `db:check`/`db:generate` clean + smoke demonstration recorded."*

| # | Requirement | Evidence | Result |
|---|---|---|---|
| 1 | `migrate.mjs` exit-code fix per §43 | diff +27/−7 (§7), probe (§73), tests (§77) | **PASS** |
| 2 | `docs/deployment.md` created & accurate | 268 lines, audits §63/§64 | **PASS** |
| 3 | `docs/database-backup-restore.md` created & accurate | 130 lines, audits §63/§64 | **PASS** |
| 4 | `docs/rollback.md` created & accurate | 132 lines, audits §63/§64 | **PASS** |
| 5 | `scripts/smoke.mjs` created | 155 lines, §12 | **PASS** |
| 6 | fresh apply exit 0 (all 21) | §8, §32 | **PASS** |
| 7 | idempotent re-run exit 0 | live `0 applied, 21 skipped` (§25 #17) | **PASS** |
| 8 | forced failure exit 1, no files after failing tag | §8, §73 | **PASS** |
| 9 | DB suite green; journal still 21 | 321/321 (§27); case 4 (§77) | **PASS** |
| 10 | smoke: live deployment exit 0 | §31 demo 1 | **PASS** |
| 11 | smoke: missing/malformed/unreachable base exits 1 with named check | §31 demos 2–5 | **PASS** |
| 12 | full three suites green | 3337/3337 (§25–§28) | **PASS** |
| 13 | `db:check` + `db:generate` clean | `Everything's fine`; `No schema changes` | **PASS** |
| 14 | smoke demonstration recorded | §31 (6 demonstrations) | **PASS** |
| 15 | 7 process-level cases (§75) | 7/7 (§77) | **PASS** |
| 16 | §76 regression strategy + ordering | §38 | **PASS** |
| 17 | security constraints (§80) + hard stops (§64) | §48–§62 | **PASS** |

**GATE: 17/17 PASS — P4 ACCEPTED.**

## 70. Acceptance Evidence Index

Runner code → §7 · runner proofs → §8/§32/§73 · docs → §9–§21, §22–§24 · smoke → §12/§31 · commands → §25 · suites → §26–§30 · schema/permissions → §41–§43 · worktree → §47/§80 · blockers → §72 · defects → §73 · inventories → §74–§82 · risks → §83.

## 71. Residual Gaps After P4

1. Remote CI evidence (P3) — blocks any claim of CI parity or deployment authorization.
2. P5 documentation (README rewrite, release checklist, docs index) — release process layer absent.
3. Provider decisions (all eight §81 `PLAN INPUT` slots).
4. Backup/restore drill — operator has never executed it (documented, not run).
5. Production smoke — never run (requires a real deployment).

## 72. Blocker Reconciliation

| Blocker | Source | Content | Status after P4 |
|---|---|---|---|
| **Blocker 1** | plan §67 / P6 R1, D1 | Remote CI evidence absent; local runs are not a substitute; P3 must stay open | **UNRESOLVED — out of P4 scope** (untouched, still blocking) |
| **Blocker 2** | plan §68 / P6 R2, R3, R11, D2 | P4 not implemented: runner defect live, three runbooks missing, no smoke, no closure record | **RESOLVED by this phase** — fix (§7), docs (§9–§11), smoke (§12/§31), tests (§77), report (this file); all 17 gates PASS (§69) |
| **Blocker 3** | P6 R4, D3 | P5 missing: README sync, release checklist, docs index | **UNRESOLVED — hard-stopped** (§64-P5; not started) |

Reconciled against the Phase-6 register: R2/R3/R11 (P4 artifacts) and D2 (runner defect) closed; R1/D1 (remote CI) and R4/D3 (P5) remain open. Release Hardening V1 therefore remains **IN PROGRESS** with 2 blockers outstanding.

## 73. Defect Evidence — Before / After (D2: migrate.mjs)

**Mechanism:** `git show HEAD:packages/database/migrate.mjs` (defective) vs working-tree `packages/database/migrate.mjs` (fixed), each run against its **own scratch database** with both env vars pinned — necessary because the defective version honors `DATABASE_URL`, which in this environment points at the shared validation DB (root cause of the earlier incident below).

**Part 1 — failure continuation (plan §25 scope boundary):**

| | BEFORE (HEAD) | AFTER (fixed) |
|---|---|---|
| setup | 3 sequential files: ok · failing (`missing relation`) · ok | same shape |
| exit code | **0** | **1** |
| behavior | logged `FAIL 0001_head_migrate_fail: relation "table_that_does_not_exist_xyz" does not exist` and **continued** — `APPLY 0002_head_after_never... OK`, `Done: 2 applied, 0 skipped` | logged the same `FAIL …` then `Migration aborted at 0001_fixed_migrate_fail: 1 applied, 0 skipped before failure` and **stopped** |
| resulting tables | `head_before_ok` **+ `head_after_never`** (code after the failed migration ran) | `fixed_before_ok` only — **nothing after the failure** |
| pipeline effect | would have rolled a half-migrated DB into production with a green exit | pipeline halts at exit 1 |

**Part 2 — env precedence (plan §43 first clause):** `DATABASE_URL` → scratch DB A, `DATABASE_MIGRATION_URL` → scratch DB B.

| | BEFORE (HEAD) | AFTER (fixed) |
|---|---|---|
| applied where | **DB A** (`DATABASE_URL` wins): `prec_before_ok` + `prec_after_never`, exit 0 | **DB B** (`DATABASE_MIGRATION_URL` wins): `prec_before_ok`, exit 1 (its migration was intentionally failing) |
| DB B | empty | applied |

**Cleanup:** scratch DBs `p4_probe_fail_head`, `p4_probe_fail_fixed`, `p4_probe_prec_url`, `p4_probe_prec_migrate` dropped; temp fixture dir `.tmp-p4-probe` removed; `pg_database` scan confirms **no `p4_%` databases remain**.

**Disclosed prior incident (fully reverted):** an earlier attempt's probe ran the HEAD runner with `DATABASE_URL` unpinned, so it wrote two probe tables (`head_before_ok`, `head_after_never`) plus two junk journal rows (ids 22–23) into the local validation database `education_grades_validation` and exited 0. Reverted completely. **Re-verified this session:** 45 public tables, **0** `head%`/`prec%` tables, journal **21** rows / **21** distinct hashes / `0020` hash present once, permissions **29**, role mappings **55**, zero `p4_*` databases, no-op re-run `0 applied, 21 skipped`. Scope: local development/validation database only — no production database exists or was touched.

**After-state:** working tree implements §43 exactly (precedence flipped, abort logic, sanitized messages, `failed_tag` naming); diff = 1 file, +27/−7; proven by part 1/part 2 and by 7 tests (§77).

**Related defect class — sentinel query (doc-level, fixed):** the docs' original `SELECT tag … ORDER BY id DESC` formulation could never work (no `tag` column; row order ≠ journal order — §66). Corrected to hash-based checks; regression-protection: migrate-runner test case 4 asserts journal integrity after every run.

## 74. New-File Inventory (plan §72 audit)

| # | Path | Plan §72 P4? | Purpose |
|---|---|---|---|
| 1 | `docs/deployment.md` | yes | deployment runbook (§46) |
| 2 | `docs/database-backup-restore.md` | yes | backup/restore runbook (§46) |
| 3 | `docs/rollback.md` | yes | rollback runbook (§46) |
| 4 | `scripts/smoke.mjs` | yes | read-only post-deployment smoke (§50) |
| 5 | `packages/database/tests/migrate-runner.db.test.ts` | **no — extra** (see §78) | 4 runner contract cases |
| 6 | `packages/database/tests/smoke.db.test.ts` | **no — extra** (see §78) | 3 smoke contract cases |
| 7 | `RELEASE_HARDENING_V1_PHASE4_OPERATIONS_CLOSURE_REPORT.md` | yes (phase deliverable) | this record |

Plus content edits inside already-untracked `docs/` paths. No other file was created by P4.

## 75. Modified-File Inventory (plan §73 audit)

| Path | Plan §73 P4? | Nature |
|---|---|---|
| `packages/database/migrate.mjs` | **yes — the single permitted code modification** | +27/−7 exit-code + precedence fix |

Pre-existing `M` entries (`package.json`, `pnpm-lock.yaml`, `.env.example`, `apps/**`, `packages/database/tests/rbac.db.test.ts`, `seed.db.test.ts`, …) are earlier-phase work, unchanged by P4 (§44, §54).

## 76. Deleted-File Inventory (plan §74 audit)

**0 files deleted by P4.** The single worktree `D` entry predates P4 (present in the before-snapshot).

## 77. New-Test Inventory (plan §75 — the 7 cases)

`packages/database/tests/migrate-runner.db.test.ts` (212 lines):
1. fresh apply against a disposable database exits 0 and applies all 21 migrations
2. idempotent re-run exits 0 with zero applied
3. an injected failing migration exits 1, names the failing tag, and applies nothing after it
4. the repository journal and migration directory stay untouched (21 entries, latest `0020`, no `0021`)

`packages/database/tests/smoke.db.test.ts` (126 lines):
5. exits 0 when every check passes against a healthy deployment
6. exits 1 and names the failed check when the API base is unreachable
7. exits 1 naming `SMOKE_API_BASE_URL` when the required variable is missing

Total: **7/7 passing**, in the DB suite (321 total), run in suite order per §76.

## 78. Additional Files Beyond plan §72 (deviation D-b)

Plan §72 enumerates 4 new P4 files; 2 extra test files exist (item 5–6 of §74). Justification: plan §68/§75 demand *"Migrate runner + smoke: 7 process-level cases"*, which cannot be housed in documentation files, and plan §76 explicitly allows file counts to rise (`counts may rise, never fall`). **The plan's file-count baselines in §83 are test counts, and tests rose only (3269 → 3337).** Disclosed, not hidden.

## 79. File Line Counts

| File | Lines |
|---|---|
| `docs/deployment.md` | 268 |
| `docs/database-backup-restore.md` | 130 |
| `docs/rollback.md` | 132 |
| `scripts/smoke.mjs` | 155 |
| `packages/database/migrate.mjs` | 122 |
| `packages/database/tests/migrate-runner.db.test.ts` | 212 |
| `packages/database/tests/smoke.db.test.ts` | 126 |

## 80. Working-Tree Status Inventory (before / after)

| | Before P4 session | After P4 session |
|---|---|---|
| total entries | **343** | **344** |
| modified (` M`) | 140 | 140 |
| deleted (` D`) | 1 | 1 |
| untracked (`??`) | 202 | 203 (+ this report) |

Delta = exactly one new untracked entry — the closure report itself. No tracked file was added, modified, or deleted by P4 beyond the already-present `M packages/database/migrate.mjs` (§75). Snapshot: `C:\Users\Lenovo\AppData\Local\Temp\opencode\p4_status_before.txt`.

## 81. Cumulative P1–P4 Inventory Reconciliation

| Layer | Test Δ vs plan §83 (3269) | File Δ vs plan §83 (239) | Artifacts |
|---|---|---|---|
| P1 config + P2 runtime | +61 (API 1541 → 1598, WEB 1414 → 1418) | +6 test files (`env`, `security-headers`, `logger-options`, `shutdown`, `health.readiness`, `app.error-responses`) | config/CORS/headers + shutdown/health/error evidence |
| P3 CI | 0 (local only) | 0 | workflow + NOT-CLOSED record |
| **P4 ops** | **+7 (DB 314 → 321)** | **+2** | 3 docs, smoke, runner fix, this report |
| **Total now** | **3337 / 247** | **+68 / +8** | API 1598/116 · DB 321/25 · WEB 1418/106 |

Migration entries 21 → 21 (0 new), permissions 29 → 29, role mappings 55 → 55, tables 45 → 45 across P4.

## 82. Mutation Check (what this phase actually wrote)

Files written by P4: 3 docs (edits within untracked `docs/`) · `packages/database/migrate.mjs` (pre-existing fix, verified not re-edited this session) · 2 test files (pre-existing, verified not re-edited) · `scripts/smoke.mjs` (pre-existing, verified not re-edited) · this report (new). Outside-repo scratch: `%TEMP%\opencode\` probe/demo scripts. **Nothing else.** No commit, no push, no tag, no release, no schema object, no app source, no dependency manifest.

## 83. Residual Risk Register (P4-owned)

| ID | Risk | Mitigation in place |
|---|---|---|
| RR1 | runner has **no distributed lock** — concurrent executors can race | §4.1 single-executor procedure; CI owns migrations |
| RR2 | no per-migration transaction wrap (plan §25 scope boundary) — a mid-file failure leaves a partial file applied | fail-fast exit 1 + forward-fix procedure + failure contract §4.2; never continue |
| RR3 | hash-based skip: editing an applied `.sql` makes it re-run | docs forbid editing applied migrations; `db:check`/`db:generate` gate |
| RR4 | journal row order is unreliable in this environment (§66) | hash-based sentinels only; test case 4; explicit doc warnings |
| RR5 | smoke's 401 check depends on `SUPABASE_URL` being set (else 500) | documented prerequisite in §7; production always sets it (§2) |
| RR6 | sentinel numbers (21/45/29/55) drift when future migrations ship | pin-drift note added to §4.3 (re-derive after any migration) |
| RR7 | backup/restore drill never executed | documented as mandatory; operator-owned follow-up |
| RR8 | provider steps entirely untested | provider-neutral by design; 8 `PLAN INPUT` slots flagged |

## 84. Next Safe Step

Either (a) obtain **remote CI evidence** and close P3 (plan §67), or (b) implement **P5** (README sync, release checklist, docs index — plan P5 layer) now that the P4 blocker is resolved. Then re-run the Phase-6 reconciliation to regenerate the cumulative baseline. **Not started here** — both are outside P4's hard stops.

## 85. Final Block

```
RELEASE HARDENING V1 PHASE 4:
VALIDATED / CLOSED — OPERATIONS LAYER IN PLACE
(migrate.mjs §43 fix + deployment/backup-restore/rollback runbooks +
 read-only smoke + 7 process-level cases; 17/17 acceptance gates PASS)

PHASE 3 — CI / REPRODUCIBILITY: NOT CLOSED — REMOTE CI EVIDENCE PENDING (PLAN §67)
PHASE 5 — DOCUMENTATION / RELEASE PROCESS: NOT IMPLEMENTED (P5 GAP REMAINS)

MIGRATION ENTRIES 21 / 0020_neat_agent_brand / 0021 ABSENT
PERMISSIONS 29 / ROLE MAPPINGS 55 (student 11 / teacher 18 / admin 26) / TABLES 45
FINAL TOTAL 3337/3337 PASS (247 FILES) · API 1598 (116) · DB 321 (25) · WEB 1418 (106)

PRODUCTION DEPLOYMENT: NO
PRODUCTION MIGRATION / BACKUP / RESTORE / SMOKE: NO
PROVIDER: NOT YET FROZEN · OFFICIAL BUILD NUMBER: NOT ASSIGNED
PRODUCTION READINESS CLAIM: NONE — "hardening gates and operations documentation in place" (plan §63)

BLOCKERS AFTER P4: 2 OPEN — REMOTE CI EVIDENCE (P3) · P5 DOCUMENTATION
P4 BLOCKER: RESOLVED — DEFECT D2 CLOSED WITH BEFORE/AFTER EVIDENCE
```

READY FOR RELEASE HARDENING V1 PHASE 4 REVIEW
