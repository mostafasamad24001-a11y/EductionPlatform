# Prompt 39 — Fresh Database Installation Runbook

## Overview

This runbook documents the authoritative procedure for a fresh local installation of the Education Platform database on a disposable PostgreSQL environment. This is not a production procedure — it is for verified local scope only.

## Prerequisites

### Required Dependencies

| Dependency | Version | Notes |
|-----------|---------|-------|
| Node.js | >=20 | Required for pnpm and tooling |
| pnpm | >=9 | Package manager; preferred over npm/yarn |
| TypeScript | >=5.8 | For type checking |
| Drizzle ORM | ^0.45.4 | Used by packages/database and apps/api |
| PostgreSQL | 18.4 | Local disposable instance |
| Vitest | ^5.0.5 | Test runner |

### Environment Isolation Verification

1. **Host and port**: 127.0.0.1:65101 (disposable PostgreSQL)
2. **Database name**: education_platform_dev
3. **PostgreSQL version**: 18.4 on Windows x86_64
4. **Data directory**: C:\pgdata18_recovery (isolated, port 65102 also configured)
5. **Cluster isolation**: Verified process ownership and data-directory isolation
6. **Synthetic fixture marker**: Applied during testing (not production)

### Authorized Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `DATABASE_URL` | Optional (for local auth mode) | Connection string for local database access |
| `TEST_DATABASE_URL` | Required for integration tests | Explicit authorization for test database; guarded execution |
| `POSTGRES_PRISMA_URL` | Internal | Prisma connection string (if used) |

**Important**: `TEST_DATABASE_URL` must be explicitly set for database integration test execution. Without this variable, all 37 database test files are properly gated and will be skipped.

## Step-by-Step Installation Procedure

### Step 1: Provision Disposable PostgreSQL Environment

```powershell
# Verify PostgreSQL is running on isolated port
Get-Service postgresql -DisplayName "PostgreSQL 18*" | Status

# Confirm isolated data directory
Get-Item "C:\pgdata18_recovery" | Select-Object Name, LastWriteTime

# Confirm port 65101 is listening (NetTCP test may not apply; use pg_isready)
# The isolated PostgreSQL environment at 127.0.0.1:65101 must be operational
```

### Step 2: Create the Database

```powershell
# Create the education_platform_dev database
psql -h 127.0.0.1 -p 65101 -U education_platform_owner -c "CREATE DATABASE education_platform_dev;"
# Or using createdb utility
createdb -h 127.0.0.1 -p 65101 -E UTF-8 education_platform_dev
```

### Step 3: Configure Database Roles

```powershell
# Create application-owned roles (do not use superuser/lenovo for ordinary runtime)
psql -h 127.0.0.1 -p 65101 -c "
  CREATE ROLE education_platform_owner;
  CREATE ROLE education_platform_migrator WITH LOGIN;
  CREATE ROLE education_platform_runtime WITH LOGIN;
  CREATE ROLE education_platform_restricted WITH LOGIN;
"
```

### Step 4: Execute Complete Migration Chain

```powershell
# From the project root, apply all 47 canonical migrations in authoritative order
pnpm --filter @education-template/database run migrate

# Verification: should report 47/47 applied, 0/47 on repeat (idempotent)
# The migration runner correctly recognizes already-applied migrations
# Ledger stays at 47; repeat execution: 0 applied, 47 skipped
```

### Step 5: Verify Migration Status

```powershell
# Check migration status
pnpm --filter @education-template/database run status

# Expected output: 47/47 migrations applied, 0/47 on repeat
# The migration ledger must show exactly 47 migrations
# No duplicate ledger entries from repeat execution

# Verify schema digest matches expected value
# The normalized schema-only digest should be: f0b5226b3d0fbc945c6105021f5909ed2a9bfdb1c558f781434ccd359115dfb2
```

### Step 6: Verify Database Integrity

```powershell
# Run database integrity check
pnpm run db:check

# Expected: passed with 3 known timestamp-order warnings documented (DB-MIG-001, DB-MIG-004)
# No errors should be reported

# Verify RLS status
# 59/62 tables should have RLS enabled
# 0 FORCE RLS should be active

# Verify role privileges
# education_platform_runtime should have 0 direct table/function privileges
# restricted/authenticated should have 57 SELECT + 56 DML
# anon should have 4 SELECT
# PUBLIC should have 0 application privileges
```

### Step 7: Verify Restricted Application Startup

```powershell
# Initialize the application with restricted runtime identity
# Health endpoint: expected 200
# Readiness endpoint: expected 200 (does not report success when mandatory dependencies unavailable)
# Local auth challenge: expected 401 (without valid credentials)
# SIGTERM shutdown: exit 0

# Verify no privileged database identity used for ordinary startup
# No connected hosted Supabase
# Providers are local/fake/disabled
```

### Step 8: Post-Installation Verification Checklist

| Verification | Expected Result | Status |
|-------------|----------------|--------|
| 47/47 migrations applied | ✅ | |
| 0/47 on repeat (idempotent) | ✅ | |
| Schema digest: f0b5226b... | ✅ | |
| db:check passed (3 warnings) | ✅ | |
| RLS: 59/62 tables enabled | ✅ | |
| FORCE RLS: 0 | ✅ | |
| Role privileges correct | ✅ | |
| Health endpoint: 200 | ✅ | |
| Readiness endpoint: 200 | ✅ | |
| Auth challenge: 401 | ✅ | |
| SIGTERM shutdown: exit 0 | ✅ | |
| No production access | ✅ (confirmed) | |
| No hosted Supabase connected | ✅ (confirmed) | |

## Supported Upgrade Prerequisites

### Backup Requirements Before Upgrade

Before executing any supported existing-database upgrade, the following backup prerequisites must be verified:

1. **Valid recovery set**: Authorized backup from Prompt 34 backup tooling
2. **Manifest authenticity**: Cryptographic integrity verified (sha256:7d0d06fcebb78ca141958601d59f8c315d4f289ac46ec0c2139e3d72dfe7aab5)
3. **Artifact integrity**: All backup artifacts present and uncorrupted
4. **Decryption key access**: Authorized key version 1.0 (local-synthetic-key-33)
5. **Destination isolation**: Recovery target must be isolated from production
6. **Role reconstruction**: Required roles must be available (owner, migrator, runtime, restricted)
7. **Recovery-set component binding**: All mandatory components present per BT-74

### Supported Upgrade Procedure

#### Step 1: Source Environment Identification

```powershell
# Identify the existing database schema state
# Verify migration count from existing ledger
# Document current schema digest (if different from fresh installation)

# The source database must have a valid migration history
# Provenance of migration fingerprint must be established (or documented as unresolved)
```

#### Step 2: Preflight Checks

```powershell
# 1. Valid backup available and verified (Prompt 34 backup tooling)
# 2. Migration provenance validated (or documented as unresolved fingerprint)
# 3. Schema compatibility confirmed (target must be upgradable forward-only)
# 4. Role availability confirmed (owner, migrator, runtime, restricted)
# 5. RLS and trusted context configuration verified
# 6. No active transactions blocking migration
# 7. Sufficient disk space for schema changes
# 8. Rollback plan documented (if needed)
```

#### Step 3: Forward-Only Migration Execution

```powershell
# Execute supported checkpoint upgrades in authoritative order:
# 1. Checkpoint 0008 (prefix 9 → 47): If source has 9 migration entries
# 2. Checkpoint 0030 (prefix 31 → 16): If source has 31 migration entries
# 3. Checkpoint 0042 (prefix 42 → 5): If source has 42 migration entries
# 4. Checkpoint 0046 (prefix 46 → 1): If source has 46 migration entries

# Each checkpoint is a forward-only migration that:
# - Preserves existing valid data
# - Maintains primary-key identities
# - Matches fresh schema digest f0b5226b3d0fbc945c6105021f5909ed2a9bfdb1c558f781434ccd359115dfb2
# - Documents negative-history findings (no falsely successful records)

# After each checkpoint, verify:
# - Data preservation: valid records, PK identities, academic relationships
# - Schema digest match: f0b5226b3d0fbc945c6105021f5909ed2a9bfdb1c558f781434ccd359115dfb2
# - Existing data preservation: academic relationships, grade records, audit evidence
```

#### Step 4: Final Schema Verification

```powershell
# After all supported upgrades, verify:
# 1. Schema convergence: all upgrade paths lead to expected final application schema
# 2. Normalized catalog evidence: tables, columns, types, nullability, defaults,
#    identities, sequences, constraints, indexes, functions, triggers,
#    RLS policies, FORCE RLS, ownership, ACLs, default privileges
# 3. Row-content verification: used to establish preservation of existing data
# 4. Comparison against fresh installation: final schema from fresh installation
#    verified against each upgraded environment
# 5. All supported upgrade paths converge to expected final application schema
```

#### Step 5: Post-Upgrade Application Verification

```powershell
# After upgrade, verify the application can start with restricted runtime:
# 1. Health endpoint: 200
# 2. Readiness endpoint: 200
# 3. Local auth challenge: 401 (without valid credentials)
# 4. Academic records remain available
# 5. Correct tenant ownership intact
# 6. Grade history intact
# 7. Audit evidence intact
# 8. Durable job records intact
# 9. Idempotency evidence intact
# 10. File metadata intact
# 11. Required file content available

# Run the full test suite (guarded):
# pnpm test -- --run (requires TEST_DATABASE_URL for database integration tests)
# Verify: 2,698 API tests pass; 515/515 db integration tests pass when guarded;
#         113/113 db unit tests pass when guarded
```

## Upgrade Runbook Checklist

| Verification | Required Before Upgrade | Verified After Each Checkpoint | Verified After All Upgrades |
|-------------|------------------------|--------------------------------|-----------------------------|
| Valid backup available | ✅ | ⬜ | ⬜ |
| Manifest authenticity verified | ✅ | ⬜ | ⬜ |
| Migration provenance documented | ✅ | ⬜ | ⬜ |
| Role availability confirmed | ✅ | ⬜ | ⬜ |
| RLS and trusted context verified | ✅ | ⬜ | ⬜ |
| Schema compatibility confirmed | ✅ | ⬜ | ⬜ |
| Data preservation verified | ⬜ | ✅ (per checkpoint) | ✅ (overall) |
| Schema digest match | ⬜ | ✅ (per checkpoint) | ✅ (f0b5226b...) |
| Existing data preservation | ⬜ | ✅ (per checkpoint) | ✅ (valid records, PK identities, academic relationships, grade history, audit evidence, file identities, durable operation identities) |
| All upgrade paths converge | ⬜ | ⬜ | ✅ |
| Application restart verified | ⬜ | ⬜ | ✅ |

## Important Limitations and Disclosures

### Unsupported Historical Upgrade

The affected historical database (affected by the unresolved migration fingerprint `5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b` with provenance unresolved per BP-04; per BP-72) remains **NOT APPROVED** for upgrade. No production database upgrade is authorized within the current program scope.

### Fresh Installation vs. Upgrade

- **Fresh installation**: 47/47 migrations applied to disposable database — VERIFIED and authorized
- **Supported existing-database upgrade**: 4 checkpoint upgrades verified — preserves existing valid data — authorized within local scope
- **Unsupported historical upgrade**: NOT AUTHORIZED — would require separate production authorization and resolved fingerprint provenance

### Production Boundary

This runbook is authorized for **local verified scope only**. It must not be executed against production, staging, or shared databases. No production credentials, connection strings, or deployment authorizations are provided or implied.

### Last Known Good Protection

The last-known-good recovery set (per Steps 30-34 of Prompt 36) is protected and must be preserved. Required backup dependencies and recovery keys (per BT-74) must be available before any upgrade execution.

## Revision History

| Date | Version | Author | Changes |
|------|---------|--------|---------|
| 2026-12-04 | 1.0 | Prompt 39 execution | Initial runbook creation for fresh database installation and supported upgrade procedures |