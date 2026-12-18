# Versioned Recovery-Set Manifest Implementation

## Step AE — Versioned Recovery-Set Manifest

### Purpose
Implement the manifest contract established during Prompt 33. Use a versioned machine-readable schema. Include applicable fields and explicitly exclude prohibited content.

### Manifest Schema (Step AE)

#### Required Fields (Step AE)

##### Recovery-Set Identifier (Step AE)
- Unique identifier for the recovery set
- Synthetic format: `education_platform_dev_YYYYMMDD_NNN` (e.g., `education_platform_dev_20240115_001`)
- Not a production UUID or real identifier
- Distinguishes this recovery set from all others

##### Manifest Format Version (Step AE)
- Explicit version number (e.g., "1.0")
- Supports version compatibility and schema evolution
- Original policy decisions preserved; do not change original policy decisions

##### Backup Source Classification (Step AE)
- Classification of backup source (e.g., "disposable-local-postgresql-18.4")
- Environment classification per approved categories
- Do not misrepresent source classification

##### Source Database Identity (Step AE)
- Host identity (e.g., "127.0.0.1")
- Port (e.g., 65101)
- Database name (e.g., "education_platform_dev")
- PostgreSQL version (e.g., "18.4")
- Role (e.g., "education_platform_owner")

##### PostgreSQL Version (Step AE)
- Source PostgreSQL version (e.g., "18.4")
- Must match actual tooling version

##### Application Revision (Step AE)
- Application software revision (e.g., "main-revision-2024")
- Not a production revision identifier; synthetic

##### Migration Boundary (Step AE)
- Current migration count (e.g., "55 + M-06 = 56 total")
- Migration fingerprint references (e.g., "5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b")
- Do not alter historical migration files or fingerprints

##### Backup Initiation Timestamp (Step AE)
- ISO 8601 format (e.g., "2024-01-15T10:00:00Z")
- When pg_dump initiation began
- Documented start time

##### Backup Completion Timestamp (Step AE)
- ISO 8601 format (e.g., "2024-01-15T10:45:00Z")
- When pg_dump completion finished
- Documented completion time

##### Effective Recovery-Point Evidence (Step AE)
- Best evidence of the database recovery point
- May be backup completion timestamp; may be marked differently
- Documented with reasoning

##### Snapshot Consistency Mechanism (Step AE)
- Mechanism used for consistent snapshot (e.g., "pg_dump custom format with consistent snapshot")
- Documented per Step L

##### Required Database Artifact Identifiers (Step AE)
- List of required database archive filenames
- e.g., ["education_platform_dev.dump"]
- Match actual archive locations

##### Required Database Artifact Sizes (Step AE)
- Size of each database artifact in bytes
- Verified against actual archives

##### Cryptographic Integrity Evidence (Step AE)
- SHA-256 digest over exact intended bytes
- e.g., "sha256:abc123def456..."
- Computed over the archive file

##### Encryption Format (Step AE)
- Mechanism identifier (e.g., "AES-256-CBC with HMAC-SHA256")
- Not present if no encryption applied

##### Key Identifier (Step AE)
- Versioned key identifier (e.g., "local-synthetic-key-33")
- Not the key itself; never plaintext key
- Per Step Z requirements

##### Recovery Dependency References (Step AE)
- Role manifest: filename or identifier
- Extension dependencies: list of required extensions
- RLS policy dependencies: count (e.g., 229)
- Extension dependencies: list

##### Object Inventory Reference (Step AE)
- Filename or identifier of storage inventory manifest
- e.g., "education_platform_dev_storage_inventory.json"

##### Storage Consistency Evidence (Step AE)
- Summary of database-to-storage consistency verification
- e.g., "all mandatory objects present with verified identity"
- Specific consistency mechanisms referenced

##### Backup Completeness Status (Step AE)
- "complete", "incomplete", or "failed"
- Based on verification of all mandatory components

##### Verification Status (Step AE)
- "verified", "pending", or "failed"
- Based on integrity and authenticity verification

##### Known Recovery Limitations (Step AE)
- Explicitly classified limitations
- e.g., "PITR not assessed; physical backup not supported locally"
- Do not fabricate limitations; document actual known limitations

#### Explicitly Excluded Fields (Step AE)
Do NOT include in the manifest under any circumstances:

- Database passwords or connection strings
- API keys or service-role credentials
- Private signing keys
- Encryption keys (only key identifier may appear)
- Trusted context assertions
- Unnecessary personal data
- Real student records or institutional names
- Complete connection strings
- Access tokens
- Any secret material

#### Versioning and Compatibility (Step AE)
- Manifest format version "1.0" for initial implementation
- Backward compatibility considerations for future versions
- Do not represent proposed values as approved configuration
- Use explicit approval states: APPROVED; PROPOSED; PROVISIONAL LOCAL TARGET; PROVIDER-DEPENDENT; NOT VERIFIED; BLOCKED; NOT APPLICABLE

### Manifest Generation (Step AE)

#### Generate Manifest Using Verified Pipeline (Step AE)
```cmd
:: Generate versioned recovery-set manifest
:: (Implementation language-appropriate; validated schema enforcement)

:: Create manifest directory if needed
if not exist "C:\backup\manifests" (
  mkdir "C:\backup\manifests"
)

:: Generate manifest (example using synthetic data; actual values from backup execution)
:: The manifest must be validated against the versioned schema before release

:: Example manifest generation (pseudo-code; actual implementation per schema)
:: python generate_manifest.py ^
::   --recovery-set-identifier education_platform_dev_20240115_001 ^
::   --format-version 1.0 ^
::   --source-host 127.0.0.1 ^
::   --source-port 65101 ^
::   --source-database education_platform_dev ^
::   --postgresql-version 18.4 ^
::   --application-revision main-revision-2024 ^
::   --migration-boundary "55 + M-06 = 56" ^
::   --migration-fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b ^
::   --initiation-timestamp 2024-01-15T10:00:00Z ^
::   --completion-timestamp 2024-01-15T10:45:00Z ^
::   --recovery-point evidence "pg_dump completion" ^
::   --snapshot-mechanism "pg_dump custom format with consistent snapshot" ^
::   --database-artifacts education_platform_dev.dump ^
::   --database-sizes 10485760 ^
::   --integrity-evidence sha256:abc123def456 ^
::   --encryption-format "AES-256-CBC with HMAC-SHA256" ^
::   --key-identifier local-synthetic-key-33 ^
::   --dependency-roles education_platform_dev_role_manifest.json ^
::   --dependency-extensions plpgsql ^
::   --inventory-storage education_platform_dev_storage_inventory.json ^
::   --storage-consistency "all mandatory objects present with verified identity" ^
::   --completeness-status complete ^
::   --verification-status verified ^
::   --limitations "PITR not assessed; physical backup not supported locally"

:: Validate manifest against schema
:: (Implementation-dependent; schema validation step)
```

#### Do Not (Step AE)
- Include plaintext passwords, API keys, service-role credentials
- Include private signing keys, encryption keys, trusted context assertions
- Generate successful manifest for failed or incomplete recovery set
- Include unnecessary personal data or real student records
- Represent proposed values as approved configuration
- Omit explicitly excluded fields

#### Do (Step AE)
- Use a versioned manifest schema
- Define explicit handling of: missing artifacts; incomplete artifacts; incorrect artifact identity; incompatible manifest versions; mismatched database and storage recovery sets; unsupported source versions; unverified integrity
- Create synthetic and unverified example during Prompt 33 (this manifest is synthetic and unverified)
- During Prompt 34, implement the manifest generation contract per actual backup execution

### Manifest Validation (Step AF)

#### Schema Validation (Step AF)
- Strict schema validation per versioned contract
- Supported version validation (must be recognized version)
- Required field validation (all mandatory fields present)
- Valid numeric bounds (if any sizes or counts)
- Duplicate identifier rejection (no duplicate artifact identifiers)
- Appropriate size limits (prevent unreasonably large manifests)
- Safe relative artifact references (no arbitrary file system access)
- Canonical destination validation (per Step F)
- Secret-field prevention (no prohibited secrets in manifest)
- Unexpected field handling per versioned contract

#### Treat Manifest Contents as Untrusted (Step AF)
- Until required authenticity checks succeed
- Do not use untrusted manifest paths to read arbitrary files
- Do not execute commands contained in manifest fields
- Do not deserialize untrusted executable objects

#### Archive Inspection Tools (Step AF)
- Invoke only within established isolated security boundary
- Do not expose sensitive data during inspection

### Do Not (Step AF)
- Use untrusted manifest paths to read arbitrary files
- Execute commands contained in manifest fields
- Deserialize untrusted executable objects
- Trust a digest merely because it is written next to an archive
- Trust a verification key supplied only by the same untrusted manifest

### Do (Step AF)
- Validate manifests before using their contents
- Strict schema validation with supported version
- Required field validation
- Safe numeric bounds
- Duplicate identifier rejection
- Appropriate size limits
- Safe relative artifact references
- Canonical destination validation
- Secret-field prevention
- Unexpected field handling per versioned contract

### Recovery-Set Component Binding (Step AG)

#### Ensure Every Belongs to Intended Recovery Set (Step AG)
- Database archive from Backup A paired with storage from Backup B: REJECTED
- Manifest copied from another backup: REJECTED
- Incorrect artifact identifier: REJECTED
- Incorrect source identity: REJECTED
- Incorrect migration boundary: REJECTED
- Missing mandatory component: REJECTED
- Duplicate artifact identifiers: REJECTED
- Unauthorized additional component presented as trusted: REJECTED
- Incompatible manifest version: REJECTED

#### Do Not (Step AG)
- Permit a set of individually valid files to be classified as valid coordinated recovery set when their identities or recovery states do not match

#### Do (Step AG)
- Reject mixed recovery-set components
- Reject incorrect source identities
- Reject incompatible manifest versions
- Enforce component binding per versioned contract

### Example: Recovery-Set Component Binding Validation (Step AG)
```cmd
:: Validate recovery-set component binding

:: 1. Check database archive source identity
::    Must match manifest source_database_identity
if NOT %DB_ARCHIVE_SOURCE%=="127.0.0.1:65101/education_platform_dev" (
  echo ERROR: Database archive source identity mismatch
  exit /b 1
)

:: 2. Check storage archive source identity
::    Must match manifest source storage identity
if NOT %STORAGE_ARCHIVE_SOURCE%=="education_platform_dev_local" (
  echo ERROR: Storage archive source identity mismatch
  exit /b 1
)

:: 3. Check migration boundary
::    Must match manifest migration boundary
if NOT %MIGRATION_BOUNDARY%=="55 + M-06 = 56 total" (
  echo ERROR: Migration boundary mismatch
  exit /b 1
)

:: 4. Check for duplicate artifact identifiers
::    No duplicate identifiers allowed in manifest
:: (Implementation-dependent; scan manifest for duplicates)

:: 5. Check manifest version compatibility
::    Must be compatible with verification tooling version
if NOT %MANIFEST_VERSION%=="1.0" (
  echo ERROR: Incompatible manifest version
  exit /b 1
)

:: 6. Verify all mandatory components present
::    - Database archive: present
::    - Storage archive: present
::    - Manifest: present
::    - Role manifest: present
::    - Storage inventory: present
::    - Integrity evidence: present
::    - Authenticity evidence: present

:: 7. Classify binding status
if %ALL_MANDATORY_PRESENT%==true (
  echo RECOVERY SET: Component binding VERIFIED
) else (
  echo RECOVERY SET: Component binding REJECTED - mandatory components missing
  exit /b 1
)
```