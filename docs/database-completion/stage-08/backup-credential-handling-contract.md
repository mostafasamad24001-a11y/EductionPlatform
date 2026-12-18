# Backup Credential Lifecycle Contract

## Step J — Backup Credential Lifecycle

### Purpose
Establish secure backup credential handling with requirements that credentials are not hardcoded, not committed, not included in manifests, not included in command history, not exposed in ordinary logs, not reused by ordinary runtime pools, restricted to owned fixtures, and have documented cleanup.

### Credential Prohibition Requirements

#### Do Not Hardcode Credentials
- Encryption keys, passwords, or connection secrets must not be hardcoded in any source file
- Backup configuration must reference credential placeholders, not actual values
- Environment variable injection must use approved mechanisms only

#### Do Not Commit Credentials
- No credentials committed to Git or any version control system
- No credential files tracked in repository
- All credential-related files excluded from Git tracking

#### Do Not Include in Manifests
- Encryption keys must not appear in recovery-set manifests
- Passwords must not appear in manifest fields
- Key identifiers may appear (not the key material itself)

#### Do Not Include in Command History
- Database connection strings must not appear in command history
- Passwords must not appear in shell history
- Backup execution commands must redact credentials

#### Do Not Expose in Ordinary Logs
- Backup execution logs must have credential redaction applied
- Any plaintext credentials in logs must be immediately removed
- Log formats must exclude connection strings, passwords, keys

#### Do Not Reuse by Ordinary Runtime Pools
- Backup credentials separate from ordinary runtime connection pool
- Credential rotation for backup does not affect application connections
- No shared credentials between backup and application/worker identities

#### Temporary Local Credentials Restricted to Owned Fixtures
- Any temporary credentials used only in owned disposable fixtures
- Not in production, staging, or shared environments
- Credential cleanup documented and enforced

#### Temporary Credential File Access Controls
- Temporary credential files have appropriate filesystem access controls
- Restricted directory access (only backup execution identity can read)
- Not in publicly accessible directories
- Cleanup on completion or failure

#### Credential Cleanup Documentation
- Documented cleanup procedure for all credential types
- Cleanup on success path
- Cleanup on failure path
- Verification that cleanup completed

### Implementation Example (Credential Handling)

#### Encryption Key Management (Step V, Step 30)

##### Do Not
- Invent custom cryptographic algorithms
- Use obsolete or unauthenticated encryption
- Store encryption keys alongside protected backups
- Print encryption keys in examples, manifests, command histories, or documentation
- Generate production encryption keys during Prompt 33

##### Do
- Use established supported tools when implementing Prompt 34
- Use AES-256-CBC with HMAC-SHA256 (approved mechanism)
- Use PBKDF2 with 100000 iterations for key derivation from passphrase
- Store key identifier (not key material) in manifest
- Use versioned key identifiers
- Wrong-key failure detection
- Missing-key rejection

#### Example: Secure Key Derivation (do not execute against production)
```cmd
:: Key derivation using PBKDF2 (approved mechanism)
:: Do not use this with production keys during Prompt 33

:: Derive encryption key from passphrase using PBKDF2
:: (Implementation via supported cryptographic library; not custom logic)

:: Key identifier (not the key itself) stored in manifest
echo "Key identifier: local-synthetic-key-33" > manifest.json

:: Key versioning
:: Each key rotation produces new key identifier
:: Historical backups reference their specific key version

:: Wrong-key rejection verification
:: Attempt decryption with incorrect key; must fail
:: Attempt decryption with missing key; must fail

:: Missing key rejection test
:: (Verify manifest identifies required key version without containing secret)
:: The verification tool rejects unavailable keys
:: The verification tool rejects incorrect keys

:: Key rotation does not imply automatic loss of historical decryption capability
:: Recovery policy must account for key availability during infrastructure failure
```

#### Password-Based Key Derivation (if mechanism approved)
```cmd
:: Use approved password-based key derivation
:: Do not invent custom password derivation logic

:: Example using supported tool (not executed during Prompt 33 unless required)
:: openssl pbkdf2 -iter 100000 -passin pass:PHRASE -keyout key.bin -out derived_key.bin 256
```

### Do Not (Step J)
- Copy production credentials into local fixtures
- Generate actual production credentials
- Preserve usable decryption key in ordinary repository documentation
- Claim a backup remains recoverable if its required key has been destroyed

### Key Loss and Recovery Dependency (Step 31)

#### Verification Requirements
- Manifest identifies required key version without containing the secret
- Verification tool rejects unavailable keys
- Verification tool rejects incorrect keys
- Key rotation does not imply automatic loss of historical decryption capability
- Handoff identifies how authorized future recovery process obtains appropriate key

#### For Prompt 35 Continuity (Step 31)
Either:
1. Preserve authorized synthetic recovery key through existing approved private local secret boundary, separately from artifacts; or
2. Preserve reproducible fixture and backup generation workflow so new synthetic recovery set can be generated

#### Do Not (Step 31)
- Preserve usable decryption key in ordinary repository documentation
- Claim backup remains recoverable if required key has been destroyed

### Audit and Compliance (Step J)

#### Credential Access Audit
- Verify credentials not present in repository (Git scanning)
- Verify credentials not present in documentation
- Verify credentials not present in command history
- Verify credentials not present in logs

#### Regular Compliance Checks
- Periodic review (during Prompt 34) that credential requirements are met
- Automated checks where feasible (secret scanning, etc.)
- Manual verification for critical credential boundaries

### Credential Lifecycle States
- GENERATED: Key/credential generated through approved mechanism
- DISTRIBUTED: Credential distributed to authorized execution identity only
- IN_USE: Credential actively used for backup encryption/decryption
- ROTATED: Credential rotated; new version generated
- RETIRED: Credential retired but kept for historical backup decryption
- DESTROYED: Credential securely destroyed; no historical recovery possible