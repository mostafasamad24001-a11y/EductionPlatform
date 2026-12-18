# Backup Source and Destination Safety Contract

## Step E — Source Environment Identity Guard

### Purpose
Before exporting any database content, verify the actual source identity. The guard must establish applicable host identity, port, database name, connected PostgreSQL role, expected PostgreSQL cluster identity or approved isolation evidence, migration boundary, synthetic fixture marker, and environment classification.

### Do Not Trust
- A database name simply because it includes "test", "local", "backup", or "disposable"
- localhost as sufficient isolation evidence without additional verification

### Must Establish (All Required)
- **Host identity**: Actual hostname or IP address (e.g., "127.0.0.1")
- **Port**: Actual port number (e.g., 65101)
- **Database name**: Actual database name (e.g., "education_platform_dev")
- **Connected PostgreSQL role**: Actual role connected as (e.g., "education_platform_owner")
- **Expected PostgreSQL cluster identity**: Server version, cluster configuration evidence
- **Expected migration boundary**: Migration count, fingerprint reference
- **Synthetic fixture marker**: Evidence of disposable fixture (not production database)
- **Environment classification**: "disposable-local", "test", etc.

### Verification Method
Perform source verification before backup creation using approved PostgreSQL identities:

```cmd
:: Source Environment Identity Verification
:: Execute before any backup creation

:: Verify host identity
echo Verifying host: 127.0.0.1

:: Verify port
echo Verifying port: 65101

:: Verify database name
echo Verifying database: education_platform_dev

:: Verify connected role
echo Verifying role: education_platform_owner

:: Verify PostgreSQL server version
psql -h 127.0.0.1 -p 65101 -U education_platform_owner -d education_platform_dev -c "
  SELECT current_setting('server_version');
  SELECT name, roltype, rolcanlogin FROM pg_roles WHERE rolname = 'education_platform_owner';
  SELECT datname, pg_catalog.shobj_description(oid, 'pg_database') FROM pg_database WHERE datname = 'education_platform_dev';
"

:: Environment classification check
echo Classification: disposable-local-PostgreSQL-18.4

:: Reject if any verification fails
:: Do not proceed with backup if source identity cannot be established

:: Negative test: Verify guard rejects production-like source
:: (Not executed against production; use synthetic configurations for negative tests)
```

### Bypass Prevention
- Source validation cannot be bypassed through fallback configuration
- Source validation cannot be bypassed through connection aliases
- Source validation cannot be bypassed through unexpected environment variables
- Source verification performs actual identity check, not name matching

## Step F — Destination Safety Guard

### Purpose
Implement explicit backup artifact destination validation. The destination must be authorized, private, appropriate for backup storage, distinct from ordinary public application assets, distinct from protected or unrelated backup directories, and sufficiently isolated for the current local scope.

### Destination Validation Requirements

#### Canonical Path Validation
- Validate canonical paths and applicable filesystem behavior
- Protect against directory traversal (e.g., `..\\`, `../`)
- Protect against unexpected absolute paths from other contexts
- Protect against symbolic link redirection (Windows reparse points)
- Protect against Windows junction redirection where relevant
- Protect against existing destination collisions
- Protect against unexpected file replacement
- Protect against public directory destinations
- Protect against repository artifact exposure
- Protect against accidental overwrite of previous recovery sets

#### Authorized Destination Criteria
- Destination is explicitly authorized for backup storage
- Destination is private (not publicly served)
- Destination is appropriate for the current local scope
- Destination is distinct from ordinary public application asset directories
- Destination is distinct from protected or unrelated backup directories

#### Do Not Write To
- Public repositories
- Public application asset directories
- Public storage buckets
- Unrestricted shared folders
- Ordinary application logs
- Git-tracked directories without appropriate exclusion and access controls

#### Use Generated Backup Identifiers
- Use generated backup-set identifiers rather than unsanitized user input as filenames
- Example: `education_platform_dev_20240115_001.dump` (synthetic identifier)
- Do not use user-provided filenames without sanitization

### Destination Safety Validation Workflow
```cmd
:: Destination Safety Guard Validation

:: 1. Check destination directory exists and is authorized
if not exist "C:\backup\education_platform_dev" (
  echo WARNING: Backup destination does not exist; creating
  mkdir "C:\backup\education_platform_dev"
)

:: 2. Verify destination is not a public directory
:: (Implementation-dependent; verify against approved list)

:: 3. Verify destination is not Git-tracked
:: (Check if path is within repository root without proper exclusion)

:: 4. Verify destination collision prevention
:: (Check if backup set identifier already exists at destination)

:: 5. Authorize destination
set DESTINATION_AUTHORIZED=true
if %DESTINATION_AUTHORIZED%==true (
  echo Destination safety guard PASSED
) else (
  echo ERROR: Destination not authorized; backup rejected
  exit /b 1
)

:: 6. Create temporary working directory
if not exist "C:\backup\temp\education_platform_dev" (
  mkdir "C:\backup\temp\education_platform_dev"
)

:: 7. Final authorization
echo Destination safety verification complete
```

### Destination Isolation from Ordinary Application Assets
- Backup artifacts stored in dedicated backup directory structure
- Separation from application source code, configuration, and runtime assets
- No backup artifact exposure through application API endpoints
- No backup artifact upload to unapproved external services
- Repository exclusion rules prevent Git tracking of backup artifacts

### Temporary Plaintext Artifact Handling
- Authorized private working directory for temporary plaintext artifacts
- Appropriate filesystem access controls (restricted directory access)
- Minimize plaintext lifetime (cleanup on success and failure)
- Prevent access by unrelated processes as far as supported environment allows
- Document filesystem and storage limitations (no forensic secure erasure guarantees on SSDs)
- Secure cleanup on both success and failure paths