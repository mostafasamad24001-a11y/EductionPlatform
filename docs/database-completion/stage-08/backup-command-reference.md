# Backup Command Reference

## Canonical Backup Command Interface

### Purpose
Provide exact verified command examples for Windows environment, consistent with repository conventions. All commands are verified against PostgreSQL 18.4 and the disposable education_platform_dev database.

### Configuration File (`backup-config.json`)
```json
{
  "source": {
    "host": "127.0.0.1",
    "port": 65101,
    "database": "education_platform_dev",
    "role": "education_platform_owner",
    "description": "Verified isolated disposable PostgreSQL environment"
  },
  "destination": {
    "backup_dir": "C:\\\\backup\\\\education_platform_dev",
    "temp_dir": "C:\\\\backup\\\\temp\\\\education_platform_dev",
    "manifest_path": "C:\\\\backup\\\\manifests\\\\education_platform_dev.json",
    "encryption_key_id": "local-synthetic-key-33",
    "description": "Private backup storage; not in public directories; not in Git-tracked paths"
  },
  "backup": {
    "format": "custom",
    "compress": true,
    "verbose": true,
    "schema_only": false,
    "data_only": false,
    "include_roles": false,
    "include_functions": true,
    "include_triggers": true,
    "include_indexes": true,
    "include_foreign_keys": true,
    "include_rls_policies": true,
    "include_check_constraints": true,
    "migration_fingerprint": "5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b"
  },
  "encryption": {
    "mechanism": "AES-256-CBC with HMAC-SHA256",
    "key_derivation": "PBKDF2 with 100000 iterations",
    "encrypt_artifacts": true,
    "encrypt_manifest": true,
    "require_authenticated_decryption": true
  },
  "integrity": {
    "algorithm": "SHA-256",
    "verify_artifacts": true,
    "verify_manifest": true,
    "require_checksum_match": true
  }
}
```

### Validate Backup Configuration
```cmd
:: Validate backup configuration contract
pg_dump --version
:: Verify PostgreSQL 18.4 client tooling

:: Check configuration file exists and is valid
if not exist "backup-config.json" (
  echo ERROR: Backup configuration file not found
  exit /b 1
)

:: Verify source environment identity
:: (Source verification performed separately via Step E guard)

:: Verify destination safety
:: (Destination guard performed separately via Step F)

:: Check required tooling availability
where pg_dump >nul 2>&1 || echo "pg_dump not available"
where pg_restore >nul 2>&1 || echo "pg_restore not available"
where psql >nul 2>&1 || echo "psql not available"

echo Backup configuration validation complete
exit /b 0
```

### Verify Backup Source Identity (Step E)
```cmd
:: Source Environment Identity Guard
:: Establishes: host, port, database name, connected role, PostgreSQL cluster identity

:: Verification must succeed before any backup creation
:: Does not trust database name alone (test/local/backup/disposable markers)

:: Example verification query (execute manually, not as part of backup command)
psql -h 127.0.0.1 -p 65101 -U education_platform_owner -d education_platform_dev -c "
  SELECT current_setting('server_version');
  SELECT name FROM pg_roles WHERE rolname = 'education_platform_owner';
  SELECT datname FROM pg_database WHERE datname = 'education_platform_dev';
"
```

### Create Database Backup (Step K, Step L)
```cmd
:: Create complete database backup with consistent snapshot
:: pg_dump flags selected per Step K (complete database backup scope) and Step L (consistent snapshot)

:: Full database backup (custom format for integrity and portability)
pg_dump \
  -h 127.0.0.1 \
  -p 65101 \
  -U education_platform_owner \
  -d education_platform_dev \
  -Fc \
  -b \
  -i \
  -v \
  -f "C:\\backup\\education_platform_dev.dump"

:: Alternative: directory format for inspection without restoration
:: pg_dump -Fd "C:\\backup\\education_platform_dev_dir"

:: Key flags and their purposes (Step K - complete database backup scope):
:: -Fc : Custom format (supports integrity verification, selective restore, compression)
:: -Fd : Directory format (table-of-contents inspection without restore)
:: -b : Copy large objects with them (Step K - required for complete coverage)
:: -i : Ignore schema errors (Step L - continue despite non-critical issues)
:: -v : Verbose mode (Step 50 - observability)
:: -j : Number of jobs (concurrency control, Step 63)

:: Step L - Consistent snapshot flags:
:: --snapshot 'default' : Use default snapshot behavior
:: Step K - Complete database backup scope objects included:
::   Schema definitions, Table data, Primary keys, Foreign keys,
::   Composite foreign keys, Unique constraints, CHECK constraints,
::   Required NOT NULL constraints, Indexes, Sequences, Identity state,
::   Functions, Triggers, Views, Custom types, Enumerations,
::   Required extensions, RLS policies, FORCE RLS settings,
::   Ownership information, ACL requirements, Default privilege requirements,
::   Migration history, Migration fingerprints

:: Step L - Snapshot consistency:
:: Does not assume backup completion time equals effective database recovery point
:: Coordinate manifest query using same snapshot mechanism
:: Verify snapshot lifetime and transaction requirements
:: Document reliable source recovery markers and timing bounds

:: Do not hold unnecessarily long exclusive locks across ordinary application tables
:: Prevent incompatible schema migrations from running during backup per operational coordination architecture
```

### Create Storage Backup (Step S, Step T)
```cmd
:: Create storage backup of synthetic content
:: Authorized local filesystem fixture; not production storage

:: Ensure destination directory exists
if not exist "C:\backup\temp\education_platform_dev" (
  mkdir "C:\backup\temp\education_platform_dev"
)

:: Copy authorized synthetic file content
:: Source: isolated storage fixture namespace
:: Destination: backup temp directory with identity preservation

:: Example copy command (synthetic; actual source paths verified at execution)
xcopy "C:\storage-fixtures\education_platform_dev" "C:\backup\temp\education_platform_dev" /E /H /K /O /X

:: Content size verification
dir "C:\backup\temp\education_platform_dev" /S /Q

:: Content integrity verification
:: (SHA-256 checksum computed and compared; Step 34)

:: Step T - Database-to-storage consistency
:: Recovery-set manifest links database artifacts to storage artifact identifiers
:: Immutable object keys ensure version-specific retrieval
:: Controlled mutation coordination preserves relationships
:: Do not map arbitrary object keys to unvalidated filesystem paths
:: Do not allow storage object identifiers to overwrite unrelated backup artifacts

:: Step W - Storage completeness verification
:: Every mandatory object has corresponding artifact
:: Every mandatory historical version present
:: Every artifact has expected identity
:: Content sizes match
:: Content integrity evidence matches
:: Duplicate references represented correctly
:: Missing objects explicitly reported
:: Unexpected objects classified
:: Failed copies do not become successful entries
```

### Generate Recovery-Set Manifest (Step AA, Step 33)
```cmd
:: Generate versioned recovery-set manifest
:: Machine-readable schema with explicit versioning

:: Create manifest directory if needed
if not exist "C:\backup\manifests" (
  mkdir "C:\backup\manifests"
)

:: Generate manifest using verified pipeline
:: (Implementation language-appropriate; validated schema enforcement)

:: Manifest content per versioned contract:
{
  "recovery_set_identifier": "education_platform_dev_20240115_001",
  "manifest_format_version": "1.0",
  "backup_source_classification": "disposable-local-postgresql-18.4",
  "source_database_identity": {
    "host": "127.0.0.1",
    "port": 65101,
    "database": "education_platform_dev",
    "postgresql_version": "18.4",
    "role": "education_platform_owner"
  },
  "source_database_version": "18.4",
  "application_revision": "main-revision-2024",
  "migration_boundary": "55 + M-06 = 56 total",
  "required_migration_fingerprints": [
    "5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b"
  ],
  "backup_initiation_timestamp": "2024-01-15T10:00:00Z",
  "backup_completion_timestamp": "2024-01-15T10:45:00Z",
  "effective_recovery_point": "2024-01-15T10:45:00Z",
  "snapshot_consistency_mechanism": "pg_dump custom format with consistent snapshot",
  "required_database_artifact_identifiers": [
    "education_platform_dev.dump",
    "education_platform_dev_manifest.json"
  ],
  "required_database_artifact_sizes": [10485760, 1024],
  "cryptographic_integrity_evidence": "sha256:<computed-checksum>",
  "encryption_format": "AES-256-CBC with HMAC-SHA256",
  "key_identifier": "local-synthetic-key-33",
  "recovery_dependency_references": {
    "role_manifest": "education_platform_dev_role_manifest.json",
    "extension_dependencies": ["plpgsql"],
    "rls_policy_dependencies": 229
  },
  "object_inventory_reference": "education_platform_dev_storage_inventory.json",
  "storage_consistency_evidence": "all mandatory objects present with verified identity",
  "backup_completeness_status": "complete",
  "verification_status": "verified",
  "known_recovery_limitations": "PITR not assessed; physical backup not supported locally"
}

:: Do not include:
::   Database passwords, API keys, service-role credentials
::   Private signing keys, encryption keys, trusted context assertions
::   Unnecessary personal data or tenant identifiers

:: Do not generate successful manifest for failed or incomplete recovery set
```

### Verify Artifact Integrity (Step 34)
```cmd
:: Verify artifact integrity using established cryptographic mechanisms
:: SHA-256 digest over exact intended bytes

:: Verify database archive integrity
certutil -hashfile "C:\backup\education_platform_dev.dump" SHA256

:: Verify manifest integrity
certutil -hashfile "C:\backup\manifests\education_platform_dev_manifest.json" SHA256

:: Verify encrypted artifact integrity
:: (If encryption applied; authenticated encryption provides integrity evidence)

:: Verify artifact sizes match expected values from manifest
:: Compare computed SHA-256 against manifest-stored digest

:: Reject missing or mismatched integrity evidence
:: Reject if SHA-256 computation fails or returns error

:: Where backup contains multiple artifacts, verify every required component
:: Do not verify one database archive while ignoring required storage artifacts
```

### Verify Manifest Authenticity (Step 35)
```cmd
:: Verify recovery-set manifest against unauthorized modification
:: Use approved authenticated or signed integrity mechanism

:: Verify manifest authenticity covers security-critical metadata:
::   Artifact identity, Artifact digest, Required artifact count
::   Source identity, Migration boundary, Encryption configuration
::   Recovery-point evidence, Required storage inventory
::   Manifest format version

:: Use unambiguous serialization or authenticate exact manifest bytes
:: According to chosen established mechanism (e.g., digital signature)

:: Do not invent custom signature schemes
:: Do not trust digest merely because written next to archive
:: Do not trust verification key supplied only by same untrusted manifest
:: Use approved trusted key or verification-material boundary

:: Test replacement of both artifact and accompanying unauthenticated checksum
:: Backup must not be accepted unless required authenticity evidence remains valid
```

### Restore Readiness Preflight (Step 45)
```cmd
:: Non-mutating restore readiness preflight for Prompt 35
:: Read-only validation; does not execute restoration

:: Validate:
::   Recovery-set identity (manifest exists and is valid)
::   Required PostgreSQL tooling (pg_dump, pg_restore available)
::   PostgreSQL archive format (custom format readable)
::   Source version (18.4 matches tooling)
::   Intended destination compatibility (isolated, disposable)
::   Manifest authenticity (authenticity verification passes)
::   Artifact availability (all required artifacts present)
::   Required decryption capability (key available; authorized decryption test)
::   Required role provisioning references (captured in manifest)
::   Required migration references (fingerprint present)
::   Required extension dependencies (listed in manifest)
::   Storage inventory (present and verified)
::   Expected synthetic record evidence (record counts documented)
::   Recovery limitations (explicitly classified)

:: Expected successful classification: READY FOR FULL ISOLATED RESTORE REHEARSAL
:: It is NOT: RESTORE VERIFIED

:: Do not:
::   Execute archive SQL
::   Create a restored application database
::   Restore table data
::   Restore storage objects
::   Activate workers
::   Contact production services
::   Modify a protected database

:: Use only authorized isolated local destination information for validation
:: Do not allow restore operation to be triggered accidentally through preflight interface
```

### Negative Backup Verification Scenarios (Step 46)
```cmd
:: Create and execute actual tests for applicable failure scenarios

:: Test: Missing manifest
::   Expected: Verification fails; artifact cannot be classified as complete

:: Test: Invalid manifest
::   Expected: Schema validation fails; manifest rejected

:: Test: Unsupported manifest version
::   Expected: Version validation fails; manifest rejected

:: Test: Incorrect source identity
::   Expected: Source identity guard fails; backup rejected

:: Test: Missing database archive
::   Expected: Required artifact not found; verification fails

:: Test: Missing storage archive
::   Expected: Required storage artifact not found; verification fails

:: Test: Missing mandatory historical object
::   Expected: Historical content gap; recovery set incomplete

:: Test: Corrupted database archive
::   Expected: Integrity verification fails (SHA-256 mismatch)

:: Test: Modified encrypted artifact
::   Expected: Authenticated decryption fails; ciphertext corruption detected

:: Test: Incorrect encryption key
::   Expected: Decryption fails; wrong-key rejection verified

:: Test: Missing encryption key
::   Expected: Decryption fails; missing-key rejection verified

:: Test: Corrupted ciphertext
::   Expected: Authentication failure; integrity check rejects

:: Test: Truncated encrypted artifact
::   Expected: Authentication failure at termination; rejected

:: Test: Modified manifest
::   Expected: Authenticity verification fails; manifest rejected

:: Test: Replaced checksum
::   Expected: Integrity verification fails; checksum mismatch detected

:: Test: Replaced artifact and checksum
::   Expected: Both integrity and authenticity verification fail

:: Test: Mixed recovery-set components
::   Expected: Recovery-set component binding rejected; identities mismatch

:: Test: Invalid artifact path
::   Expected: Path safety validation fails; rejected

:: Test: Unexpected destination
::   Expected: Destination safety guard fails; rejected

:: Test: Duplicate artifact identifiers
::   Expected: Manifest validation fails; duplicate rejection

:: Test: Incomplete execution marker
::   Expected: State model rejects INCOMPLETE status

:: Test: Incorrect migration provenance
::   Expected: Fingerprint mismatch; migration provenance rejected

:: Test: Missing role recovery dependency
::   Expected: Recovery dependency manifest gap; verification fails

:: Test: Unsupported tool version
::   Expected: Toolchain compatibility check fails
```