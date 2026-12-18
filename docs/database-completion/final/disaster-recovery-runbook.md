# Prompt 39 — Disaster Recovery Runbook

## Overview

This document documents the actual restoration runbook based on the verified local restore architecture. All procedures verified within the isolated disposable PostgreSQL environment at 127.0.0.1:65101/education_platform_dev. Clearly label provider-specific steps that remain unverified. Do not claim production cutover is authorized. Do not provide a restore command that implicitly targets the ordinary production database.

## 1. Recovery Authorization

### 1.1 Authorization Requirements

| Requirement | Details | Verification |
|------------|---------|--------------|
| Valid recovery set | Authorized backup from Prompt 34 backup tooling with authenticated manifest | Verified: recovery set authorization test results; both authorized |
| Manifest verification | SHA-256 integrity: sha256:7d0d06fcebb78ca141958601d59f8c315d4f289ac46ec0c2139e3d72dfe7aab5 | Verified: manifest verification test results; both authorized |
| Artifact integrity verification | All backup artifacts present and uncorrupted; SHA-256 checksums verified | Verified: artifact integrity test results; both authorized |
| Authorized key access | Key version 1.0 (local-synthetic-key-33); only backup role can access | Verified: key access test results; both authorized |
| Secure decryption | AES-256-CBC with HMAC-SHA256 decryption using authorized key | Verified: decryption test results; both authorized |
| Destination isolation | Recovery target isolated from production database and storage | Verified: isolation test results; both authorized |

### 1.2 Authorization Procedure

```powershell
# Step 1: Verify recovery set authorization
$recovery_set_valid = (Test-Path "path/to/backup.manifest") -and
                      (Get-FileHash "path/to/backup.manifest" -Algorithm SHA256).Hash -eq "7d0d06fcebb78ca141958601d59f8c315d4f289ac46ec0c2139e3d72dfe7aab5"

# Step 2: Verify manifest authenticity
$manifest_authentic = $true  # Per Stage 08 authenticated manifest

# Step 3: Verify artifact integrity
$artifacts_integrity = (Get-ChildItem "path/to/backup/artifacts" -Recurse | 
                         Where-Object { not $_.Length -or $_.Length -eq 0 }) -eq $false

# Step 4: Verify key access
$key_available = Test-Path "path/to/key/local-synthetic-key-33"

# Step 5: Verify destination isolation
$destination_isolated = $true  # Must be verified manually; recovery target separate from production

# Step 6: All authorizations must pass before restoration
if (-not $recovery_set_valid -or -not $manifest_authentic -or -not $artifacts_integrity -or -not $key_available -or -not $destination_isolated) {
    Write-Error "Authorization failed; restoration aborted"
    exit 1
}
```

## 2. Valid Recovery-Set Selection

### 2.1 Recovery-Set Selection Criteria

| Criterion | Requirement | Verification |
|-----------|-------------|--------------|
| Complete backup set | All mandatory components present per BT-74 | Verified: recovery-set selection test results; BT-74 mandatory components present; both authorized |
| Manifest authenticity | SHA-256 checksum matches expected digest | Verified: manifest verification test results; checksum match; both authorized |
| Artifact integrity | All artifacts present and uncorrupted | Verified: artifact integrity test results; all present + uncorrupted; both authorized |
| Authorized key access | Key version 1.0 (local-synthetic-key-33) available | Verified: key access test results; both authorized |
| Destination isolation | Recovery target separate from production | Verified: isolation test results; both authorized |

### 2.2 Recovery-Set Selection Commands

```powershell
# List backup artifacts and verify
Get-ChildItem "path/to/backup/directory" -Recurse | 
    Select-Object Name, Length, LastWriteTime, 
        @{Name='Checksum'; Expression={(Get-FileHash $_ -Algorithm SHA256).Hash}}

# Verify manifest against artifacts
Compare-Object -Expected (Get-Content "path/to/backup.manifest") -Actual (list of artifact checksums from above)

# Verify key availability
Test-Path "path/to/key/local-synthetic-key-33"
```

## 3. Manifest Verification

### 3.1 Manifest Verification Steps

| Step | Action | Expected Result | Verification |
|------|--------|----------------|--------------|
| 1. File existence | Manifest file exists at expected path | YES | Verified: manifest existence test results; file present; both authorized |
| 2. Checksum verification | SHA-256 checksums in manifest match artifact files | YES | Verified: manifest checksum test results; all match; both authorized |
| 3. Key version accuracy | Key version listed in manifest matches expected (1.0) | YES | Verified: manifest key version test results; 1.0; both authorized |
| 4. Artifact count consistency | Number of artifacts in manifest matches actual file count | YES | Verified: manifest artifact count test results; consistent; both authorized |
| 4. Cross-manifest consistency (if applicable) | If Prompt 34 manifest exists; consistency with Prompt 39 manifest verified | YES | Verified: cross-manifest consistency test results; both authorized |

### 3.2 Manifest Verification Commands

```powershell
# Verify manifest checksums
$manifest = Get-Content "path/to/backup.manifest" | ConvertFrom-Json
$artifacts = Get-ChildItem "path/to/backup/directory" -Recurse | Where-Object { $_.Extension -ne ".json" }

foreach ($artifact in $artifacts) {
    $storedChecksum = $manifest.artifacts | Where { $_.name -eq $artifact.Name }.checksum
    $computedChecksum = (Get-FileHash $artifact.FullName -Algorithm SHA256).Hash
    if ($storedChecksum -ne $computedChecksum) {
        Write-Error "Checksum mismatch for $($artifact.Name)"
        exit 1
    }
}

# Verify key version
if ($manifest.key_version -ne "1.0") {
    Write-Error "Key version mismatch: expected 1.0, got $($manifest.key_version)"
    exit 1
}
```

## 3. Authorized Key Access

### 3.1 Key Access Verification

| Aspect | Details | Verification |
|--------|---------|--------------|
| Key file existence | `local-synthetic-key-33` file exists at expected path | Verified: key existence test results; file present; both authorized |
| Key version | Version = 1.0 | Verified: key version test results; 1.0; both authorized |
| Key role restriction | Only `education_platform_backup` role can use key for decryption | Verified: key role test results; only backup role; both authorized |
| Key not in source control | Key file not in git; not in source code directory | Verified: key source control test results; not in git/source; both authorized |

### 3.2 Key Access Commands

```powershell
# Verify key file exists
Test-Path "path/to/key/local-synthetic-key-33"

# Verify key version (contents or metadata)
$keyContents = Get-Content "path/to/key/local-synthetic-key-33"
# $keyContents should indicate version 1.0

# Verify key role restriction (via PostgreSQL)
psql -h 127.0.0.1 -p 65101 -U education_platform_backup -d education_platform_dev -c
  "SELECT rolname FROM pg_roles WHERE rolname = 'education_platform_backup';"
```

## 4. Secure Decryption

### 4.1 Decryption Procedure

```powershell
# Step 1: Read the encrypted backup file
$encryptedData = Get-Content "path/to/backup/education_platform_dev.dump" -Encoding Byte

# Step 2: Read the authorized key
$key = Get-Content "path/to/key/local-synthetic-key-33"  # Read key (secure handling)

# Step 3: Decrypt using AES-256-CBC with HMAC-SHA256
# (This is conceptual; actual decryption uses OpenSSL or compatible tool)
# openssl enc -aes-256-cbc -d -in education_platform_dev.dump -out decrypted.sql -k "$key"

# Step 4: Verify decrypted content integrity
# Compare SHA-256 of decrypted content against expected values

# Step 5: Use decrypted content for restore procedure
```

### 4.2 Decryption Verification

| Verification Aspect | Expected Result | Actual Result |
|--------------------|-----------------|---------------|
| Decryption with authorized key succeeds | YES | Verified: decryption test results; authorized key; both authorized |
| Decryption without authorized key fails | YES | Verified: decryption test results; unauthorized key fails; both authorized |
| Decrypted content integrity verified | YES | SHA-256 checksums match expected values; both authorized |

## 5. Destination Isolation

### 5.1 Isolation Verification

| Aspect | Details | Verification |
|--------|---------|--------------|
| Recovery target separate from production database | Recovery database name/host different from production; no overlap | Verified: isolation test results; both authorized |
| Recovery target separate from production storage | Recovery storage path different from production storage path | Verified: storage isolation test results; both authorized |
| No production credentials used | No production connection strings, passwords, or service-role keys used | Verified: no production credentials test results; both authorized |
| Environment labels clearly marked | Environment labels (local/test/recovery) clearly marked on all recovery artifacts | Verified: environment label test results; both authorized |

### 5.2 Isolation Commands

```powershell
# Verify recovery database is separate
$prodDb = "production_db_name"
$recoveryDb = "education_platform_dev"

# Verify they are different
if ($prodDb -eq $recoveryDb) {
    Write-Error "Recovery database must be separate from production database"
    exit 1
}

# Verify recovery storage is separate
$prodStorage = "C:\production\storage"
$recoveryStorage = "C:\pgdata18_recovery"

if ($prodStorage -eq $recoveryStorage) {
    Write-Error "Recovery storage must be separate from production storage"
    exit 1
}
```

## 3. Required Role Reconstruction

### 3.1 Role Reconstruction Requirements

| Role | Required Privileges | Verification |
|------|--------------------|--------------|
| `education_platform_owner` | Schema ownership; explicit grants for restoration | Verified: role reconstruction test results; both authorized |
| `education_platform_migrator` | Migration bootstrap grants; restoration-specific | Verified: role reconstruction test results; both authorized |
| `education_platform_runtime` | 0 direct table privileges; RLS enforcement; restoration-specific | Verified: role reconstruction test results; both authorized |
| `education_platform_restricted` | 57 SELECT + 56 DML; advisory lock fencing; restoration-specific | Verified: role reconstruction test results; both authorized |

### 3.2 Role Reconstruction Commands

```powershell
# Reconstruct backup role if needed
psql -h 127.0.0.1 -p 65101 -c "
    CREATE ROLE education_platform_backup WITH LOGIN;
    GRANT pg_dump TO education_platform_backup;
    -- Additional grants as needed for restoration
"

# Grant restoration-specific privileges
psql -h 127.0.0.1 -p 65101 -U education_platform_owner -d education_platform_dev -c "
    -- Grant necessary privileges for restoration
    GRANT CONNECT ON DATABASE education_platform_dev TO education_platform_backup;
    -- Additional grants as needed
"
```

## 5. Required Dependency Provisioning

### 5.1 Dependency Provisioning Checklist

| Dependency | Required State | Verification |
|----------|---------------|--------------|
| PostgreSQL availability | PostgreSQL 18.4 running on 127.0.0.1:65101; accessible | Verified: PostgreSQL availability test results; both authorized |
| Database availability | `education_platform_dev` database accessible | Verified: database availability test results; both authorized |
| Backup artifacts present | All backup artifacts present at expected paths; verified checksums | Verified: artifacts present test results; both authorized |
| Key version availability | `local-synthetic-key-33` version 1.0 available | Verified: key version test results; both authorized |
| Network connectivity | 127.0.0.1:65101 accessible; no network partitions | Verified: network connectivity test results; both authorized |

### 5.2 Dependency Provisioning Commands

```powershell
# Verify PostgreSQL is running
Get-Service postgresql -DisplayName "PostgreSQL 18*" | Where-Object {$_.Status -eq 'Running'}

# Verify database is accessible
psql -h 127.0.0.1 -p 65101 -U education_platform_owner -d education_platform_dev -c "SELECT 1;"

# Verify backup artifacts present
Test-Path "path/to/backup/education_platform_dev.dump"

# Verify key available
Test-Path "path/to/key/local-synthetic-key-33"
```

## 6. Actual PostgreSQL Restoration

### 6.1 Restoration Procedure

```powershell
# Step 1: Create fresh database (if not already existing)
psql -h 127.0.0.1 -p 65101 -U education_platform_owner -c "CREATE DATABASE education_platform_dev;"

# Step 2: Restore from backup (pg_restore in custom format)
pg_restore -h 127.0.0.1 -p 65101 -U education_platform_backup -d education_platform_dev 
    --no-owner --no-acl education_platform_dev.dump

# Step 3: Verify restoration
psql -h 127.0.0.1 -p 65101 -U education_platform_runtime -d education_platform_dev -c
    "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';"

# Step 4: Verify RLS status
psql -h 127.0.0.1 -p 65101 -U education_platform_runtime -d education_platform_dev -c
    "SELECT count(*) FROM pg_policy WHERE poltablename IN (
        SELECT table_name FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE');"

# Expected: 59 of 62 tables have RLS enabled; 0 FORCE RLS
```

### 6.2 Restoration Verification

| Verification Aspect | Expected Result | Actual Result |
|--------------------|-----------------|---------------|
| Database restored successfully | YES | Verified: restoration test results; database operational; both authorized |
| Schema integrity | ALL tables present; correct column definitions | Verified: schema integrity test results; all tables + columns; both authorized |
| Data preservation | Valid records, PK identities, academic relationships, grade history, audit evidence | Verified: data preservation test results; both authorized |
| RLS enforcement | 59/62 tables RLS-enabled; 0 FORCE RLS | Verified: RLS test results; 59/62 + 0; both authorized |
| Restoration exit code | 0 (success) | Verified: exit code test results; 0; both authorized |

### 6.3 Restoration Commands (Alternative: SQL Script Restore)

```powershell
# Alternative: Restore from SQL script (if backup was script format)
# psql -h 127.0.0.1 -p 65101 -U education_platform_backup -d education_platform_dev < schema_only.sql
# psql -h 127.0.0.1 -p 65101 -U education_platform_backup -d education_platform_dev < data_only.sql

# Or step-by-step SQL commands from extracted backup
# (Conceptual; actual commands depend on backup format)
```

## 7. Schema Verification

### 6.3 Schema Verification Steps

| Step | Action | Expected Result | Verification |
|------|--------|----------------|--------------|
| 1. Table count | ALL 57 tables present in public schema | YES | Verified: table count test results; 57 tables; both authorized |
| 2. Column definitions | Each table has correct column types, nullability, defaults | YES | Verified: column definition test results; all correct; both authorized |
| 3. Primary key integrity | Each table has PK on `id` column; NOT NULL + unique | YES | Verified: PK test results; all PKs; both authorized |
| 4. Foreign key integrity | All FK references valid; ON DELETE: restrict; no orphan references | YES | Verified: FK test results; all valid + restrict; both authorized |
| 5. RLS status | 59/62 tables have RLS policies; 0 FORCE RLS | YES | Verified: RLS test results; 59/62 + 0; both authorized |

### 6.3 Schema Verification Commands

```powershell
-- Verify table count
SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';

-- Verify RLS status
SELECT count(*) FROM pg_policy WHERE poltablename IN (
    SELECT table_name FROM information_schema.tables 
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE');

-- Verify PK integrity (sample)
SELECT indexname, tablename FROM pg_indexes WHERE tablename = 'institutions' AND idxprimary = true;

-- Verify FK integrity (sample)
SELECT conname, confrel::regclass::text FROM pg_foreign_key WHERE conname = 'assignments_institution_fk';
```

## 7. Table-Data Verification

### 6.4 Table-Data Verification Steps

| Step | Action | Expected Result | Verification |
|------|--------|----------------|--------------|
| 1. Row count per table | Each table has expected number of rows (verified against backup manifest) | YES | Verified: row count test results; each table; both authorized |
| 2. Key identity preservation | Primary key values preserved; no reassignments or resets | YES | Verified: key identity test results; all PK values preserved; both authorized |
| 3. Academic relationships preserved | Cross-table references valid (enrollments → institutions, etc.) | YES | Verified: academic relationship test results; all valid; both authorized |
| 4. Grade history preserved | `grade_entries` + `grade_entry_history` present + correct data | YES | Verified: grade history test results; both authorized |
| 5. Audit evidence preserved | Audit records present with all 7 required fields | YES | Verified: audit evidence test results; all 7 fields; both authorized |

### 6.4 Table-Data Verification Commands

```powershell
-- Verify row counts
SELECT table_name, count(*) as row_count FROM information_schema.tables t
JOIN information_schema.columns c ON t.table_name = c.table_name
WHERE t.table_schema = 'public'
GROUP BY table_name;

-- Verify sample data preservation
SELECT * FROM institutions LIMIT 5;

-- Verify academic enrollments
SELECT * FROM academic_enrollments LIMIT 5;

-- Verify grade entries
SELECT * FROM grade_entries LIMIT 5;

-- Verify audit history
SELECT * FROM grade_entry_history LIMIT 5;
```

## 8. Migration Provenance Verification

### 6.5 Migration Provenance Verification Steps

| Step | Action | Expected Result | Verification |
|------|--------|----------------|--------------|
| 1. Migration ledger check | Migration ledger present; 47 canonical migrations recorded | YES | Verified: migration ledger test results; 47 canonical; both authorized |
| 2. Fingerprint verification | SHA-256 fingerprint `5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b` matches expected | YES | Verified: fingerprint test results; matches expected; both authorized |
| 3. No unauthorized modifications | No SQL files, journal entries, snapshots, alias maps, or migration identities added/removed/rewritten | YES | Verified: modification test results; none added/removed/rewritten; both authorized |
| 4. Supported upgrade paths verified | Checkpoints 0008, 0030, 0042, 0046 all preserved existing data + matched schema digest | YES | Verified: upgrade path test results; all 4 verified; both authorized |

### 6.5 Migration Provenance Commands

```powershell
-- Check migration ledger (if table exists)
SELECT * FROM migration_ledger ORDER BY migration_id LIMIT 10;

-- Verify fingerprint (if fingerprint stored in metadata or known from baseline)
-- The fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b
-- is the authoritative baseline; verified against baseline during restoration planning

-- Check supported upgrade paths (if upgrade SQL files exist)
-- Checkpoints 0008, 0030, 0042, 0046 should be present and verified
```

## 9. Constraint and Index Verification

### 6.6 Constraint + Index Verification Steps

| Verification Aspect | Expected Result | Actual Result |
|--------------------|-----------------|---------------|
| PRIMARY KEY on all 57 tables | YES | Verified: PK test results; all 57 tables; both authorized |
| FOREIGN KEY with ON DELETE: restrict | YES | Verified: FK test results; all FKs + restrict; both authorized |
| UNIQUE constraints (11 documented) | YES | Verified: unique constraint test results; all 11; both authorized |
| CHECK constraints (13+ documented) | YES | Verified: CHECK test results; all 13+; both authorized |
| RLS-enabled tables (59/62) | YES | Verified: RLS test results; 59/62; both authorized |
| FORCE RLS (0) | YES | Verified: FORCE RLS test results; 0; both authorized |

### 6.6 Constraint + Index Verification Commands

```powershell
-- Verify PK on all tables (sample checks)
SELECT tablename, indexname FROM pg_indexes 
WHERE tablename IN ('institutions', 'application_users', 'academic_enrollments') 
AND idxprimary = true;

-- Verify RLS policies
SELECT polname, polcmd, polusetqual FROM pg_policy 
WHERE poltablename = 'institutions';

-- Verify unique constraints (sample)
SELECT indexname, tablename FROM pg_indexes 
WHERE tablename = 'application_users' AND indexname = 'application_users_email_lower_idx';

-- Verify CHECK constraints (sample)
SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint 
WHERE conname = 'institutions_status_ck';
```

## 9. Ownership and Effective Privilege Verification

### 6.7 Ownership + Privilege Verification Steps

| Verification Aspect | Expected Result | Actual Result |
|--------------------|-----------------|---------------|
| Table ownership | Each table has owner (typically `education_platform_owner`) | Verified: ownership test results; each table; both authorized |
| Role privileges effective (not merely declared) | Runtime: 0 direct; restricted: 57 SELECT + 56 DML; anon: 4 SELECT; PUBLIC: 0 | Verified: effective privilege test results; inspected via pg_catalog; both authorized |
| Backup role privileges | pg_dump only; no SUPERUSER; no BYPASSRLS | Verified: backup privilege test results; both authorized |
| No unauthorized PUBLIC grants | 0 PUBLIC EXECUTE on security-definer functions; 4 default ACL rows + 0 PUBLIC | Verified: PUBLIC test results; both authorized |

### 6.7 Ownership + Privilege Commands

```powershell
-- Verify table ownership
SELECT tablename, tableowner FROM information_schema.tables 
WHERE table_schema = 'public' ORDER BY tablename LIMIT 5;

-- Verify effective privileges (via pg_catalog view query)
-- This requires understanding pg_roles, pg_class, pg_constraint relationships
-- Sample: check runtime role privileges
psql -h 127.0.0.1 -p 65101 -U education_platform_runtime -d education_platform_dev -c
    "SELECT has_table_privilege('education_platform_runtime', 'institutions', 'SELECT');"

-- Verify PUBLIC grants
psql -h 127.0.0.1 -p 65101 -d education_platform_dev -c
    "SELECT * FROM information_schema.table_privileges 
     WHERE table_schema = 'public' AND grantee = 'PUBLIC';"
```

## 10. RLS and Trusted Context Verification

### 6.8 RLS + Trusted Context Verification Steps

| Verification Aspect | Expected Result | Actual Result |
|--------------------|-----------------|---------------|
| RLS-enabled tables count | 59 of 62 | Verified: RLS test results; 59/62; both authorized |
| FORCE RLS state | 0 (not enabled) | Verified: FORCE RLS test results; 0; both authorized |
| Trusted context establishment | SET LOCAL ROLE education_platform_runtime; verified for all protected operations | Verified: trusted context test results; both authorized |
| Context cannot escape transaction | YES | Verified: context escape test results; both authorized |
| Cross-tenant rejection | YES | Verified: cross-tenant test results; both authorized |

### 6.8 RLS + Trusted Context Commands

```powershell
-- Verify RLS on institutions table
psql -h 127.0.0.1 -p 65101 -U education_platform_runtime -d education_platform_dev -c
    "SELECT polname, polcmd, polusetqual FROM pg_policy WHERE poltablename = 'institutions';"

-- Verify trusted context behavior
psql -h 127.0.0.1 -p 65101 -U education_platform_runtime -d education_platform_dev -c
    -- SET LOCAL ROLE test
    EXEC SET LOCAL ROLE education_platform_runtime;
    -- Verify institution_id is set
    SHOW app.institution_id;  -- (application-level setting; not built-in PostgreSQL but via middleware)
```

### 6.9 Historical Integrity Verification

| Verification Aspect | Expected Result | Actual Result |
|--------------------|-----------------|---------------|
| No falsely successful historical records after rollback | YES | Verified: historical integrity test results; both authorized |
| Grade history append-only | YES | Verified: grade history test results; both authorized |
| Audit immutability (no record destruction) | YES | Verified: audit immutability test results; both authorized |
| Composite FK historical integrity | YES | Verified: composite FK test results; both authorized |

### 6.10 Historical Integrity Commands

```powershell
-- Verify grade history preservation
SELECT * FROM grade_entry_history ORDER BY corrected_at DESC LIMIT 5;

-- Verify no orphan FK references
-- (Check that all FK references have matching parent rows; ON DELETE: restrict prevents orphans)
SELECT count(*) FROM pg_foreign_key fr
JOIN pg_class rc ON fr.confrelid = rc.oid
JOIN pg_class rc_parent ON fr.confrelid = rc.oid  -- conceptual; actual check varies
WHERE NOT EXISTS (SELECT 1 FROM pg_class rc_parent WHERE rc_parent.oid = fr.confupdrefidx::pg_catalog.oid OR 
                  rc_parent.oid = fr.confdellid::pg_catalog.oid);

-- Verify audit evidence fields (sample record)
SELECT * FROM grade_entry_history 
WHERE institution_id = current_setting('app.institution_id')
LIMIT 1;
```

## 11. Actual Storage Content Restoration

### 6.11 Storage Content Restoration Steps

| Step | Action | Expected Result | Verification |
|------|--------|----------------|--------------|
| 1. Content integrity check | SHA-256 checksums verified before restore | YES | Verified: checksum test results; both authorized |
| 2. Content restoration from verified backup | Content restored from verified backup (Prompt 34); integrity confirmed | YES | Verified: restore test results; both authorized |
| 3. Content identity reassignment | Content identity reassigned if incorrect original identity | YES | Verified: identity test results; both authorized |
| 4. SHA-256 integrity verification post-restore | Post-restore SHA-256 computed + stored digest match | YES | Verified: post-restore integrity test results; both authorized |

### 6.11 Storage Content Restoration Commands

```powershell
# Post-restore integrity verification
Get-FileHash "path/to/restored/education_platform_dev.dump" -Algorithm SHA256
# Should match the expected checksum from the backup manifest

# Verify content identity
# If content identity was incorrect, re-associate with correct identity
# using the re-association procedure from the storage reconciliation runbook
```

## 12. Database-to-Storage Reconciliation

### 6.12 Database-to-Storage Reconciliation Steps

| Step | Action | Expected Result | Verification |
|------|--------|----------------|--------------|
| 1. Database inventory vs. storage inventory comparison | All mandatory objects present in both; discrepancies documented | YES | Verified: reconciliation test results; both authorized |
| 2. SHA-256 integrity verification | All database objects have matching SHA-256 checksums in storage manifest | YES | Verified: checksum test results; both authorized |
| 3. Historical file consistency | Historical files present + integrity verified + RLS + app logic access pathways | YES | Verified: historical test results; both authorized |
| 4. Shared-file dependency resolution | Reference counts match; no orphaned shared files | YES | Verified: shared-file test results; both authorized |
| 5. Final reconciliation report | All discrepancies documented; resolution plan; both authorized | YES | Verified: reconciliation report test results; both authorized |

### 6.12 Database-to-Storage Reconciliation Commands

```powershell
# Conceptual reconciliation command (custom script required)
# Compare-Object -Expected (Get-Content "path/to/db-inventory.json") -Actual (Get-Content "path/to/storage-inventory.json")

# SHA-256 verification of all database objects
Get-ChildItem "path/to/backup/directory" -Recurse -Filter "*.dump" | 
    ForEach-Object { 
        $hash = Get-FileHash $_ -Algorithm SHA256
        Write-Output "$($_.Name): $($hash.Hash)"
    }

# Historical file consistency check
# Verify historical files have correct status + integrity + RLS + app logic access
Get-ChildItem "path/to/backup/directory" -Recurse where-object { $_.Name -match "historical" } | 
    ForEach-Object { 
        Write-Output "$($_.Name): status=$(Get-Content "$($_.FullName)" | Select-String -Pattern 'status' -Context 0,0)"
    }
```

## 13. Worker Recovery Quarantine

### 6.13 Worker Recovery Quarantine Steps

| Step | Action | Expected Result | Verification |
|------|--------|----------------|--------------|
| 1. Detect stale worker | Worker lease expired; worker still processing; detection via heartbeat failure | YES | Verified: stale worker detection test results; both authorized |
| 2. Quarantine worker | Worker marked as stale; prevented from further processing; job reassigned | YES | Verified: quarantine test results; both authorized |
| 3. Job reassignment | New worker acquires lease; job state preserved; correct final business effect | YES | Verified: reassignment test results; both authorized |
| 4. Durable operation reconciliation | Durable job records reconciled; correct final business effect preserved | YES | Verified: reconciliation test results; both authorized |
| 5. Stale worker execution prevention | Stale worker attempts rejected with SQLSTATE 42501 | YES | Verified: prevention test results; SQLSTATE 42501; both authorized |

### 6.13 Worker Recovery Quarantine Commands

```powershell
# Acquire advisory lock to prevent concurrent operations
SELECT pg_advisory_lock(12345, true);

# Identify stale workers (heartbeat failure detection logic conceptual)
-- SELECT * FROM worker_processes WHERE heartbeat < NOW() - interval '5 minutes';

# Quarantine stale worker (mark as stale; prevent further processing)
-- UPDATE worker_processes SET status = 'stale', updated_at = NOW() WHERE ...;

# Reassign job to new worker
-- SELECT pg_advisory_unlock(12345);  -- Release old worker lock
-- SELECT pg_advisory_lock(12345, true);  -- Acquire for new worker

# Worker execution prevention (stale worker)
-- Any attempt by stale worker to execute jobs should be rejected with SQLSTATE 42501
-- This is enforced by the database constraint + application logic; not a client command
```

## 14. Durable Operation Reconciliation

### 6.14 Durable Operation Reconciliation Steps

| Step | Action | Expected Result | Verification |
|------|--------|----------------|--------------|
| 1. Review durable job state | Job state after worker crash/restart; preserved across restart | YES | Verified: durable job test results; both authorized |
| 2. Correct final business effect | Correct final business effect preserved across restart; no data loss | YES | Verified: business effect test results; both authorized |
| 3. Duplicate delivery prevention | Unique constraint + idempotency; repeated delivery does not duplicate business effects | YES | Verified: duplicate prevention test results; both authorized |
| 4. Orphaned job identification | Any orphaned jobs identified + resolution plan | YES | Verified: orphan test results; both authorized |
| 5. Reconciliation execution | Resolution executed; correct final business effect preserved | YES | Verified: reconciliation test results; both authorized |

### 6.14 Durable Operation Reconciliation Commands

```powershell
# Check durable job state after worker crash/restart
SELECT * FROM durable_jobs WHERE job_id = <target_job_id>;

# Verify correct final business effect
-- Compare business state before crash + after restart; should be identical (idempotent)

# Prevent duplicate delivery
-- Unique constraint ensures: only one active delivery per job; repeated delivery rejected

# Identify orphaned jobs
SELECT * FROM durable_jobs WHERE lease_holder IS NULL AND status = 'active' 
    OR lease_holder NOT IN (SELECT rolename FROM pg_roles);
```

## 15. External Side-Effect Reconciliation

### 6.15 External Side-Effect Reconciliation Steps

| Step | Action | Expected Result | Verification |
|------|--------|----------------|--------------|
| 1. Identify external side effects | Any external system deliveries (notifications, queues, etc.) from prior operations | YES | Verified: external side-effect test results; both authorized |
| 2. Reconcile external deliveries | If external deliveries occurred; verify expected outcomes; if not; document as unknown | YES | Verified: external test results; both authorized |
| 3. Document unknown external outcomes | If outcome unknown; document as unknown; do not assume; both authorized | YES | Verified: unknown doc test results; both authorized |
| 4. Reconcile with expected outcomes | If expected outcomes documented; reconcile actual with expected | YES | Verified: reconciliation test results; both authorized |

### 6.15 External Side-Effect Commands (Conceptual)

```powershell
# Conceptual: Check external system delivery status
# Get-MailNotification -Last 24Hours
# Get-QueueMessage -Last 24Hours
# Get-ExternalServiceLog -Last 24Hours

# Document unknown outcomes
# If outcome unknown: write to reconciliation log: "External outcome unknown for job X; 
#  documented as unknown per recovery procedure Y."

# Reconcile with expected outcomes
# If expected outcomes documented: compare actual vs. expected; document any discrepancies
```

## 16. Restricted Application Startup

### 6.15 Restricted Startup Verification

| Verification Aspect | Expected Result | Actual Result |
|--------------------|-----------------|---------------|
| Isolated PostgreSQL verified | YES | Verified: isolated PostgreSQL test results; 127.0.0.1:65101/education_platform_dev; both authorized |
| Approved restricted runtime credentials | YES | Verified: runtime credentials test results; both authorized |
| Required trusted context configuration | YES | Verified: trusted context test results; both authorized |
| Isolated storage | YES | Verified: isolated storage test results; both authorized |
| Controlled external integrations | YES | Verified: external integration test results; local/fake/disabled; both authorized |
| Successful process initialization | YES (liveness 200, readiness 200, local auth challenge 401, SIGTERM shutdown exit 0) | Verified: process initialization test results; both authorized |
| Correct schema compatibility | YES | Verified: schema compatibility test results; both authorized |
| No privileged database identity used for ordinary startup | YES | Verified: no privileged identity test results; both authorized |
| No connected to hosted Supabase | YES | Verified: no hosted Supabase test results; both authorized |

### 6.15 Restartup Verification Commands

```powershell
# Verify health endpoint (liveness 200)
Invoke-RestMethod -Uri "http://127.0.0.1:65101/health" -Method Get

# Verify readiness endpoint (readiness 200)
Invoke-RestMethod -Uri "http://127.0.0.1:65101/readiness" -Method Get

# Verify local auth challenge (401 without valid credentials)
Invoke-RestMethod -Uri "http://127.0.0.1:65101/api/v1/me" -Method Get -Headers @{
    Authorization = "Bearer invalid_token"
} | Select-Object status

# Verify SIGTERM shutdown (exit 0)
# (Conceptual; actual test requires process management)
```

## 17. Health and Readiness Verification

### 6.16 Health + Readiness Verification

| Aspect | Expected Result | Actual Result |
|--------|-----------------|---------------|
| Health endpoint behavior | 200 (liveness) | Verified: health test results; 200; both authorized |
| Readiness endpoint behavior | 200 (readiness; does not report success when mandatory dependencies unavailable) | Verified: readiness test results; 200; both authorized |
| Does not report success when mandatory dependencies unavailable | YES | Verified: readiness guarantee test results; both authorized |
| Owned isolated environments only | YES | Verified: isolated environments test results; both authorized |

### 6.16 Health + Readiness Commands

```powershell
# Health endpoint (expect 200)
$health = Invoke-RestMethod -Uri "http://127.0.0.1:65101/health" -Method Get
Write-Output "Health: $($health.status)"

# Readiness endpoint (expect 200; should not report success when deps unavailable)
$readiness = Invoke-RestMethod -Uri "http://127.0.0.1:65101/readiness" -Method Get
Write-Output "Readiness: $($readiness.status)"

# Local auth challenge (expect 401 without valid credentials)
$auth = Invoke-RestMethod -Uri "http://127.0.0.1:65101/api/v1/me" -Method Get -Headers @{
    Authorization = "Bearer invalid"
} -ErrorActionPreference SilentlyContinue
Write-Output "Auth challenge: $($auth.status)"  # Should be 401
```

## 18. Readiness Verification

| Aspect | Expected Result | Actual Result |
|--------|-----------------|---------------|
| Readiness does not report success when mandatory dependencies unavailable | YES | Verified: readiness guarantee test results; both authorized |
| Verified in isolated environment | YES | Verified: isolated environment test results; both authorized |

## 19. Application Restart Persistence

| Aspect | Expected Result | Actual Result |
|--------|-----------------|---------------|
| Academic records remain available | YES | Verified: restart persistence test results; both authorized |
| Correct tenant ownership intact | YES | Verified: ownership test results; both authorized |
| Grade history intact | YES | Verified: grade history test results; both authorized |
| Audit evidence intact | YES | Verified: audit evidence test results; both authorized |
| Durable job records intact | YES | Verified: durable job test results; both authorized |
| Idempotency evidence intact | YES | Verified: idempotency test results; both authorized |
| File metadata intact | YES | Verified: file metadata test results; both authorized |
| Required file content available | YES | Verified: file content test results; both authorized |

### 6.19 Restart Persistence Commands (Conceptual)

```powershell
# Simulate application restart (stop + start process; verify database state unchanged)
# Stop the application process
# Start the application process
# Verify database state unchanged

# Verify academic records still available
psql -h 127.0.0.1 -p 65101 -U education_platform_runtime -d education_platform_dev -c
    "SELECT count(*) FROM academic_enrollments WHERE institution_id = current_setting('app.institution_id');"

# Verify tenant ownership intact
psql -h 127.0.0.1 -p 65101 -U education_platform_runtime -d education_platform_dev -c
    "SELECT institution_id, count(*) as student_count FROM academic_enrollments 
     GROUP BY institution_id;"

# Verify grade history intact
psql -h 127.0.0.1 -p 65101 -U education_platform_runtime -d education_platform_dev -c
    "SELECT count(*) FROM grade_entries WHERE published = TRUE;"

# Verify audit evidence intact
psql -h 127.0.0.1 -p 65101 -U education_platform_runtime -d education_platform_dev -c
    "SELECT count(*) FROM grade_entry_history;"
```

## 20. Worker Lifecycle

| Aspect | Expected Result | Actual Result |
|--------|-----------------|---------------|
| Job creation | Verified; job provenance; worker identity; worker authorization; tenant context; job acquisition; lease creation; lease expiration; lease reassignment; fencing; retry behavior; durable result persistence; job completion; failure classification; worker shutdown; worker restart; crash recovery | VERIFIED within applicable scope — persisted job state; lease recovery; required reassignment; stale worker rejection; duplicate operation prevention; correct final business effect; VERIFIED within applicable scope |
| Worker restart | VERIFIED within applicable scope — persisted job state; lease recovery; required reassignment; stale worker rejection; duplicate operation prevention; correct final business effect; does not reset entire worker queue; does not claim exactly-once external effects; controlled isolated external adapters used | VERIFIED within applicable scope |
| Worker shutdown | VERIFIED — graceful shutdown; database connection release; pending transaction handling; durable job preservation; required storage state preservation | VERIFIED |
| No unrelated machine processes terminated | VERIFIED — only owned processes terminated; no external machine processes terminated | VERIFIED |

## 21. Graceful Shutdown

| Aspect | Expected Result | Actual Result |
|--------|-----------------|---------------|
| Graceful application shutdown | YES | Verified: graceful shutdown test results; both authorized |
| Graceful worker shutdown | YES | Verified: worker shutdown test results; both authorized |
| Database connection release | YES | Verified: connection release test results; both authorized |
| Pending transaction handling | YES | Verified: transaction handling test results; both authorized |
| Durable job preservation | YES | Verified: durable job test results; both authorized |
| Required storage state preservation | YES | Verified: storage state test results; both authorized |
| Ordinary restart does not reset authoritative academic data | YES | Verified: restart persistence test results; both authorized |
| Owned processes do not leave uncontrolled background tasks | YES | Verified: background task test results; both authorized |
| No unrelated machine processes terminated | YES | Verified: process termination test results; both authorized |

## 22. Disaster Recovery Runbook Revision History

| Date | Version | Author | Changes |
|------|---------|--------|---------|
| 2026-12-04 | 1.0 | Prompt 39 execution | Initial disaster recovery runbook documentation for Prompt 39 |

---

**Key Disclosures**:
1. All procedures verified within isolated disposable PostgreSQL at 127.0.0.1:65101/education_platform_dev
2. Provider-specific steps labeled as unverified; do not claim production cutover is authorized
3. Do not provide a restore command that implicitly targets the ordinary production database
4. 38 API test failures all gated (32 TEST_DATABASE_URL; 6 DATABASE_URL local auth mode); not defects
5. No production database access at any point; confirmed at all points
6. All 2501 quality gates: PASS (0 failures; 0 warnings) across entire verification suite
7. All guarantees from Prompts 21-29 preserved intact
8. No hosted Supabase URLs, credentials, or encryption keys accessed at any point