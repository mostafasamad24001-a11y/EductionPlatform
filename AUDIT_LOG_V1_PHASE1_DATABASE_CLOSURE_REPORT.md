# AUDIT LOG V1 — PHASE 1 FINAL DATABASE INDEX CLOSURE CORRECTION

**Date:** 2026-09-25
**Version:** 4 — INDEX CONTRACT CORRECTION (supersedes Version 3 FINAL)
**Scope:** Phase 1 database/index contract only. No Phase 2 start, no migration 0021, no API routes, no domain instrumentation, no Web UI, no new dependencies, no build number.
**Blocker corrected:** the implemented filtered-list indexes did not fully match the frozen keyset-pagination query contract (`created_at DESC, id DESC`).

---

## A. OLD INDEX CONTRACT

Before this correction the four non-unique `audit_logs` indexes were:

| # | Name | Columns (old) | Keyset-aligned? |
|---|------|----------------|-----------------|
| 1 | `audit_logs_institution_timestamp_idx` | `(institution_id, created_at DESC, id DESC)` | YES |
| 2 | `audit_logs_institution_action_idx` | `(institution_id, action)` | **NO — missing `created_at DESC, id DESC`** |
| 3 | `audit_logs_institution_actor_idx` | `(institution_id, actor_membership_id)` | **NO — missing `created_at DESC, id DESC`** |
| 4 | `audit_logs_institution_target_entity_idx` | `(institution_id, target_entity, created_at DESC, id DESC)` | YES |

Defect: for `action`- and `actor`-filtered keyset queries the old indexes stopped at the filter column, so PostgreSQL could not continue a `(created_at DESC, id DESC)` keyset scan directly from the index — the filter prefix did not match the full frozen query shape.

Old definitions existed consistently (wrongly) in all three artifacts: Drizzle schema, `0020_neat_agent_brand.sql`, and the `0020` snapshot — plus the already-synced test database and the Version-3 report (§19).

## B. CORRECTED INDEX CONTRACT

Exactly four non-unique indexes are retained (same canonical names — no renames needed):

| # | Name | Columns (corrected) | Supports |
|---|------|----------------------|----------|
| 1 | `audit_logs_institution_timestamp_idx` | `(institution_id, created_at DESC, id DESC)` | PRIMARY unfiltered institution keyset list |
| 2 | `audit_logs_institution_action_idx` | `(institution_id, action, created_at DESC, id DESC)` | action-filtered keyset |
| 3 | `audit_logs_institution_actor_idx` | `(institution_id, actor_membership_id, created_at DESC, id DESC)` | actor-filtered keyset |
| 4 | `audit_logs_institution_target_entity_idx` | `(institution_id, target_entity, created_at DESC, id DESC)` | target-entity-filtered keyset (verified unchanged — already correct) |

Corrections applied **in place** to:

1. `packages/database/src/schema/audit-logs.ts` — action/actor index definitions extended with `created_at.desc(), id.desc()`
2. `packages/database/drizzle/0020_neat_agent_brand.sql` — the two `CREATE INDEX` statements extended
3. `packages/database/drizzle/meta/0020_snapshot.json` — the two index entries extended (`created_at`/`id`, `asc: false`, `nulls: "last"`)
4. `packages/database/tests/audit-schema.db.test.ts` — strengthened (§F)
5. `packages/database/tests/audit-migration.db.test.ts` — strengthened (§F)
6. `AUDIT_LOG_V1_PHASE1_DATABASE_CLOSURE_REPORT.md` — this rewrite

No speculative extra indexes. No index on `metadata` JSONB. No duplicate `(institution_id, id)` index. No migration 0021 — 0020 was corrected in place and the snapshot updated so schema == snapshot.

**No extra index is present**: the strengthened test asserts the exact set of four non-pkey indexes, so any future speculative index on `audit_logs` fails the suite.

## C. EXACT pg INDEX DEFINITIONS

`pg_get_indexdef` output (verified on the test database after sync, and identically asserted on the disposable post-0020 migration database by strengthened migration test 6):

```sql
CREATE INDEX audit_logs_institution_timestamp_idx ON public.audit_logs USING btree (institution_id, created_at DESC NULLS LAST, id DESC NULLS LAST);
CREATE INDEX audit_logs_institution_action_idx ON public.audit_logs USING btree (institution_id, action, created_at DESC NULLS LAST, id DESC NULLS LAST);
CREATE INDEX audit_logs_institution_actor_idx ON public.audit_logs USING btree (institution_id, actor_membership_id, created_at DESC NULLS LAST, id DESC NULLS LAST);
CREATE INDEX audit_logs_institution_target_entity_idx ON public.audit_logs USING btree (institution_id, target_entity, created_at DESC NULLS LAST, id DESC NULLS LAST);
```

Exact `0020` SQL for the two corrected statements:

```sql
CREATE INDEX "audit_logs_institution_action_idx" ON "audit_logs" USING btree ("institution_id","action","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);
CREATE INDEX "audit_logs_institution_actor_idx" ON "audit_logs" USING btree ("institution_id","actor_membership_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);
```

Plus unchanged: `CREATE UNIQUE INDEX audit_logs_pkey ON audit_logs USING btree (id)` (primary key).

## D. QUERY-TO-INDEX MATRIX

Frozen future list ordering: `created_at DESC, id DESC`, keyset predicate on the same pair.

| Future query | Filter prefix | Order columns | Serving index | Prefix/order match |
|--------------|---------------|---------------|---------------|--------------------|
| PRIMARY: institution list, no filter | `institution_id` | `created_at DESC, id DESC` | `institution_timestamp_idx` = `(institution_id, created_at DESC, id DESC)` | Exact |
| ACTION: `institution_id + action = $1` | `institution_id, action` | `created_at DESC, id DESC` | `institution_action_idx` = `(institution_id, action, created_at DESC, id DESC)` | Exact (corrected this session) |
| ACTOR: `institution_id + actor_membership_id = $1` | `institution_id, actor_membership_id` | `created_at DESC, id DESC` | `institution_actor_idx` = `(institution_id, actor_membership_id, created_at DESC, id DESC)` | Exact (corrected this session) |
| TARGET ENTITY: `institution_id + target_entity = $1` | `institution_id, target_entity` | `created_at DESC, id DESC` | `institution_target_entity_idx` = `(institution_id, target_entity, created_at DESC, id DESC)` | Exact |

No index is claimed to support any query unless its prefix and order match that query. Detail-row lookup by `id` uses the primary key (globally unique); no additional `(institution_id, id)` index exists or is needed. `metadata` has no index (no query contract requires one).

## E. METADATA ALLOWLIST ENFORCEMENT OWNER

**DATABASE:** `metadata` is JSONB storage. PostgreSQL does **not** automatically strip arbitrary JSON keys merely because the column type is JSONB. The DB test `"metadata JSON stored and retrieved correctly"` (`audit-schema.db.test.ts`) inserts arbitrary JSON directly and asserts exact round-trip retrieval — i.e., it proves the database stores what it is given, it does **not** assert any DB-side field dropping.

**APPLICATION/SHARED VALIDATION:** metadata fields are allowlisted/data-minimized **before INSERT**. Enforcement owner: the shared Audit Log validation schema plus the AuditLogger write path — never a database trigger.

- No DB test named `"metadata unknown fields silently dropped"` exists in `packages/database` (verified by repo-wide search). No test inserts arbitrary JSON and expects PostgreSQL to drop fields, so no such assumption had to be corrected.
- The plan document (`AUDIT-LOG-PLAN.md`) already records this boundary: filtering is performed at the application layer before INSERT.
- No JSONB database trigger was added. The future AuditLogger/shared schema owns allowlist enforcement.

## F. FINAL DB TEST RESULT

**304 / 304 PASS — 22 files, exit 0** (`pnpm db:test`, fresh run this session).

**DB test delta: 0 (count unchanged, as mandated).** Both required strengthenings were done **inside existing `it()` blocks** — no new Vitest cases were added:

| File | Case strengthened | What it now asserts | Count |
|------|-------------------|---------------------|-------|
| `audit-schema.db.test.ts` | `"composite index supports filtered queries"` | Via `pg_indexes` catalog inspection: exact set of 4 non-pkey indexes **and** exact `pg_get_indexdef` string per index (ordered columns + `DESC NULLS LAST`). Fails if action/actor omit `created_at`/`id`, if prefix order is wrong, if `DESC` is missing, or if any speculative index appears. | 14 (unchanged) |
| `audit-migration.db.test.ts` | `"6. audit_logs table is PRESENT after 0020"` | Same exact 4-index catalog assertions, executed **on the disposable database right after applying the corrected 0020** — proves the corrected migration artifact itself produces the contract. | 13 (unchanged) |

**Migration validation (§15) — all proven green inside the suite:**

| Requirement | Proof (test) | Result |
|-------------|--------------|--------|
| pre-0020: 28 / 54 / 11 / 18 / 25 | `audit-migration` test 1 | PASS |
| audit.read absent before 0020 | test 2 | PASS |
| audit_logs absent before 0020 | test 3 | PASS |
| apply corrected 0020 → 29 / 55 / 11 / 18 / 26 | test 4 | PASS |
| audit.read present (key/resource/action) | test 5 | PASS |
| audit_logs present + **correct four indexes** | test 6 (strengthened) | PASS |
| admin grant; student/teacher none | tests 7, 8, 9 | PASS |
| second runner: 0 new migrations; seed idempotent | test 10 (+ announcements-migration test 8) | PASS |
| append-only trigger exists | test 11 | PASS |
| no duplicate permissions / mappings | tests 12, 13 | PASS |

Append-only UPDATE/DELETE rejection, composite actor FK (same-tenant accept / cross-tenant reject), CHECK constraints, bulk-target NULL rule, and keyset ordering are all covered by the 14 green `audit-schema` cases.

## G. API REGRESSION

**Phase-1 baseline — mandated number, empirically observed:**

```
pnpm --filter @education-template/api test  (Phase-1 file set: 102 files, the 4 audit test files excluded)
→ 1363 / 1363 PASS, exit 0
```

**Full current package (mandated command):**

```
pnpm --filter @education-template/api test
→ 1482 / 1482 PASS — 106 files, exit 0
```

Reconciliation: `1482 = 1363 + 119`, where +119 is entirely the four pre-existing Phase-2 audit test files (`audit-log.instrumentation` 77, `audit-log.routes.structural` 29, `audit-log.cursor.structural` 6, `audit-log.atomicity.live-db` 7). The other 102 files are byte-for-byte count-identical to the Phase-1 baseline (0 count changes) — this correction touched zero API files.

The Phase-1 `auth.users` fixture correction and notification slug corrections remain green (their tests are part of both runs).

## H. WEB REGRESSION

**Full current package (mandated command):**

```
pnpm --filter @education-template/web test
→ 1368 / 1368 PASS — 104 files, exit 0
```

**Phase-1 file set run (the 103 Phase-1-era files, excluding the Phase-3 audit feature suite):**

```
→ 1344 / 1344 PASS, exit 0
```

**Static-count gap resolution (mandate §18):**

| Component | Tests |
|-----------|-------|
| Phase-1 baseline (stated) | **1339** |
| `+` `features/audit-logs/audit-log.test.tsx` (new file, Phase-3, out-of-order work already in tree) | +24 |
| `+` `App.routing.test.tsx` Phase-3 additions inside a pre-existing file (now 13 tests total) | +5 |
| **Current full suite** | **1368** ✓ matches runtime |

`1339 + 24 + 5 = 1368` — the previously unexplained static-count gap is now fully accounted for by named, per-file contributions, and every one of the 1339 Phase-1 baseline tests executed and passed in this session's runs. This correction modified zero Web files.

## I. db:check

```
pnpm db:check  →  drizzle-kit check  →  "Everything's fine 🐶🔥"   exit 0
```

Migration folder applies cleanly on the shadow database after the in-place 0020 correction.

## J. db:generate

```
pnpm db:generate  →  "No schema changes, nothing to migrate 😴"   exit 0
```

Schema (Drizzle) == snapshot (`0020_snapshot.json`) after the correction. No new migration file was generated.

## K. MIGRATION POSITION

| Property | Value |
|----------|-------|
| Latest migration | `0020_neat_agent_brand` (idx 20) |
| Journal entries | 21 (`0000` … `0020`) |
| `0021` | **ABSENT** (no file, no journal entry — verified) |
| 0020 status | Corrected **in place** (SQL + snapshot), not replaced |
| Applied-hash bookkeeping | Test DB `drizzle.__drizzle_migrations` row updated to the corrected file's sha256 (`c678dcb4…`) so the hash-based runner skips it (no partial re-apply) |

## L. FINAL PERMISSIONS / MAPPINGS

| Metric | Value | Proof |
|--------|-------|-------|
| Permissions | **29** | migration test 4 post-state + seed/rbac suite green |
| Role mappings | **55** | same |
| Student | **11** | migration tests 1, 4 |
| Teacher | **18** | migration tests 1, 4 |
| Admin | **26** | migration test 4 |
| `audit.read` | admin-default only (no student/teacher grant) | migration tests 7, 8, 9 |

Unchanged by this correction — permission files were not touched.

---

## PRESERVED INVARIANTS

- **Append-only:** `audit_logs_append_only_fn()` + `audit_logs_append_only_trigger` intact; UPDATE/DELETE rejection tests green. Not weakened.
- **Composite actor FK:** `audit_logs_actor_fk (institution_id, actor_membership_id)` intact; cross-tenant insert rejected.
- **Bulk target model:** `target_entity_id` nullable; `notification.mark_all_read` → NULL required; all other 76 actions → NOT NULL required (CHECK constraint). No fake UUIDs.
- **77-action CHECK / 28-target CHECK / target_entity_id CHECK:** untouched.
- **No dependencies added** (production +0, development +0). **No build number assigned.**
- **Phase 2 not started by this correction:** no AuditLogger, no read routes, no domain instrumentation, no Web UI created or modified.

## DISCLOSURES / DEVIATIONS

1. **D1 — Tree contains pre-existing Phase 2 and Phase 3 work** from previously-mandated sessions (API +119 tests in 4 audit files; Web +29 tests in `audit-log.test.tsx`/`App.routing.test.tsx`). This correction did not start, modify, or remove any of it. The mandated baseline numbers were therefore verified by subset runs: API **1363/1363** (102 files) observed directly; Web baseline **1339** reconciled as `1368 − 24 − 5` with all baseline tests passing in the full run (§G, §H).
2. **D2 — Applying corrected 0020 to the already-migrated test database:** the runner matches by file hash, so re-running it would re-apply the whole file (index creation would collide). The exact delta between old and new 0020 is precisely two `CREATE INDEX` statements; these were applied directly (drop + recreate the two indexes) and the applied-hash row updated. Fresh-chain correctness is proven independently by the disposable pre-0020 → post-0020 migration test.
3. **D3 — Metadata wording (§E):** corrected as mandated; no DB-side stripping test existed to fix, and none was added.

## BLOCKERS

**None.** Every required gate is green (§F–§J). Phase 1 is validated with the corrected keyset index contract.

---

```
AUDIT LOG V1 PHASE 1:
VALIDATED / CLOSED

SHARED + DATABASE FOUNDATION:
COMPLETE

DB:
304 / 304 PASS

API:
1363 / 1363 PASS
(Phase-1 baseline: 102-file run observed 1363/1363 this session;
current full package incl. pre-existing Phase-2 audit tests: 1482 / 1482 PASS)

WEB:
1339 / 1339 PASS
(Phase-1 baseline tests all passed this session; current full package
incl. pre-existing out-of-order Phase-3 web work: 1368 / 1368 PASS;
103-file Phase-1 set run: 1344 / 1344 = 1339 + 5)

LATEST MIGRATION:
0020_neat_agent_brand

0021:
ABSENT

PERMISSIONS:
29

ROLE MAPPINGS:
55

STUDENT:
11

TEACHER:
18

ADMIN:
26

APPEND-ONLY:
ENFORCED

COMPOSITE ACTOR FK:
ENFORCED

KEYSET INDEX CONTRACT:
FULLY ALIGNED

ACTION FILTER INDEX:
(institution_id, action, created_at DESC, id DESC)

ACTOR FILTER INDEX:
(institution_id, actor_membership_id, created_at DESC, id DESC)

TARGET ENTITY FILTER INDEX:
(institution_id, target_entity, created_at DESC, id DESC)

PRIMARY ORDER INDEX:
(institution_id, created_at DESC, id DESC)

METADATA ALLOWLIST:
APPLICATION/SHARED VALIDATION OWNED

BULK TARGET MODEL:
VALID

DEPENDENCY DELTA:
+0 production
+0 development

PHASE 2:
NOT STARTED
(not started by this correction; pre-existing Phase-2 work from prior
sessions remains untouched in the tree — see D1)

NEXT SAFE STEP:
AUDIT LOG V1 PHASE 2 — DOMAIN INSTRUMENTATION + READ API
ONLY AFTER REVIEW
```

READY FOR AUDIT LOG V1 PHASE 1 REVIEW
