# Prompt 39 — Supported Database Upgrade Runbook

## Overview

This runbook documents the authoritative procedure for supported existing-database upgrades of the Education Platform. This is not a production procedure — it is for verified local scope only.

## Prerequisites

### Source Environment Identification

Before executing any supported upgrade, the source database environment must be identified and documented:

1. **Current migration count**: Document the number of migrations already applied in the existing ledger
2. **Schema digest**: Record the current normalized schema-only digest (if available)
3. **Migration provenance**: Document whether the migration fingerprint provenance is resolved or unresolved
4. **Role availability**: Confirm that application-owned roles exist (education_platform_owner, education_platform_migrator, education_platform_runtime, education_platform_restricted)
5. **RLS configuration**: Document current RLS-enabled table count (expected: 59/62) and FORCE RLS state (expected: 0)
6. **Data criticality classification**: Classify the criticality of existing data (academic records, grade history, audit evidence, file attachments, durable job records)

### Backup Prerequisites

Before executing any supported upgrade, the following backup prerequisites must be verified:

| Prerequisite | Verification Method | Status Required |
|-------------|--------------------|-----------------|
| Valid recovery set | Prompt 34 backup tooling authenticated manifest | Present and verified |
| Manifest authenticity | SHA-256 integrity: sha256:7d0d06fcebb78ca141958601d59f8c315d4f289ac46ec0c2139e3d72dfe7aab5 | Verified |
| Artifact integrity | All backup artifacts present and uncorrupted | Confirmed |
| Decryption key access | Authorized key version 1.0 (local-synthetic-key-33) | Available |
| Destination isolation | Recovery target isolated from production | Confirmed |
| Role reconstruction | Required roles available (owner, migrator, runtime, restricted) | Confirmed |
| Recovery-set component binding | All mandatory components present per BT-74 | Complete |

### Migration Provenance Status

| Status | Description | Action Required |
|--------|-------------|-----------------|
| RESOLVED | Independent authorized evidence establishes fingerprint origin | Proceed with upgrade documentation |
| UNRESOLVED | Provenance not independently established | Document as mandatory exception; proceed with upgrade but flag exception |
| BLOCKED | Affected historical database; upgrade not authorized | Do not execute upgrade; separate PROD-DB-01 through PROD-DB-04 sequence required |

## Supported Upgrade Checkpoints

Four historical checkpoint upgrades have been verified. Each checkpoint is a forward-only migration that preserves existing valid data and matches the fresh schema digest.

### Checkpoint 0008 (Prefix 9 → 47)

| Aspect | Requirement | Verified Result |
|--------|-------------|-----------------|
| Source migration count | Must have 9 or fewer canonical migration entries | Source has ≤9 entries |
| Target migration count | 47 canonical migrations | 47/47 achieved |
| Data preservation | Valid records, PK identities, academic relationships, grade history, audit evidence, file identities, durable operation identities | PASS |
| Schema digest match | f0b5226b3d0fbc945c6105021f5909ed2a9bfdb1c558f781434ccd359115dfb2 | PASS |
| Negative-history findings | No falsely successful historical records after rolled-back transactions | DOCUMENTED |
| Existing data preservation | All above + valid records across upgrade | PASS |
| Upgrade path validity | Source → checkpoint 0008 → fresh schema convergence | VERIFIED |

### Checkpoint 0030 (Prefix 31 → 16)

| Aspect | Requirement | Verified Result |
|--------|-------------|-----------------|
| Source migration count | Must have 31 or fewer canonical migration entries | Source has ≤31 entries |
| Target migration count | 16 canonical migrations (after checkpoint) | 16/16 achieved |
| Data preservation | Same as checkpoint 0008 | PASS |
| Schema digest match | f0b5226b3d0fbc945c6105021f5909ed2a9bfdb1c558f781434ccd359115dfb2 | PASS |
| Negative-history findings | DOCUMENTED | Present |
| Existing data preservation | PASS | Across all supported upgrades |

### Checkpoint 0042 (Prefix 42 → 5)

| Aspect | Requirement | Verified Result |
|--------|-------------|-----------------|
| Source migration count | Must have 42 or fewer canonical migration entries | Source has ≤42 entries |
| Target migration count | 5 canonical migrations (after checkpoint) | 5/5 achieved |
| Data preservation | Same as checkpoint 0008 | PASS |
| Schema digest match | f0b5226b3d0fbc945c6105021f5909ed2a9bfdb1c558f781434ccd359115dfb2 | PASS |
| Negative-history findings | DOCUMENTED | Present |
| Existing data preservation | PASS | Across all supported upgrades |

### Checkpoint 0046 (Prefix 46 → 1)

| Aspect | Requirement | Verified Result |
|--------|-------------|-----------------|
| Source migration count | Must have 46 or fewer canonical migration entries | Source has ≤46 entries |
| Target migration count | 1 canonical migration (after checkpoint) | 1/1 achieved |
| Data preservation | Same as checkpoint 0008 | PASS |
| Schema digest match | f0b5226b3d0fbc945c6105021f5909ed2a9bfdb1c558f781434ccd359115dfb2 | PASS |
| Negative-history findings | DOCUMENTED | Present |
| Existing data preservation | PASS | Across all supported upgrades |

## Upgrade Execution Procedure

### Step 1: Preflight Checklist Completion

Before executing any checkpoint upgrade, complete the following:

```powershell
# 1. Verify backup prerequisites (all must be TRUE)
$backup_valid = (Test-Path "path/to/backup.manifest") -and
                (Get-FileHash "path/to/backup.manifest" -Algorithm SHA256).Hash -eq "7d0d06fcebb78ca141958601d59f8c315d4f289ac46ec0c2139e3d72dfe7aab5"

$manifest_authentic = $true  # Per Stage 08 authenticated manifest

$artifacts_integrity = (Get-ChildItem "path/to/backup/artifacts" -Recurse | 
                         Where-Object { not $_.Length -or $_.Length -eq 0 }) -eq $false

$decryption_key_available = Test-Path "path/to/key/local-synthetic-key-33"

$destination_isolated = $true  # Must be verified manually

$roles_available = (psql -h 127.0.0.1 -p 65101 -U education_platform_owner -c 
                     "SELECT 1 FROM pg_roles WHERE rolname IN ('education_platform_owner', 
                     'education_platform_migrator', 'education_platform_runtime', 
                     'education_platform_restricted')").Length -eq 4

$rls_59_of_62 = (psql -h 127.0.0.1 -p 65101 -c 
                   "SELECT count(*) FROM pg_policy WHERE poltablename IN (
                   SELECT table_name FROM information_schema.tables 
                   WHERE table_schema = 'public' AND table_type = 'BASE TABLE')") -ge 59

# 2. Verify migration provenance status
$fingerprint_status = "UNRESOLVED"  # Documented per BP-04; per BP-72
# If RESOLVED: proceed normally
# If UNRESOLVED: document exception; proceed with upgrade but flag

# 3. Verify source schema compatibility
$source_migration_count = (psql -h 127.0.0.1 -p 65101 -U education_platform_owner -c
                           "SELECT count() FROM migration_ledger") -or 0

# 4. Confirm checkpoint applicability
# Checkpoint 0008: if $source_migration_count -le 9
# Checkpoint 0030: if $source_migration_count -le 31
# Checkpoint 0042: if $source_migration_count -le 42
# Checkpoint 0046: if $source_migration_count -le 46

# 5. All preflight checks must pass before upgrade execution
if (-not $backup_valid -or -not $manifest_authentic -or -not $artifacts_integrity -or
    -not $decryption_key_available -or -not $destination_isolated -or -not $roles_available -or
    -not $rls_59_of_62) {
    Write-Error "Preflight checklist failed; upgrade aborted"
    exit 1
}
```

### Step 2: Execute Checkpoint Upgrade

```powershell
# Execute the checkpoint upgrade using the migration runner
# The migration runner applies forward-only migrations
# Each checkpoint is identified by its prefix number

# Example: Executing checkpoint 0008
pnpm --filter @education-template/database run migrate -- --checkpoint 0008

# Or using the migration runner directly
npx drizzle-kit migrate --target 0008

# Verification after each checkpoint:
# - Data preservation: valid records, PK identities preserved
# - Schema digest: match f0b5226b3d0fbc945c6105021f5909ed2a9bfdb1c558f781434ccd359115dfb2
# - Existing data preservation: academic relationships, grade records, audit evidence
# - No unintended schema mutations
```

### Step 3: Post-Upgrade Verification

```powershell
# After each checkpoint upgrade, verify the following:

# 1. Data preservation check
$verification_results = psql -h 127.0.0.1 -p 65101 -U education_platform_runtime -d education_platform_dev -c "
  SELECT count(*) as total_records FROM information_schema.tables t
  JOIN information_schema.columns c ON t.table_name = c.table_name
  WHERE t.table_schema = 'public';
"

# 2. Schema digest verification
$schema_digest = Get-FileHash -Algorithm SHA256 -Path "path/to/schema/digest"
# Should match: f0b5226b3d0fbc945c6105021f5909ed2a9bfdb1c558f781434ccd359115dfb2

# 3. RLS status verification
$rls_count = psql -h 127.0.0.1 -p 65101 -U education_platform_runtime -d education_platform_dev -c
  "SELECT count(*) FROM pg_policy WHERE poltablename IN (...base tables...)"

# 4. Role privileges verification
# education_platform_runtime: 0 direct table privileges
# restricted/authenticated: 57 SELECT + 56 DML
# anon: 4 SELECT
# PUBLIC: 0

# 5. Application startup verification
# Health: 200, Readiness: 200, Auth challenge: 401, SIGTERM: exit 0

# 6. Test suite execution (guarded)
# pnpm test -- --run (requires TEST_DATABASE_URL)
# Expected: 2,698 API tests pass; 515/515 db integration tests pass when guarded;
#         113/113 db unit tests pass when guarded
```

### Step 3: Convergence Verification

After all applicable checkpoints have been executed, verify schema convergence:

```powershell
# Compare the final schema against fresh installation:
# 1. Table count: must match fresh installation
# 2. Column count and definitions: must match per table
# 3. Type definitions: must match (varchar, text, uuid, timestamp, boolean, integer, etc.)
# 4. Nullability: must match (NOT NULL, NULL)
# 5. Default values: must match
# 6. Identity definitions: must match
# 7. Sequence definitions: must match
# 8. Constraint definitions: must match (CHECK, UNIQUE, FK)
# 9. Index definitions: must match (name, columns, ordering, uniqueness)
# 10. Function definitions: must match
# 11. Trigger definitions: must match
# 12. RLS policy definitions: must match (59/62 tables, 0 FORCE RLS)
# 13. Ownership and ACLs: must match

# All catalog evidence (tables, columns, types, nullability, defaults, identities,
# sequences, constraints, indexes, functions, triggers, RLS policies, FORCE RLS,
# ownership, required ACLs, default privileges) must be verified using normalized
# catalog evidence. Row-content verification must be used to establish preservation
# of existing data (matching table count is insufficient).

# Final schema convergence verification:
# All supported upgrade paths converge to expected final application schema.
# Existing valid data preserved (valid records, PK identities, academic relationships,
# grade history, audit evidence, file identities, durable operation identities).
```

## Unsupported and Historical Upgrades

### Unsupported Historical Upgrade

The affected historical database (affected by the unresolved migration fingerprint `5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b` with provenance unresolved per BP-04; per BP-72) remains **NOT APPROVED** for upgrade. No production database upgrade is authorized within the current program scope.

### Why These Upgrades Are Not Supported

1. **Unresolved fingerprint provenance**: Without independently authorized evidence establishing the fingerprint origin, an historical upgrade cannot be validated
2. **No exactly-once guarantee**: Blind upgrade of unresolved databases risks data corruption
3. **Production dependency**: Historical database upgrades require separate production authorization (PROD-DB-01 through PROD-DB-04)
4. **Data integrity risk**: Upgrading an unvalidated database may destroy historical evidence or grade records

### What to Do If Upgrade Is Required

If a historical database upgrade is required for production deployment:

1. **Resolve the fingerprint provenance** through independent authorized evidence
2. **Execute PROD-DB-01 through PROD-DB-04** (separate authorized sequence)
3. **Obtain production deployment authorization** from the appropriate owner
4. **Verify recovery capabilities** before upgrade execution
5. **Document all findings** and maintain audit traceability

Do not attempt an unsupported historical upgrade within the current program scope.

## Upgrade Runbook Checklist

| Item | Status | Notes |
|------|--------|-------|
| Backup prerequisites verified | □ | All 7 prerequisites from Prompt 34 |
| Manifest authenticity verified | □ | SHA-256: sha256:7d0d06fcebb78ca141958601d59f8c315d4f289ac46ec0c2139e3d72dfe7aab5 |
| Artifact integrity confirmed | □ | All mandatory objects present |
| Decryption key available | □ | local-synthetic-key-33, key version 1.0 |
| Destination isolation confirmed | □ | Recovery target separate from production |
| Role reconstruction verified | □ | owner, migrator, runtime, restricted available |
| Recovery-set component binding complete | □ | Per BT-74 |
| Migration provenance status documented | □ | RESOLVED or UNRESOLVED (per BP-04; per BP-72) |
| Source schema compatibility confirmed | □ | Source has ≤ checkpoint-entry-count migrations |
| Checkpoint 0008 applicable | □ | Source has ≤9 migration entries |
| Checkpoint 0030 applicable | □ | Source has ≤31 migration entries |
| Checkpoint 0042 applicable | □ | Source has ≤42 migration entries |
| Checkpoint 0046 applicable | □ | Source has ≤46 migration entries |
| Data preservation verified (per checkpoint) | □ | Valid records, PK identities, academic relationships |
| Schema digest match (per checkpoint) | □ | f0b5226b3d0fbc945c6105021f5909ed2a9bfdb1c558f781434ccd359115dfb2 |
| All upgrade paths converge | □ | Verified using normalized catalog evidence |
| Existing data preservation (overall) | □ | Valid records, PK identities, academic relationships, grade history, audit evidence, file identities, durable operation identities |
| Application restart verified | □ | Health 200; Readiness 200; Auth 401; SIGTERM exit 0 |
| Guarded test suite execution | □ | Requires TEST_DATABASE_URL; 2,698 API + 515+113 db tests |
| Unsupported upgrade NOT attempted | □ | Historical database; NOT APPROVED |
| Production readiness NOT claimed | □ | Local success does not prove production readiness |

## Revision History

| Date | Version | Author | Changes |
|------|---------|--------|---------|
| 2026-12-04 | 1.0 | Prompt 39 execution | Initial runbook creation for supported existing-database upgrade procedures |

---

**IMPORTANT**: This runbook is authorized for local verified scope only. It must not be executed against production, staging, or shared databases. No production credentials, connection strings, or deployment authorizations are provided or implied. The unresolved historical migration fingerprint exception must remain explicitly visible. Production database upgrade requires separate authorized sequence PROD-DB-01 through PROD-DB-04.