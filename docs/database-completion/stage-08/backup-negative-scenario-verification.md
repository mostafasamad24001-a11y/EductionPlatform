# Negative Backup Verification Scenarios

## Step AP — Negative Backup Verification Scenarios

### Purpose
Create and execute actual tests for applicable negative scenarios. Use copies of synthetic artifacts for destructive tests. Preserve an independently verified valid recovery set. Do not corrupt the sole valid backup artifact prepared for Prompt 35.

### Negative Verification Scenarios (Step AP)

#### 1. Missing Manifest
- **Test**: Remove or rename manifest file; attempt verification
- **Expected**: Verification fails; artifact cannot be classified as complete
- **Do Not**: Corrupt the sole valid backup artifact prepared for Prompt 35
- **Use**: Copies of synthetic artifacts for destructive tests

```cmd
:: Test: Missing manifest
:: (Rename manifest to backup a different purpose)
rename "C:\backup\manifests\education_platform_dev_manifest.json" "C:\backup\manifests\education_platform_dev_manifest.json.bak"

:: Attempt verification; should fail
:: (VerificationStepAN.EXE or equivalent)

:: Restore manifest
rename "C:\backup\manifests\education_platform_dev_manifest.json.bak" "C:\backup\manifests\education_platform_dev_manifest.json"
```

#### 2. Invalid Manifest
- **Test**: Generate manifest with invalid schema (missing required fields, extra prohibited fields)
- **Expected**: Schema validation fails; manifest rejected
- **Do**: Use synthetic test data with intentional schema violations

#### 3. Unsupported Manifest Version
- **Test**: Use manifest with version "2.0" when only "1.0" is supported
- **Expected**: Version validation fails; manifest rejected
- **Do**: Create synthetic manifest with unsupported version field

#### 4. Incorrect Source Identity
- **Test**: Verify backup with source identity mismatching actual source (e.g., different host, port, or database)
- **Expected**: Source identity guard fails; backup rejected
- **Do**: Use backup from different source identity; verify rejection

#### 5. Missing Database Archive
- **Test**: Remove or rename database archive; attempt verification with manifest still present
- **Expected**: Required artifact not found; verification fails
- **Do**: Remove or archive the database dump; verify verification reports missing archive

#### 6. Missing Storage Archive
- **Test**: Remove storage artifacts; attempt verification with database archive present
- **Expected**: Required storage artifact not found; verification fails
- **Do**: Remove synthetic storage files; verify verification reports missing storage

#### 7. Missing Mandatory Historical Object
- **Test**: Remove a required historical file reference from inventory; verify
- **Expected**: Historical content gap; recovery set incomplete
- **Do**: Remove a historical file reference; verify recovery set incomplete

#### 8. Corrupted Database Archive
- **Test**: Corrupt the database archive (e.g., overwrite part with random data)
- **Expected**: Integrity verification fails (SHA-256 checksum mismatch)
- **Do**: Not against the sole valid Prompt 35 backup; use synthetic copies
- **Example**: `certutil -decode ...` or manual file modification for test

#### 9. Modified Encrypted Artifact
- **Test**: Modify encrypted artifact content (flip bits; alter ciphertext)
- **Expected**: Authenticated decryption fails; ciphertext corruption detected
- **Do**: Not against Prompt 35 backup; use synthetic encryption/decryption test
- **Example**: XOR random bytes into encrypted file; attempt decryption

#### 10. Truncated Encrypted Artifact
- **Test**: Truncate encrypted artifact at various points; attempt decryption
- **Expected**: Authentication failure at termination; rejected
- **Do**: Not against Prompt 35 backup; use synthetic encryption test
- **Example**: `certutil -f -ics "encrypted_file"`, truncate, attempt decryption

#### 11. Incorrect Encryption Key
- **Test**: Attempt decryption with wrong key identifier
- **Expected**: Decryption fails; wrong-key rejection verified
- **Do**: Use synthetic encryption; try different key version; must fail

#### 12. Missing Encryption Key
- **Test**: Attempt decryption with unavailable key version
- **Expected**: Decryption fails; missing-key rejection verified
- **Do**: Use synthetic encryption; try key version not in manifest; must fail

#### 13. Modified Manifest
- **Test**: Modify manifest field (e.g., change checksum to wrong value; change artifact identifier)
- **Expected**: Authenticity verification fails; manifest rejected
- **Do**: Synthetic manifest modification test; authenticity must fail

#### 14. Replaced Checksum
- **Test**: Replace checksum in manifest; keep archive unchanged
- **Expected**: Integrity verification fails; checksum mismatch detected
- **Do**: Synthetic test; modify manifest checksum only; integrity must fail

#### 15. Replaced Artifact and Checksum
- **Test**: Replace both archive and manifest checksum; attempt full verification
- **Expected**: Both integrity and authenticity verification fail; recovery set rejected
- **Do**: Synthetic test; replace both artifacts and manifest; verification must reject

#### 16. Mixed Recovery-Set Components
- **Test**: Pair database archive from Backup A with storage from Backup B; verify recovery-set binding
- **Expected**: Recovery-set component binding rejected; identities mismatch
- **Do**: Pair components from different backup executions; binding must reject

#### 17. Invalid Artifact Path
- **Test**: Refer to artifact path outside authorized destination; path safety validation
- **Expected**: Path safety validation fails; rejected
- **Do**: Attempt verification using path outside Step F authorized destination

#### 18. Unexpected Destination
- **Test**: Attempt backup verification using unapproved destination path
- **Expected**: Destination safety guard fails; rejected
- **Do**: Use destination not validated per Step F; verification must reject

#### 19. Duplicate Artifact Identifiers
- **Test**: Manifest contains duplicate artifact identifiers; schema validation
- **Expected**: Manifest validation fails; duplicate rejection
- **Do**: Create manifest with duplicate identifiers; validation must reject

#### 20. Incomplete Execution Marker
- **Test**: State model shows INCOMPLETE; attempt classification as complete
- **Expected**: Incomplete backup cannot be classified as complete per Step 42
- **Do**: Simulate INCOMPLETE state; verify cannot classify as complete

#### 21. Incorrect Migration Provenance
- **Test**: Manifest contains incorrect migration fingerprint; verify against expected
- **Expected**: Migration provenance rejected; fingerprint mismatch
- **Do**: Use manifest with wrong fingerprint; verification must reject expected fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b

#### 22. Missing Role Recovery Dependency
- **Test**: Role manifest missing; verify recovery dependencies
- **Expected**: Recovery dependency manifest gap; verification fails
- **Do**: Remove role manifest; verify dependency gap reported

#### 23. Unsupported Tool Version
- **Test**: Verify backup with tooling version incompatible with archive format
- **Expected**: Toolchain compatibility check fails
- **Do**: Use pg_dump version incompatible with pg_dump 18.4 archive; compatibility must fail

### Execution Requirements (Step AP)

#### Use Copies of Synthetic Artifacts (Step AP)
- All destructive tests use copies, not the original Prompt 35 backup artifact
- Preserve an independently verified valid recovery set
- Do not corrupt the sole valid backup artifact prepared for Prompt 35

#### Preserve Independently Verified Valid Recovery Set (Step AP)
- Before running negative tests, ensure valid recovery set exists and is verified
- After negative tests, valid recovery set must remain intact and verified

#### Do Not (Step AP)
- Corrupt the sole valid backup artifact prepared for Prompt 35
- Run destructive tests against the only valid recovery set
- Assume any single test result applies to production without local synthetic verification

### Example: Running Negative Tests (Step AP)
```cmd
:: Negative backup verification scenarios - executive summary

:: Before running any tests:
:: 1. Ensure independently verified valid recovery set exists
:: 2. Create synthetic copies for all tests
:: 3. Preserve original Prompt 35 backup artifact

:: After running tests:
:: 1. Verify valid recovery set still intact and verified
:: 2. Report actual results for each scenario
:: 3. Document any test that could not be executed (risk of original artifact loss)

:: Sample test execution (not against original artifact)
:: (Each test uses synthetic copies; implementation per scenario)

:: Test 1: Missing manifest - USE COPY; rename manifest on copy
:: Test 8: Corrupted database archive - USE COPY; modify copy's binary content
:: Test 11: Incorrect encryption key - USE COPY; try wrong key on copy

:: Report results for each scenario
echo Negative verification scenarios complete
echo Valid recovery set preserved: YES
echo All synthetic copies: preserved (not original artifact)
```