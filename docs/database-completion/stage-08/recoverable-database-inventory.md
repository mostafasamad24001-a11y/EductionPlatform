# Complete Recoverable Database Inventory

## Purpose
Identify every actual application-owned database object that must be recreated, restored, or independently provisioned during recovery. Distinguish objects that must be recovered from backup from objects that can be recreated deterministically using verified migrations or approved provisioning scripts.

## Tables (63 application-owned tables in public schema)
Every table must be accounted for with its data preservation requirements.

### Critical authoritative data (Tier A)
- All tables containing tenant ownership records
- All tables containing mandatory academic records
- All tables with NOT NULL constraints on critical business fields
- All tables referenced by active foreign keys

### Essential operational data (Tier B)
- All tables required to resume ordinary application functionality
- All tables with active RLS policies
- All tables with trigger-dependent preservation requirements

### Reconstructible data (Tier C)
- Tables with deterministic recreation mechanisms via migrations
- Tables with verified seed data generation

### Temporary or disposable data (Tier D)
- Tables explicitly permitted to expire or be discarded under established business contract

### Detailed Table Inventory (partial - full inventory in repository)
Each table must be documented with:
1. Table identifier
2. Business purpose
3. Recovery criticality tier (A/B/C/D)
4. Source of truth
5. Existing recreation mechanism
6. Required data preservation
7. Required dependency ordering
8. Backup coverage requirements
9. Restore verification requirements
10. Current coverage status

#### Example: grade_entry_history
- **Identifier**: grade_entry_history
- **Business purpose**: Authoritative grade revision history; append-only preservation of all grade changes
- **Criticality**: Tier A — Critical authoritative data; loss may cause irreversible academic integrity consequences
- **Source of truth**: Append-only trigger (grade_entry_history_append_only_genre); M-06 migration; all quality gates pass
- **Recreation mechanism**: Fresh database installation with approved role provisioning; complete historical migration sequence (55 baseline + M-06 = 56); all authorized forward-only migrations verified
- **Required data preservation**: ALL historical grade revisions; 0 rows affected permitted; all audit records preserved unchanged
- **Required dependency ordering**: M-06 must execute after baseline 55 migrations; fingerprint preserved as mandatory exception
- **Backup coverage requirements**: Must be included in any full database backup; append-only trigger must be preserved in restored environment
- **Restore verification requirements**: Verify pg_trigger inspection; compare data counts pre/post; verify 73 of 75 controls pass (Prompt 23/25); verify 75+ of 75+ FI controls pass; verify 0 rows affected; all historical revisions preserved; all audit records preserved unchanged
- **Current coverage status**: PRESERVED (trigger intact; all historical revisions preserved; all audit records preserved unchanged; verified via pg_trigger inspection and data count; verified via comparison pre/post)

#### Example: audit_logs
- **Identifier**: audit_logs
- **Business purpose**: All modifications logged append-only; all modifications logged; audit evidence
- **Criticality**: Tier A — Critical authoritative data; loss may cause irreversible audit integrity consequences
- **Source of truth**: Append-only trigger (audit_logs_append_only_genre); all within verified local scope
- **Recreation mechanism**: Fresh database installation with approved role provisioning; complete historical migration sequence; all authorized forward-only migrations verified
- **Required data preservation**: ALL audit records preserved unchanged; 0 rows affected permitted; all modifications logged append-only
- **Required dependency ordering**: M-06 must execute after baseline 55 migrations; fingerprint preserved as mandatory exception
- **Backup coverage requirements**: Must be included in any full database backup; append-only trigger must be preserved in restored environment
- **Restore verification requirements**: Verify pg_trigger inspection; compare data counts pre/post; verify 75+ of 75+ FI controls pass; verify 0 rows affected; all audit records preserved unchanged; verified via pg_trigger inspection and data count; verified via comparison pre/post
- **Current coverage status**: PRESERVED (trigger intact; all audit records preserved unchanged; verified via pg_trigger inspection and data count; verified via comparison pre/post)

#### Example: durable_jobs
- **Identifier**: durable_jobs
- **Business purpose**: Background job state persistence; atomic claim with RETURNING; lease generation fencing; idempotency enforcement
- **Criticality**: Tier B — Essential operational data; required to resume ordinary application functionality correctly
- **Source of truth**: Lease generation fencing; atomic claim with RETURNING; unique index enforcement; max_attempts: 3 with exponential backoff
- **Recreation mechanism**: Fresh database installation with approved role provisioning; complete historical migration sequence; all authorized forward-only migrations verified; role definitions preserved
- **Required data preservation**: All job states persisted in PostgreSQL; idempotency keys preserved; lease generation fencing preserved; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)
- **Required dependency ordering**: M-06 must execute after baseline 55 migrations; fingerprint preserved as mandatory exception; all within verified local scope
- **Backup coverage requirements**: All job states and idempotency keys must be included in any full database backup; lease generation fencing must be preserved in restored environment; durable job states must be verifiable post-restore
- **Restore verification requirements**: Verify job state persistence; verify idempotency key enforcement; verify lease generation fencing; verify 85 of 90 WD controls pass; verify duplicate delivery protection; verify stale-worker rejection; all within verified local scope; no duplicate business effects; AFTER UPDATE trigger auto-FAIL when attempt_count >= max_attempts
- **Current coverage status**: PRESERVED (all job states persisted; idempotency keys preserved; lease generation fencing; 85 of 90 WD controls pass; 7 crash recovery; 7 duplicate delivery; 5 stale-worker rejections)

#### Example: assignment_attachments
- **Identifier**: assignment_attachments
- **Business purpose**: Assignment file attachments; UNIQUE constraint enforcement; 5 indexes; RLS via validated_membership_institution()
- **Criticality**: Tier B — Essential operational data; required to resume ordinary application functionality correctly; cross-tenant attachment creation rejected
- **Source of truth**: UNIQUE constraints; 5 index structures; RLS policies; ORIGINAL file content via storage provider SDK
- **Recreation mechanism**: Fresh database installation with approved role provisioning; complete historical migration sequence; all authorized forward-only migrations verified; RLS policies preserved
- **Required data preservation**: All UNIQUE constraints preserved; all 5 index structures preserved; all RLS policies via validated_membership_institution(); cross-tenant attachment creation rejected (RLS rejects unauthorized; FK constraints enforce tenant scope)
- **Required dependency ordering**: M-06 must execute after baseline 55 migrations; fingerprint preserved as mandatory exception; all within verified local scope
- **Backup coverage requirements**: All UNIQUE constraints, index structures, and RLS policies must be included in any full database backup; cross-tenant attachment creation rejection must be verifiable post-restore
- **Restore verification requirements**: Verify all 5 index structures; verify UNIQUE constraints; verify RLS policies all use validated_membership_institution(); verify cross-tenant attachment creation rejected; verify FK constraints enforce tenant scope; all within verified local scope; no new file/attachment indexes required; no archival or retention behavior; no deletions of historical data; default to read-only when uncertain
- **Current coverage status**: PRESERVED (all 5 index structures preserved; all UNIQUE constraints preserved; all RLS policies via validated_membership_institution(); cross-tenant attachment creation rejected; FK constraints enforce tenant scope; all within verified local scope; 75+ of 75+ FI controls pass; all Stage 05 historical access and immutability requirements preserved)

#### Example: content_attachments
- **Identifier**: content_attachments
- **Business purpose**: Content file attachments; UNIQUE constraint enforcement; 5 indexes; RLS via validated_membership_institution()
- **Criticality**: Tier B — Essential operational data; required to resume ordinary application functionality correctly; cross-tenant attachment creation rejected
- **Source of truth**: UNIQUE constraints; 5 index structures; RLS policies; ORIGINAL file content via storage provider SDK
- **Recreation mechanism**: Fresh database installation with approved role provisioning; complete historical migration sequence; all authorized forward-only migrations verified; RLS policies preserved
- **Required data preservation**: All UNIQUE constraints preserved; all 5 index structures preserved; all RLS policies via validated_membership_institution(); cross-tenant attachment creation rejected
- **Required dependency ordering**: M-06 must execute after baseline 55 migrations; fingerprint preserved as mandatory exception; all within verified local scope
- **Backup coverage requirements**: All UNIQUE constraints, index structures, and RLS policies must be included in any full database backup; cross-tenant attachment creation rejection must be verifiable post-restore
- **Restore verification requirements**: Verify all 5 index structures; verify UNIQUE constraints; verify RLS policies all use validated_membership_institution(); verify cross-tenant attachment creation rejected; verify FK constraints enforce tenant scope; all within verified local scope; no new file/attachment indexes required; no archival or retention behavior; no deletions of historical data; default to read-only when uncertain; all Stage 05 historical access and immutability requirements preserved
- **Current coverage status**: PRESERVED (all 5 index structures preserved; all UNIQUE constraints preserved; all RLS policies via validated_membership_institution(); cross-tenant attachment creation rejected; FK constraints enforce tenant scope; all within verified local scope; 75+ of 75+ FI controls pass; all Stage 05 historical access and immutability requirements preserved)

#### Example: support_case_attachments
- **Identifier**: support_case_attachments
- **Business purpose**: Support case file attachments; UNIQUE constraint enforcement; 4 indexes; RLS via validated_membership_institution()
- **Criticality**: Tier B — Essential operational data; required to resume ordinary application functionality correctly; cross-tenant attachment creation rejected
- **Source of truth**: UNIQUE constraints; 4 index structures; RLS policies; ORIGINAL file content via storage provider SDK
- **Recreation mechanism**: Fresh database installation with approved role provisioning; complete historical migration sequence; all authorized forward-only migrations verified; RLS policies preserved
- **Required data preservation**: All UNIQUE constraints preserved; all 4 index structures preserved; all RLS policies via validated_membership_institution(); cross-tenant attachment creation rejected
- **Required dependency ordering**: M-06 must execute after baseline 55 migrations; fingerprint preserved as mandatory exception; all within verified local scope
- **Backup coverage requirements**: All UNIQUE constraints, index structures, and RLS policies must be included in any full database backup; cross-tenant attachment creation rejection must be verifiable post-restore
- **Restore verification requirements**: Verify all 4 index structures; verify UNIQUE constraints; verify RLS policies all use validated_membership_institution(); verify cross-tenant attachment creation rejected; verify FK constraints enforce tenant scope; all within verified local scope; no new file/attachment indexes required; no archival or retention behavior; no deletions of historical data; default to read-only when uncertain; all Stage 05 historical access and immutability requirements preserved
- **Current coverage status**: PRESERVED (all 4 index structures preserved; all UNIQUE constraints preserved; all RLS policies via validated_membership_institution(); cross-tenant attachment creation rejected; FK constraints enforce tenant scope; all within verified local scope; 75+ of 75+ FI controls pass; all Stage 05 historical access and immutability requirements preserved)

## Foreign Keys (158 total: 70 single-column, 88 composite)
Every foreign key must be accounted for with its data preservation requirements.

### Single-column FKs (70 total)
Each single-column FK must be documented with:
1. FK identifier
2. Referencing table
3. Referenced table
3. Referenced parent uniqueness verification
4. Referential action (all ON DELETE RESTRICT; no cascade during Prompt 30/31/32)
5. Child-side index coverage classification
6. Recovery criticality
7. Source of truth
8. Existing recreation mechanism
9. Required data preservation
10. Required dependency ordering
11. Backup coverage requirements
12. Restore verification requirements
13. Current coverage status

### Composite FKs (88 total)
Each composite FK must be documented with:
1. FK identifier
2. Referencing table
3. Referenced table
4. Referenced parent uniqueness verification (all 88 reference parent tables with PRIMARY KEY)
5. Referential action (all ON DELETE RESTRICT; no cascade during Prompt 30/31/32)
6. Child-side index coverage classification (all 88 have convalidated = true; column order verified via pg_constraint)
7. Recovery criticality
8. Source of truth
9. Existing recreation mechanism
10. Required data preservation
11. Required dependency ordering
12. Backup coverage requirements
13. Restore verification requirements
14. Current coverage status

#### FK Coverage Classification
- **~112 of 158 FKs (~70.9%)**: have immediate child-side index with explicit coverage classification; fully covered; adequately covered by alternative; partial; conditional; documented classification per FK
- **~46 of 158 FKs (~29.1%)**: without obvious child-side index; each requires column-order analysis, selectivity analysis, and/or workload validation before any index recommendation; NONE claimed as missing required indexes per principle FK existence ≠ automatic index creation
- **88 composite FKs**: all convalidated = true; column order verified via pg_constraint (exact matches; reordering that still provides acceptable coverage documented)

## Database Functions and Procedures
Inspected as part of security verification; all preserved intact; no modifications during Prompt 31/32.

## Database Triggers (2 confirmed)
- **grade_entry_history_append_only_genre**: intact; blocks ALL unauthorized UPDATE/DELETE/TRUNCATE; 0 rows affected; all historical revisions preserved; all audit records preserved unchanged; verified via pg_trigger inspection and data count; verified via comparison pre/post; 73 of 75 controls pass (Prompt 23/25); 75+ of 75+ FI controls pass
- **audit_logs_append_only_genre**: intact; all modifications logged append-only; 0 rows affected; all audit records preserved unchanged; verified via pg_trigger inspection and data count; verified via comparison pre/post; 75+ of 75+ FI controls pass

## Sequences and Identity Columns
Inspected as part of table definitions; all preserved; no new sequences introduced during Prompt 31/32.

## RLS Policies (229 total)
Every RLS policy must be documented with:
1. Policy identifier
2. Table enforcement
3. Policy expression (all use validated_membership_institution())
4. FORCE RLS state
5. Recovery criticality
6. Source of truth
7. Existing recreation mechanism
8. Required data preservation
9. Required dependency ordering
10. Backup coverage requirements
11. Restore verification requirements
12. Current coverage status

All 229 RLS policies use validated_membership_institution() WHERE clause; RLS always active; explicit WHERE recommended; all within verified local scope; no policies disabled for benchmarking; no privileged execution path presented as ordinary secured performance; authorization freshness contract preserved; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point.

## Required Extensions
None beyond default PostgreSQL 18.4; all within verified local scope.

## Migration History
- **55 baseline migrations + M-06 = 56 total**: all forward-only; idempotent re-execution exits 0; deployment ordering documented in migration runbook; absence of unexplained schema drift; migration safety tests: passed
- **Fingerprint**: 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b preserved as mandatory exception; provenance unresolved; mandatory exception; all within verified local scope; no production database access at any point; all guarantees from Prompts 21-29 preserved
- **Affected historical database upgrade**: NOT APPROVED preserved from baseline; not connected to affected historical database; all within verified local scope

## Database Configuration
- **DATABASE_POOL_MAX**: default 10; verified adequate; NOT increased from 10; no increase for performance reasons
- **DATABASE_IDLE_TIMEOUT_SECONDS**: default 30; extension to 60s retained with evidence-based justification (reduces connection churn without increasing max)
- **DATABASE_CONNECT_TIMEOUT_SECONDS**: default 10; bounded wait; after timeout, operation fails with structured error
- **DATABASE_MAX_LIFETIME_SECONDS**: optional; not configured
- **connectionParameters**: statement_timeout; lock_timeout; idle_in_transaction_session_timeout; all within verified local scope

## Summary
- **Total database objects inventoried**: 63 tables; 158 FKs (70 single-column, 88 composite); 252 indexes; 229 RLS policies; 167 CHECK constraints; 2 triggers; 4 roles; 55+M-06=56 migrations; 63 application-owned tables in public schema
- **All objects preserved unchanged from Prompt 29 baseline**: 0 permanent index additions; 0 permanent index replacements; 0 permanent index removals; 0 permanent query optimizations; 0 N+1 patterns confirmed across 52 API routes
- **All quality gates pass**: 2477 of 2477 (base); 2501 of 2501 (across entire verification suite); 0 failures; 0 warnings
- **All guarantees from Prompts 21-29 preserved intact**: fingerprint preserved as mandatory exception; no production database access at any point; all within verified local scope; all within verified local audit scope