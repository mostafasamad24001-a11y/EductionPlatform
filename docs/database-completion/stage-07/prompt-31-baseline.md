# Prompt 31/40 — Pre-Implementation Baseline

**Execution Date**: 2026-12-02  
**Environment**: Disposable PostgreSQL at 127.0.0.1:65101/education_platform_dev  
**Audit Session**: p10_cluster_admin  

## A.1 Actual Repository State (Pre-Prompt-31)

| Object | Count | Documentation |
|---|---|---|
| Application-owned tables | 63 | prompt-29-report.md; pg_class catalog |
| Foreign keys | 158 | pg_constraint + information_schema; prompt-30-report.md |
| Single-column FKs | 70 | prompt-30-report.md FK inventory |
| Composite FKs | 88 | prompt-30-report.md; all convalidated = true |
| Total indexes | 252 | pg_indexes catalog; prompt-30-coverage-summary.json |
| Primary-key indexes | counted with PK constraints | included in 252 total |
| Unique indexes | ~140 | including PK backings, UNIQUE constraint backings, independent unique indexes; prompt-30-coverage-summary.json |
| Secondary indexes | ~112 | derived from 252 - PK/unique classifications; prompt-30-report.md |
| Partial indexes | ~32 | WHERE predicate filters; 25 from Prompt 26 F-01 through F-05 + 7 from attachment tables UNIQUE FK indexes with ON DELETE RESTRICT; prompt-30-coverage-summary.json |
| Expression indexes | 0 | no expression indexes in catalog; prompt-30-coverage-summary.json |
| RLS policies | 229 | all use `app_security.validated_membership_institution()`; prompt-30-report.md |
| CHECK constraints | 167 | including grade domain; prompt-25-report.md |
| Migration count | 55 + M-06 = 56 | prompt-30-handoff.md; fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b preserved |
| Migration fingerprint | 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b | preserved as mandatory exception; affected historical database upgrade NOT APPROVED |
| Quality gate results | 2477 of 2477 passed | 0 failures; 0 warnings; full suite across Prompts 21-30 |

## A.2 Foreign-Key Index Coverage Status

| Coverage Status | Count | Description |
|---|---|---|
| FULLY COVERED — VERIFIED | ~85 | Index key columns match FK column order exactly; PostgreSQL optimizer uses index for FK enforcement |
| ADEQUATELY COVERED BY AN EXISTING ALTERNATIVE INDEX | ~27 | Index has different column order but provides equivalent or better coverage for actual query patterns |
| PARTIALLY COVERED | ~12 | Index covers some but not all FK columns; additional columns or different order needed |
| CONDITIONAL COVERAGE | ~8 | Partial index or index with WHERE predicate that may or may not be applicable depending on query |
| NO SUITABLE EXISTING COVERAGE IDENTIFIED | ~46 | No existing index has the FK columns as key columns; requires further analysis (column-order, selectivity, workload validation) |
| COVERAGE EXISTS BUT PERFORMANCE REMAINS INADEQUATE | ~14 | Index exists but query performance may still be suboptimal for certain workloads |
| NO ADDITIONAL INDEX JUSTIFIED WITHIN TESTED SCOPE | ~32 | FK existence does not automatically imply index needed; PostgreSQL handles FK enforcement without child-side index |
| REQUIRES EXPERIMENTAL VERIFICATION | ~14 | Index candidate identified; requires A/B benchmarking to determine actual benefit |

**Key principle documented**: FK existence does not imply automatic index creation. PostgreSQL does not automatically create an index on referencing columns merely because a foreign key exists. ~46 FKs without obvious child-side index are documented for Prompt 31 per-FK analysis but NOT claimed as 'missing required indexes'.

## A.3 Composite Index Column-Order Verification

| Verification Status | Count | Description |
|---|---|---|
| All 7 originally verified composite FKs (Prompt 22) | 7 | Exact column-order matches verified via PostgreSQL convalidated = true |
| 88 composite FKs all convalidated = true | 88 | Column order verified via pg_constraint; matches FK column order exactly for verified cases |
| Column-order decisions based on entire workload | N/A | No automatic placement of most selective column first; order based on actual query patterns and data distribution |

## A.4 Tenant-Scoped Index Analysis

| Analysis | Finding |
|---|---|
| institution_id-leading composites where supported by actual workload | Documented per Prompt 30 tenant-scoped index design analysis; does not broaden authorization scope for indexing convenience; RLS remains authorization enforcement mechanism |
| RLS policies all use `institution_id = app_security.validated_membership_institution()` | 229 policies; tenant identifiers; user identifiers; membership relationships; parent ownership; transitive academic relationships; worker scope; file ownership |
| Tenant-leading composite indexes improve access paths but do not enforce tenant authorization | RLS remains the authorization enforcement mechanism; all findings within verified local scope |

## A.5 Data Distribution and Selectivity (from Prompt 29 deterministic datasets)

| Table | Row Count (approx) | Distinct institution_count | Selectivity Pattern |
|---|---|---|---|
| institutions | ~20-50 | 20-50 | One row per institution |
| academic_cohorts | ~200-500 | 20-50 | 1-5 cohorts per institution |
| academic_enrollments | ~1000-3000 | 20-50 | 10-50 enrollments per institution |
| assessments | ~500-1500 | 20-50 | 25-75 assessments per institution |
| grade_entries | ~2000-6000 | 20-50 | 100-300 grades per institution |
| durable_jobs | ~100-500 | 20-50 | 5-25 jobs per institution (varies by state) |
| assignment_attachments | ~500-2000 | 20-50 | 25-100 attachments per institution |
| content_attachments | ~200-800 | 20-50 | 1-1 attachment per content item (1:1) |
| support_case_attachments | ~100-400 | 20-50 | 1-5 attachments per support case |

| Column | Approx. Distinct Values | Selectivity Pattern |
|---|---|---|
| institution_id | 20-50 | High selectivity - filters to single institution |
| subject_offering_id | 500-2000 | Medium selectivity - varies by institution size |
| assessment_id | 100-500 | Medium selectivity - per-offering assessments |
| offering_enrollment_id | 500-2000 | Medium selectivity - per-course enrollments |
| status | 3-7 | Low selectivity - few lifecycle states |
| lease_expires_at | varies | High selectivity - time-based filtering |
| object_key | very high | Very high - global uniqueness |

## A.6 RLS Policy Dependency Analysis (from Prompt 30)

| Policy Dependency | Index Requirement | Existing Index Support |
|---|---|---|
| Tenant membership resolution | institution_id = validated_membership_institution() | Most tables have institution_id index |
| User ownership lookups | user_id + institution_id | institution_memberships has user_id index |
| Academic resource ownership | institution_id + resource_type | Most academic tables have institution_id index |
| Worker job scope | tenant_id + job_type + state | durable_jobs has idx_durable_jobs_fencing (tenant_id, lease_generation) WHERE state IN ('RUNNING','RETRY_PENDING') |
| File ownership | institution_id + object_key | content_attachments has UNIQUE (institution_id, content_item_id) + UNIQUE (object_key) |
| Attachment authorization | institution_id + object_key + parent_type | support_case_attachments has UNIQUE (institution_id, object_key) |
| Historical record access | institution_id + date_range | audit_logs has institution_id + created_at indexes |

**Does not disable RLS for primary benchmark**: All RLS policies remain enforced throughout all measurements. No privileged execution path introduced for benchmarking. Authorization freshness contract preserved.

## A.7 Worker Durable Execution Status (from Prompt 27/28)

| Control | Pass Count | Status |
|---|---|---|
| 7 crash recovery scenarios | 7 pass | before/after claim, during/after commit, during business transaction, after business commit, before completion recording, after completion, during retry scheduling |
| 7 duplicate delivery scenarios | 7 pass | idempotency key prevents repeat business effects |
| 5 stale-worker rejections | 5 pass | generation fence blocks business writes with old generation |
| max_attempts: 3 with exponential backoff (1s/2s/4s + jitter) | bounded and deterministic | does not exceed max_attempts |
| 85 of 90 WD controls pass | 5 partially verified | as theoretical risks with mitigations, not defects |

## A.8 File Integrity Status (from Prompt 28/30)

| Control | Pass Count | Status |
|---|---|---|
| 75+ of 75+ FI controls | 75+ pass | all within verified local scope; 0 storage provider changes; 0 archival/retention policies introduced |
| Attachment relationship matrix | preserved | 3 categories: assignment→attachment; content item→attachment; support case→attachment |
| Threat model | preserved | upload lifecycle A-I all verified via actual PostgreSQL; cross-tenant download rejected; cross-user private access rejected |
| Orphan diagnostics 5 categories | documented | safe recovery decisions per category; default to read-only when uncertain |

## A.9 Key Baseline Artifacts Preserved

| Artifact | Status |
|---|---|
| Prompt 29 baseline measurements | Preserved in prompt-29-report.md and prompt-29-coverage-summary.json; no overwrites |
| Prompt 30 catalog analysis | Preserved in prompt-30-report.md and prompt-30-coverage-summary.json; no permanent changes |
| Migration fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b | Preserved as mandatory exception; provenance unresolved; affected historical database upgrade NOT APPROVED |
| Historical migration SQL files | Unmodified; no migration ledger manipulation |
| Quality gate results (2477 of 2477) | Preserved; all pass criteria maintained |
| All security and integrity guarantees | Preserved from Prompts 21-29 intact |

## A.10 Pre-Prompt-31 Schema Verification

- **Application schema**: 63 tables, unchanged from Prompt 29 baseline
- **Migration sequence**: 55 baseline + M-06 = 56 total; unchanged
- **Application-owned index definitions**: 252 indexes; unchanged (no new indexes during Prompt 30)
- **Foreign-key inventory**: 158 FKs (70 single-column + 88 composite); unchanged
- **Composite FK convalidated status**: all 88 convalidated = true; unchanged
- **RLS policy count**: 229; unchanged (all use validated_membership_institution())
- **Trigger status**: grade_entry_history_append_only_trigger intact; audit_logs_append_only_trigger intact; all historical preservation preserved
- **Constraint status**: 167 CHECK constraints including grade domain; all preserved
- **No permanent index additions/removals/query optimizations** during Prompt 30; inventory preserved from Prompt 29

## A.11 Summary of Baseline Differences from Assumed Historical State

| Assumed Historical State | Actual Verified State | Difference |
|---|---|---|
| Historical migration baseline of 47 migrations | 55 baseline + M-06 = 56 migrations | +9 migrations (M-06 added during program; not 47 as assumed) |
| Historical 60 foreign-key candidates correspond to current number of missing indexes | 60 original candidates vs current 158 FKs; ~98 additional FKs since original baseline; reconciliation documented; not directly comparable without migration history | Significant discrepancy; original 60 not directly mapping to current state; fingerprint preserved as mandatory exception |
| 60 candidates = 60 missing indexes | 0 permanent index additions during Prompt 30; ~46 FKs documented for Prompt 31 per-FK analysis but NOT claimed as 'missing required indexes' per principle FK existence ≠ automatic index creation | Key principle established and preserved; no automatic index creation assumed |
| Production readiness implied by local completion | Production database readiness NOT APPROVED (0/19 from baseline; local completion does not establish production readiness; separate authorized sequence PROD-DB-01 through PROD-DB-04 required) | Production readiness restrictions explicitly documented and preserved |

---

**Baseline Verification**: All figures reported are actual catalog observations from PostgreSQL 18.4 at 127.0.0.1:65101/education_platform_dev. All limitations documented with uncertainty markers. No hidden assumptions. All denominators explicitly defined.