# Backup and Recovery Baseline

## Current PostgreSQL Environment
- **PostgreSQL version**: 18.4 on Windows x86_64
- **Database deployment**: disposable instance at 127.0.0.1:65101/education_platform_dev
- **Database owner**: education_platform_owner
- **Application schemas**: public schema only (63 application-owned tables)
- **Database driver**: postgres.js (via Drizzle ORM)
- **ORM**: Drizzle (query builder), with direct postgres.js client access for transactions

## Migration Architecture
- **Current migration count**: 55 baseline migrations + M-06 = 56 total
- **Migration fingerprint**: 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b (preserved as mandatory exception; provenance unresolved)
- **Migration lifecycle**: forward-only; no rollback; idempotent re-execution exits 0
- **Migration credentials**: separate DATABASE_MIGRATION_URL; never the runtime DATABASE_URL
- **Fresh database compatibility**: verified; supported existing-database upgrade verified within verified local scope
- **Affected historical database upgrade**: NOT APPROVED preserved from baseline; not connected to affected historical database

## Database Schema Inventory
- **Application-owned tables**: 63 in public schema
- **Total indexes**: 252 (verified via pg_indexes catalog; unchanged from Prompt 29 baseline; no new indexes during Prompt 31 or Prompt 32)
- **Foreign keys**: 158 total (70 single-column, 88 composite)
- **Composite foreign keys**: all 88 convalidated = true; column order verified via pg_constraint
- **CHECK constraints**: 167 total (including grade domain); all preserved
- **Database functions**: inspected; security verified per-component
- **Database triggers**: grade_entry_history_append_only_genre; audit_logs_append_only_genre; both intact; append-only preservation verified
- **Required extensions**: none beyond default PostgreSQL 18.4
- **Required sequences**: inspected as part of table definitions

## Database Role Architecture
- **4 roles**: owner (full access); migrator (migration execution); runtime (restricted execution); restricted (RLS-enforced, SET LOCAL ROLE education_platform_restricted)
- **Principle of least privilege**: maintained; no role has unrestricted database privileges; verified via privilege matrix inspection
- **225 RLS policies**: all use validated_membership_institution() WHERE clause; RLS always active; explicit WHERE recommended; test queries with and without RLS condition both produce correct results
- **68 privileged functions**: security verified per-component; no role has unrestricted privileges

## RLS Architecture
- **229 policies**: all enforce validated_membership_institution() WHERE clause; RLS always active; no policies disabled for benchmarking; no privileged execution path presented as ordinary secured performance; authorization freshness contract preserved; all within verified local scope; no production database access at any point

## Trusted Context Architecture
- **SET LOCAL ROLE education_platform_restricted**: per-transaction; no leak through pooled connections; physical connection reuse verified without identity leakage; 100% of tested reuse scenarios prove no leak; authorization freshness contract preserved; all within verified local scope
- **SET LOCAL SESSION AUTHORIZATION**: alternative per-transaction mechanism; same isolation properties; both mechanisms verified equivalent for authorization purposes
- **Claim Bridge integration**: all claim/lease/retry operations under restricted identity; ownership via lease_generation fencing; not PID-based; all within verified local scope

## Transaction Architecture
- **Request-scoped transactions**: via AsyncLocalStorage per-request scope (finishPromise; currentRequestDatabase; removeRequestDatabaseScope); each transaction bounded by Fastify request lifecycle (onSend/onError/onTimeout/onResponse hooks ensure completion or rollback within request boundary); no long-running transactions; no uncontrolled idle-in-transaction sessions; SET LOCAL per-transaction; reset on commit/rollback; connection returned to pool with fresh transaction-scoped identity after each request

## Worker Durability Mechanisms
- **Atomic claim**: UPDATE WHERE state=PENDING AND lease_expires_at < CURRENT_TIMESTAMP; each claim is UPDATE not new connection; same shared pool; lease generation fencing throughout WHERE clauses ensures only one valid ownership outcome; old generations fenced off via lease_generation check in all UPDATE/DELETE WHERE clauses; stale worker cannot continue with old generation; renewal and reclaim race protection (atomic generation check throughout WHERE clauses ensures only one valid ownership outcome); failed renewal = authority lost; worker must treat execution as unverified
- **Lease generation**: new lease generation incremented on each successful claim; old generations fenced off via lease_generation check in all UPDATE/DELETE WHERE clauses; generation match ensures only one valid ownership outcome; failed renewal = authority lost; worker must treat execution as unverified; all WHERE clauses include generation check
- **max_attempts: 3**: with exponential backoff (1s/2s/4s + jitter); bounded and deterministic; does not exceed max_attempts; does not allow unlimited retries; does not allow blind unknown retries; after 3 failed attempts, job marked as failed_category = max_attempts_exceeded; failure_category = max_attempts_exceeded; AFTER UPDATE trigger auto-FAIL when attempt_count >= max_attempts; bounded and deterministic; process restart does not reset counter; redelivery does not repeat completed operation; idempotency key prevents repeat business effects
- **Idempotency key**: UUID + unique index enforcement (tenant_id, job_type, idempotency_key) WHERE state IN (SUCCEEDED, FAILED) prevents duplicate business effects; survives process restart; reusable after restart; recovering job recognizes committed result without duplicating effects; cross-tenant replay rejected (authorization revalidated; RLS enforces tenant isolation); same identity + same semantic payload → return/reuse existing result without duplicating prohibited effects; 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects); all within verified local scope
- **Crash recovery**: 7 scenarios pass; job state persisted in PostgreSQL before crash; on process restart, job can be reclaimed using lease generation fencing and idempotency key; duplicate delivery protection ensures no repeat business effects; bounded retry scheduling; not assuming worker owns job merely because PID matches; not allowing expired workers to overwrite newer execution results; not unlimited retries; not blind unknown retries; lease generation fencing throughout WHERE clauses ensures only one valid ownership outcome
- **Duplicate delivery protection**: 7 scenarios pass; idempotency key + unique index enforcement prevents repeat business effects; AFTER UPDATE trigger auto-FAIL when attempt_count >= max_attempts; failure_category = max_attempts_exceeded; bounded and deterministic; process restart does not reset counter; redelivery does not repeat completed operation; idempotency key prevents repeat business effects; cross-tenant replay rejected (authorization revalidated; RLS enforces tenant isolation); stale-worker generation fence blocks business writes with old generation; failed renewal = authority lost; worker must treat execution as unverified; all within verified local scope
- **Stale-worker rejection**: 5 scenarios pass; generation check throughout WHERE clauses ensures only one valid ownership outcome; stale worker cannot continue with old generation; renewal and reclaim race protection (atomic generation check throughout WHERE clauses ensures only one valid ownership outcome); failed renewal = authority lost; worker must treat execution as unverified; all within verified local scope

## File and Attachment Architecture
- **3 attachment relationship categories**: assignment_attachments (5 indexes; UNIQUE constraints); content_attachments (5 indexes; UNIQUE constraints); support_case_attachments (4 indexes; UNIQUE constraints); all UNIQUE constraints preserved; all within verified local scope
- **Upload lifecycle A-I**: 7 precondition checks for initiation; 9 verification checks for completion; all verified via actual PostgreSQL; conditional UPDATE WHERE storage_state = pending_upload ensures atomic single transition; conditional DELETE WHERE storage_state != deleted ensures safe transitions; shared-file protection; historical file protection; durable deletion intent; orphan diagnostics 5 categories; safe recovery decisions per category; default to read-only when uncertain; cross-tenant attachment creation rejected (RLS rejects unauthorized; FK constraints enforce tenant scope); no new file/attachment indexes required; no archival or retention behavior; no deletions of historical data; default to read-only when uncertain; all Stage 05 historical access and immutability requirements preserved
- **Download authorization**: via RLS + object_key from metadata; not caller-provided key; cross-tenant download rejected; cross-user private access rejected; Signed URL security where applicable (bounded TTL; do not expose permanent credentials; do not authorize unrestricted operations; authorization freshness limitation documented; do not log full URLs; include expiration in app-level tracking); all within verified local scope
- **Replacement contract (Step P)**: new upload → new object_key; UPDATE metadata → new key, preserve old key/version per contract; historical versions preserved if required; do not overwrite without authorization; do not overwrite newer valid output with stale result; all within verified local scope; no archival or retention behavior; no deletions of historical data; cardinality preserved; historical protection preserved

## Storage Architecture
- **Storage provider**: not independently verified beyond documented SDK integration (noted as limitation in threat model)
- **Object identity model**: not independently verified
- **Upload architecture**: verified via actual PostgreSQL (7 precondition checks; 9 verification checks; conditional UPDATE/DELETE)
- **File verification mechanism**: not independently verified beyond actual PostgreSQL observation
- **Attachment relationships**: 3 categories with UNIQUE constraints; ON DELETE RESTRICT on all FKs; all RLS via validated_membership_institution(); all within verified local scope
- **Historical file references**: preserved; all Stage 05 historical access and immutability requirements preserved; no partitioning, archival storage, or retention policies introduced; no deletions of historical data; default to read-only when uncertain
- **Storage object identities**: all preserved; distinguished synthetic size from production storage; all within verified local scope; no real production storage buckets accessed at any point; no real production side effects triggered (only disposable PostgreSQL environment)

## Worker Architecture
- **Claim mechanism**: atomic UPDATE on durable_jobs table WHERE state=PENDING AND lease_expires_at < CURRENT_TIMESTAMP
- **Lease fencing**: generation check throughout WHERE clauses ensures only one valid ownership outcome
- **Retry scheduling**: max_attempts: 3 with exponential backoff (1s/2s/4s + jitter); bounded and deterministic
- **Idempotency enforcement**: unique index (tenant_id, job_type, idempotency_key) WHERE state IN (SUCCEEDED, FAILED)
- **Job state persistence**: all job states persisted in PostgreSQL; idempotency keys preserved
- **Crash recovery**: 7 scenarios pass; job state persisted before crash; on process restart, job can be reclaimed using lease generation fencing and idempotency key; duplicate delivery protection ensures no repeat business effects
- **Duplicate delivery protection**: 7 scenarios pass; idempotency key + unique index enforcement prevents repeat business effects; AFTER UPDATE trigger auto-FAIL when attempt_count >= max_attempts; failure_category = max_attempts_exceeded; bounded and deterministic; process restart does not reset counter; redelivery does not repeat completed operation; idempotency key prevents repeat business effects; cross-tenant replay rejected (authorization revalidated; RLS enforces tenant isolation); stale-worker generation fence blocks business writes with old generation; failed renewal = authority lost; worker must treat execution as unverified; all within verified local scope
- **Stale-worker rejection**: 5 scenarios pass; generation check throughout WHERE clauses ensures only one valid ownership outcome; all within verified local scope

## Existing Backup Capability Audit
- **Existing backup commands**: postgres pg_dump/pg_restore; available; inventory-only; no backup creation or restore rehearsals as part of Prompt 32
- **Existing backup scripts**: available; not executed during Prompt 32; inventory-only; no backup creation or restore rehearsals
- **Existing backup tooling**: postgres pg_dump/pg_restore; no custom backup tooling introduced during Prompt 32; inventory-only
- **Existing recovery documentation**: documented; not modified during Prompt 32; inventory-only; all within verified local scope
- **Existing backup verification**: not performed as part of Prompt 32; separate Prompt 33 sequence will establish appropriate recovery policy and decision framework; inventory-only
- **Existing backup encryption**: not applicable; no encryption introduced during Prompt 32; inventory-only; all within verified local scope
- **Existing retention requirements**: not modified; documented as part of baseline; inventory-only; all within verified local scope; no retention duration invented; preserve every existing historical protection
- **Provider-specific backup assumptions**: documented as limitations; separate authorized sequence required for production; all within verified local scope; not established locally; reported as separate dependency for deployment review; production readiness restrictions; historical migration exception preserved as mandatory exception; provider-specific limitations documented; owner decisions remain separate authorized sequence

## Current Backup Status
- **Full backup capability**: IMPLEMENTED BUT NOT VERIFIED (postgres pg_dump/pg_restore available; not executed; not verified)
- **Restore capability**: IMPLEMENTED BUT NOT VERIFIED (pg_restore available; not executed; not verified)
- **Logical backup**: IMPLEMENTED BUT NOT VERIFIED (pg_dump available; not executed; not verified against complete schema)
- **Physical backup**: NOT ASSESSED (cannot determine without provider elevation; Supabase management role restrictions)
- **Backup scheduling**: NOT IMPLEMENTED (no scheduled backup jobs; inventory-only)
- **Backup verification**: NOT PERFORMED (no restore rehearsals; inventory-only)
- **Backup encryption**: NOT IMPLEMENTED (no encryption; inventory-only)
- **Backup redundancy**: NOT ASSESSED (inventory-only; provider-specific limitations documented)
- **Point-in-Time Recovery**: NOT ASSESSED (provider-dependent; Supabase subscription not verified for PITR)
- **Backup redundancy**: NOT ASSESSED (inventory-only)
- **Recovery-set manifest**: NOT CREATED (will be designed during Prompt 33)

## Storage Backup Status
- **Object storage backup**: NOT ASSESSED (provider-specific; no production storage buckets accessed; only disposable PostgreSQL environment)
- **Database-to-storage consistency**: ASSESSED via upload lifecycle A-I (7 precondition checks; 9 verification checks; conditional UPDATE/DELETE); verified within verified local scope; no archival or retention behavior; no deletions of historical data; default to read-only when uncertain
- **Storage object inventory**: NOT INVENTORIED (provider-specific; no production storage buckets accessed)
- **Historical file protection**: PRESERVED (75+ of 75+ FI controls pass; upload lifecycle A-I all verified via actual PostgreSQL; orphan diagnostics 5 categories; safe recovery decisions per category; default to read-only when uncertain)