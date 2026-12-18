# Backup Artifact Lifecycle Contract

## Step AH — Explicit Backup Execution State Model

### Purpose
Implement an explicit execution state model using actual repository conventions. Possible states include: INITIALIZING, SOURCE_VERIFIED, COPYING_DATABASE, COPYING_STORAGE, INCOMPLETE, ENCRYPTING, INTEGRITY_VERIFIED, AUTHENTICITY_VERIFIED, READY_FOR_RESTORE_REHEARSAL, FAILED, RECONCILIATION_REQUIRED. A state named RESTORE_VERIFIED may be reserved for Prompt 35 but must not be assigned during Prompt 34.

### State Model (Step AH)

#### Possible States (Step AH)

1. **INITIALIZING**: Backup process starting up; configuration loading; identity verification beginning
   - Required prerequisite: None (process startup)
   - Required evidence: Configuration file present
   - Allowed next states: SOURCE_VERIFIED, FAILED
   - Failure behavior: Transition to FAILED if configuration invalid
   - Publication behavior: None (start state)
   - Cleanup behavior: Release allocated resources

2. **SOURCE_VERIFIED**: Source identity guard (Step E) has passed; actual database source verified
   - Required prerequisite: Source identity verification passed (Step E)
   - Required evidence: Source verification query results; host/port/database/role verified
   - Allowed next states: COPYING_DATABASE, FAILED
   - Failure behavior: Transition to FAILED if source re-verification fails
   - Publication behavior: None
   - Cleanup behavior: Release any source verification resources

3. **COPYING_DATABASE**: Database archive creation in progress (pg_dump execution)
   - Required prerequisite: SOURCE_VERIFIED state; pg_dump executable available
   - Required evidence: Source verification passed; tooling validated
   - Allowed next states: INCOMPLETE, ENCRYPTING, FAILED
   - Failure behavior: Transition to INCOMPLETE if pg_dump fails; transition to FAILED if fatal
   - Publication behavior: None (archive not yet finalized)
   - Cleanup behavior: If transition to FAILED; remove partial archive per Step 41

4. **COPYING_STORAGE**: Storage content backup in progress (file copy execution)
   - Required prerequisite: COPYING_DATABASE state; storage adapter available
   - Required evidence: Database archive complete; destination validated per Step F
   - Allowed next states: INCOMPLETE, ENCRYPTING, FAILED
   - Failure behavior: Transition to INCOMPLETE if copy fails; transition to FAILED if fatal
   - Publication behavior: None (storage artifacts not yet finalized)
   - Cleanup behavior: If transition to FAILED; remove partial storage artifacts

5. **INCOMPLETE**: Backup operation did not complete all mandatory components
   - Required prerequisite: Any failed component; documented failure evidence
   - Required evidence: Failure classification; which component failed
   - Allowed next states: FAILED (terminal); RECONCILIATION_REQUIRED (if fixable)
   - Failure behavior: Terminal state for non-fixable failures; RECONCILIATION_REQUIRED for fixable
   - Publication behavior: None; incomplete backup cannot be classified as complete per Step 42
   - Cleanup behavior: Cleanup per failure mode; partial artifacts cannot be used as complete backups per Step 42

6. **ENCRYPTING**: Backup artifacts encryption in progress
   - Required prerequisite: INCOMPLETE state (or COPYING_* if encryption before finalization); encryption key available
   - Required evidence: Encryption key identifier; plaintext artifacts in authorized temp directory
   - Allowed next states: INTEGRITY_VERIFIED, FAILED
   - Failure behavior: Transition to FAILED if encryption fails; transition to INTEGRITY_VERIFIED if succeeds
   - Publication behavior: None; encrypted artifacts not yet verified
   - Cleanup behavior: If transition to FAILED; secure cleanup of plaintext per Step J; encrypted artifacts preserved

7. **INTEGRITY_VERIFIED**: Artifact integrity verification passed (SHA-256 checksums match)
   - Required prerequisite: ENCRYPTING state (or COPYING_* if no encryption); integrity verification executed
   - Required evidence: SHA-256 checksums computed and compared; manifest integrity evidence matches
   - Allowed next states: AUTHENTICITY_VERIFIED, FAILED
   - Failure behavior: Transition to FAILED if integrity verification fails (checksum mismatch)
   - Publication behavior: None; integrity verified but authenticity not yet checked
   - Cleanup behavior: Cleanup temporary plaintext per Step J if applicable

8. **AUTHENTICITY_VERIFIED**: Manifest authenticity verification passed (signed/authenticated integrity)
   - Required prerequisite: INTEGRITY_VERIFIED; manifest authenticity verification executed
   - Required evidence: Manifest authenticity check passed (digital signature or authenticated mechanism)
   - Allowed next states: READY_FOR_RESTORE_REHEARSAL, FAILED
   - Failure behavior: Transition to FAILED if authenticity verification fails (tampered manifest)
   - Publication behavior: None; fully verified backup set ready for Prompt 35 handoff
   - Cleanup behavior: None (all artifacts already verified and finalized)

9. **READY_FOR_RESTORE_REHEARSAL**: Backup set complete and verified; ready for Prompt 35 restore rehearsal
   - Required prerequisite: AUTHENTICITY_VERIFIED; all mandatory components verified
   - Required evidence: All states progressed through; all mandatory components present and verified
   - Allowed next states: (reserved for Prompt 35 restoration execution); FAILED if issues discovered
   - Failure behavior: May transition to FAILED if Prompt 35 preflight fails
   - Publication behavior: Handoff to Prompt 35 with valid recovery set
   - Cleanup behavior: Minimal; handoff artifacts to Prompt 35 session

10. **FAILED**: Backup operation failed at some point; not classified as complete or ready
    - Required prerequisite: Any failure state transition; documented failure evidence
    - Required evidence: Failure classification; exit codes; error messages
    - Allowed next states: RECONCILIATION_REQUIRED (if fixable and restart desired); (terminal if not)
    - Failure behavior: Backup not classified as complete or ready for restore rehearsal
    - Publication behavior: No successful recovery-set marker published
    - Cleanup behavior: Comprehensive cleanup per Step 41; remove partial artifacts; cleanup temporary plaintext; preserve failure evidence

11. **RECONCILIATION_REQUIRED**: Backup had fixable issue; reconciliation needed before proceeding
    - Required prerequisite: Fixable failure identified; reconciliation steps documented
    - Required evidence: Specific issue identified; reconciliation procedure available
    - Allowed next states: (restart from appropriate state); FAILED if reconciliation fails
    - Failure behavior: If reconciliation succeeds, transition to appropriate prior state; if fails, transition to FAILED
    - Publication behavior: No successful recovery-set marker published
    - Cleanup behavior: Cleanup per failure mode; preserve evidence for analysis

#### State Transition Rules (Step AH)

##### For Every Transition, Establish:
- Required prerequisite
- Required evidence
- Allowed next states
- Failure behavior
- Publication behavior
- Cleanup behavior

##### Do Not (Step AH)
- Mark a backup successful before all mandatory components are verified
- Persist a success state solely because the database export command exited successfully
- Skip any state transition prerequisite
- Assume RESTORE_VERIFIED state during Prompt 34 (reserved for Prompt 35)

##### Do (Step AH)
- Use actual repository conventions for state model
- Track state progression through entire backup execution
- Document failure behavior for every transition
- Ensure incomplete backups cannot be classified as complete
- Ensure success not persisted solely on export command exit code

### Step AI — Safe Backup Finalization

#### Purpose
Implement safe artifact creation and publication. Requirements include: unique backup-set identifiers; private temporary working locations; explicit incomplete artifact classification; complete artifact verification before publication; protection against accidental overwrite; safe finalization using supported filesystem semantics; clear handling of interrupted finalization.

#### Unique Backup-Set Identifiers (Step AI)
- Generated backup-set identifier (not user-provided filename)
- Synthetic format: `education_platform_dev_YYYYMMDD_NNN` (e.g., `education_platform_dev_20240115_001`)
- Globally unique within the scope of the backup system
- Do not rely on a shared temporary filename

#### Private Temporary Working Locations (Step AI)
- All plaintext artifacts in private temporary working directory
- Authorized access controls (restricted directory access)
- Not in publicly served application directories
- Not in Git-tracked directories without appropriate exclusion and access controls

#### Explicit Incomplete Artifact Classification (Step AI)
- Incomplete artifacts explicitly classified per state model (Step AH)
- Incomplete artifact cannot be mistaken for complete backup
- State model tracks INCOMPLETE through FAILED states

#### Complete Artifact Verification Before Publication (Step AI)
- All mandatory components present and verified
- Integrity verification passed (SHA-256 checksums)
- Authenticity verification passed (manifest authenticity)
- State model in AUTHENTICITY_VERIFIED or READY_FOR_RESTORE_REHEARSAL
- Do not publish before all verification steps complete

#### Protection Against Accidental Overwrite (Step AI)
- Destination safety guard (Step F) prevents unintended paths
- Generated identifiers prevent name collisions
- Do not overwrite previous recovery sets without explicit authorization
- Version-aware finalization (new version if replacing previous)

#### Safe Finalization Using Supported Filesystem Semantics (Step AI)
- Where atomic rename or equivalent finalization mechanism is appropriate
- Verify actual platform and filesystem support assumed behavior
- Do not claim atomicity across different filesystems or object-storage services unless actually established
- Use supported Windows filesystem semantics (not Unix assumptions)

#### Example: Safe Finalization (Step AI)
```cmd
:: Safe backup finalization

:: 1. Verify state is AUTHENTICITY_VERIFIED
:: (Check state model before proceeding)

:: 2. Verify all mandatory components present
::    - Database archive: present and verified
::    - Storage artifacts: present and verified
::    - Manifest: present and authenticated
::    - Role manifest: present
::    - Storage inventory: present and verified

:: 3. Verify unique backup-set identifier
set BACKUP_IDENTIFIER=education_platform_dev_20240115_001
if "%BACKUP_IDENTIFIER%"=="" (
  echo ERROR: No backup-set identifier; cannot finalize
  exit /b 1
)

:: 4. Protection against accidental overwrite
::    Check if previous backup set exists at destination
if exist "C:\backup\completed\%BACKUP_IDENTIFIER%.dump" (
  echo WARNING: Previous backup set exists; not overwriting without authorization
  :: Do not automatically overwrite; require explicit authorization
)

:: 5. Safe finalization using Windows filesystem semantics
::    Use rename with verification
ren "%BACKUP_FILE%" "%BACKUP_IDENTIFIER%.dump" 2>NUL
if %ERRORLEVEL% neq 0 (
  echo WARNING: Rename failed; may already exist or permission issue
)

:: 6. Final state transition
set BACKUP_STATE=READY_FOR_RESTORE_REHEARSAL

:: 7. Cleanup temporary plaintext artifacts
if exist "%TEMP_DIR%" (
  del /F /Q "%TEMP_DIR%" 2>NUL
  echo INFO: Temporary plaintext cleaned up
)

:: 8. Publish verification results
echo Backup finalization complete: %BACKUP_IDENTIFIER%
echo State: %BACKUP_STATE%
echo Ready for Prompt 35 restore rehearsal handoff
```

#### Do Not (Step AI)
- Claim atomicity across different filesystems or object-storage services unless actually established
- Durable completion marker appears before every mandatory recovery artifact is finalized and verified
- Interrupted operation leaves directory that ordinary backup consumers mistake for completed recovery set
- Overwrite previous recovery sets without explicit authorization

#### Do (Step AI)
- Unique backup-set identifiers
- Private temporary working locations
- Explicit incomplete artifact classification
- Complete artifact verification before publication
- Protection against accidental overwrite
- Safe finalization using supported filesystem semantics
- Clear handling of interrupted finalization

### Step AJ — Backup Concurrency Control

#### Purpose
Prevent multiple backup executions from corrupting or overwriting one another. Evaluate actual concurrency requirements. Implement applicable: unique execution identifiers; exclusive destination creation; bounded concurrent execution; safe coordination around shared resources; duplicate request handling; stale execution marker handling.

#### Do Not (Step AJ)
- Rely on a shared temporary filename ( collision risk)
- Use an unsafe lockfile protocol that silently permits multiple owners
- Automatically delete a lock belonging to an active process

#### Do (Step AJ)

##### Unique Execution Identifiers (Step AJ)
- Each backup execution gets unique identifier
- Format: `education_platform_dev_YYYYMMDD_HHMMSS_NNN` (synthetic)
- Included in manifest and all artifact references
- Prevents confusion between concurrent executions

##### Exclusive Destination Creation (Step AJ)
- Destination created under execution-specific identifier
- Prevents concurrent executions from sharing destination
- Example: `C:\backup\education_platform_dev_20240115_100001\`

##### Bounded Concurrent Execution (Step AJ)
- Limit number of concurrent backup executions
- Configuration: maximum 2 concurrent backups (example)
- Prevent resource exhaustion
- Implementation: track PIDs; reject or queue exceeding limit

##### Safe Coordination Around Shared Resources (Step AJ)
- Coordinate around shared temporary directory if required
- Serialized access with tracked ownership
- Do not use unsafe lockfile protocol that silently permits multiple owners

##### Duplicate Request Handling (Step AJ)
- Same execution identifier received twice: return existing result
- Different execution identifiers: proceed normally
- Do not automatically delete lock belonging to active process

##### Stale Execution Marker Handling (Step AJ)
- Stale execution markers identified and documented
- Do not automatically assume stale marker means safe to proceed
- Verify current execution state before proceeding

#### Example: Concurrency Control (Step AJ)
```cmd
:: Backup concurrency control example

:: 1. Generate unique execution identifier
set EXECUTION_ID=education_platform_dev_20240115_100001
set TIMESTAMP=2024-01-15T10:00:00Z

:: 2. Check for existing concurrent execution
::    Look for running backup with same or overlapping execution ID
tasklist | find "pg_dump" >NUL 2>&1
if %ERRORLEVEL%==0 (
  echo WARNING: pg_dump already running; concurrency limit reached
  exit /b 1
)

:: 3. Create execution-specific destination
if not exist "C:\backup\education_platform_dev_%EXECUTION_ID%" (
  mkdir "C:\backup\education_platform_dev_%EXECUTION_ID%"
)

:: 4. Execute backup under execution identifier
::    All artifacts stored under %EXECUTION_ID% directory
::    Manifest references %EXECUTION_ID%

:: 5. After completion, track execution for stale marker handling
::    Record: execution ID, start time, end state, success/failure

:: 6. Stale marker handling
::    If new execution starts with same ID within window:
::      - Verify previous execution completed/failed
::      - If previous still marked as running: wait or reject
::      - If previous completed: proceed with new execution ID

:: 7. Release execution lock after completion
::    No persistent lock; execution ID tracked in manifest history
```