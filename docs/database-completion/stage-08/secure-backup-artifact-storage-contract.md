# Secure Artifact Storage Contract

## Step AM — Secure Artifact Storage

### Purpose
Implement appropriate local artifact storage requirements. Verify applicable: restricted directory access; restricted temporary artifact access; separation from public application assets; repository exclusion rules; appropriate file permissions or Windows access controls; no unauthorized shared-folder exposure; no unintended plaintext backup retention; no key material stored beside protected artifacts.

### Restricted Directory Access (Step AM)

#### Verification Requirements (Step AM)
- Backup artifacts stored in dedicated backup directory structure
- Access restricted to backup execution identity only
- Ordinary runtime identities cannot read backup artifacts
- Ordinary worker identities cannot read backup artifacts
- No other process can read backup artifacts without authorization

#### Do Not (Step AM)
- Apply Unix permission assumptions blindly to Windows
- Claim off-site redundancy, immutability, or independent failure-domain protection when only local copies exist

#### Do (Step AM)
- Restricted directory access (only backup execution identity)
- Appropriate file permissions or Windows access controls
- Separation from public application assets

#### Example: Restricted Directory Access (Step AM)
```cmd
:: Set filesystem access controls on backup directory
:: (Windows implementation; restrict to backup execution identity)

:: Example: Remove access for ordinary users
icacls "C:\backup\education_platform_dev" /remove "Users" /T /C /Q 2>NUL

:: Example: Grant access only to backup identity
:: (Implementation-dependent; per approved role architecture)
:: education_platform_owner S-1-5-21...:(OI)(CI)F "C:\backup\education_platform_dev"

:: Verify access controls are effective
:: (Attempt access as non-authorized identity; should be denied)
```

#### Verify (Step AM)
- Attempt access as ordinary runtime identity; should be denied
- Attempt access as ordinary worker identity; should be denied
- Attempt access as backup execution identity; should be permitted
- Inspect actual platform behavior for permission semantics

### Restricted Temporary Artifact Access (Step AM)

#### Verification Requirements (Step AM)
- Temporary plaintext artifacts only in authorized private working directory
- Access restricted to process that created them (or explicitly authorized)
- Cleanup on success and failure (documented per Step J)
- Not in publicly accessible directories
- Not in Git-tracked directories without exclusion

#### Do Not (Step AM)
- Leave temporary plaintext files after failure (Step J cleanup required)
- Leave temporary artifacts that ordinary processes can access

#### Do (Step AM)
- Authorized private working directory for plaintext
- Appropriate OS access controls
- Minimize lifetime; cleanup on success and failure

### Separation from Public Application Assets (Step AM)

#### Verification Requirements (Step AM)
- Backup artifacts stored in dedicated backup directory structure
- Not in application source code directories
- Not in application configuration directories
- Not in application runtime asset directories
- Not exposed through application API endpoints

#### Do Not (Step AM)
- Store backup artifacts in public repositories
- Store backup artifacts in public application asset directories
- Store backup artifacts in public storage buckets
- Store backup artifacts in unrestricted shared folders

#### Do (Step AM)
- Dedicated backup directory: `C:\backup\education_platform_dev`
- Separation from `C:\projects\EductionPlatform\...` (application source)
- Separation from Git-tracked paths without exclusion rules

#### Example: Separation Verification (Step AM)
```cmd
:: Verify backup artifacts separated from application assets

:: Check that backup directory is not within application root
set APPLICATION_ROOT=C:\projects\EductionPlatform (2)\EductionPlatform
set BACKUP_DIR=C:\backup\education_platform_dev

:: Verify backup not in application root
if "%BACKUP_DIR%"=="%APPLICATION_ROOT%" (
  echo ERROR: Backup directory same as application root
) else (
  :: Check subpath
  if "%BACKUP_DIR:~0,%APPLICATION_ROOT%"=="%APPLICATION_ROOT%" (
    echo ERROR: Backup directory within application root
  ) else (
    echo VERIFIED: Backup directory separated from application root
  )
)

:: Verify Git-tracked exclusion
:: (Check .gitignore or git status; backup artifacts should not be tracked)
git -C "%APPLICATION_ROOT%" status "%BACKUP_DIR%" 2>NUL
if %ERRORLEVEL%==0 (
  echo WARNING: Backup path may be Git-tracked; add exclusion
) else (
  echo VERIFIED: Backup path not Git-tracked
)
```

### Repository Exclusion Rules (Step AM)

#### Verification Requirements (Step AM)
- Backup artifacts excluded from Git tracking
- .gitignore rules prevent backup artifact commitment
- Repository scanning confirms no backup artifacts tracked

#### Do Not (Step AM)
- Include backup artifacts in Git history
- Include credential files in repository

#### Do (Step AM)
- .gitignore entries for backup directories and artifacts
- Example .gitignore entries:
  ```
  /backup/
  /backup/**
  !/backup/manifests/*.json (if selective tracking needed)
  /backup/temp/
  ```

#### Example: .gitignore Entries (Step AM)
```gitignore
# Backup artifacts
/backup/
/backup/**

# Temporary backup files
/backup/temp/
/backup/temp/*

# Encryption keys (never in repository)
/keys/
/*.key

# Credential files
/*.env
/credentials/*
```

#### Verify (Step AM)
- Run `git status` from repository root; backup paths should not appear
- Run `git ls-files | grep backup`; should return empty
- Confirm .gitignore rules are effective

### Appropriate File Permissions or Windows Access Controls (Step AM)

#### Verification Requirements (Step AM)
- File permissions set appropriately for Windows environment
- Not assuming Unix permission semantics
- Backup directory: restricted access (backup execution identity only)
- Individual backup artifacts: appropriate permissions
- Access control verification per Step AM

#### Do Not (Step AM)
- Apply Unix permission assumptions blindly to Windows
- Assume rwx permissions map directly to Windows ACLs

#### Do (Step AM)
- Windows ACLs set per Step AM requirements
- icacls commands for permission management
- Verification that permissions are effective

#### Example: Windows File Permissions (Step AM)
```cmd
:: Set Windows ACLs on backup directory
:: Grant full control to backup execution identity
:: Grant read-only to ordinary users (if any access allowed)

:: Remove all existing ACLs and set restrictive ones
icacls "C:\backup\education_platform_dev" /reset 2>NUL

:: Grant backup identity (S-1-5-21......) full control with object and container inheritance
icacls "C:\backup\education_platform_dev" /grant "backup_execution_identity:(OI)(CI)F" /T /C /Q 2>NUL

:: Remove Users group access (or restrict)
icacls "C:\backup\education_platform_dev" /remove "Users" /T /C /Q 2>NUL

:: Verify current ACLs
icacls "C:\backup\education_platform_dev"

:: Set individual artifact permissions
icacls "C:\backup\education_platform_dev\education_platform_dev.dump" /grant "backup_execution_identity:(OI)(CI)F" /T /C /Q 2>NUL
icacls "C:\backup\education_platform_dev\education_platform_dev_manifest.json" /grant "backup_execution_identity:(OI)(CI)F" /T /C /Q 2>NUL
```

#### Verify (Step AM)
- Attempt access as non-authorized identity; should be denied
- Backup execution identity can read and modify
- Ordinary runtime identity cannot read
- Ordinary worker identity cannot read

### No Unauthorized Shared-Folder Exposure (Step AM)

#### Verification Requirements (Step AM)
- Backup artifacts not exposed through shared folders
- No network share paths pointing to backup directory
- No unintended plaintext backup retention on network shares

#### Do Not (Step AM)
-Expose backup artifacts through network shares
- Claim off-site redundancy when only local copies exist
- Place backup artifacts in folders with broad network access

#### Do (Step AM)
- Backup directory not shared via SMB/NFS unless explicitly required and authorized
- If sharing required: separate credentials; read-only where possible; time-limited access

#### Example: Shared-Folder Check (Step AM)
```cmd
:: Check if backup directory is exposed as shared folder
:: (Windows; check shared folder configuration)

:: Using net share command
net share | find "backup" >NUL 2>&1
if %ERRORLEVEL%==0 (
  echo WARNING: Backup directory may be shared as folder
  net share backup 2>NUL
) else (
  echo VERIFIED: Backup directory not exposed as shared folder
)

:: Check for accidental sharing
:: (Implementation-dependent; per Windows network configuration)
```

### No Unintended Plaintext Backup Retention (Step AM)

#### Verification Requirements (Step AM)
- No plaintext backup artifacts retained longer than necessary
- Temporary plaintext cleaned up per Step J (Step J cleanup requirements)
- Encrypted artifacts are the primary retained format
- If plaintext temporarily exists: minimized lifetime; documented cleanup

#### Do Not (Step AM)
- Claim ordinary file deletion guarantees forensic secure erasure on SSDs
- Retain plaintext backups longer than the encryption/verification workflow requires

#### Do (Step AM)
- Primary retained format: encrypted artifacts
- Plaintext only during active encryption pipeline; cleanup immediately after
- Documented cleanup procedure per Step J

#### Example: Plaintext Retention Check (Step AM)
```cmd
:: Check for unintended plaintext backup retention

:: List .dump files (unencrypted) in backup directory
dir "C:\backup\education_platform_dev\*.dump" /B 2>NUL

:: List encrypted variants
dir "C:\backup\education_platform_dev\*.enc" /B 2>NUL

:: List manifest files
dir "C:\backup\education_platform_dev\*.json" /B 2>NUL

:: Check for leftover temporary files
dir "C:\backup\temp\*" /B /S 2>NUL

:: Verification: only encrypted artifacts should persist; temporary files cleaned
echo "Plaintext .dump files: should be minimal or zero after finalization"
echo "Encrypted artifacts: should be present"
echo "Temporary files: should be zero after cleanup"
```

### No Key Material Stored Beside Protected Artifacts (Step AM)

#### Verification Requirements (Step AM)
- Key material stored separately from protected artifacts
- Not in same directory as encrypted backups
- Key identifier may appear in manifest; key material never
- Separate credential boundary between keys and artifacts

#### Do Not (Step AM)
- Store encryption keys alongside protected backups in manner that defeats isolation
- Include plaintext keys in documentation or manifests

#### Do (Step AM)
- Key material in separate directory: `C:\keys\` (example)
- Key identifier in manifest: "local-synthetic-key-33" (not the key)
- Separation between key storage and artifact storage

#### Example: Key Separation Verification (Step AM)
```cmd
:: Verify key material stored separately from artifacts

:: Check key directory exists
if exist "C:\keys\local-synthetic-key-33*" (
  echo INFO: Key material directory exists
) else (
  echo WARNING: Expected key material directory not found
)

:: Check that key material is not in backup directory
dir "C:\backup\education_platform_dev\*.key" /B 2>NUL | find "." >NUL
if %ERRORLEVEL%==0 (
  echo ERROR: Key material found in backup directory
) else (
  echo VERIFIED: No key material in backup directory
)

:: Check manifest key identifier (not key material)
type "C:\backup\education_platform_dev\education_platform_dev_manifest.json" | find "key_identifier"
if %ERRORLEVEL%==0 (
  echo INFO: Manifest contains key identifier (expected; not key material)
) else (
  echo WARNING: Manifest missing key identifier
)
```