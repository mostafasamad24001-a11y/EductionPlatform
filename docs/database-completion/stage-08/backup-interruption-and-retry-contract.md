# Backup Interruption and Failure Handling

## Step AK — Backup Interruption and Failure Handling

### Purpose
Handle actual failures involving: source connection failure; source identity mismatch; missing pg_dump; backup process timeout; unexpected subprocess exit; database export interruption; destination write failure; insufficient available storage; storage object copy failure; encryption failure; integrity mismatch; manifest generation failure; manifest authentication failure; finalization failure.

### Failure Classifications (Step AK)

#### 1. Source Connection Failure
- **Symptom**: PostgreSQL connection cannot be established
- **Detection**: psql connection refused; pg_dump cannot connect
- **Behavior**: Backup state transitions to FAILED
- **Cleanup**: Release connection resources; no partial artifacts published
- **Example**: `psql -h 127.0.0.1 -p 65101 ...` connection refused

#### 2. Source Identity Mismatch
- **Symptom**: Source identity guard (Step E) fails; host/port/database/role mismatch
- **Detection**: Source verification queries return unexpected results
- **Behavior**: Backup rejected; state transitions to FAILED
- **Cleanup**: No backup proceeds with mismatched source identity
- **Example**: Source role is "migrator" instead of expected "owner"

#### 3. Missing pg_dump
- **Symptom**: pg_dump executable not found at expected path
- **Detection**: Pre-execution validation (Step 6) fails
- **Behavior**: Backup rejected; configuration validation failure
- **Cleanup**: No execution; report installation prerequisite
- **Example**: pg_dump.exe not at C:\Program Files\PostgreSQL\18\bin\

#### 4. Backup Process Timeout
- **Symptom**: pg_dump execution exceeds defined timeout
- **Detection**: Timeout mechanism triggers; process still running after timeout
- **Behavior**: Process termination; backup state to FAILED or INCOMPLETE
- **Cleanup**: Terminate child process; remove partial artifacts; preserve failure evidence
- **Example**: 5-minute timeout; pg_dump still running after 5 minutes

#### 5. Unexpected Subprocess Exit
- **Symptom**: pg_dump exits with unexpected exit code
- **Detection**: Exit code capture; not 0, 1, 2, 3, or 4 (documented codes)
- **Behavior**: Diagnostics provided; state transitions based on exit code classification
- **Cleanup**: Partial artifact handling per failure classification
- **Example**: Exit code 7 (unusual; not documented in Step I)

#### 6. Database Export Interruption
- **Symptom**: pg_dump process interrupted (Ctrl-C, kill signal, crash)
- **Detection**: Process termination signal; partial archive may exist
- **Behavior**: Partial archive assessed; cannot be classified as complete
- **Cleanup**: Remove partial archive; do not classify as complete backup
- **Example**: User aborts pg_dump mid-execution; remaining file fragments

#### 7. Destination Write Failure
- **Symptom**: Cannot write to designated backup destination
- **Detection**: Filesystem error during pg_dump output redirection
- **Behavior**: Backup state to FAILED; destination not authorized per Step F
- **Cleanup**: Report failure; no artifacts at unauthorized destination
- **Example**: "Access denied" writing to C:\backup\education_platform_dev\

#### 8. Insufficient Available Storage
- **Symptom**: Disk full; no space remaining on device
- **Detection**: pg_dump output fails; df -h shows 0% free
- **Behavior**: Backup state to FAILED; storage capacity exceeded
- **Cleanup**: No partial backup; report storage capacity requirement
- **Example**: C:\ drive 0% free; pg_dump cannot write temp files

#### 9. Storage Object Copy Failure
- **Symptom**: Failed copy of individual storage object
- **Detection**: Copy operation exit code non-zero; size mismatch
- **Behavior**: Individual object marked failed; overall backup incompleteness
- **Cleanup**: Failed object marked in inventory; other objects preserved if separate
- **Example**: assignment_1.pdf copy fails; assignment_2.pdf succeeds (separate entry)

#### 10. Encryption Failure
- **Symptom**: Encryption pipeline error; cannot encrypt artifact
- **Detection**: Encryption tool exit code non-zero; authentication failure
- **Behavior**: Transition to FAILED; plaintext must be handled safely per Step J
- **Cleanup**: Secure cleanup of any partial plaintext; do not publish unencrypted
- **Example**: AES encryption tool reports bad key length; aborts

#### 11. Integrity Mismatch
- **Symptom**: SHA-256 checksums do not match between expected and actual
- **Detection**: Integrity verification Step 34 fails; checksum comparison fails
- **Behavior**: Integrity verification fails; artifact rejected; state to INCOMPLETE/FAILED
- **Cleanup**: Do not accept artifact with mismatched integrity; recompute or reject
- **Example**: Source file modified after archive creation; SHA-256 mismatch

#### 12. Manifest Generation Failure
- **Symptom**: Recovery-set manifest cannot be generated
- **Detection**: Manifest generation tool error; schema validation failure
- **Behavior**: Backup may complete without manifest; manifest absence noted
- **Cleanup**: Document manifest absence; recovery set incomplete without manifest
- **Example**: Schema validation fails; required field missing from generated manifest

#### 13. Manifest Authentication Failure
- **Symptom**: Manifest authenticity verification fails (tampered or unsigned)
- **Detection**: Authenticity verification Step 35 fails; signature/checksum mismatch
- **Behavior**: Manifest rejected; backup set not classified as authentic
- **Cleanup**: Original archive may be valid; manifest prevents classification as complete
- **Example**: Manifest signature from untrusted key; authenticity check fails

#### 14. Finalization Failure
- **Symptom**: Safe finalization step cannot complete (rename failure; permission issue)
- **Detection**: Finalization command exit code non-zero; path access denied
- **Behavior**: Backup set remains in intermediate state; cannot publish as complete
- **Cleanup**: Artifacts remain in working directory; not classified as complete
- **Example**: Permission denied renaming to final backup identifier; access control blocked

### Failure Handling Workflow (Step AK)

#### For Every Failure, Verify:
- Execution reports failure (exit code non-zero; error message present)
- No successful recovery-set marker is published
- Existing valid backups remain untouched
- Partial artifacts cannot be used as complete backups per Step 42
- Sensitive plaintext handled safely per Step J (cleanup on failure)
- Temporary subprocesses terminated appropriately
- Diagnostic output remains redacted (no credentials in logs)

#### Do Not (Step AK)
- Deliberately exhaust the machine's disk or memory to test failure behavior
- Count successful archive inspection as successful database restoration
- Assume partial backup is usable because some components succeeded
- Silently inherit the previous attempt's completion marker

#### Do (Step AK)
- Use bounded fault injection or controlled isolated fixtures
- Report actual results for each failure classification
- Preserve failure evidence for diagnostics
- Distinguish retrying backup creation from retrying academic business transactions

### Safe Retry Policy (Step AL)

#### A Failed Backup Attempt Must Not (Step AL)
- Overwrite a previously valid recovery set
- Reuse incomplete artifacts without verification per Step 42
- Misrepresent its source snapshot
- Append inconsistent storage content
- Reuse unsafe encryption state
- Silently inherit the previous attempt's completion marker

#### Prefer (Step AL)
- A new identifiable backup execution unless a validated resumable protocol already exists

#### Do Not (Step AL)
- Implement unlimited retries
- Preserve the original failure evidence (documented per failure)
- Distinguish retrying backup creation from retrying academic business transactions

#### Example: Safe Retry Policy (Step AL)
```cmd
:: Safe retry policy for backup failure

:: 1. Check current backup state
set CURRENT_STATE=%BACKUP_STATE%

:: 2. If state is FAILED, do not automatically retry
if %CURRENT_STATE%==FAILED (
  echo INFO: Previous backup failed; not automatically retrying
  echo INFO: Review failure evidence before attempting new backup
  exit /b 0
)

:: 3. If state is INCOMPLETE, may retry with fixes
if %CURRENT_STATE%==INCOMPLETE (
  echo INFO: Previous backup incomplete; reviewing failure causes
  :: Review failure evidence from failure log
  type "%FAILURE_LOG%"
  
  :: Determine if causes are fixable
  set FIXABLE=true
  findstr /I "source connection" "%FAILURE_LOG%" >NUL 2>&1 && set FIXABLE=false
  findstr /I "checksum mismatch" "%FAILURE_LOG%" >NUL 2>&1 && set FIXABLE=false
  
  if %FIXABLE%==true (
    echo INFO: Causes appear fixable; preparing retry
    :: Prepare new identifiable backup execution (not overwrite previous)
    set NEW_EXECUTION_ID=education_platform_dev_20240115_100002
    exit /b 0
  ) else (
    echo INFO: Causes not fixable; reviewing documentation
    exit /b 0
  )
)

:: 4. If state is ENCRYPTING or INTEGRITY_VERIFIED, may retry from prior state
if %CURRENT_STATE%==ENCRYPTING (
  echo INFO: Encryption failed; retrying from COPYING_DATABASE state
  :: Reset state and retry from database copy step
  set BACKUP_STATE=COPYING_DATABASE
  exit /b 0
)

:: 5. Default: do not retry; document and move forward
echo INFO: No retry attempted; failure documented
exit /b 0
```