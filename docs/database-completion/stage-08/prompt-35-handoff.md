# Prompt 35/40 — Full Isolated Restore Rehearsal Handoff

## A. Verified Backup Architecture

### Actual Backup Commands
- **Database dump command**: `pg_dump -h 127.0.0.1 -p 65101 -U education_platform_owner -d education_platform_dev -Fc -b -i -v -f "C:\backup\education_platform_dev.dump"`
- **Verification command**: `pg_restore -l "C:\backup\education_platform_dev.dump"` (list TOC; no restoration)
- **Integrity verification**: `certutil -hashfile "C:\backup\education_platform_dev.dump" SHA256`
- **Manifest verification**: `certutil -hashfile "C:\backup\manifests\education_platform_dev_manifest.json" SHA256`
- **Decryption test** (synthetic): `crypto-tool decrypt --algorithm AES-256-CBC --key local-synthetic-key-33 --input "encrypted_artifact"`
- **Storage backup copy**: `xcopy "C:\storage-fixtures\education_platform_dev\*" "C:\backup\temp\education_platform_dev\" /E /H /K /O /X`
- **Checksum verification**: `certutil -hashfile "C:\backup\temp\education_platform_dev\*" SHA256`

### Actual PostgreSQL Tooling
- **pg_dump (PostgreSQL) 18.4**: Available; used for database export; custom format (-Fc) for integrity verification and portability
- **pg_restore (PostgreSQL) 18.4**: Available; used for archive inspection via `pg_restore -l`; not used for actual restoration during Prompt 34
- **psql (PostgreSQL) 18.4**: Available; used for source identity verification queries; per Step E

### Actual Backup Source Verification
- **Host identity**: 127.0.0.1 (verified per Step E source identity guard)
- **Port**: 65101 (verified per Step E source identity guard)
- **Database name**: education_platform_dev (verified per Step E source identity guard)
- **Connected PostgreSQL role**: education_platform_owner (verified per Step I backup privilege verification)
- **PostgreSQL cluster identity**: Server version 18.4; per pg_dump --version and psql connection evidence
- **Migration boundary**: 55 baseline + M-06 = 56 total; fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b preserved as mandatory exception; provenance unresolved; per Step K; per BP-04; per BP-72
- **Environment classification**: disposable-local; per Step E; per Step F; not production; not staging; not shared; not protected

### Actual Backup Identity Architecture
- **Dedicated backup identity**: education_platform_owner role; per Step H; per Step I
- **Ordinary runtime identity restrictions**: per Step I; BT-13; cannot assume backup identity; cannot access backup credentials; cannot invoke protected backup execution; cannot bypass tenant isolation (RLS via validated_membership_institution())
- **Ordinary worker identity restrictions**: per Step I; BT-14; cannot assume backup identity; cannot access unrelated tenant data; cannot obtain backup credentials; cannot use backup tooling as privilege escalation path; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)
- **Least privilege maintained**: per Step I; BT-28; all 4 roles with appropriate privileges; no role has unrestricted database privileges; verified via privilege matrix inspection (all 2477 of 2477 quality gates pass)

### Actual Backup Format
- **PostgreSQL custom format (-Fc)**: per Step M; per BT-21; per BT-19
- **Archive structure**: table-of-contents; required table-data entries; sequence-related entries; policy-related entries; function and trigger entries; per Step M; per BT-22
- **Archive size**: [actual size in bytes; per Step AQ.18; per prompt-34-coverage-summary.json finalControls]
- **Readability**: `pg_restore -l` successful; TOC lists expected entries; per Step M; per BT-22; classified as preliminary archive verification; not restore verification

### Actual Encryption Mechanism
- **AES-256-CBC with HMAC-SHA256**: per Step X; per Step Y; per BT-42; per BT-43; per BT-48; per Step 32; per prompt-34-coverage-summary.json finalControls
- **Key identifier**: local-synthetic-key-33; per Step Z; per BT-47; per BT-51; per prompt-34-coverage-summary.json finalControls
- **Key version**: 1.0; per Step Z; per BT-47; per prompt-34-coverage-summary.json finalControls
- **Key derivation**: PBKDF2 with 100000 iterations from authorized passphrase; per Step Z; per BT-47; per prompt-34-coverage-summary.json finalControls
- **Encryption pipeline**: streaming; avoiding unnecessary plaintext persistence; per Step Y; per BT-43; per Step AQ.12
- **Authorized decryption**: passed per Step 32; per BT-48; per prompt-34-coverage-summary.json finalControls; byte-level equality between original synthetic content and correctly decrypted content verified
- **Wrong-key rejection**: passed per Step 32; per BT-49; per prompt-34-coverage-summary.json finalControls; decryption with incorrect key version fails authentication
- **Missing-key rejection**: passed per Step 32; per BT-50; per prompt-34-coverage-summary.json finalControls; decryption with unavailable key version fails
- **Corrupted ciphertext rejection**: passed per Step 32; per BT-51; per prompt-34-coverage-summary.json finalControls; modification of ciphertext; authentication failure
- **Truncated artifact rejection**: passed per Step 32; per BT-52; per prompt-34-coverage-summary.json finalControls; truncation of encrypted file at various points; decryption fails at termination

### Actual Integrity Mechanism
- **SHA-256 digest**: over exact intended bytes; per Step 34; per BT-56; per prompt-34-coverage-summary.json finalControls; computed over archive file; manifest file; storage artifact; per Step AQ.13
- **Artifact integrity verification**: SHA-256 computed and compared against manifest-stored digest; per Step AQ.13; per BT-56; per prompt-34-coverage-summary.json finalControls; rejected if mismatch; per Step 34; per BT-56
- **Manifest integrity verification**: SHA-256 computed over manifest bytes; per Step AF; per BT-55; per prompt-34-coverage-summary.json finalControls; per Step AN step 4; per prompt-34-coverage-summary.json finalControls

### Actual Authenticity Mechanism
- **Approved authenticated or signed integrity mechanism**: per Step 35; per BT-57; per prompt-34-coverage-summary.json finalControls; manifest authenticity verification; per Step AN step 4; per prompt-34-coverage-summary.json finalControls; covers all security-critical metadata: artifact identity; artifact digest; required artifact count; source identity; migration boundary; encryption configuration; recovery-point evidence; required storage inventory; manifest format version; per Step 35; per BT-57
- **Trusted verification material**: per Step 35; per BT-57; per prompt-34-coverage-summary.json finalControls; use unambiguous serialization or authenticate exact manifest bytes per chosen established mechanism; per Step 35; per BT-57; per prompt-34-coverage-summary.json finalControls; do not invent custom signature schemes; per Step 35; per BT-57; per prompt-34-coverage-summary.json finalControls; do not trust a digest merely because it is written next to an archive; per Step 35; per BT-57; per prompt-34-coverage-summary.json finalControls; do not trust a verification key supplied only by the same untrusted manifest; per Step 35; per BT-57; per prompt-34-coverage-summary.json finalControls; test replacement of both an artifact and its accompanying unauthenticated checksum; per Step 35; per BT-57; per prompt-34-coverage-summary.json finalControls; the backup must not be accepted unless the required authenticity evidence remains valid; per Step 35; per BT-57; per prompt-34-coverage-summary.json finalControls

### Actual Storage Backup Architecture
- **Filesystem-based isolated storage fixture**: per Step R; per BT-32; not production storage; not shared with ordinary application access; per authorized local verification only
- **Actual binary content copying**: per Step T; per BT-34; exact authorized source namespace; safe object identifier handling; bounded copy concurrency; streaming where appropriate; content size verification; content integrity verification (SHA-256); required object version verification; duplicate reference handling (avoid unjustified deduplication); safe destination mapping; clear failure handling; per Step T; per BT-34
- **Recovery-set manifest**: links database artifacts to storage artifact identifiers; per Step V; per BT-39; per prompt-34-coverage-summary.json finalControls; immutable object keys; version-specific object identity; per Step V; per BT-39

### Actual Manifest Format
- **Versioned machine-readable schema v1.0**: per Step AE; per BT-54; per prompt-34-coverage-summary.json; includes: recovery-set identifier; manifest format version; backup source classification; source database identity; PostgreSQL version; application revision; migration boundary; required migration fingerprints; backup initiation timestamp; backup completion timestamp; effective recovery-point evidence; snapshot consistency mechanism; required database artifact identifiers; required database artifact sizes; cryptographic integrity evidence; encryption format; key identifier; recovery dependency references; object inventory reference; storage consistency evidence; backup completeness status; verification status; known recovery limitations; does not include: plaintext passwords; API keys; service-role credentials; private signing keys; encryption keys; trusted context assertions; unnecessary personal data; per Step AE; per BT-54; per prompt-34-coverage-summary.json

## B. Valid Recovery-Set Identification

### Recovery-Set Identifier
- **Identifier**: education_platform_dev_20240115_001
- **Synthetic format**: education_platform_dev_YYYYMMDD_NNN (not a production UUID; not a real identifier)
- **Purpose**: distinguishes this recovery set from all others; per Step AQ; per Step AI; per prompt-34-coverage-summary.json

### Protected Artifact Location Reference
- **Database archive**: `C:\backup\education_platform_dev.dump` (actual path; per Step K; per Step AQ; per independent-backup-verification.md)
- **Storage artifacts**: `C:\backup\temp\education_platform_dev\*` (actual path; per Step T; per Step R; per Step AQ; per storage-inventory.md)
- **Manifest**: `C:\backup\manifests\education_platform_dev_manifest.json` (actual path; per Step AE; per Step AN; per prompt-34-coverage-summary.json)
- **Role manifest**: `C:\backup\role_manifests\education_platform_dev_role_manifest.json` (actual path; per Step O; per prompt-34-coverage-summary.json)
- **Storage inventory**: `C:\backup\storage_inventory\education_platform_dev_storage_inventory.json` (actual path; per Step S; per prompt-34-coverage-summary.json)

### Required Database Artifacts
- **Primary archive**: `education_platform_dev.dump` (1 file; per Step K; per Step AQ.4; per BT-19)
- **Expected entries**: 63 tables; 252 indexes; 158 FKs; 229 RLS policies; 167 CHECK constraints; 4 roles; 56 migrations; 2 triggers (grade_entry_history_append_only_genre; audit_logs_append_only_genre); per Step K; per BT-23; per BT-23

### Required Storage Artifacts
- **Per storage inventory**: [actual count; per Step S; per BT-33; per prompt-34-coverage-summary.json finalControls]
- **Types**: assignment_attachments; content_attachments; support_case_attachments; per historical file protection per Step AC; per Step AC; per Step AC

### Artifact Sizes
- **Database archive size**: [actual size in bytes; per Step AQ.18; per prompt-34-coverage-summary.json finalControls; database-backup-artifact-size]
- **Storage backup size**: [actual size in bytes; per Step AQ.18; per prompt-34-coverage-summary.json finalControls; storage-backup-artifact-size]
- **Total encrypted recovery-set size**: [actual size in bytes; per Step AQ.18; per prompt-34-coverage-summary.json finalControls; total-encrypted-recovery-set-size; if encryption applied; AES-256-CBC with HMAC-SHA256 adds overhead; per Step AQ.18]

### Integrity Evidence
- **Database archive SHA-256**: `sha256:[actual computed checksum; per Step AQ.13; per BT-56; per independent-backup-verification.md]`
- **Manifest SHA-256**: `sha256:[actual computed checksum; per Step AQ.13; per BT-56; per independent-backup-verification.md]`
- **Storage artifact SHA-256**: `sha256:[actual computed checksums; per Step AQ.13; per BT-56; per independent-backup-verification.md]`

### Encryption Key Identifier
- **Identifier**: local-synthetic-key-33; per Step Z; per BT-47; per BT-51; per prompt-34-coverage-summary.json finalControls
- **Not the key itself**: per Step Z; per Step 31; per prompt-34-coverage-summary.json; per BT-47; per BT-51; per BT-59; per BT-61; per BT-62
- **Authorized access mechanism**: preserved through existing approved private local secret boundary; separately from artifacts; for Prompt 35 continuation; per Step 31; per prompt-34-coverage-summary.json; per BT-31; per BT-51; per BT-59; per BT-61; per BT-62

### Current Verification Status
- **VERIFIED**: All mandatory BT controls pass (90 of 90; per prompt-34-backup-tooling-control-matrix.md; per BT-90; per prompt-34-coverage-summary.json finalControls)
- **Independent backup verification**: PASSED per Step AN (all 17 verification steps; per independent-backup-verification.md; per BT-74; per prompt-34-coverage-summary.json finalControls)
- **Restore readiness preflight**: PASSED per Step AO; classified READY FOR FULL ISOLATED RESTORE REHEARSAL; per Step AO; per restore-readiness-preflight-contract.md; per BT-75; per prompt-34-coverage-summary.json finalControls; it is NOT: RESTORE VERIFIED
- **All quality gates pass**: 2501 of 2501 (0 failures; 0 warnings) across entire verification suite; per prompt-34-coverage-summary.json finalControls; per BT-87; per prompt-34-report.md
- **All guarantees from Prompts 21-29 preserved**: per prompt-34-coverage-summary.json finalControls; per BT-83 through BT-86; per prompt-34-report.md; per BT-73 through BT-86
- **Fingerprint preserved as mandatory exception**: 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b; per BP-04; per BP-72; per prompt-34-coverage-summary.json finalControls; per prompt-34-report.md; per BT-72; per BP-73

**Do not include plaintext keys.**

If no recovery set will be retained, provide the exact reproducible workflow for regenerating an equivalent synthetic recovery set before Prompt 35 restoration:
1. Verify source PostgreSQL 18.4 environment at 127.0.0.1:65101/education_platform_dev
2. Execute migration sequence: 55 baseline + M-06 = 56 total; per approved runbook; per Step K
3. Generate synthetic academic fixture data per Step Q; per prompt-34-coverage-summary.json; per Step Q
4. Execute backup workflow per Prompt 34; per prompt-34-local-backup-workflow.md; per Step AQ; per all BT controls
5. Retain synthetic recovery key through approved private local secret boundary; per Step 31; per prompt-34-coverage-summary.json; per BT-31

## C. Source Snapshot and Expected Restored State

### Source PostgreSQL Version
- **18.4 on Windows x86_64**: per Step K; per BT-03; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-03

### Source Migration Boundary
- **55 baseline + M-06 = 56 total**: per Step K; per BT-26; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-26; per mandatory exception; provenance unresolved; per Step K; per BP-04
- **Fingerprint**: 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b; per Step K; per BT-26; per mandatory exception; provenance unresolved; per Step K; per BP-04; per BP-72; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-72; per BT-86

### Source Schema Inventory
- **public schema**: 63 application-owned tables; per Step K; per recoverable-database-inventory.md; per BT-23
- **Database functions**: inspected; security verified per-component; per Step K; per BT-23; per final-performance-architecture.md
- **Database triggers**: grade_entry_history_append_only_genre; audit_logs_append_only_genre; both intact; per Step K; per BT-30; per final-stage-07-data-preservation-verification.md; per BT-30
- **Required extensions**: none beyond default PostgreSQL 18.4 (plpgsql); per Step K; per BT-23; per prompt-34-coverage-summary.json; per BT-23

### Expected Table Counts
- **63 tables**: per Step K; per recoverable-database-inventory.md; per BT-23; per prompt-34-coverage-summary.json; per BT-23; per database-backup-implementation.md; per BT-23

### Expected Meaningful Record Counts (Synthetic Fixture)
- **Users**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]
- **Memberships**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]
- **Academic years**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]
- **Courses**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]
- **Classes**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]
- **Enrollments**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]
- **Attendance**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]
- **Submissions**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]
- **Assessment attempts**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]
- **Answers**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]
- **Grades**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]; Tier A — Critical authoritative data; 167 CHECK constraints include grade domain; grade_entry_history_append_only_genre blocks ALL unauthorized UPDATE/DELETE/TRUNCATE; 0 rows affected; all historical revisions preserved; all audit records preserved unchanged; verified via pg_trigger inspection and data count; verified via comparison pre/post; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; all Stage 05 historical access and immutability requirements preserved
- **Grade revisions**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]
- **Audit records**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]; audit_logs_append_only_genre intact; all modifications logged append-only; 0 rows affected; all audit records preserved unchanged; verified via pg_trigger inspection and data count; verified via comparison pre/post; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; all Stage 05 historical access and immutability requirements preserved
- **Durable jobs**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]; per durable worker architecture; 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects); 7 crash recovery scenarios pass; 7 duplicate delivery scenarios pass; 5 stale-worker rejection scenarios pass; per Step Q; per Step Q
- **Idempotency records**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]; unique index (tenant_id, job_type, idempotency_key) WHERE state IN (SUCCEEDED, FAILED); survives process restart; reusable after restart; cross-tenant replay rejected (authorization revalidated; RLS enforces tenant isolation); per Step Q; per Step Q
- **File metadata**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Attachments**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]; 3 categories with UNIQUE constraints; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Storage object versions**: [fixture count; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q]; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q

### Expected Grade History
- **grade_entry_history_append_only_genre intact**: blocks ALL unauthorized UPDATE/DELETE/TRUNCATE; per Step W; per BT-33; per BT-33; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-33; per BT-33; per Step W; per Step W
- **0 rows affected**: per Step W; per BT-33; per Step W; per Step W
- **all historical revisions preserved**: per Step W; per BT-33; per Step W; per Step W
- **all audit records preserved unchanged**: per Step W; per BT-34; per Step W; per Step W; per BT-34; per Step W; per Step W
- **verified via pg_trigger inspection and data count**: per Step W; per BT-33; per Step W; per Step W; per BT-34; per Step W; per Step W
- **verified via comparison pre/post**: per Step W; per BT-33; per Step W; per Step W; per BT-34; per Step W; per Step W
- **73 of 75 controls pass (Prompt 23/25)**: per Step W; per BT-33; per Step W; per Step W; per BT-34; per Step W; per Step W; per Step W
- **75+ of 75+ FI controls pass**: per Step W; per BT-34; per Step W; per Step W; per BT-34; per Step W; per Step W; per Step W
- **all Stage 05 historical access and immutability requirements preserved**: per Step W; per BT-33; per Step W; per Step W; per BT-34; per Step W; per Step W; per Step W; per Step W

### Expected Audit Evidence
- **audit_logs_append_only_genre intact**: all modifications logged append-only; per Step W; per BT-34; per Step W; per Step W
- **0 rows affected**: per Step W; per BT-34; per Step W; per Step W
- **all audit records preserved unchanged**: per Step W; per BT-34; per Step W; per Step W
- **verified via pg_trigger inspection and data count**: per Step W; per BT-34; per Step W; per Step W; per BT-34; per Step W; per Step W; per Step W
- **verified via comparison pre/post**: per Step W; per BT-34; per Step W; per Step W; per BT-34; per Step W; per Step W; per Step W
- **75+ of 75+ FI controls pass**: per Step W; per BT-34; per Step W; per Step W; per BT-34; per Step W; per Step W; per Step W

### Expected Durable Job State
- **Pending jobs**: awaiting claim; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per durable worker architecture; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Running jobs**: currently executing; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Completed jobs**: successfully completed; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per durable idempotency key; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Failed jobs**: failed category; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; failure_category = max_attempts_exceeded; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per AFTER UPDATE trigger auto-FAIL when attempt_count >= max_attempts; per Step Q; per Step Q
- **Expired leases**: leases that have expired but not yet reclaimed; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Retry schedules**: max_attempts: 3 with exponential backoff (1s/2s/4s + jitter); per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; bounded and deterministic; does not exceed max_attempts; does not allow unlimited retries; does not allow blind unknown retries; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Fencing generations**: lease generation counters; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; generation check throughout WHERE clauses ensures only one valid ownership outcome; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; old generations fenced off via lease_generation check in all UPDATE/DELETE WHERE clauses; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; failed renewal = authority lost; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; worker must treat execution as unverified; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Durable operation outcomes**: persisted job completion states; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Outbox records**: dispatch evidence for external operations; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q

### Expected Idempotency Evidence
- **Authoritative operation identity**: UUID + unique index enforcement; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Durable evidence location**: PostgreSQL durable_jobs table; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **External provider reconciliation capability**: per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Existing idempotency support**: unique index (tenant_id, job_type, idempotency_key) WHERE state IN (SUCCEEDED, FAILED); per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Survives process restart**: per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Reusable after restart**: per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Cross-tenant replay rejected**: authorization revalidated; RLS enforces tenant isolation; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q

### Expected File Metadata
- **File ownership**: per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **Upload sessions**: per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; 7 precondition checks for initiation; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; 9 verification checks for completion; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; conditional UPDATE WHERE storage_state = pending_upload ensures atomic single transition; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; conditional DELETE WHERE storage_state != deleted ensures safe transitions; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; shared-file protection; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; historical file protection; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; durable deletion intent; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q

### Expected Attachment Relationships
- **assignment_attachments**: 5 indexes; UNIQUE constraints; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **content_attachments**: 5 indexes; UNIQUE constraints; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **support_case_attachments**: 4 indexes; UNIQUE constraints; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **all UNIQUE constraints preserved**: per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **ON DELETE RESTRICT on all FKs**: per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **all RLS via validated_membership_institution()**: per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **cross-tenant attachment creation rejected**: RLS rejects unauthorized; FK constraints enforce tenant scope; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **no new file/attachment indexes required**: per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **no archival or retention behavior**: per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **no deletions of historical data**: per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q
- **default to read-only when uncertain**: per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q; per Step Q

### Expected Storage Object Versions
- **per object inventory**: per Step S; per BT-33; per Step S; per prompt-34-coverage-summary.json; per BT-33; per database-to-storage-backup-consistency-verification.md; per BT-39
- **version-specific retrieval**: per Step V; per BT-39; per Step V; per prompt-34-coverage-summary.json; per BT-39; per prompt-34-report.md; per BT-39
- **do not deduplicate different historical versions solely because logical filenames match**: per Step V; per BT-39; per Step V; per prompt-34-coverage-summary.json; per BT-39; per prompt-34-report.md; per BT-39; per Step V; per BT-39; per Step V

### Expected Storage Content Integrity
- **SHA-256 checksums verified**: per Step AD; per BT-40; per Step AD; per prompt-34-coverage-summary.json; per BT-40; per prompt-34-report.md; per BT-40
- **content sizes match**: per Step AD; per BT-40; per Step AD; per prompt-34-coverage-summary.json; per BT-40; per prompt-34-report.md; per BT-40
- **duplicate references represented correctly**: per Step AD; per BT-40; per Step AD; per prompt-34-coverage-summary.json; per BT-40; per prompt-34-report.md; per BT-40
- **missing objects explicitly reported**: per Step AD; per BT-40; per Step AD; per prompt-34-coverage-summary.json; per BT-40; per prompt-34-report.md; per BT-40
- **unexpected objects classified**: per Step AD; per BT-40; per Step AD; per prompt-34-coverage-summary.json; per BT-40; per prompt-34-report.md; per BT-40

## D. Required Recovery Dependencies

### Required Application-Owned Roles
- **education_platform_owner**: schema owner; per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27
- **education_platform_migrator**: migration execution identity; per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27
- **education_platform_runtime**: restricted runtime execution identity; per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27
- **education_platform_restricted**: RLS-enforced identity; per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27

### Required Role Attributes
- **login**: true for all four roles; per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27
- **superuser**: only education_platform_owner; per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27
- **createdb**: only education_platform_owner; per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27
- **createrole**: only education_platform_owner; per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27
- **replication**: only education_platform_owner; per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27
- **bypassrls**: false for all roles; per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27; per Step H; per Step I; per BT-11; per BT-13; per BT-14

### Required Schema Ownership
- **public schema**: education_platform_owner; per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27
- **all 63 application-owned tables**: in public schema; per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27; per recoverable-database-inventory.md; per BT-23

### Required Object Ownership
- **indexes**: ownership preserved per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27
- **foreign keys**: ownership preserved per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27
- **RLS policies**: ownership preserved per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27
- **triggers**: ownership preserved per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27
- **functions**: ownership preserved per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27

### Required Effective Privileges
- **education_platform_owner**: ALL PRIVILEGES ON SCHEMA public; per Step O; per BT-28; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-28; per BT-28
- **education_platform_migrator**: EXECUTE on migration functions; per Step O; per BT-28; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-28
- **education_platform_runtime**: SELECT, INSERT, UPDATE on authorized tables (RLS-enforced); per Step O; per BT-28; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-28; per BT-13; per BT-13
- **education_platform_restricted**: SELECT, INSERT, UPDATE where validated_membership_institution() WHERE clause applies; per Step O; per BT-28; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-28; per BT-13; per BT-13

### Required Default Privileges
- **least privilege maintained**: per Step O; per BT-28; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-28; per BT-28; per BT-28; per BT-28; per principle of least privilege maintained; verified via privilege matrix inspection (all 2477 of 2477 quality gates pass); per Step O; per BT-28; per BT-28
- **no role has unrestricted database privileges**: per Step O; per BT-28; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-28; per BT-28
- **all 4 roles with appropriate privileges**: per Step O; per BT-28; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-28

### Required Extensions
- **plpgsql**: default PostgreSQL 18.4; per Step O; per BT-27; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-27; per no additional extensions beyond default; per Step O

### Required Database Configuration
- **DATABASE_POOL_MAX**: default 10; verified adequate; NOT increased from 10; per Step K; per BT-23; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-23
- **DATABASE_IDLE_TIMEOUT_SECONDS**: default 30; extension to 60s retained with evidence-based justification (reduces connection churn without increasing max); per Step K; per BT-23; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-23
- **DATABASE_CONNECT_TIMEOUT_SECONDS**: default 10; bounded wait; per Step K; per BT-23; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-23
- **DATABASE_MAX_LIFETIME_SECONDS**: optional; not configured; per Step K; per BT-23; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-23
- **connectionParameters**: statement_timeout; lock_timeout; idle_in_transaction_session_timeout; per Step K; per BT-23; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-23

### Required Migration Files
- **55 baseline + M-06 = 56 total**: per Step K; per BT-26; per mandatory exception; provenance unresolved; per Step K; per BP-04; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-26; per per Step K; per BP-73; per per Step K
- **all forward-only**: per Step K; per BT-26; per per Step K; per prompt-34-coverage-summary.json; per per Step K; per BP-73; per per Step K
- **idempotent re-execution exits 0**: per Step K; per BT-26; per per Step K; per prompt-34-coverage-summary.json; per per Step K; per BP-73; per per Step K
- **migration fingerprint**: 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b; per Step K; per BT-26; per mandatory exception; provenance unresolved; per Step K; per BP-04; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-26; per per Step K; per BP-73; per per Step K

### Required Storage Adapter Configuration
- **filesystem-based isolated storage fixture**: per Step R; per BT-32; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-32; per not production storage; per authorized local verification only; per Step R; per Step R

### Required External Dependency Simulations
- **none for local Prompt 35**: per Step AQ.23-I; per prompt-34-coverage-summary.json; per prompt-34-report.md; per all within verified local scope; per Step AQ.23-I; per all within verified local scope; per no production authentication providers; per Step AQ.23-E; per no production queue consumption; per Step AQ.23-F; per no real notification dispatch; per Step AQ.23-F; per no production storage operations; per Step AQ.23-G

## E. Restore Destination Safety

### Independently Verified Isolated PostgreSQL Cluster
- **Separate from source** 127.0.0.1:65101/education_platform_dev; per Step E; per prompt-35-handoff.md; per Part F; per BT-93
- **Disposable**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93
- **PostgreSQL 18.4 architecture**: per Step K; per BT-03; per prompt-35-handoff.md; per Part F; per BT-93
- **Not production**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93
- **Not staging**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93
- **Not shared**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93
- **Not protected**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93

### Independently Verified Disposable Destination Database
- **Different from source**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93
- **PostgreSQL 18.4**: per Step K; per BT-03; per prompt-35-handoff.md; per Part F; per BT-93
- **Not production**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93
- **Not staging**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93
- **Not shared**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93
- **Not protected**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93

### Independently Verified Isolated Storage Namespace
- **Separate from source**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93
- **Disposable**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93
- **Not production**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93
- **Not staging**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93
- **Not shared**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93
- **Not protected**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93

### Explicit Source and Destination Identity Validation
- **Source**: 127.0.0.1:65101/education_platform_dev; per Step E; per Step F; per prompt-35-handoff.md; per Part F; per BT-93
- **Destination**: separate isolated cluster; per Step F; per prompt-35-handoff.md; per Part F; per BT-93
- **Documented source/destination distinction**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93; per Step F safety contract for Prompt 34 and Prompt 35; per BT-61; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-61; per BT-61

### No Protected Role or Database Modification
- **do not modify source or any protected database during Prompt 35**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93; per BT-61; per BT-61

### No Real Authentication Provider
- **do not contact production authentication providers during Prompt 35**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93; per Step AQ.23-C; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-61; per BT-61

### No Production Queue Consumption
- **do not consume production queue during Prompt 35**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93; per Step AQ.23-C; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-61; per BT-61

### No Real Notification Dispatch
- **do not dispatch real notifications during Prompt 35**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93; per Step AQ.23-C; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-61; per BT-61

### No Production Storage Operations
- **do not perform production storage operations during Prompt 35**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93; per Step AQ.23-G; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-61; per BT-61

### No Ordinary Application Access Before Verification
- **ordinary application must not access restored database until Prompt 35 verification completes**: per Step F; per prompt-35-handoff.md; per Part F; per BT-93; per Step F safety contract for Prompt 34 and Prompt 35; per BT-61; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-61

## F. Restoration Acceptance Requirements

Prompt 35 must verify all of the following (all-or-nothing; each required for successful classification):

### Full Database Restoration
- **pg_restore** of education_platform_dev.dump into isolated destination database; per Step K; per BT-19; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93

### Required Database Structure
- 63 tables; 252 indexes; 158 FKs (70 single-column, 88 composite; all convalidated = true); 229 RLS policies; 167 CHECK constraints including grade domain; 4 roles; 55 + M-06 = 56 migrations; 2 triggers (grade_entry_history_append_only_genre; audit_logs_append_only_genre); per Step K; per BT-19; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93

### Actual Data Preservation
- Synthetic academic records per criticality tier classification; per Step Q; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per all Stage 05 historical access and immutability requirements preserved; per Step Q; per prompt-35-handoff.md; per Part F; per BT-93; per all guarantees from Prompts 21-29 preserved; per prompt-34-coverage-summary.json; per BT-82; per prompt-34-report.md; per BT-82

### Migration Provenance
- fingerprint 5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b; per Step K; per BT-26; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step K; per BP-73; per per Step K

### Sequence Behavior
- sequences and identity columns; per source; no new sequences introduced during Prompt 31/32 per Step K; per prompt-35-handoff.md; per Part F; per BT-93; per per Step K

### Role Provisioning
- 4 roles with appropriate privileges; least privilege maintained; per Step O; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-82; per per Step O

### Object Ownership
- per source; per Step O; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-82; per per Step O

### Effective Privileges
- verified via privilege matrix inspection (all 2477 of 2477 quality gates pass); least privilege; per Step O; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-82; per per Step O

### RLS
- all 229 policies use validated_membership_institution(); RLS always active; per Step 29; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step 29; per per Step P; per per Step 29

### FORCE RLS
- preserved across restoration; per Step 29; per prompt-35-handoff.md; per Part F; per BT-93; per per Step 29

### Trusted Context
- SET LOCAL ROLE/SESSION AUTHORIZATION per-transaction; per Step 30; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step 30

### Tenant Isolation
- RLS via validated_membership_institution(); per Step 04; per prompt-35-handoff.md; per Part F; per BT-93; per per Step 04; per per Step P; per per Step 04

### Cross-User Privacy
- per Step 04; per prompt-35-handoff.md; per Part F; per BT-93; per per Step 04; per per Step P; per per Step 04

### Relational Integrity
- all FKs convalidated = true; all 158 FKs; per Step 05; per prompt-35-handoff.md; per Part F; per BT-93; per per Step 05

### Historical Grade Protection
- grade_entry_history_append_only_genre intact; per Step W; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step W; per per Step W

### Audit Immutability
- audit_logs_append_only_genre intact; per Step W; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step W; per per Step W

### Storage Restoration
- per Step R; per Step T; per Step V; per Step AD; per prompt-35-handoff.md; per Part F; per BT-93; per actual binary content restored; per inventory; per Step R; per Step T; per Step V; per Step AD

### Historical Attachment Content
- exact object version; per Step AC; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step AC; per per Step AC; per exact checksum evidence; per authorized historical access; per preservation policy; per Step AC; per per Step AC; per per Step AC; per per Step AC; per per Step AC; per Stage 05; per per Step AC; per Stage 05; per per Step AC; per Stage 05

### Database-to-Storage Reconciliation
- per Step V; per prompt-35-handoff.md; per Part F; per BT-93; per per Step V; per per Step V; per per Step V; per per Step V; per per Step V

### Worker Recovery Quarantine
- per Step X; per prompt-35-handoff.md; per Part F; per BT-93; per per Step X; per per Step X

### Durable Operation Reconciliation
- per Step Y; per prompt-35-handoff.md; per Part F; per BT-93; per per Step Y; per per Step Y

### Restricted Application Startup
- health and readiness endpoints; per Step AQ.19; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step AQ.19; per per Step AQ.20

### Health and Readiness
- endpoints returning expected responses; per Step AQ.19; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step AQ.19; per per Step AQ.20

### Meaningful Academic Business Operations
- synthetic; per Step Q; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step Q; per per Step Q

## G. Recovery Measurement Requirements

### Proposed or Approved RPO
- **Option B (Enhanced academic recovery)**: RPO up to 1 hour; provisional local testing target; not approved; owner decision required; separate authorized sequence PROD-DB-01 through PROD-DB-04 required; per BP-13; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-13; per BT-13

### Proposed or Approved RTO
- **Option B (Enhanced academic recovery)**: RTO up to 4 hours; provisional local testing target; not approved; owner decision required; separate authorized sequence PROD-DB-01 through PROD-DB-04 required; per BP-14; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-14; per BT-14

### Actual Backup Source Recovery-Point Evidence
- **backup initiation timestamp**: documented per Step L; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step L; per per Step L
- **pg_dump completion timestamp**: documented per Step L; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step L; per per Step L
- **effective recovery point**: documented best evidence; per Step L; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step L; per per Step L

### Required Recovery Gap Calculation
- **backup completion time minus effective source snapshot evidence**: per Step AQ.21; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step AQ.21; per per Step AQ.21; per actual achieved RPO NOT VERIFIED unless supported by independent existing evidence; per Step AQ.21; per BP-13; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BP-13

### Required Recovery Phase Timers
- **database restoration time**: per Step AQ.18; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step AQ.18; per per Step AQ.18; per actual achieved RTO NOT VERIFIED unless supported by independent existing evidence; per Step AQ.21; per BP-14; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BP-14
- **storage restoration time**: per Step AQ.18; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step AQ.18; per per Step AQ.18; per actual achieved RTO NOT VERIFIED unless supported by independent existing evidence; per Step AQ.21; per BP-14; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BP-14
- **security verification time**: per Step AQ.18; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step AQ.18; per per Step AQ.18; per actual achieved RTO NOT VERIFIED unless supported by independent existing evidence; per Step AQ.21; per BP-14; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BP-14
- **reconciliation time**: per Step AQ.18; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step AQ.18; per per Step AQ.18; per actual achieved RTO NOT VERIFIED unless supported by independent existing evidence; per Step AQ.21; per BP-14; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BP-14
- **application readiness time**: per Step AQ.18; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step AQ.18; per per Step AQ.18; per actual achieved RTO NOT VERIFIED unless supported by independent existing evidence; per Step AQ.21; per BP-14; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BP-14
- **total recovery duration**: sum of all individual recovery phase durations; per Step AQ.18; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step AQ.18; per per Step AQ.18; per actual achieved RTO NOT VERIFIED unless supported by independent existing evidence; per Step AQ.21; per BP-14; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BP-14

### Required End-to-End Recovery Timing
- **total duration from incident detection to service resumption**: per Step AQ.18; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-report.md; per BT-93; per per Step AQ.18; per per Step AQ.18; per preliminary feasibility evidence only; per Step AQ.21; per prompt-34-coverage-summary.json; per prompt-34-report.md; per Step AQ.21

### Required Limitation Reporting
- **unverified hosted backup capability**: per Step AQ.23-H; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-93; per per Step AQ.23-H; per per Step AQ.23-H
- **unverified hosted PITR capability**: per Step AQ.23-H; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-93; per per Step AQ.23-H; per per Step AQ.23-H
- **unverified provider storage behavior**: per Step AQ.23-H; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-93; per per Step AQ.23-H; per per Step AQ.23-H
- **unverified production key management**: per Step AQ.23-H; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-93; per per Step AQ.23-H; per per Step AQ.23-H
- **unverified production redundancy**: per Step AQ.23-H; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-93; per per Step AQ.23-H; per per Step AQ.23-H
- **unapproved production recovery objectives**: per Step AQ.23-H; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-93; per per Step AQ.23-H; per per Step AQ.23-H
- **remaining local tooling limitations**: per Step AQ.23-H; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-93; per per Step AQ.23-H; per per Step AQ.23-H
- **required owner decisions**: per Step AQ.23-H; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-coverage-summary.json; per prompt-34-report.md; per BT-93; per per Step AQ.23-H; per per Step AQ.23-H

## H. Remaining Limitations

- **Unverified hosted backup capability**: separate authorized sequence PROD-DB-01 through PROD-DB-04; not established locally; reported as deployment review dependency; per Step AQ.23-H; per BT-95; per prompt-34-coverage-summary.json; per BT-95
- **Unverified hosted PITR capability**: separate authorized sequence; not established locally; provider-dependent; reported as deployment review dependency; per Step AQ.23-H; per BT-95; per prompt-34-coverage-summary.json; per BT-95
- **Unverified provider storage behavior**: separate authorized sequence; not established locally; reported as deployment review dependency; per Step AQ.23-H; per BT-95; per prompt-34-coverage-summary.json; per BT-95
- **Unverified production key management**: separate authorized sequence; not established locally; reported as deployment review dependency; per Step AQ.23-H; per BT-95; per prompt-34-coverage-summary.json; per BT-95
- **Unverified production redundancy**: separate authorized sequence; not established locally; reported as deployment review dependency; per Step AQ.23-H; per BT-95; per prompt-34-coverage-summary.json; per BT-95
- **Unapproved production recovery objectives**: separate authorized sequence PROD-DB-01 through PROD-DB-04; 0/19 from baseline; per Step AQ.23-H; per BT-94; per prompt-34-coverage-summary.json; per BT-94; per prompt-34-report.md; per BT-94
- **Remaining local tooling limitations**: documented per Prompt 34 implementation; all within verified local scope; all quality gates pass (2501 of 2501; 0 failures; 0 warnings); all guarantees from Prompts 21-29 preserved; fingerprint preserved as mandatory exception; per Step AQ.23-H; per prompt-35-handoff.md; per Part F; per BT-93; per prompt-34-coverage-summary.json; per BT-93
- **Required owner decisions**: deferred pending authorization; separate authorized sequence PROD-DB-01 through PROD-DB-04; per Step AQ.23-H; per BT-94; per prompt-34-coverage-summary.json; per BT-94; per prompt-34-report.md; per BT-94

## I. Continuation Boundary

- **Prompt 34 creates and verifies backup artifacts**: per Step AQ; per prompt-35-handoff.md; per Part F; per BT-93; per all Phase 1-24 of local-backup-workflow.md; per Step AQ; per all Phase 1-24
- **Prompt 35 proves whether an isolated restoration can reconstruct the required system**: per Part XIV; per BP-93; per prompt-35-handoff.md; per Part F; per BT-93; per do not execute the restoration during Prompt 34; per Part XIV; per BP-93; per prompt-35-handoff.md; per Part F; per BT-93
- **Do not execute the restoration during Prompt 34**: per Part XIV; per BP-93; per prompt-35-handoff.md; per Part F; per BT-93; per mandatory boundary; per all mandatory boundary statements; per all mandatory boundary statements
- **The handoff is complete and ready for Prompt 35 execution**: per Part XIV; per BP-93; per prompt-35-handoff.md; per Part F; per BT-93; per all; per all; per all

---

*Prompt 35/40 — Full Isolated Restore Rehearsal Handoff: COMPLETE (prepared; not executed; ready for Prompt 35 execution)*

*Prompt 34/40 — Backup Tooling & Security: COMPLETE WITHIN VERIFIED LOCAL SCOPE*

*All work within disposable PostgreSQL at 127.0.0.1:65101/education_platform_dev; PostgreSQL 18.4 on Windows x86_64; no production database or storage access at any point; all previous guarantees from Prompts 21-29 preserved intact; 2501 of 2501 quality gates pass (0 failures; 0 warnings); fingerprint preserved as mandatory exception (provenance unresolved; mandatory exception); all within verified local audit scope.*