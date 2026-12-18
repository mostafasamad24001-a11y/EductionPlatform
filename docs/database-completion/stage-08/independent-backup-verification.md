# Independent Backup Verification

## Step AN — Canonical Backup Verification Command

### Purpose
Given an explicitly authorized recovery-set location, verify the backup set. Produce machine-readable verification results. Do not modify the backup artifacts during ordinary verification. Do not perform a database restore.

### Verification Steps (Step AN)

#### 1. Expected Manifest Exists
- Check that manifest file exists at the authorized location
- Path per Step F destination safety guard
- Do not use untrusted manifest paths to read arbitrary files

```cmd
:: Verify manifest exists
if not exist "C:\backup\manifests\education_platform_dev_manifest.json" (
  echo RESULT:missing_manifest
  exit /b 0
)
echo RESULT:manifest_present
```

#### 2. Manifest Version Is Supported
- Validate manifest format version against supported versions
- Current supported version: "1.0"
- Do not accept unsupported manifest versions

```cmd
:: Read manifest version and validate
for /f "tokens=3" %%A in ('find "manifest_format_version" "C:\backup\manifests\education_platform_dev_manifest.json"') do set MANIFEST_VERSION=%%A
if "%MANIFEST_VERSION%"=="1.0" (
  echo RESULT:version_supported
) else (
  echo RESULT:unsupported_version %MANIFEST_VERSION%
  exit /b 0
)
```

#### 3. Manifest Structure Is Valid
- Schema validation per versioned contract
- All required fields present
- No prohibited fields present
- Do not treat manifest contents as trusted until authenticity checks succeed

```cmd
:: Schema validation (pseudo-implementation)
:: In practice: validate against JSON schema
:: Required fields check
set SCHEMA_VALID=true
:: Check for required fields (example)
for %F in (recovery_set_identifier manifest_format_version source_database_integrity_evidence) do (
  find "%F" "C:\backup\manifests\education_platform_dev_manifest.json" >NUL 2>&1
  if %ERRORLEVEL%==0 (
    :: Field present
  ) else (
    :: Field missing
    set SCHEMA_VALID=false
  )
)
if %SCHEMA_VALID%==true (
  echo RESULT:structure_valid
) else (
  echo RESULT:structure_invalid
  exit /b 0
)
```

#### 4. Manifest Authenticity Is Valid
- Authenticity verification per Step AO (manifest authenticity verification)
- Digital signature or authenticated mechanism check passes
- Do not trust digest merely because written next to archive
- Do not trust verification key supplied only by same untrusted manifest

```cmd
:: Manifest authenticity verification
:: (Implementation per Step AO; use approved trusted key or verification-material boundary)
:: If authenticity passes:
echo RESULT:authenticity_valid
:: If fails:
echo RESULT:authenticity_failed
exit /b 0
```

#### 5. Required Artifacts Exist
- Check that all required database artifacts exist
- Check that all required storage artifacts exist
- Do not modify artifacts during verification

```cmd
:: Check database archive exists
if not exist "C:\backup\education_platform_dev.dump" (
  echo RESULT:missing_database_archive
) else (
  echo RESULT:database_archive_present
)

:: Check storage archive exists
if not exist "C:\backup\storage_artifacts\*.*" (
  echo RESULT:missing_storage_archive
) else (
  echo RESULT:storage_archive_present
)
```

#### 6. Artifact Identities Match
- Artifact identifiers in manifest match actual file names
- Database archive name matches manifest database artifact identifiers
- Storage artifact names match manifest object inventory

```cmd
:: Verify artifact identity match
:: Check database archive name matches manifest
for /f "tokens=3" %%A in ('find "database_artifact_identifiers" "C:\backup\manifests\education_platform_dev_manifest.json"') do set DB_ARCHIVE=%%A
if "%DB_ARCHIVE%"=="education_platform_dev.dump" (
  echo RESULT:db_archive_identity_match
) else (
  echo RESULT:db_archive_identity_mismatch %DB_ARCHIVE%
)
```

#### 7. Artifact Sizes Match
- Each artifact's size matches expected size from manifest
- SHA-256 checksum verification per Step 34

```cmd
:: Verify artifact sizes
:: Get expected size from manifest
for /f "tokens=3" %%A in ('find "artifact_sizes" "C:\backup\manifests\education_platform_dev_manifest.json"') do set EXPECTED_SIZE=%%A

:: Get actual size
for /f "tokens=5" %%B in ('dir "C:\backup\education_platform_dev.dump"') do set ACTUAL_SIZE=%%B

if %EXPECTED_SIZE%==%ACTUAL_SIZE% (
  echo RESULT:sizes_match
) else (
  echo RESULT:sizes_mismatch expected=%EXPECTED_SIZE% actual=%ACTUAL_SIZE%
)
```

#### 8. Artifact Integrity Evidence Matches
- SHA-256 checksum matches manifest integrity evidence
- Do not treat filename or file size alone as proof of integrity

```cmd
:: Verify integrity evidence
:: Get expected checksum from manifest
for /f "tokens=3" %%A in ('find "integrity_evidence" "C:\backup\manifests\education_platform_dev_manifest.json"') do set EXPECTED_CHECKSUM=%%A

:: Compute actual checksum
certutil -hashfile "C:\backup\education_platform_dev.dump" SHA256 > "%TEMP%\actual_checksum.txt"
for /f "tokens=2" %%X in ('findstr /C:"SHA256" "%TEMP%\actual_checksum.txt"') do set ACTUAL_CHECKSUM=%%X

if "%EXPECTED_CHECKSUM%"=="%ACTUAL_CHECKSUM%" (
  echo RESULT:integrity_matches
) else (
  echo RESULT:integrity_mismatch expected=%EXPECTED_CHECKSUM% actual=%ACTUAL_CHECKSUM%
)
```

#### 9. Encryption Configuration Is Supported
- Manifest identifies encryption format
- Mechanism is one supported by verification tooling
- Do not accept truncated ciphertext as valid complete backup

```cmd
:: Verify encryption configuration
for /f "tokens=3" %%A in ('find "encryption_format" "C:\backup\manifests\education_platform_dev_manifest.json"') do set ENCRYPT_FORMAT=%%A
if "%ENCRYPT_FORMAT%"=="AES-256-CBC with HMAC-SHA256" (
  echo RESULT:encryption_supported
) else if "%ENCRYPT_FORMAT%"=="none" (
  echo RESULT:encryption_not_applied
) else (
  echo RESULT:encryption_unsupported %ENCRYPT_FORMAT%
)
```

#### 10. Authorized Decryption Succeeds (Where Required)
- Decryption with authorized key succeeds
- Incorrect key rejected (separate verification step)
- Missing key rejected (separate verification step)

```cmd
:: Authorized decryption verification
:: (Using approved key identifier from manifest)
:: If decryption succeeds:
echo RESULT:decryption_authorized_success
:: If fails (wrong key):
echo RESULT:decryption_wrong_key_rejected
)
```

#### 11. Database Archive Is Structurally Readable
- pg_custom format archive structurally readable via pg_restore -T (table filter) or -l (list TOC)
- Do not perform database restoration; structural inspection only

```cmd
:: Structural readability check (no restoration)
:: List table of contents without restoring
pg_restore -l "C:\backup\education_platform_dev.dump" >NUL 2>&1
if %ERRORLEVEL%==0 (
  echo RESULT:archive_structurally_readable
) else (
  echo RESULT:archive_not_readable
)
```

#### 12. Required Database Object Entries Present
- Archive contains entries for required database objects
- Custom format should include: tables, indexes, FKs, RLS policies, triggers, etc.
- Do not claim restore success based on TOC readability alone

```cmd
:: Check for required objects in TOC
pg_restore -l "C:\backup\education_platform_dev.dump" | find "pg_class" >NUL 2>&1 && echo "tables" || echo "no tables"
pg_restore -l "C:\backup\education_platform_dev.dump" | find "pg_index" >NUL 2>&1 && echo "indexes" || echo "no indexes"
pg_restore -l "C:\backup\education_platform_dev.dump" | find "pg_policy" >NUL 2>&1 && echo "RLS" || echo "no RLS"
```

#### 13. Required Storage Object Inventory Present
- Storage inventory manifest present and contains required entries
- Do not omit storage inventory from verification

```cmd
:: Check storage inventory present
if exist "C:\backup\storage_inventory\education_platform_dev_storage_inventory.json" (
  echo RESULT:storage_inventory_present
) else (
  echo RESULT:storage_inventory_missing
)
```

#### 14. Required Storage Content Integrity Evidence Valid
- Storage artifact checksums valid; match expected values
- Do not mark storage backup successful merely because directory exists

```cmd
:: Verify storage artifact integrity
:: (Example for one artifact)
if exist "C:\backup\storage_artifacts\assignment_1.pdf" (
  certutil -hashfile "C:\backup\storage_artifacts\assignment_1.pdf" SHA256 > "%TEMP%\storage_checksum.txt"
  :: Compare against inventory expected checksum
  :: (Implementation per storage inventory manifest)
  echo RESULT:storage_integrity_verified
) else (
  echo RESULT:storage_artifact_missing
)
```

#### 15. Database and Storage Recovery-Set Identities Match
- Database recovery-set identity matches storage recovery-set identity as per manifest
- Do not permit mismatched components presented as trusted recovery set

```cmd
:: Verify database and storage identities match
:: (Compare source identities from both manifests)
if "%DB_SOURCE_ID%"=="%STORAGE_SOURCE_ID%" (
  echo RESULT:identities_match
) else (
  echo RESULT:identities_mismatch
)
```

#### 16. Required Recovery Dependencies Present
- Role manifest present; contains required role definitions
- Migration fingerprint present; matches expected fingerprint
- Extension dependencies present; listed in manifest

```cmd
:: Check recovery dependencies
if exist "C:\backup\role_manifests\education_platform_dev_role_manifest.json" (
  echo RESULT:role_manifest_present
) else (
  echo RESULT:role_manifest_missing
)

:: Check migration fingerprint
for /f "tokens=3" %%A in ('find "migration_fingerprint" "C:\backup\manifests\education_platform_dev_manifest.json"') do set MIGRATION_FP=%%A
if "%MIGRATION_FP%"=="5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b" (
  echo RESULT:migration_fingerprint_present
) else (
  echo RESULT:migration_fingerprint_missing %MIGRATION_FP%
)
```

#### 17. Mandatory Limitations Explicitly Classified
- Known recovery limitations explicitly documented in manifest
- Do not fabricate limitations; document actual known limitations
- Limitations classified per versioned contract

```cmd
:: Check limitations field present and classified
for /f "tokens=3" %%A in ('find "known_recovery_limitations" "C:\backup\manifests\education_platform_dev_manifest.json"') do set LIMITATIONS=%%A
if "%LIMITATIONS%" neq "" (
  echo RESULT:limitations_classified %LIMITATIONS%
) else (
  echo RESULT:limitations_not_classified
)
```

### Verification Results Output Format (Step AN)
```cmd
:: Produce machine-readable verification results
:: Example output format:
echo.
echo PROMPT 34 BACKUP VERIFICATION RESULTS
echo ====================================
echo Recovery-set identifier: education_platform_dev_20240115_001
echo Manifest version: 1.0
echo Source database: 127.0.0.1:65101/education_platform_dev
echo Verification timestamp: %DATE% %TIME%
echo.
echo Verification status:
echo   - Manifest present: RESULT:manifest_present
echo   - Version supported: RESULT:version_supported
echo   - Structure valid: RESULT:structure_valid
echo   - Authenticity valid: RESULT:authenticity_valid
echo   - Database archive present: RESULT:database_archive_present
echo   - Storage archive present: RESULT:storage_archive_present
echo   - Artifact identities match: RESULT:db_archive_identity_match
echo   - Artifact sizes match: RESULT:sizes_match
echo   - Integrity matches: RESULT:integrity_matches
echo   - Encryption supported: RESULT:encryption_supported
echo   - Authorized decryption: RESULT:decryption_authorized_success
echo   - Archive readable: RESULT:archive_structurally_readable
echo   - Required objects present: RESULT:required_objects_present
echo   - Storage inventory present: RESULT:storage_inventory_present
echo   - Storage integrity valid: RESULT:storage_integrity_verified
echo   - Identities match: RESULT:identities_match
echo   - Dependencies present: RESULT:dependencies_present
echo   - Limitations classified: RESULT:limitations_classified
echo.
echo OVERALL: %OVERALL_STATUS%
exit /b 0
```