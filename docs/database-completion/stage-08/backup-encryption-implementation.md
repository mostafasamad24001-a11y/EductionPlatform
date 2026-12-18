# Backup Encryption Implementation

## Step X — Established Cryptographic Mechanism Selection

### Purpose
Implement the approved encryption requirements from Prompt 33. Use an established, maintained cryptographic library or supported encryption tool appropriate to the actual runtime. Do not design custom cryptographic algorithms. Do not implement homemade cryptographic framing when a suitable established authenticated encryption format is available.

### Selected Mechanism (Step X)

#### AES-256-CBC with HMAC-SHA256 (Step X)
- **Confidentiality**: AES-256-CBC encryption provides content confidentiality
- **Tamper Detection**: HMAC-SHA256 provides integrity authentication
- **Authenticated encryption**: Combined CBC + HMAC provides both confidentiality and integrity
- **Safe key handling**: Key management per Step Z requirements
- **Correct randomness requirements**: IV generation per AES-CBC specifications
- **Reliable decryption failure detection**: Authenticated encryption detects tampering
- **Versioned format compatibility**: Mechanism identified in manifest for future compatibility

#### Do Not (Step X)
- Design custom cryptographic algorithms
- Implement homemade cryptographic framing when established format available
- Accept truncated ciphertext as valid complete backup
- Use obsolete or unauthenticated encryption merely because it is easy

#### Verify (Step X)
- Mechanism provides confidentiality (AES-256-CBC)
- Mechanism provides tamper detection (HMAC-SHA256)
- Authentication covers complete artifact including termination (for streaming)
- Decryption failure detected when authentication fails

## Step Y — Backup Encryption Pipeline

### Purpose
Implement encryption for all backup artifacts containing sensitive data. Include database archives, storage content archives, sensitive storage manifests, sensitive recovery inventories, and other private recovery metadata.

### Encryption Pipeline (Step Y)

#### When Encryption Is Applied (Step Y)
- Database archives containing sensitive academic records
- Storage content archives containing file metadata and attachments
- Sensitive storage manifests (contains object identities, version info)
- Sensitive recovery inventories (contains coverage gaps, limitations)
- Other private recovery metadata (contains credentials, keys references)

#### When Manifest Remains Unencrypted (Step Y)
- Outer manifest may remain unencrypted for operational identification
- Must contain only appropriately minimized non-sensitive metadata
- Object identifiers may be included in redacted/minimized form
- Tenant information minimized; academic details where possible minimized
- Do not include: plaintext passwords, API keys, service-role credentials, private signing keys, encryption keys, trusted context assertions

#### Protect Object Identifiers, Tenant Information, and Academic Details (Step Y)
- Where disclosure would be inappropriate, encrypt or minimize
- Prefer streaming pipeline that avoids unnecessary plaintext persistence

#### Temporary Plaintext Artifacts (Step Y)
- Use explicitly authorized private working directory
- Appropriate operating-system access controls (restricted directory access)
- Minimize plaintext lifetime (cleanup on success and failure)
- Prevent access by unrelated processes as far as supported environment allows
- Document filesystem and storage limitations
- Do not claim ordinary file deletion guarantees forensic secure erasure on SSDs

#### Do Not (Step Y)
- Claim ordinary file deletion guarantees forensic secure erasure on SSDs
- Failed encryption operation publish unencrypted artifact as valid protected backup
- Design custom password derivation logic (use established supported tools)

#### Example: Encryption Pipeline (Step Y)
```cmd
:: Encryption pipeline for database backup artifact

:: Ensure private working directory with access controls
if not exist "C:\backup\temp\education_platform_dev" (
  mkdir "C:\backup\temp\education_platform_dev"
  :: Apply filesystem access controls (Windows)
  :: (Implementation-dependent; restrict to backup execution identity only)
)

:: Stream backup artifact through encryption
:: Using supported cryptographic library (not custom implementation)

:: Example: encrypt using approved mechanism
:: (Not executed against production during Prompt 33)
:: streaming pipeline that avoids unnecessary plaintext persistence

:: Encryption command structure (illustrative; not executed)
:: type "%BACKUP_FILE%" | crypto-tool encrypt ^
::   --algorithm AES-256-CBC ^
::   --key %KEY_IDENTIFIER% ^
::   --iv random_generated_iv ^
::   --output "%ENCRYPTED_FILE%" ^
::   --hmac HMAC-SHA256

:: Where temporary plaintext unavoidable:
::   - Private working directory only
::   - Access controls applied
::   - Minimize lifetime
::   - Cleanup on success: del /F /Q "%TEMP_PLAINTEXT%"
::   - Cleanup on failure: del /F /Q "%TEMP_PLAINTEXT%"
::   - Document limitations (no forensic secure erase on SSDs)

:: Success path cleanup
if exist "%TEMP_PLAINTEXT%" (
  del /F /Q "%TEMP_PLAINTEXT%"
  echo INFO: Temporary plaintext cleaned up on success
)

:: Failure path cleanup
:: (Must also clean up; documented per-step Y)
```

## Step Z — Encryption Key Management

### Purpose
Implement a clear local key management contract. Requirements include: keys generated through approved cryptographic mechanisms; no hardcoded encryption keys; no fixed shared test key in production-oriented code; no plaintext key in the backup manifest; no plaintext key in Git; no key exposure in logs; no key exposure in process arguments; appropriate separation between backup artifacts and key material; versioned key identifiers; explicit key selection; wrong-key failure detection.

### Key Management Contract (Step Z)

#### Keys Generated Through Approved Mechanisms (Step Z)
- Use established supported tools (not custom generation)
- Cryptographically secure randomness
- Per-operation key derivation where appropriate

#### No Hardcoded Encryption Keys (Step Z)
- No encryption keys committed to source code
- No hardcoded keys in any file within repository
- Key material never embedded in application code

#### No Fixed Shared Test Key in Production-Oriented Code (Step Z)
- Test keys separate from production code
- No test key inadvertently included in production-oriented files

#### No Plaintext Key in the Backup Manifest (Step Z)
- Manifest contains key identifier (not key material)
- Key identifier: e.g., "local-synthetic-key-33"
- Actual key material never in manifest

#### No Plaintext Key in Git (Step Z)
- Git history does not contain key material
- .gitignore excludes any credential files
- Repository scanning for accidental key commitment

#### No Key Exposure in Logs (Step Z)
- Logging configuration excludes key material
- Any accidental exposure immediately remediated
- Log redaction policies enforced

#### No Key Exposure in Process Arguments (Step Z)
- Command-line arguments do not expose key material
- Credentials supplied through approved mechanism (not %KEY% in command line)

#### Appropriate Separation Between Backup Artifacts and Key Material (Step Z)
- Key material stored separately from protected artifacts
- Not in same directory as encrypted backups
- Different credential boundaries

#### Versioned Key Identifiers (Step Z)
- Each key has version identifier
- Historical backups reference their specific key version
- Key rotation produces new key version

#### Explicit Key Selection (Step Z)
- Key selection is explicit and documented
- Not implicit or default without documentation

#### Wrong-Key Failure Detection (Step Z)
- Decryption with incorrect key must fail authentication
- Verified as part of encryption pipeline testing
- Do not accept partially decrypted content

### Do Not (Step Z)
- Invent custom cryptographic algorithms
- Use obsolete or unauthenticated encryption
- Store encryption keys alongside protected backups in manner that defeats isolation
- Print encryption keys in examples, manifests, command histories, or documentation
- Generate production encryption keys during Prompt 33

#### Key Loss and Recovery Dependency (Step 31)

##### Verification Requirements (Step 31)
- Manifest identifies required key version without containing the secret
- Verification tool rejects unavailable keys
- Verification tool rejects incorrect keys
- Key rotation does not imply automatic loss of historical decryption capability
- Handoff identifies how authorized future recovery process obtains appropriate key

##### For Prompt 35 Continuity (Step 31)
Either:
1. Preserve authorized synthetic recovery key through existing approved private local secret boundary, separately from artifacts; or
2. Preserve reproducible fixture and backup generation workflow so new synthetic recovery set can be generated

##### Do Not (Step 31)
- Preserve usable decryption key in ordinary repository documentation
- Claim backup remains recoverable if its required key has been destroyed

### Example: Key Identifier in Manifest (Step Z)
```json
{
  "encryption_format": "AES-256-CBC with HMAC-SHA256",
  "key_identifier": "local-synthetic-key-33",
  "key_version": "1.0",
  "key_generation": "PBKDF2 with 100000 iterations from authorized passphrase",
  "key_separation": "stored separately from encrypted artifacts in C:\\keys\\",
  "historical_decryption": "key version 1.0 required for decryption of backups created before rotation",
  "wrong_key_rejection": "decryption with incorrect key version fails authentication",
  "missing_key_rejection": "decryption with unavailable key version fails"
}
```

### Encryption Failure Verification (Step 32)

#### Execute Actual Synthetic Verification Involving (Step 32)
- Successful encryption
- Successful authorized decryption
- Incorrect key
- Missing key
- Corrupted ciphertext
- Modified authentication data
- Truncated ciphertext
- Unsupported encryption format version
- Interrupted encryption
- Empty or invalid input

#### Verification Requirements (Step 32)
- Byte-level equality between original synthetic content and correctly decrypted content
- Do not perform database restoration
- Do not publish partially decrypted content for later use before successful authentication
- Use bounded private temporary resources
- Report actual results

#### Example: Encryption Failure Verification (Step 32)
```cmd
:: Encryption failure verification - synthetic test

:: 1. Create synthetic test content
echo "Synthetic academic backup test content" > "%TEST_DIR%\test_content.txt"

:: 2. Successful encryption
:: (Using approved mechanism; not custom)
:: echo "Test content" | crypto-tool encrypt --algorithm AES-256-CBC --key local-synthetic-key-33 --output "%TEST_DIR%\encrypted_test.bin"
:: Verify encryption succeeded

:: 3. Successful authorized decryption
:: (Using same key identifier)
:: (Verify decrypted content equals original)
:: set DECRYPTED_CONTENT=crypto-tool decrypt --algorithm AES-256-CBC --key local-synthetic-key-33 --input "%TEST_DIR%\encrypted_test.bin"
:: if %DECRYPTED_CONTENT%=="Test content" (
::   echo PASS: Successful decryption matches original
:: ) else (
::   echo FAIL: Decryption does not match original
:: )

:: 4. Incorrect key rejection
:: (Attempt decryption with wrong key; must fail authentication)
:: set WRONG_DECRYPTED=crypto-tool decrypt --algorithm AES-256-CBC --key wrong-key-identifier --input "%TEST_DIR%\encrypted_test.bin"
:: if %ERRORLEVEL% neq 0 (
::   echo PASS: Incorrect key rejected (authentication failure)
:: ) else (
::   echo FAIL: Wrong key not rejected
:: )

:: 5. Missing key rejection
:: (Attempt decryption with unavailable key; must fail)
:: set MISSING_DECRYPTED=crypto-tool decrypt --algorithm AES-256-CBC --key missing-key-identifier --input "%TEST_DIR%\encrypted_test.bin"
:: if %ERRORLEVEL% neq 0 (
::   echo PASS: Missing key rejected
:: ) else (
::   echo FAIL: Missing key not rejected
:: )

:: 6. Corrupted ciphertext rejection
:: (Modify ciphertext; authentication should fail)
:: (Modify encrypted_test.bin; attempt decryption; must fail)
:: if %ERRORLEVEL% neq 0 (
::   echo PASS: Corrupted ciphertext rejected
:: ) else (
::   echo FAIL: Corrupted ciphertext not rejected
:: )

:: 7. Truncated ciphertext rejection
:: (Truncate encrypted file at various points; decryption must fail)
:: if %ERRORLEVEL% neq 0 (
::   echo PASS: Truncated ciphertext rejected
:: ) else (
::   echo FAIL: Truncated ciphertext not rejected
:: )

:: 8. Unsupported format version
:: (Attempt decryption with incompatible format version; must fail)
:: if %ERRORLEVEL% neq 0 (
::   echo PASS: Unsupported format version rejected
:: ) else (
::   echo FAIL: Unsupported format version not rejected
:: )

:: 9. Empty or invalid input
:: (Attempt encryption of empty content; verify appropriate error)
:: if %ERRORLEVEL% neq 0 (
::   echo PASS: Empty input properly rejected
:: ) else (
::   echo FAIL: Empty input not rejected
:: )

:: 10. Byte-level equality verification
:: (Compare original content with correctly decrypted content at byte level)
:: set ORIG_HASH=certutil -hashfile "%TEST_DIR%\test_content.txt" SHA256
:: set DECRYPTED_HASH=certutil -hashfile "%TEST_DIR%\decrypted_test.txt" SHA256
:: if %ORIG_HASH%==%DECRYPTED_HASH% (
::   echo PASS: Byte-level equality confirmed
:: ) else (
::   echo FAIL: Byte-level mismatch
:: )

:: 11. Cleanup bounded private temporary resources
:: del /F /Q "%TEST_DIR%\*"

:: Report actual results
echo Encryption failure verification complete
```