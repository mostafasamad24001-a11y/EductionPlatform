# Safe Subprocess Execution Contract

## Purpose
Where external PostgreSQL utilities are invoked, implement safe process execution with requirements for explicit executable paths, safe argument APIs, avoidance of shell execution, explicit timeouts, nonzero exit code handling, process termination, safe stdout/stderr handling, credential redaction, meaningful diagnostics preservation, prevention of uncontrolled background processes, and resource cleanup.

## Executable Path Resolution

### Use Explicit Executable Paths
- Use full path resolution or validated command resolution
- Do not interpolate untrusted input into shell commands
- Avoid shell execution where unnecessary (prefer direct utility invocation)
- Use appropriate credential mechanism with restricted access and short lifetime

### Do Not
- Expose database passwords in command-line arguments
- Print complete database connection strings
- Record unredacted child-process environments

### Windows-Example Path Resolution
```cmd
:: Use full paths to avoid shell interpolation
set PG_DUMP="C:\Program Files\PostgreSQL\18\bin\pg_dump.EXE"
set PG_RESTORE="C:\Program Files\PostgreSQL\18\bin\pg_restore.EXE"
set PSQL="C:\Program Files\PostgreSQL\18\bin\psql.EXE"

:: Verify executables exist before use
if not exist "%PG_DUMP%" (
  echo ERROR: pg_dump executable not found at expected path
  exit /b 1
)

if not exist "%PG_RESTORE%" (
  echo ERROR: pg_restore executable not found at expected path
  exit /b 1
)

if not exist "%PSQL%" (
  echo ERROR: psql executable not found at expected path
  exit /b 1
)
```

## Safe Argument Passing

### Pass Arguments Through Safe APIs
- Use language-specific process execution APIs (not shell interpolation)
- Do not interpolate untrusted input into shell commands
- Quote arguments appropriately for the execution API

### Do Not
- Interpolate untrusted input into shell commands
- Use variable substitution in command strings without validation
- Pass database connection strings as unquoted command arguments

### Argument Sanitization Example
```cmd
:: Safe argument passing - no shell interpolation
:: All arguments passed directly to executable

:: Example: pg_dump with connection parameters
"%PG_DUMP%" ^
  -h %SOURCE_HOST% ^
  -p %SOURCE_PORT% ^
  -U %SOURCE_ROLE% ^
  -d %SOURCE_DATABASE% ^
  -Fc ^
  -b ^
  -f "%BACKUP_FILE%"

:: Note: Each argument is explicit; no shell interpolation of combined strings
:: Source values validated through Step E identity guard before use
```

## Explicit Timeouts

### Use Explicit Timeouts
- Define timeout for backup operations
- Handle process timeout gracefully
- Do not allow unbounded backup execution

### Timeout Example
```cmd
:: pg_dump with timeout considerations
:: PostgreSQL pg_dump does not have built-in timeout flag
:: Use external timeout mechanism

:: Windows timeout example (using timeout command)
timeout /t 300 /nobreak >NUL 2>&1 &
SET TIMEOUT_PID=%%

:: Execute pg_dump with timeout monitoring
"%PG_DUMP%" ... ^&set timeout_handle

:: If pg_dump exceeds timeout, terminate child process
if %TIMEOUT_PID% NEQ 0 (
  timeout /t 1 /nobreak >NUL 2>&1 && kill %TIMEOUT_PID% 2>NUL
  echo WARNING: pg_dump timed out after 5 minutes
  exit /b 1
)
```

## Nonzero Exit Code Handling

### Handle Nonzero Exit Codes
- Check exit code after subprocess completion
- Distinguish expected vs. unexpected exit codes
- Provide meaningful diagnostics without exposing credentials

### Exit Code Interpretation
- **0**: Success - backup proceeding to next state
- **1**: Fatal error - backup state transitions to FAILED
- **2**: Warning - backup may proceed with reduced coverage (document)
- **3**: Authentication failure - backup rejected (identity guard failed)
- **4**: Permission denied - backup rejected (destination/scope violation)
- **5**: Schema error - backup may proceed with verbosity (Step L)

### Exit Code Handling Example
```cmd
:: Execute backup command and capture exit code
call "%PG_DUMP%" %DUMP_ARGS%
set DUMP_EXIT_CODE=%ERRORLEVEL%

:: Handle exit code
if %DUMP_EXIT_CODE%==0 (
  echo INFO: pg_dump succeeded (exit code 0)
  set BACKUP_STATE=COPYING_STORAGE
) else if %DUMP_EXIT_CODE%==1 (
  echo ERROR: pg_dump fatal exit code 1
  echo Diagnostics: pg_dump failed - check source identity, privileges, and tooling
  set BACKUP_STATE=FAILED
) else if %DUMP_EXIT_CODE%==4 (
  echo ERROR: pg_dump permission denied (exit code 4)
  echo Backup rejected due to insufficient privileges
  set BACKUP_STATE=FAILED
) else (
  echo WARNING: pg_dump unexpected exit code %DUMP_EXIT_CODE%
  echo Backup proceeding with documented limitation
  set BACKUP_STATE=INCOMPLETE
)

:: Redact credentials from any diagnostic output before logging
```

## Process Termination

### Handle Process Termination
- Terminate child processes on failure or timeout
- Prevent uncontrolled background processes
- Clean up resources owned by failed operation

### Termination Example
```cmd
:: Terminate pg_dump if operation fails or times out
if %BACKUP_STATE%==FAILED (
  :: Terminate any running pg_dump process
  taskkill /IM pg_dump.exe /F 2>NUL || true
  taskkill /IM psql.exe /F 2>NUL || true
  
  :: Clean up partial artifacts
  if exist "%BACKUP_FILE%" (
    echo INFO: Removing partial backup artifact
    del "%BACKUP_FILE%" 2>NUL
  )
)

:: Ensure no pg_dump processes remain running
tasklist | find "pg_dump" >NUL 2>&1 && (
  echo WARNING: pg_dump still running; forcing termination
  taskkill /IM pg_dump.exe /F
)
```

## Stdout and Stderr Safety

### Handle Stdout and Stderr Safely
- Redirect output to logged files with credential redaction
- Preserve meaningful diagnostics
- Prevent uncontrolled output to console where secrets may appear

### Redirection Example
```cmd
:: Execute pg_dump with safe stdout/stderr handling
:: Redirect to log file with credential redaction
"%PG_DUMP%" %DUMP_ARGS% > "%LOG_FILE%" 2>&1

:: Redact any credentials that may appear in output
:: (PostgreSQL pg_dump may include connection info in diagnostics)
:: Use sed/replace to remove connection strings from log

:: Example redaction
findstr /R /C:"set password=" "%LOG_FILE%" >NUL 2>&1 && (
  echo WARNING: Credential detected in log; redaction required
)

:: Preserve meaningful diagnostics (without credentials)
findstr /C:"pg_dump: " "%LOG_FILE%" >NUL 2>&1 && (
  echo "Diagnostics from pg_dump found in log"
)
```

### Do Not
- Print complete database connection strings to console
- Record unredacted child-process environments
- Allow secrets to appear in plaintext in logs or console output

## Prevent Uncontrolled Background Processes

### Prevention Requirements
- Use explicit timeouts to prevent indefinite process execution
- Terminate child processes on failure or state transition
- Do not launch processes in background without explicit tracking
- Clean up all owned resources on failure

### Example
```cmd
:: Ensure no background pg_dump processes remain
:: Check for and terminate any lingering processes

set BG_PIDS=()

:: Track any background processes
:: (Implementation-dependent; depends on execution method)

:: After backup state transition, verify cleanup
tasklist | find "pg_dump" >NUL 2>&1
if %ERRORLEVEL%==0 (
  echo INFO: pg_dump process still running; initiating termination
  taskkill /IM pg_dump.exe /F >NUL 2>&1
  echo INFO: pg_dump termination attempted
)
```

## Resource Cleanup

### Required Cleanup on Failure
- Terminate child processes
- Remove partial artifacts
- Release any snapshots or locks
- Restore environment to pre-backup state where possible
- Document cleanup behavior for every failure mode

### Cleanup Example
```cmd
:: Comprehensive cleanup on backup failure
:: Execute regardless of failure point

:: 1. Terminate running pg_dump
taskkill /IM pg_dump.exe /F 2>NUL || echo INFO: No pg_dump process to terminate

:: 2. Remove partial backup artifact if it exists
if exist "%BACKUP_FILE%" (
  echo INFO: Removing partial backup artifact
  del /F /Q "%BACKUP_FILE%" 2>NUL
)

:: 3. Remove temporary plaintext files
if exist "%TEMP_DIR%" (
  echo INFO: Removing temporary directory
  rmdir /S /Q "%TEMP_DIR%" 2>NUL
)

:: 4. Release any database snapshots
:: (Implementation-dependent; per operational coordination architecture)

:: 5. Reset execution state
set BACKUP_STATE=FAILED
set BACKUP_EXIT_CODE=%ERRORLEVEL%

:: 6. Preserve failure evidence for diagnostics
echo "Backup failure evidence:" > "%FAILURE_LOG%"
echo "  Exit code: %ERRORLEVEL%" >> "%FAILURE_LOG%"
echo "  State: %BACKUP_STATE%" >> "%FAILURE_LOG%"
echo "  Timestamp: %DATE% %TIME%" >> "%FAILURE_LOG%"

:: 7. Ensure execution environment is clean
set BG_PIDS=()
```

### Do Not
- Leave partial artifacts that ordinary consumers mistake for completed backups
- Leave temporary plaintext files after failure
- Leave running child processes
- Skip cleanup on any failure path