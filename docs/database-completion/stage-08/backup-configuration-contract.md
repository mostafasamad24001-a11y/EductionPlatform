# Backup Configuration Contract

## Purpose
Typed or schema-validated backup configuration contract with fail-closed behavior. All mandatory fields validated before initiating backup work.

## Configuration Schema

### Source Environment (MANDATORY)
- **source.host**: Explicit host identity (e.g., "127.0.0.1")
  - *Do not accept*: localhost alone as sufficient isolation evidence
  - *Do not accept*: production-like, shared, unidentified, or mismatched sources
- **source.port**: Explicit port number (e.g., 65101)
- **source.database**: Explicit database name (e.g., "education_platform_dev")
- **source.role**: Expected PostgreSQL role (e.g., "education_platform_owner")
- **source.description**: Environment classification (e.g., "verified isolated disposable PostgreSQL")

### Source Identity Guard (Step E) - Validation Results Must Pass Before Backup
- **source.host_verified**: true/false - Host identity independently verified
- **source.port_verified**: true/false - Port independently verified
- **source.database_verified**: true/false - Database name verified
- **source.role_verified**: true/false - Role independently verified
- **source.environment_classification**: "disposable-local", "test", "production", etc.
- **source.isolation_evidence**: Documentation of approved isolation

### Destination Safety (Step F) - MANDATORY Validation
- **destination.backup_dir**: Canonical path, e.g., "C:\backup\education_platform_dev"
  - *Do not write* into publicly served application directories
  - *Do not place* backup artifacts in Git-tracked directories without appropriate exclusion
  - *Do not* use unsanitized user input as filename
- **destination.temp_dir**: Private temporary working directory, e.g., "C:\backup\temp\education_platform_dev"
  - *Authorized* for plaintext artifacts during encryption pipeline
  - *Must have* appropriate filesystem access controls
  - *Must cleanup* on success and failure
- **destination.manifest_path**: e.g., "C:\backup\manifests\education_platform_dev.json"
  - *Not* in ordinary application logs
  - *Not* in public shared folders
- **destination.is_authorized**: true/false - Destination independently validated
- **destination.collision_prevention**: true/false - Existing backup set collision prevention

### Backup Execution Parameters (MANDATORY)
- **backup.format**: Supported format (e.g., "custom", "directory")
  - *Do not* support unsupported backup formats
  - *Do not* claim unsupported formats provide required coverage
- **backup.compress**: Boolean - compression enabled/disabled
- **backup.verbose**: Boolean - verbose output enabled/disabled
- **backup.include_roles**: Boolean - include role definitions in archive
- **backup.include_functions**: Boolean - include database functions
- **backup.include_triggers**: Boolean - include database triggers
- **backup.include_indexes**: Boolean - include index definitions
- **backup.include_foreign_keys**: Boolean - include foreign key definitions
- **backup.include_rls_policies**: Boolean - include RLS policy definitions
- **backup.include_check_constraints**: Boolean - include CHECK constraint definitions
- **backup.migration_fingerprint**: Required fingerprint preservation (e.g., "5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b")

### Encryption Parameters (MANDATORY if artifacts contain sensitive data)
- **encryption.mechanism**: Approved mechanism (e.g., "AES-256-CBC with HMAC-SHA256")
  - *Do not* design custom cryptographic algorithms
  - *Do not* implement homemade cryptographic framing
- **encryption.key_derivation**: Key derivation method (e.g., "PBKDF2 with 100000 iterations")
  - *Do not* invent custom password derivation logic
  - *Do not* use obsolete or unauthenticated encryption
- **encryption.encrypt_artifacts**: true/false - whether to encrypt backup artifacts
- **encryption.encrypt_manifest**: true/false - whether to encrypt the manifest
- **encryption.require_authenticated_decryption**: true/false - whether authorized decryption must succeed
- **encryption.key_identifier**: Identifier for the encryption key (not the key itself)

### Integrity Parameters (MANDATORY)
- **integrity.algorithm**: Verified algorithm (e.g., "SHA-256")
- **integrity.verify_artifacts**: true/false - whether to verify artifact integrity
- **integrity.verify_manifest**: true/false - whether to verify manifest integrity
- **integrity.require_checksum_match**: true/false - whether checksum match is required

## Validation Rules (Fail-Closed)

### Mandatory Field Validation
All of the following must be present and valid before backup initiation:

1. **source.host** is present and not empty
2. **source.port** is present and not empty
3. **source.database** is present and not empty
4. **source.role** is present and not empty
5. **destination.backup_dir** is present, not empty, and not a public directory
6. **destination.temp_dir** is present, not empty, and not a public directory
7. **backup.format** is present, not empty, and supported
8. **encryption.mechanism** is present if artifacts contain sensitive data
9. **integrity.algorithm** is present and verified

### Rejection Conditions (Configuration Must Be Rejected)
Configuration is rejected and backup must not proceed if any of:

1. **Missing source identity**: Any of source.host, source.port, source.database, source.role is missing or empty
2. **Unknown environment**: Source environment classification not recognized or approved
3. **Ambiguous database configuration**: Source database name does not match expected pattern
4. **Unsupported backup format**: Format not in supported list (pg_dump available formats)
5. **Missing encryption configuration**: Artifacts contain sensitive data but no encryption mechanism specified
6. **Unapproved destination**: Destination path is public, Git-tracked, or otherwise unapproved
7. **Invalid path configurations**: Paths contain traversal sequences, absolute paths from other contexts, or symbolic links
8. **Unsupported manifest versions**: Manifest format version not recognized or approved
9. **Invalid timeout values**: Timeout outside acceptable range (if specified)
10. **Unsafe resource limits**: Concurrency or resource limits outside safe bounds

### Do Not Allow
- Ordinary runtime DATABASE_URL configuration to become implicit privileged backup source
- Silent fallback to another database if source verification fails
- Ordinary application connection pool credentials used for backup execution

### Use Explicit
- Backup-specific configuration (not inferred from application configuration)
- Fail-closed behavior (any validation failure stops backup execution)
- Actual privilege verification during Prompt 34 (not assumed)

### Example Validation Workflow
```cmd
:: Configuration validation - fail-closed

:: 1. Check configuration file exists
if not exist "backup-config.json" (
  echo ERROR: Backup configuration file missing
  exit /b 1
)

:: 2. Validate source identity
set SOURCE_VALIDATED=false
if "%SOURCE_HOST%"=="127.0.0.1" if "%SOURCE_PORT%"=="65101" if "%SOURCE_DATABASE%"=="education_platform_dev" if "%SOURCE_ROLE%"=="education_platform_owner" (
  set SOURCE_VALIDATED=true
)

if %SOURCE_VALIDATED%==false (
  echo ERROR: Source identity not validated
  exit /b 1
)

:: 3. Validate destination safety
if "%DEST_BACKUP_DIR%"=="C:\backup\education_platform_dev" if "%DEST_TEMP_DIR%"=="C:\backup\temp\education_platform_dev" (
  set DEST_VALIDATED=true
)

if %DEST_VALIDATED%==false (
  echo ERROR: Destination not validated
  exit /b 1
)

:: 4. Validate backup format
if "%BACKUP_FORMAT%"=="custom" if "%BACKUP_COMPRESS%"=="true" set FORMAT_VALIDATED=true

if %FORMAT_VALIDATED%==false (
  echo ERROR: Backup format not validated
  exit /b 1
)

:: 5. All validations passed
echo Backup configuration validation PASSED
exit /b 0
```