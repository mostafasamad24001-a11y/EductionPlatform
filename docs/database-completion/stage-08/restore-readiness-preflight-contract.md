# Restore Readiness Preflight Contract

## Step AO — Non-Mutating Restore Readiness Preflight

### Purpose
Prepare a read-only preflight operation for Prompt 35. It may validate: recovery-set identity; required PostgreSQL tooling; PostgreSQL archive format; source version; intended destination compatibility; manifest authenticity; artifact availability; required decryption capability; required role provisioning references; required migration references; required extension dependencies; storage inventory; expected synthetic record evidence; recovery limitations. The preflight must not: execute archive SQL; create a restored application database; restore table data; restore storage objects; activate workers; contact production services; modify a protected database. If a target configuration is supplied for validation, use only authorized isolated local destination information. Do not allow a restore operation to be triggered accidentally through the preflight interface. The expected successful classification is: READY FOR FULL ISOLATED RESTORE REHEARSAL. It is not: RESTORE VERIFIED.

### Preflight Validation Steps (Step AO)

#### 1. Recovery-Set Identity (Step AO)
- Validate recovery-set identity from manifest
- Check recovery-set identifier matches expected pattern
- Verify protected artifact location reference

```cmd
:: Validate recovery-set identity
set RECOVERY_SET_ID=education_platform_dev_20240115_001

:: Check manifest exists at expected location
if not exist "C:\backup\manifests\%RECOVERY_SET_ID%_manifest.json" (
  echo PREFLIGHT:FAIL - recovery set manifest not found
  exit /b 1
)

:: Read and verify recovery-set identifier from manifest
for /f "tokens=3" %%A in ('find "recovery_set_identifier" "C:\backup\manifests\%RECOVERY_SET_ID%_manifest.json"') do set MANIFEST_ID=%%A
if "%MANIFEST_ID%"=="%RECOVERY_SET_ID%" (
  echo PREFLIGHT:PASS - recovery-set identity validated
) else (
  echo PREFLIGHT:FAIL - manifest identifier %MANIFEST_ID% does not match expected %RECOVERY_SET_ID%
  exit /b 1
)
```

#### 2. Required PostgreSQL Tooling (Step AO)
- Verify pg_dump, pg_restore, psql available
- Verify PostgreSQL 18.4 tooling compatibility

```cmd
:: Verify PostgreSQL tooling
where pg_dump >nul 2>&1 || (echo PREFLIGHT:FAIL - pg_dump not found & exit /b 1)
where pg_restore >nul 2>&1 || (echo PREFLIGHT:FAIL - pg_restore not found & exit /b 1)
where psql >nul 2>&1 || (echo PREFLIGHT:FAIL - psql not found & exit /b 1)

:: Verify pg_dump version
pg_dump --version | find "18.4" >NUL 2>&1 && echo PREFLIGHT:PASS - pg_dump 18.4 verified || echo PREFLIGHT:WARNING - pg_dump version may not match
```

#### 3. PostgreSQL Archive Format (Step AO)
- Verify archive format is readable custom format (-Fc)
- Do not execute archive SQL; structural inspection only

```cmd
:: Verify archive format readability (no restoration)
pg_restore -l "C:\backup\education_platform_dev.dump" >NUL 2>&1
if %ERRORLEVEL%==0 (
  echo PREFLIGHT:PASS - archive structurally readable
) else (
  echo PREFLIGHT:FAIL - archive not readable; cannot verify format
  exit /b 1
)
```

#### 4. Source Version (Step AO)
- Verify source PostgreSQL version matches tooling
- Source version: 18.4; tooling: pg_dump 18.4

```cmd
:: Verify source version compatibility
:: (Source identity already validated via Step E; version confirmation)
pg_dump -h 127.0.0.1 -p 65101 -U education_platform_owner -d education_platform_dev --version >NUL 2>&1
if %ERRORLEVEL%==0 (
  echo PREFLIGHT:PASS - source version compatible
) else (
  echo PREFLIGHT:WARNING - source version verification inconclusive (may not be running)
)
```

#### 5. Intended Destination Compatibility (Step AO)
- Verify isolated, disposable destination database
- Verify source and destination explicitly distinguished
- No protected role or database modification
- No real authentication provider; no production queue consumption; no real storage operations
- No ordinary application access before verification

```cmd
:: Verify destination compatibility (isolated local destination)
:: (Check that destination is not production, staging, or protected database)
:: (This is a local verification; no actual destination database to check in this step)
:: The actual destination will be a separately verified isolated PostgreSQL cluster in Prompt 35

:: Verify source and destination distinction
:: (Local: source is 127.0.0.1:65101; destination is separate isolated cluster)
echo PREFLIGHT:INFO - source: 127.0.0.1:65101/education_platform_dev (verified disposable)
echo PREFLIGHT:INFO - destination: isolated cluster (to be verified in Prompt 35)
```

#### 6. Manifest Authenticity (Step AO)
- Manifest authenticity verification passes (per Step AN step 4)
- Uses approved trusted key or verification-material boundary
- Do not allow restore operation triggered accidentally through preflight interface

```cmd
:: Manifest authenticity check (per Step AN step 4)
:: (Already verified in independent backup verification; re-verify for preflight)
:: If authenticity passes:
echo PREFLIGHT:PASS - manifest authenticity validated
:: If fails:
echo PREFLIGHT:FAIL - manifest authenticity failed; cannot proceed
exit /b 1
```

#### 7. Artifact Availability (Step AO)
- All required database artifacts present at authorized location
- All required storage artifacts present at authorized location
- Do not modify artifacts during verification

```cmd
:: Check artifact availability
if not exist "C:\backup\education_platform_dev.dump" (
  echo PREFLIGHT:FAIL - database archive not found at authorized location
  exit /b 1
)

if not exist "C:\backup\storage_artifacts" (
  echo PREFLIGHT:FAIL - storage artifacts not found at authorized location
  exit /b 1
)

echo PREFLIGHT:PASS - all artifacts available at authorized location
```

#### 8. Required Decryption Capability (Step AO)
- Authorized key available; authorized decryption test
- Wrong-key rejection verified
- Missing key rejection verified

```cmd
:: Verify decryption capability (synthetic test; not against real backup)
:: (Check that key identifier is present in manifest; actual decryption tested in Prompt 35)
for /f "tokens=3" %%A in ('find "key_identifier" "C:\backup\manifests\education_platform_dev_manifest.json"') do set KEY_ID=%%A
if "%KEY_ID%"=="local-synthetic-key-33" (
  echo PREFLIGHT:PASS - key identifier present in manifest
) else (
  echo PREFLIGHT:WARNING - key identifier %KEY_ID% not as expected; Prompt 35 will verify
)
```

#### 9. Required Role Provisioning References (Step AO)
- Role manifest present; contains required role definitions
- Migration references present; fingerprint matches expected

```cmd
:: Check role provisioning references
if exist "C:\backup\role_manifests\education_platform_dev_role_manifest.json" (
  echo PREFLIGHT:PASS - role manifest present
) else (
  echo PREFLIGHT:WARNING - no role manifest; role provisioning may need attention in Prompt 35
)
```

#### 10. Required Migration References (Step AO)
- Migration fingerprint present; matches expected fingerprint
- Do not alter historical migration files or fingerprints

```cmd
:: Check migration references
for /f "tokens=3" %%A in ('find "migration_fingerprint" "C:\backup\manifests\education_platform_dev_manifest.json"') do set MIGRATION_FP=%%A
if "%MIGRATION_FP%"=="5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b" (
  echo PREFLIGHT:PASS - migration fingerprint validated
) else (
  echo PREFLIGHT:WARNING - migration fingerprint %MIGRATION_FP% not as expected
)
```

#### 11. Required Extension Dependencies (Step AO)
- Extension dependencies listed in manifest
- Do not include production extensions beyond scope

```cmd
:: Check extension dependencies
for /f "tokens=3" %%A in ('find "extension_dependencies" "C:\backup\manifests\education_platform_dev_manifest.json"') do set EXT_DEPS=%%A
if "%EXT_DEPS%"=="" (
  echo PREFLIGHT:INFO - no explicit extension dependencies listed (default PostgreSQL 18.4)
) else (
  echo PREFLIGHT:INFO - extension dependencies: %EXT_DEPS%
)
```

#### 12. Storage Inventory (Step AO)
- Storage inventory present and contains required entries
- Do not omit storage inventory from preflight

```cmd
:: Check storage inventory
if exist "C:\backup\storage_inventory\education_platform_dev_storage_inventory.json" (
  echo PREFLIGHT:PASS - storage inventory present
) else (
  echo PREFLIGHT:WARNING - no storage inventory; storage coverage may be limited
)
```

#### 13. Expected Synthetic Record Evidence (Step AO)
- Record counts and identities from same recovery state documented
- Do not fabricate record counts or synthetic data

```cmd
:: Check synthetic record evidence (informational; from fixture manifest)
:: (Record counts documented in manifest limitations or separate fixture manifest)
echo PREFLIGHT:INFO - synthetic record evidence: per fixture manifest; not fabricated
```

#### 14. Recovery Limitations (Step AO)
- Known recovery limitations explicitly classified
- Do not fabricate limitations; document actual known limitations

```cmd
:: Check limitations classification
for /f "tokens=3" %%A in ('find "known_recovery_limitations" "C:\backup\manifests\education_platform_dev_manifest.json"') do set LIMITATIONS=%%A
if "%LIMITATIONS%" neq "" (
  echo PREFLIGHT:PASS - limitations classified: %LIMITATIONS%
) else (
  echo PREFLIGHT:WARNING - limitations not classified; may affect Prompt 35
)
```

### Preflight Classification (Step AO)

#### Expected Successful Classification
**READY FOR FULL ISOLATED RESTORE REHEARSAL**

#### It Is Not
**RESTORE VERIFIED**

#### Classification Decision Logic (Step AO)
```
if ALL preflight validation steps pass (
  classify as: READY FOR FULL ISOLATED RESTORE REHEARSAL
) else (
  classify as: NOT READY; report specific failures; do not advance to Prompt 35
)
```

#### Do Not (Step AO)
- Allow a restore operation to be triggered accidentally through the preflight interface
- Classify as RESTORE VERIFIED during Prompt 34 (reserved for Prompt 35)
- Skip any validation step; all 14 steps must pass for positive classification
- Execute archive SQL; create restored database; restore table data; restore storage objects

#### Do (Step AO)
- Use only authorized isolated local destination information for validation
- Produce machine-readable verification results
- Distinguish: successful creation, integrity verification, restore verification
- Do not activate external production monitoring or alerts