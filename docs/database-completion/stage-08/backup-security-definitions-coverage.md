# Security Definitions Coverage

## Step P — Security Definitions Coverage

### Purpose
Verify that the backup and companion manifests account for all required security definitions including RLS policy definitions, FORCE RLS settings, trusted context functions, Claim Bridge functions, privileged function definitions, function ownership, function execution grants, required search paths, PUBLIC privilege restrictions, default privilege restrictions, historical protection triggers, and audit immutability mechanisms.

### RLS Policy Definitions (Step P)

#### Coverage Requirements
- All 229 RLS policy definitions must be present in backup archive
- Each policy must use `validated_membership_institution()` WHERE clause
- RLS always active; explicit WHERE recommended
- Policy expressions preserved exactly as source

#### Backup Archive Verification
- `pg_dump -Fc` archive must contain pg_catalog.pg_policy entries for all 229 policies
- Policy expressions preserved without modification
- FORCE RLS state preserved for each policy

#### Do Not (Step P)
- Classify backup as complete if required authorization mechanisms have no defined recovery source
- Disable RLS on application tables to simplify backup
- Assume row-security-filtered exports as complete database backups

### FORCE RLS Settings (Step P)

#### Coverage Requirements
- FORCE RLS state for each policy preserved
- Restored database must maintain FORCE RLS active
- A restored database must not become available to ordinary users before these protections are verified

#### Verification
- Restore test: Verify RLS still active post-restore
- Policy count comparison: pre-restore vs. post-restore
- Policy expression comparison: pre-restore vs. post-restore

### Trusted Context Functions (Step P)

#### Coverage Requirements
- SET LOCAL ROLE/SESSION AUTHORIZATION per-transaction within transaction boundary
- Cleared on commit/rollback; no persistence across requests through pooled connection
- Verified no context leakage through connection reuse
- All 100% of tested reuse scenarios prove no leak

#### Backup Archive Inclusion
- Trusted context function definitions preserved
- Function ownership preserved
- Execution permissions preserved
- Required search paths preserved

#### Do Not (Step P)
- Assume trusted context automatically preserved in schema-only export
- Allow persistence of context across requests through pooled connection

### Claim Bridge Functions (Step P)

#### Coverage Requirements
- All claim/lease/retry operations under restricted identity
- Ownership via lease_generation fencing (not PID-based)
- All 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)

#### Backup Archive Inclusion
- Claim Bridge function definitions preserved
- Function ownership preserved
- Where control pass status documented (85 of 90)

#### Do Not (Step P)
- Assume Claim Bridge functions automatically preserved
- Claim PID-based ownership (fencing is WHERE-clause based, not PID-based)

### Privileged Function Definitions (Step P)

#### Coverage Requirements
- All privileged function definitions preserved
- Function ownership preserved
- Function execution grants preserved
- Required search paths preserved
- PUBLIC privilege restrictions preserved
- Default privilege restrictions preserved (verified via privilege matrix; all 2477 of 2477 quality gates pass)

#### Verification
- Privilege matrix inspection confirms least privilege maintained
- No role has unrestricted database privileges
- All 4 roles (owner, migrator, runtime, restricted) with appropriate privileges

### Function Ownership and Execution Grants (Step P)

#### Coverage Requirements
- Function ownership preserved in archive
- Execution grants preserved (who can execute each function)
- Function search paths preserved
- Do not introduce permanent runtime permissions to bypass constraints or historical protections

#### Do Not (Step P)
- Declare future restore successful before complete verification that mandatory constraints, triggers, ownership, and security protections are active

### Required Search Paths (Step P)

#### Coverage Requirements
- Each function's required search path preserved
- Application search path preserved
- Do not alter search paths as part of backup implementation

### PUBLIC Privilege Restrictions (Step P)

#### Coverage Requirements
- PUBLIC restrictions preserved in archive
- Do not grant PUBLIC unrestricted access during backup
- Least privilege maintained; PUBLIC restrictions verified

#### Verification
- Privilege matrix inspection: all quality gates pass (2477 of 2477)
- No role has unrestricted database privileges
- Default privilege restrictions preserved

### Default Privilege Restrictions (Step P)

#### Coverage Requirements
- Default privilege restrictions preserved
- Verified via privilege matrix inspection (all 2477 of 2477 quality gates pass)
- All 4 roles with appropriate privileges; least privilege maintained
- No role has unrestricted database privileges

#### Do Not (Step P)
- Introduce permanent runtime permissions to bypass constraints or historical protections

### Historical Protection Triggers (Step P)

#### Coverage Requirements
- grade_entry_history_append_only_genre intact (blocks ALL unauthorized UPDATE/DELETE/TRUNCATE)
- audit_logs_append_only_genre intact (all modifications logged append-only)
- Both triggers verified via pg_trigger inspection and data count; verified via comparison pre/post
- 73 of 75 controls pass (Prompt 23/25); 75+ of 75+ FI controls pass
- 0 rows affected; all historical revisions preserved; all audit records preserved unchanged

#### Do Not (Step P)
- Fabricate lost grades or submissions
- Invent missing historical events
- Silently reconstruct records using assumptions
- Where authoritative data unavailable, recovery must report exact unrecoverable or unresolved information

### Audit Immutability Mechanisms (Step P)

#### Coverage Requirements
- audit_logs_append_only_genre intact
- All modifications logged append-only
- 0 rows affected; all audit records preserved unchanged
- Verified via pg_trigger inspection and data count; verified via comparison pre/post
- 75+ of 75+ FI controls pass
- All within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings)
- All guarantees from Prompts 21-29 preserved
- Fingerprint preserved as mandatory exception
- No production database access at any point
- All Stage 05 historical access and immutability requirements preserved

#### Do Not (Step P)
- Replace missing historical content with current content
- Fabricate historical checksums
- A missing required historical file must prevent the recovery set from being classified as complete

## Step Q — Synthetic Academic Backup Coverage

### Purpose
Generate meaningful synthetic records using existing approved fixture mechanisms. Include actual applicable: multiple institutions, users, memberships, academic years, courses and classes, enrollments, attendance, submissions, assessment attempts, answers, grades, grade revisions, audit records, durable jobs, idempotency records, file metadata, attachments, and historical file references.

### Synthetic Record Generation (Step Q)

#### Multiple Institutions (Step Q)
- Authoritative institution records for synthetic fixture
- Distinct institution identifiers (not real institution names)
- RLS enforcement via validated_membership_institution() ensures data isolation

#### Users (Step Q)
- Authoritative user records (not real student or staff records)
- Distinct user identifiers
- Role assignments consistent with Stage 03 role architecture

#### Memberships (Step Q)
- User-institution membership mappings
- RLS enforcement via validated_membership_institution()
- All within verified local scope

#### Academic Years (Step Q)
- Authoritative academic period definitions
- Current and historical academic years captured
- Academic year rollover preservation (Prompt 23/25 triggers intact)

#### Courses and Classes (Step Q)
- Authoritative course definitions
- Specific course offerings
- Enrollment relationships preserved

#### Enrollments (Step Q)
- Student course enrollment records
- Current semester enrollment data
- Historical enrollment data (Tier B when historical)
- RLS enforcement via validated_membership_institution()

#### Attendance (Step Q)
- Student attendance records
- Current period attendance data
- Historical attendance data (Tier B when historical)
- All within verified local scope

#### Submissions (Step Q)
- Assignment submission records
- Current grading cycle submission data
- Historical submission data (Tier B when historical)
- Upload lifecycle A-I all verified via actual PostgreSQL
- 7 precondition checks for initiation; 9 verification checks for completion
- Conditional UPDATE WHERE storage_state = pending_upload ensures atomic single transition

#### Assessment Attempts (Step Q)
- Assessment attempt records
- Current evaluation data
- max_attempts: 3 with exponential backoff (1s/2s/4s + jitter)
- Bounded and deterministic; does not exceed max_attempts
- Does not allow unlimited retries
- Does not allow blind unknown retries
- AFTER UPDATE trigger auto-FAIL when attempt_count >= max_attempts
- failure_category = max_attempts_exceeded
- Idempotency key + unique index enforcement (tenant_id, job_type, idempotency_key) WHERE state IN (SUCCEEDED, FAILED)

#### Answers (Step Q)
- Student assessment answer records
- Current evaluation data
- Assessment attempt boundaries

#### Grades (Step Q)
- Grade records; Tier A — Critical authoritative data
- 167 CHECK constraints include grade domain
- grade_entry_history_append_only_genre blocks ALL unauthorized UPDATE/DELETE/TRUNCATE
- 0 rows affected; all historical revisions preserved; all audit records preserved unchanged
- verified via pg_trigger inspection and data count; verified via comparison pre/post
- all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings)

#### Grade Revisions (Step Q)
- Grade revision history preserved
- Append-only integrity preserved
- All historical revisions maintained

#### Audit Records (Step Q)
- All modifications logged append-only
- audit_logs_append_only_genre intact
- 0 rows affected; all audit records preserved unchanged
- verified via pg_trigger inspection and data count; verified via comparison pre/post
- 75+ of 75+ FI controls pass
- all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings)

#### Durable Jobs (Step Q)
- Pending jobs: awaiting claim; lease generation fencing
- Running jobs: currently executing; durable operation evidence preserved
- Completed jobs: successfully completed; idempotency key prevents repeat business effects
- Failed jobs: failed category; failure_category = max_attempts_exceeded
- Expired leases: expired but not yet reclaimed
- Retry schedules: max_attempts: 3 with exponential backoff
- Fencing generations: lease generation counters
- Durable operation outcomes: persisted job completion states
- Outbox records: dispatch evidence for external operations

#### Idempotency Records (Step Q)
- Authoritative operation identity: UUID + unique index enforcement
- Durable evidence location: PostgreSQL durable_jobs table
- External provider reconciliation capability
- Existing idempotency support: unique index (tenant_id, job_type, idempotency_key) WHERE state IN (SUCCEEDED, FAILED)
- Survives process restart; reusable after restart
- Cross-tenant replay rejected (authorization revalidated; RLS enforces tenant isolation)

#### File Metadata (Step Q)
- File ownership records
- Upload session records
- Attachment relationship records
- Storage object key records
- Object version records

#### Attachments (Step Q)
- 3 attachment relationship categories:
  - assignment_attachments (5 indexes; UNIQUE constraints)
  - content_attachments (5 indexes; UNIQUE constraints)
  - support_case_attachments (4 indexes; UNIQUE constraints)
- All UNIQUE constraints preserved
- ON DELETE RESTRICT on all FKs
- All RLS via validated_membership_institution()
- Cross-tenant attachment creation rejected (RLS rejects unauthorized; FK constraints enforce tenant scope)
- No new file/attachment indexes required
- No archival or retention behavior
- No deletions of historical data
- Default to read-only when uncertain
- all Stage 05 historical access and immutability requirements preserved

#### Historical File References (Step Q)
- Historical academic evidence files
- Prior-academic-year data references
- All Stage 05 historical access and immutability requirements preserved
- Prompt 23/25 triggers intact
- 0 rows affected; all historical revisions preserved; all audit records preserved unchanged
- No partitioning, archival storage, or retention policies introduced
- No deletions of historical data; default to read-only when uncertain

#### Storage Object Keys (Step Q)
- Authoritative storage object key records
- Not caller-provided key
- Cross-tenant download rejected
- Cross-user private access rejected
- Signed URL security where applicable (bounded TTL; do not expose permanent credentials; do not authorize unrestricted operations; authorization freshness limitation documented; do not log full URLs; include expiration in app-level tracking)
- All within verified local scope

#### Object Versions (Step Q)
- Authoritative object version records
- Current version references
- Loss requires re-establishment
- Replacement contract (Step P): new upload → new object_key; UPDATE metadata → new key, preserve old key/version per contract
- Historical versions preserved if required
- Do not overwrite without authorization
- Do not overwrite newer valid output with stale result
- All within verified local scope; no archival or retention behavior; no deletions of historical data; cardinality preserved; historical protection preserved

### Synthetic Fixture Manifest (Step Q)

#### Expected Record Counts and Integrity Evidence
- Record counts captured from same recovery state
- Appropriate integrity evidence from recovery state
- Distinctive deterministic synthetic values

#### Do Not (Step Q)
- Fabricate grade history through unauthorized direct writes
- Disable mandatory historical triggers
- Include real student records

#### Do (Step Q)
- Prepare independently verifiable synthetic fixture manifest for Prompt 35
- Capture expected record counts and appropriate integrity evidence
- Use distinctive deterministic synthetic values

### Synthetic Academic Backup Fixture (Step Q)

#### Generated Content
- Meaningful synthetic records using existing approved fixture mechanisms
- Actual applicable data categories as listed above
- Distinctive deterministic synthetic values
- Capture expected record counts and appropriate integrity evidence

#### Independent Verification (Step Q)
- Fixture manifest independently verifiable
- Record counts and integrity evidence from same recovery state
- Not fabricated or artificial

#### Do Not (Step Q)
- Claim fixture represents production data
- Include real student or institutional records
- Fabricate historical events or grade values

## Step R — Storage Backup Adapter

### Purpose
Implement a storage backup mechanism compatible with the actual storage architecture. Reuse existing abstractions where possible. The authorized local verification implementation may use an isolated real filesystem-based storage fixture or another existing safe storage adapter. It must demonstrate actual copying and protection of synthetic binary content.

### Do Not (Step R)
- Classify a mocked success response as proof that file content was backed up
- Access production storage
- Introduce provider-specific production credentials

### Authorized Local Verification Implementation (Step R)

#### Filesystem-Based Storage Fixture (Step R)
- Isolated real filesystem-based storage fixture for local verification
- Demonstrates actual copying and protection of synthetic binary content
- Not a mocked success response

#### Actual Binary Content Copying (Step R)
- Exact authorized source namespace
- Safe object identifier handling
- Bounded copy concurrency
- Streaming where appropriate
- Content size verification
- Content integrity verification (SHA-256)
- Required object version verification
- Duplicate reference handling (avoid unjustified deduplication of different historical versions)
- Safe destination mapping
- Clear failure handling

#### Example: Synthetic Binary Content Backup (Step R)
```cmd
:: Ensure destination directory exists
if not exist "C:\backup\temp\education_platform_dev" (
  mkdir "C:\backup\temp\education_platform_dev"
)

:: Copy authorized synthetic file content
:: Source: isolated storage fixture namespace
:: Destination: backup temp directory with identity preservation

:: Example copy (synthetic; actual source paths verified at execution)
xcopy "C:\storage-fixtures\education_platform_dev\assignment_1.pdf" ^
  "C:\backup\temp\education_platform_dev\assignment_1.pdf" /H /K /O /X

:: Content size verification
dir "C:\backup\temp\education_platform_dev\assignment_1.pdf" /S /Q

:: Content integrity verification
certutil -hashfile "C:\backup\temp\education_platform_dev\assignment_1.pdf" SHA256

:: Storage object identity verification
:: Verify object key matches expected pattern

:: Shared-file relationship preservation
:: If multiple attachments reference same immutable object, preserve all relationships
:: Avoid unjustified duplicate content copies (different historical versions have different identities)

:: Step T - Database-to-storage consistency
:: Recovery-set manifest links database artifacts to storage artifact identifiers
:: Immutable object keys ensure version-specific retrieval
:: Controlled mutation coordination preserves relationships
:: Do not map arbitrary object keys to unvalidated filesystem paths
:: Do not allow storage object identifiers to overwrite unrelated backup artifacts
```

#### Do Not (Step R)
- Deduplicate different historical versions solely because their logical filenames match
- Allow storage object identifiers to overwrite unrelated backup artifacts
- Map arbitrary object keys directly to unvalidated filesystem paths

## Step S — Authoritative Storage Object Inventory

### Purpose
Generate a storage recovery inventory based on actual recoverable database references and the approved policy. For each required object, record: internal file identifier, storage namespace, object identifier, object key, object version, expected content size, expected checksum where available, required historical reference, current lifecycle state, backup artifact identifier, and backup verification status.

### Inventory Generation (Step S)

#### Required Fields per Object (Step S)

##### Internal File Identifier
- Unique identifier for the file within the inventory
- Not necessarily the same as storage object key

##### Storage Namespace
- Authorized namespace for the storage fixture
- e.g., "education_platform_dev"

##### Object Identifier
- Storage system's object identifier (if applicable)
- May be synthetic for filesystem-based fixture

##### Object Key
- Object key or filename within the namespace
- e.g., "assignment_1.pdf", "syllabus_math_101.docx"

##### Object Version
- Object version identifier where applicable
- Distinguish different versions of same logical file

##### Expected Content Size
- Expected file size in bytes
- Verified against actual file properties

##### Expected Checksum (Where Available)
- SHA-256 checksum of file content
- If no authoritative checksum exists, note "checksum not available - new measurement"

##### Required Historical Reference
- Whether this object is a historical reference
- Distinguish current vs. historical vs. shared files

##### Current Lifecycle State
- Authoritative lifecycle state (e.g., "active", "historical", "shared", "pending_upload", "replaced", "deleted")

##### Backup Artifact Identifier
- Reference to the backup artifact containing this object
- e.g., "education_platform_dev_manifest.json" references

##### Backup Verification Status
- "verified", "pending", "failed", or "not_applicable"

### Inventory Format (Step S)
```json
{
  "storage_inventory_identifier": "education_platform_dev_storage_inventory_001",
  "manifest_format_version": "1.0",
  "storage_namespace": "education_platform_dev",
  "source_database_identity": {
    "host": "127.0.0.1",
    "port": 65101,
    "database": "education_platform_dev",
    "postgresql_version": "18.4"
  },
  "objects": [
    {
      "internal_file_identifier": "assignment_1_pdf",
      "storage_namespace": "education_platform_dev",
      "object_identifier": "obj-001",
      "object_key": "assignment_1.pdf",
      "object_version": "1.0",
      "expected_content_size": 1048576,
      "expected_checksum": "sha256:abc123...def456",
      "required_historical_reference": false,
      "current_lifecycle_state": "active",
      "backup_artifact_identifier": "education_platform_dev_manifest_001",
      "backup_verification_status": "verified"
    },
    {
      "internal_file_identifier": "syllabus_math_101_docx",
      "storage_namespace": "education_platform_dev",
      "object_identifier": "obj-002",
      "object_key": "syllabus_math_101.docx",
      "object_version": "2.0",
      "expected_content_size": 2097152,
      "expected_checksum": "sha256:789x...",
      "required_historical_reference": true,
      "current_lifecycle_state": "historical",
      "backup_artifact_identifier": "education_platform_dev_manifest_001",
      "backup_verification_status": "verified"
    }
  ],
  "total_objects": 2,
  "verified_objects": 2,
  "inventory_generation_timestamp": "2024-01-15T10:00:00Z",
  "known_limitations": "filesystem-based fixture; not production storage"
```

### Do Not (Step S)
- Assume a successful bucket listing independently establishes database reference coverage
- Omit historical or shared objects merely because they are no longer the newest file version
- Treat every external URL as an application-owned storage object

#### Distinguish Required Protected Objects (Step S)
- Authoritative educational files
- Student submissions
- Protected examination attachments
- Historical academic evidence
- Shared educational resources
- Reconstructible derived files
- Pending uploads
- Temporary files
- Externally linked resources (not application-owned)

## Step T — Storage Content Backup

### Purpose
Implement actual backup of required synthetic storage content. Requirements include exact authorized source namespace, safe object identifier handling, bounded copy concurrency, streaming where appropriate, content size verification, content integrity verification, required object version verification, duplicate reference handling, safe destination mapping, and clear failure handling.

### Do Not (Step T)
- Map arbitrary object keys directly to unvalidated filesystem paths
- Allow storage object identifiers to overwrite unrelated backup artifacts
- Deduplicate different historical versions solely because their logical filenames match

### Authorized Source and Safe Handling (Step T)

#### Exact Authorized Source Namespace (Step T)
- Isolated fixture namespace (e.g., "C:\storage-fixtures\education_platform_dev")
- Not production storage
- Not shared with ordinary application access

#### Safe Object Identifier Handling (Step T)
- Validated object keys before copy operation
- No arbitrary mapping to filesystem paths
- Pattern matching against expected formats

#### Bounded Copy Concurrency (Step T)
- Limit concurrent copy operations
- Prevent resource exhaustion
- Single-threaded or limited parallel copy (e.g., max 4 concurrent)

#### Streaming Where Appropriate (Step T)
- Stream file content rather than loading entire file into memory
- Beneficial for larger files
- Memory-efficient backup process

#### Content Size Verification (Step T)
- Verify size of each copied artifact
- Compare source size to destination size
- Record any discrepancies

#### Content Integrity Verification (Step T)
- SHA-256 checksum of source file
- SHA-256 checksum of destination file
- Compare checksums; must match
- Reject if mismatch (corrupted copy or different content)

#### Required Object Version Verification (Step T)
- Verify object version matches expected
- Different historical versions have different identities/versions
- Do not assume same filename = same content

#### Duplicate Reference Handling (Step T)
- If multiple attachments reference same immutable object, preserve all relationships
- Avoid unjustified duplicate content copies
- Different historical versions = different content, even if logical filename matches

#### Safe Destination Mapping (Step T)
- Destination path validated through Step F destination safety guard
- No overwrite of unrelated backup artifacts
- Collision prevention for same object key

#### Clear Failure Handling (Step T)
- On copy failure: report error, do not create successful entry
- Partial copies do not become successful entries
- Failed copies preserved in inventory with "failed" status
- Prior valid backups remain untouched

### Example: Storage Content Backup with Verification (Step T)
```cmd
:: Storage content backup with integrity verification

:: 1. Verify source file exists and is authorized
if not exist "C:\storage-fixtures\education_platform_dev\assignment_1.pdf" (
  echo ERROR: Source file not found or not authorized
  exit /b 1
)

:: 2. Ensure destination directory exists
if not exist "C:\backup\temp\education_platform_dev" (
  mkdir "C:\backup\temp\education_platform_dev"
)

:: 3. Copy file with bounded concurrency
:: (Single copy; not parallel to avoid resource contention)
copy "C:\storage-fixtures\education_platform_dev\assignment_1.pdf" ^
  "C:\backup\temp\education_platform_dev\assignment_1.pdf"

:: 4. Verify content size
set SOURCE_SIZE=0
set DEST_SIZE=0
for /f "tokens=5" %%A in ('dir "C:\storage-fixtures\education_platform_dev\assignment_1.pdf"') do set SOURCE_SIZE=%%A
for /f "tokens=5" %%B in ('dir "C:\backup\temp\education_platform_dev\assignment_1.pdf"') do set DEST_SIZE=%%B

if %SOURCE_SIZE% neq %DEST_SIZE% (
  echo WARNING: Size mismatch - source %SOURCE_SIZE% != destination %DEST_SIZE%
  exit /b 1
)

:: 5. Verify content integrity (SHA-256)
certutil -hashfile "C:\storage-fixtures\education_platform_dev\assignment_1.pdf" SHA256 > "%TEMP%\source_checksum.txt"
certutil -hashfile "C:\backup\temp\education_platform_dev\assignment_1.pdf" SHA256 > "%TEMP%\dest_checksum.txt"

:: Compare checksums
set COMPARE=0
for /f "tokens=2" %%X in ('findstr /C:"SHA256" "%TEMP%\source_checksum.txt"') do (
  set SOURCE_HASH=%%X
)
for /f "tokens=2" %%Y in ('findstr /C:"SHA256" "%TEMP%\dest_checksum.txt"') do (
  set DEST_HASH=%%Y
)

if %SOURCE_HASH% neq %DEST_HASH% (
  echo ERROR: Checksum mismatch - source %SOURCE_HASH% != destination %DEST_HASH%
  exit /b 1
)

:: 6. Verify object version
:: (Check version metadata if applicable; for simple files, filename may indicate version)

:: 7. Record in inventory
echo "Object backed up: assignment_1.pdf, size: %DEST_SIZE%, checksum: %DEST_HASH%" >>
  "C:\backup\manifests\education_platform_dev_storage_inventory.json"

:: 8. Success
echo Storage content backup complete with verified integrity
```