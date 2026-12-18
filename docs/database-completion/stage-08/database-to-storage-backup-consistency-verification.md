# Database-to-Storage Backup Consistency Verification

## Step V — Database-to-Storage Consistency Mechanism

### Purpose
Implement the approved consistency strategy from Prompt 33. PostgreSQL and independent object storage do not share a single atomic recovery mechanism. A valid PostgreSQL snapshot and a valid storage backup may still be inconsistent with one another. Establish an appropriate consistency strategy using actual provider capabilities.

### Consistency Strategy (Step V)

#### Fundamental Limitation (Step V)
- PostgreSQL and independent object storage generally do not share a single atomic recovery mechanism
- A valid PostgreSQL snapshot and a valid storage backup may still be inconsistent with one another
- Do not claim distributed atomic snapshot consistency merely because database and storage operations use similar timestamps
- Do not modify ordinary production file deletion or lifecycle semantics to simplify backup implementation

#### Evaluate Scenarios (Step V)

##### 1. File uploaded during database backup
- Database backup may or may not include the newly uploaded file reference
- Storage backup may capture the file if initiated at same time
- Consistency mechanism: recovery-set manifest timestamps; coordinated checkpoint

##### 2. File replaced during backup
- Database references new version; old file content still in storage
- Consistency mechanism: object version identifiers; manifest records version boundary

##### 3. Historical file remains referenced after replacement
- Database record still points to original object_key; new upload has new key
- Consistency mechanism: immutable object keys; version-specific retrieval

##### 4. Shared file has multiple references
- Multiple database records reference same storage object_key
- Consistency mechanism: manifest records all referencing database records; immutable identity

##### 5. Pending upload session at recovery point
- Database may have reference to pending_upload storage_state; not yet complete
- Consistency mechanism: storage_state field in manifest; recovery point alignment

##### 6. File deletion after selected database recovery point
- Database recovery point predates file deletion; storage still has file content
- Consistency mechanism: recovery point boundaries; limitation documentation

##### 7. Required object missing from storage recovery point
- Database references storage object; object not in backup
- Consistency mechanism: missing object reporting; recovery limitations explicitly documented

##### 8. Object version changes during backup
- Database references specific object_version; storage may have different version
- Consistency mechanism: version-specific object identity; manifest records version boundary

##### 9. Storage copy fails after database export succeeds
- Database archive complete; storage backup incomplete
- Consistency mechanism: partial recovery set classification; both artifacts required for complete set

#### Do Not (Step V)
- Claim distributed atomic snapshot consistency merely because database and storage operations use similar timestamps
- Modify ordinary production file deletion or lifecycle semantics
- Assume matching timestamps independently prove database-to-storage consistency

#### Where Local Storage Adapter Cannot Establish Required Consistency Property
- Report the limitation explicitly
- Document the resulting limitation in recovery-set manifest
- Implement controlled write quiescence where justified (not assumed fully concurrent)

### Step AC — Historical File Content Protection

#### Purpose
Verify backup coverage for actual protected historical attachments. For every actual protected category, define: required historical file identity; required object version; required content availability; required checksum evidence where available; required historical database relationship; required authorized historical access; required preservation policy.

#### A Restored Historical Attachment Record Is Not Sufficient (Step AC)
- If its referenced binary content is missing or incorrect
- Do not replace missing historical content with a newer file
- Do not fabricate missing object versions
- Do not fabricate checksums

#### If Historical Content Cannot Be Restored (Step AC)
- Report the exact affected records and recovery limitations
- Do not classify recovery set as complete if historical content gaps exist

#### Protected Historical Attachment Categories (Step AC)

##### Original Student Submissions (Step AC)
- Student submission files with authoritative content
- Binary content must be preserved with exact object version
- Checksum evidence where available
- Historical database relationship preserved

##### Historical Academic Resources (Step AC)
- Academic resource files with historical content
- Prior-academic-year resources preserved
- Binary content preservation required

##### Grade-Related Evidence (Step AC)
- Grade-related attachment files
- Binary content and checksum preservation
- Historical database relationship preserved

##### Assessment-Related Attachments (Step AC)
- Assessment answer files
- Binary content preservation
- Historical database relationship preserved

##### Replaced Files (Step AC)
- Files that have been replaced through official workflow
- Both current and previous versions may be required
- Do not replace missing historical content with newer file

##### Shared Files (Step AC)
- Files shared across multiple records/categories
- All relationships preserved; no unjustified deduplication
- Durable deletion intent respected; no unauthorized deletions

##### Previous Academic-Year Files (Step AC)
- Files from prior academic periods
- Historical access and immutability preserved (Stage 05)
- Prompt 23/25 triggers intact; 0 rows affected; all historical revisions preserved; all audit records preserved unchanged
- No partitioning, archival storage, or retention policies introduced
- No deletions of historical data; default to read-only when uncertain

#### Do Not (Step AC)
- Replace missing historical content with current content
- Fabricate missing object versions
- Fabricate checksums
- A missing required historical file must prevent the recovery set from being classified as complete

## Step AD — Storage Completeness Verification

### Purpose
For every completed storage backup operation, verify: every mandatory object has a corresponding artifact; every mandatory historical version is present; every artifact has the expected identity; content sizes match; content integrity evidence matches; duplicate references are represented correctly; missing objects are explicitly reported; unexpected objects are classified; failed copies do not become successful entries.

### Verification Requirements (Step AD)

#### Every Mandatory Object Has Corresponding Artifact (Step AD)
- Inventory of mandatory objects generated (Step S)
- Each mandatory object has corresponding artifact in backup
- Missing mandatory objects explicitly reported
- Recovery set cannot be classified complete if mandatory objects missing

#### Every Mandatory Historical Version Present (Step AD)
- All historical versions of required objects present
- Version distinctions preserved (different versions = different identities)
- Do not deduplicate different historical versions

#### Every Artifact Has the Expected Identity (Step AD)
- Each artifact has expected object key
- Each artifact has expected object version
- Identity matches inventory generation (Step S)

#### Content Sizes Match (Step AD)
- Each artifact's content size matches expected size from inventory
- Discrepancies reported; recovery set not complete until resolved

#### Content Integrity Evidence Matches (Step AD)
- Each artifact's SHA-256 checksum matches expected checksum from inventory
- Discrepancies reported; recovery set not complete until resolved
- Do not accept truncated or corrupted artifacts

#### Duplicate References Represented Correctly (Step AD)
- If multiple attachments reference same immutable object, all relationships represented
- No unjustified deduplication of different historical versions
- Manifest records all referencing database records

#### Missing Objects Explicitly Reported (Step AD)
- Inventory lists all mandatory objects
- Any missing objects explicitly reported with category and reason
- Recovery set not complete until all mandatory objects present

#### Unexpected Objects Classified (Step AD)
- Any objects present that are not in mandatory inventory
- Objects classified: authoritative, historical, shared, reconstructible, disposable
- Do not assume unexpected objects are safe to ignore

#### Failed Copies Do Not Become Successful Entries (Step AD)
- Failed copy operations marked with "failed" status
- Do not become successful entries through oversight
- Prior valid backups remain untouched

### Do Not (Step AD)
- Mark storage backup successful merely because its directory exists
- Accept incomplete artifact set as complete recovery set
- Ignore missing mandatory objects
- Assume filename alone proves content identity

### Storage Completeness Verification Workflow (Step AD)
```cmd
:: Storage Completeness Verification

:: 1. Load storage inventory (Step S)
:: 2. For each mandatory object in inventory:
::    a. Check if corresponding artifact exists in backup
::    b. Verify artifact identity (object key, version)
::    c. Verify content size matches expected
::    d. Verify content integrity (SHA-256 checksum)
::    e. Check duplicate reference representation
::    f. Report any issues

:: 3. Generate verification report
::    - Total mandatory objects: N
::    - Objects with artifacts: M
::    - Missing objects: P (list each)
::    - Failed copies: Q (list each)
::    - Unexpected objects: R (classify each)
::    - Verification status: complete/incomplete

:: 4. Classify recovery set
::    - If P > 0 or Q > 0: INCOMPLETE
::    - If P = 0 and Q = 0 and all identities match: COMPLETE
::    - If P = 0 and Q = 0 but some identities don't match: INCOMPLETE (identity mismatches)

:: Example verification command
:: (Implementation-dependent; per established inventory format)

:: Verify all mandatory objects present
set MANDATORY_COUNT=0
set ARTIFACTS_PRESENT=0
set MISSING_OBJECTS=""

:: (Loop through inventory; implementation-dependent)

:: Final classification
if %MISSING_OBJECTS% neq "" (
  echo RECOVERY SET: INCOMPLETE - missing mandatory objects
) else (
  echo RECOVERY SET: COMPLETE - all mandatory objects verified
)
```