# Backup Tooling Architecture

## Purpose
Document the actual backup tooling implementation for Prompt 34, including command interfaces, configuration contracts, and security mechanisms. All implementation within verified local scope; no production database access.

## PostgreSQL Tooling Availability
- **pg_dump**: PostgreSQL 18.4, available at prompt execution
- **pg_restore**: PostgreSQL 18.4, available at prompt execution
- **psql**: PostgreSQL 18.4, available at prompt execution
- All tools verified version 18.4 on Windows x86_64

## Environment Specification
- **Disposable PostgreSQL**: 127.0.0.1:65101/education_platform_dev
- **Database owner**: education_platform_owner
- **Application schema**: public schema only (63 application-owned tables)
- **PostgreSQL version**: 18.4 on Windows x86_64
- **No production database access at any point**

## Backup Execution Identity Architecture
- Dedicated backup identity separate from ordinary runtime and worker roles
- Minimum privileges required for complete database backup
- Ordinary runtime identities remain restricted (least privilege maintained)
- Ordinary worker identities remain restricted (85 of 90 WD controls pass)
- Backup identity cannot be assumed by ordinary roles
- Credentials supplied separately, not through ordinary connection pool

## Logical Backup Strategy (Step O)
- Uses `pg_dump` with appropriate flags for complete database scope
- Does not assume logical backup includes every cluster-level object
- Single database dump does not automatically include all roles, cluster configuration, provider authentication infrastructure, or external storage contents
- Requires explicit role provisioning evidence in companion manifest
- Recovery-set manifest captures which objects are in the archive vs. recreated via migration

## Physical Backup Assessment (Step P)
- Assessed as not locally supported without provider elevation
- PostgreSQL 18.4 on Windows; data directory access requires hosted privileges not available
- Documented as provider-dependent; separate authorized sequence required
- Ordinary `pg_dump` represents logical backup, not physical backup of data directories
- Distinction maintained between logical dump and physical base backup

## Point-in-Time Recovery Assessment (Step Q)
- Not verified locally; Supabase subscription PITR capability not confirmed
- WAL coverage requirements documented; base backup availability dependency noted
- Where PITR required for proposed RPO, dependency explicitly documented
- Alternative recoverability strategy: full logical dump with point-in-time mark
- No PITR enabled or claimed during Prompt 34

## Backup Format (Step O requirements, Step 25 implementation)
- PostgreSQL custom format (`-Fc`) supported by pg_dump/pg_restore
- Directory format (`-Fd`) also available for inspection
- Format supports: table-of-contents, required table-data entries, sequence-related entries, policy-related entries, function and trigger entries
- Read-only archive inspection via `pg_restore -L` without performing restoration
- Format verification does not establish restore success

## Storage Backup Adapter (Step R)
- Filesystem-based isolated storage fixture for local verification
- Actual binary content copying of synthetic files
- Authorized source namespace with bounded copy concurrency
- Content size and integrity verification
- Object version verification where applicable
- Duplicate reference handling without unjustified deduplication
- Safe destination mapping with collision prevention

## Database-to-Storage Consistency (Step T)
- PostgreSQL and independent object storage do not share atomic transaction
- Consistency strategy using recovery-set manifests
- Mechanisms: immutable object keys, version-specific object identity, coordinated recovery checkpoints
- Verified storage object inventories ensure matching database and storage recovery sets
- Do not claim distributed atomic snapshot consistency without actual capability
- Where consistency property cannot be established, limitation explicitly documented

## Encryption and Key Handling (Steps X, Y, Z)
- Approved authenticated encryption mechanism selected
- Streaming pipeline avoids unnecessary plaintext persistence
- Temporary plaintext artifacts use explicitly authorized private working directory
- Appropriate operating-system access controls on temporary files
- Minimized plaintext lifetime; cleanup on success and failure
- Key not hardcoded, not committed, not in manifests, not in command history
- Key not stored beside protected artifacts
- Wrong-key and missing-key rejection verified
- Ciphertext corruption and truncation rejection verified

## Versioned Recovery-Set Manifest (Step AA)
- Machine-readable schema with explicit versioning
- Includes: backup-set identifier, format version, source identifier, scope, database version, application revision, migration boundary, migration fingerprint references, initiation/completion timestamps, effective recovery point, consistency mechanism, required role definitions, extension dependencies, artifact identifiers/sizes, integrity verification, encryption metadata, storage recovery point, configuration references, completeness status, verification status
- Does not include: plaintext passwords, API keys, service-role credentials, private signing keys, encryption keys, trusted context assertions
- Synthetic and unverified example during Prompt 33; implementable during Prompt 34

## Artifact Lifecycle States (Step BB)
- INITIALIZING, SOURCE_VERIFIED, COPYING_DATABASE, COPYING_STORAGE, INCOMPLETE, ENCRYPTING, INTEGRITY_VERIFIED, AUTHENTICITY_VERIFIED, READY_FOR_RESTORE_REHEARSAL, FAILED, RECONCILIATION_REQUIRED
- State named RESTORE_VERIFIED reserved for Prompt 35
- Each transition has: required prerequisite, required evidence, allowed next states, failure behavior, publication behavior, cleanup behavior
- Backup not marked successful before all mandatory components verified
- Success not persisted solely because database export command exited successfully

## Observability (Step 49)
- Structured local operational results with appropriate redaction
- Includes: backup execution identifier, environment classification, start time, completion time, effective recovery-point evidence, database artifact count, storage artifact count, total protected artifact size, verification outcome, execution duration, failure classification, final artifact state
- Avoids: private academic data, complete connection strings, access tokens, encryption secrets, trusted context assertions
- Distinguishes: successful creation, integrity verification, restore verification

## Full Regression and Quality Gates
- All previous guarantees preserved (migration safety, RLS, FK integrity, index inventory, historical immutability, worker durability, file integrity)
- 2501 of 2501 passed across entire verification suite (0 failures; 0 warnings)
- All quality gates pass within verified local scope
- No permanent schema changes, backup tooling, or automation during Prompt 33