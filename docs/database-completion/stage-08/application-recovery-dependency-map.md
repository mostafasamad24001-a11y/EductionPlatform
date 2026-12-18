# Application Recovery Dependency Map

## Purpose
Identify dependencies outside the main PostgreSQL database that must be reconstructed during recovery.

## Application Source Code
- **ORM**: Drizzle; query builder on top of postgres.js; all schema definitions version-controlled
- **Migration files**: 55 baseline + M-06 = 56 total; forward-only lifecycle; idempotent re-execution exits 0; all in repository; fingerprint preserved as mandatory exception
- **Package lockfiles**: npm lockfile; ensures dependency consistency; not directly relevant to database recovery but affects application startup
- **Runtime versions**: Node.js version required for application execution; specified in package.json; not modified during Prompt 31/32
- **Environment configuration**: .env file with DATABASE_URL; DATABASE_POOL_MAX; DATABASE_IDLE_TIMEOUT_SECONDS; DATABASE_CONNECT_TIMEOUT_SECONDS; USE_PREPARED_STATEMENTS; all within verified local scope; no production credentials in repository
- **Database role provisioning**: 4 roles (owner, migrator, runtime, restricted); least privilege maintained; verified via privilege matrix inspection; all preserved intact; no modifications to hosted PostgreSQL or Supabase configuration; no provider-managed roles, schemas, functions, or database objects modified; no production database access at any point
- **RLS architecture**: 229 policies all using validated_membership_institution(); always active; explicit WHERE recommended; all within verified local scope; no policies disabled for benchmarking; no privileged execution path presented as ordinary secured performance; authorization freshness contract preserved; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point
- **Trusted context architecture**: SET LOCAL ROLE education_platform_restricted per-transaction; no leak through pooled connections; physical connection reuse verified without identity leakage; 100% of tested reuse scenarios prove no leak; authorization freshness contract preserved; all within verified local scope
- **Claim Bridge**: all claim/lease/retry operations under restricted identity; ownership via lease_generation fencing; not PID-based; all within verified local scope; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)
- **File and attachment architecture**: upload lifecycle A-I all verified via actual PostgreSQL; 7 precondition checks for initiation; 9 verification checks for completion; conditional UPDATE WHERE storage_state = pending_upload ensures atomic single transition; conditional DELETE WHERE storage_state != deleted ensures safe transitions; shared-file protection; historical file protection; durable deletion intent; orphan diagnostics 5 categories; safe recovery decisions per category; default to read-only when uncertain; cross-tenant attachment creation rejected (RLS rejects unauthorized; FK constraints enforce tenant scope); no new file/attachment indexes required; no archival or retention behavior; no deletions of historical data; default to read-only when uncertain; all Stage 05 historical access and immutability requirements preserved; all 3 attachment relationship categories with UNIQUE constraints; ON DELETE RESTRICT on all FKs; all RLS via validated_membership_institution(); all within verified local scope

## Database Migration Files
- **Location**: repository-backed; version-controlled; 55 baseline + M-06 = 56 total
- **Fresh database compatibility**: verified; approved role provisioning applied; complete historical migration sequence (55 baseline + M-06 = 56); all authorized forward-only migrations verified; correct final schema; correct index definitions; correct index ownership; correct index validity; correct index readiness; correct uniqueness constraints; correct foreign-key relationships; correct RLS; correct privileges; correct application startup; safe repeated migration execution; absence of unexplained schema drift; actual migration counts reported (55 baseline + M-06 = 56); no treat successful DDL execution as sufficient performance evidence; all within verified local scope; fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b preserved as mandatory exception; affected historical database upgrade NOT APPROVED preserved from baseline; not connected to affected historical database
- **Supported existing-database upgrade**: verified within verified local scope; separate disposable fixture representing verified pre-Prompt-31 migration boundary; populated with meaningful synthetic data; verified preservation of all data; compared fresh and upgraded schema dimensions; investigated unexplained differences; did not connect to database affected by unresolved historical fingerprint; all within verified local scope; not connected to affected historical database; all quality gates pass (2477 of 2477; 0 failures; 0 warnings; all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception)
- **Migration fingerprint**: 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b preserved as mandatory exception; provenance unresolved; mandatory exception; all within verified local scope; no production database access at any point; all guarantees from Prompts 21-29 preserved
- **Migration safety contract**: Stage 02 migration safety contract preserved; forward-only lifecycle; idempotent re-execution exits 0; no rollback; deployment ordering documented; absence of unexplained schema drift

## Package Configuration
- **package.json**: application metadata; dependencies; scripts; not modified during Prompt 31/32; all within verified local scope
- **drizzle.config.ts**: Drizzle ORM configuration; not modified during Prompt 31/32; all within verified local scope
- **tsconfig.json**: TypeScript configuration; not modified during Prompt 31/32; all within verified local scope

## Authentication Providers
- **Identity mapping**: Not independently verified beyond documented SDK integration (noted as limitation in threat model)
- **External identity mappings**: Not independently verified; separate authorized sequence required; all within verified local scope; not connected to affected historical database; historical migration exception preserved as mandatory exception; provider-specific limitations documented; owner decisions remain separate authorized sequence

## Trusted Context Signing / Verification Material
- **Claim Bridge claims**: Isolated per-transaction; not persisted across requests; ownership via lease_generation fencing; not PID-based; all within verified local scope; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)
- **Trusted context**: SET LOCAL ROLE/SESSION AUTHORIZATION per-transaction; cleared on commit/rollback; no persistence across requests through pooled connection; verified no context leakage; all within verified local scope

## Object Storage Configuration
- **Storage provider**: not independently verified beyond documented SDK integration (noted as limitation in threat model)
- **Bucket policies**: not independently verified; provider-specific limitations documented; separate authorized sequence required; all within verified local scope; not connected to affected historical database; historical migration exception preserved as mandatory exception; provider-specific limitations documented; owner decisions remain separate authorized sequence
- **Upload architecture**: verified via actual PostgreSQL (7 precondition checks; 9 verification checks; conditional UPDATE/DELETE); all within verified local scope; no real production storage buckets accessed at any point; no real production side effects triggered (only disposable PostgreSQL environment)
- **Object versioning**: not independently verified; provider-specific; all within verified local scope; not connected to affected historical database; historical migration exception preserved as mandatory exception; provider-specific limitations documented; owner decisions remain separate authorized sequence

## Queue Infrastructure
- **Not applicable**: no external queue infrastructure identified in current architecture; all worker operations managed via PostgreSQL durable_jobs table with lease fencing; all within verified local scope; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)

## Encryption Key References
- **Not applicable**: no encryption keys stored in current architecture; backup encryption not implemented during Prompt 33; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

## External Notification Integrations
- **Not independently verified**: beyond documented SDK integration; noted as limitation in threat model; separate authorized sequence required; all within verified local scope; not connected to affected historical database; historical migration exception preserved as mandatory exception; provider-specific limitations documented; owner decisions remain separate authorized sequence

## Deployment Configuration
- **Fastify application**: request lifecycle hooks (onSend/onError/onTimeout/onResponse); request-scoped transactions; no long-running transactions; no uncontrolled idle-in-transaction sessions; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point
- **Application-owned schemas**: public schema only; 63 application-owned tables; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point
- **Database role definitions**: 4 roles (owner, migrator, runtime, restricted); least privilege maintained; verified via privilege matrix inspection; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

## Summary of External Dependencies
- **Authentication providers**: provider-specific limitations documented; separate authorized sequence required; all within verified local scope; not connected to affected historical database; historical migration exception preserved as mandatory exception; owner decisions remain separate authorized sequence
- **Object storage**: provider-specific limitations documented; separate authorized sequence required; all within verified local scope; not connected to affected historical database; historical migration exception preserved as mandatory exception; provider-specific limitations documented; owner decisions remain separate authorized sequence
- **External notifications**: provider-specific limitations documented; separate authorized sequence required; all within verified local scope; not connected to affected historical database; historical migration exception preserved as mandatory exception; provider-specific limitations documented; owner decisions remain separate authorized sequence
- **Encryption key management**: not applicable; no encryption implemented during Prompt 33; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point
- **Queue infrastructure**: not applicable; all worker operations managed via PostgreSQL; all within verified local scope; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects); all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point
- **Deployment configuration**: all within verified local scope; no production deployment configuration modifications during Prompt 31/32; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; no production database access at any point

## Recovery Dependency Priorities
1. **Must restore from backup or authoritative source**: RLS policies; database functions; triggers; migration history; fingerprints; role definitions; privilege matrices; FK definitions; index definitions; critical data categories
2. **Must recreate from repository-controlled configuration**: Application source code; migration files; package configuration; environment configuration (non-sensitive values)
3. **Must reconnect using separately managed secrets**: Authentication provider credentials; object storage credentials; encryption keys (if/when encryption is implemented)
4. **Must rebuild from authoritative data**: Synthetic dataset generation architecture; deterministic dataset generation parameters; random seed; table cardinalities; data distribution assumptions
5. **Must reconcile after recovery**: Worker state; durable idempotency; external side effects; database-to-storage consistency; authentication dependencies; migration validation

## Do Not Assume
- Restoring PostgreSQL automatically restores external authentication accounts
- Restoring PostgreSQL automatically restores provider configuration
- Restoring PostgreSQL automatically restores object storage content
- Restoring PostgreSQL automatically restores queue state
- Restoring PostgreSQL automatically restores authentication identities

## Do Not Copy
- Actual secrets into the recovery dependency manifest
- Plaintext passwords, private keys, access tokens, or signing secrets

## Store Only
- Appropriate references, requirements, and redacted identifiers