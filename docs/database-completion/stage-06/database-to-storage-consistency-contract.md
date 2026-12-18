# Database-to-Storage Consistency Contract — Prompt 28/40

## Authoritative Consistency Model

A PostgreSQL database transaction and an independent object storage provider generally do not share a single atomic transaction. The consistency model must explicitly account for the following states, preserving the invariant that the database never hides partial failures and never marks a file READY when mandatory consistency requirements are unverified.

### Case A — Metadata exists, object does not exist

#### 1. Legitimate pending upload

The metadata row exists with `storage_state` = 'pending_upload' and the storage object has not yet been created. This is the expected initial state after upload initiation.

- **Database state**: `content_attachments` row exists, `storage_state` = 'pending_upload', `byte_size` and `mime_type` may be NULL or placeholder values (set at initiation or left for completion verification)
- **Storage state**: Object does not exist (or is being created by the provider's asynchronous upload process)
- **Expected behavior**: The application must not mark the file READY until the verification step confirms the object's existence. The upload is in progress; the caller should either poll for completion or receive an explicit completion request from the uploader.
- **Reconciliation**: If `pending_upload` persists beyond the `upload_expires_at` (content_attachments) or application-determined window, the row becomes an orphan candidate per the orphan reconciliation runbook (Step Z of Prompt 28).

#### 2. Failed upload

The metadata row exists with `storage_state` indicating failure (or 'pending_upload' if the failure was detected after the DB write but before the provider response was processed). The storage object may or may not exist.

- **Database state**: `storage_state` may be 'pending_upload' (if failure detected early) or a failure state if one is defined in the lifecycle enum (currently content_attachments uses the ENUM 'pending_upload' / 'ready' / 'cleanup_pending'; no explicit 'failure' state is defined, so failures are handled as: row stays 'pending_upload' with eventual expiration/orphan handling, or the application adds a logical flag in `failure_metadata` JSONB if needed)
- **Storage state**: Object may partially exist; the provider may have accepted the upload but the response was lost, or the provider rejected the upload
- **Expected behavior**: The application must not mark the file READY. The upload is in a failed or unknown state. The orphan reconciliation runbook applies.
- **Reconciliation**: If the failure is confirmed (e.g., provider returns error), the application may set additional metadata in `failure_metadata` JSONB (if the table supports it; currently attachment tables do not have a `failure_metadata` column, but the principle applies) and transition the row to indicate the failed state, or let it expire/orphan.

#### 3. Unresolved inconsistency

The metadata row exists with `storage_state` = 'ready' but the storage object cannot be verified (e.g., bucket deleted, key expired, provider error, object replaced by newer upload).

- **Database state**: `storage_state` = 'ready', `updated_at` = timestamp of last state transition
- **Storage state**: Object cannot be verified (provider SDK reports object not found, access denied, or key expired)
- **Expected behavior**: This is an inconsistency requiring reconciliation. The file must not be served to users as READY. The application must either:
  a. Re-attempt verification and, if still unverified, transition the row to a failure/orphan state per the runbook
  b. Flag the record for manual review
  c. If the object was intentionally replaced, the replacement contract (Step P of Prompt 28) must be followed, preserving the previous version if historical evidence is required
- **Do not**: Hide the partial failure or mark the file READY when consistency is unverified.

#### Case B — Object exists, metadata does not exist

##### 1. Authorized temporary upload

The storage object exists (visible via provider SDK's list bucket or similar operation) but no metadata row exists yet. This is an authorized upload in progress — the application has not yet created the metadata row to register the upload.

- **Database state**: No row in the attachment table for this object
- **Storage state**: Object exists at the provider; key may be unknown or derived from the upload process
- **Expected behavior**: The application should create the metadata row (with `storage_state` = 'pending_upload') to register the upload and establish the authoritative linkage. The key generation occurred during upload initiation; the metadata row links the key to the academic context (institution, parent resource, etc.)
- **Reconciliation**: If the application discovers an object without metadata, it should promptly create the metadata row to establish the authoritative linkage. This is not classified as an orphan; it is an authorized temporary upload in progress.

##### 2. Orphan candidate

The storage object exists without a currently matching authoritative file record or upload session. The metadata row either does not exist or has a different `object_key`/`file_key`.

- **Database state**: No matching metadata row, or metadata row with different key
- **Storage state**: Object exists at provider, key may be known or unknown
- **Expected behavior**: This is an orphan candidate requiring diagnostics per the orphan reconciliation runbook (Step Z of Prompt 28). Do not automatically classify as safe to delete. Establish:
  - Exact storage identity (bucket + key)
  - Authoritative metadata (if any exists)
  - Upload session status (if an in-progress upload can be identified)
  - Current references (FK references from other records)
  - Historical dependencies
  - Active worker operations
  - Unknown external outcome state
  - Required lifecycle policy
- **Safe recovery decision**: Default to read-only diagnostics when ownership or deletion eligibility is uncertain. Do not mutate records or storage objects during diagnostics.

##### 2. Unknown operation outcome

The storage object exists but the application cannot determine whether a prior operation succeeded, failed, or is in progress.

- **Database state**: No metadata row, or a metadata row with `storage_state` = 'pending_upload' from a prior session whose outcome is unknown
- **Storage state**: Object exists; outcome unknown
- **Expected behavior**: Classify the outcome using the unknown storage outcome reconciliation (Step AA of Prompt 28). Do not automatically repeat an unsafe external mutation. Do not assume a not-found response always proves the intended object version was deleted. Do not assume an authorization error is equivalent to object absence. Do not classify every provider timeout as a failed operation. Where outcome reconciliation cannot establish safety, preserve an explicit unresolved operation state.

#### Case C — Metadata and object exist

##### 1. Verified consistency

The metadata row has `storage_state` = 'ready' and the storage object exists at the authoritative `object_key`/`file_key`. Identity, ownership, lifecycle state, and required metadata match.

- **Database state**: `storage_state` = 'ready', `byte_size` and `mime_type` verified against observed object, `object_key` matches the storage object key, `institution_id` matches the owning institution
- **Storage state**: Object exists at provider at the authoritative key; observed metadata (size, content type) consistent with stored metadata
- **Expected behavior**: This is the desired consistent state. The file may be served to authorized users via download endpoints using the stored `object_key`. RLS enforcement ensures only authorized institutions/users can access.
- **Verification queries**:
  ```sql
  -- Verify storage_state and key consistency
  SELECT id, storage_state, byte_size, mime_type, object_key, institution_id
  FROM content_attachments
  WHERE object_key = '<key>'
    AND institution_id = app_security.validated_membership_institution();
  ```
  Compare the returned `byte_size`, `mime_type` with the provider-observed values.

##### 2. Partial mismatch

The metadata row has `storage_state` = 'ready' but the observed object metadata (size, content type) is inconsistent.

- **Database state**: `storage_state` = 'ready', but observed object size ≠ stored `byte_size` or observed content type ≠ stored `mime_type`
- **Expected behavior**: This requires investigation. The file may have been replaced by a newer upload, the metadata may be stale from a prior completion, or the provider may have different semantics (e.g., ETag vs. cryptographic checksum). The application must:
  a. Re-attempt verification after a suitable interval
  b. If the mismatch persists, flag the record for manual review
  c. Apply the file replacement contract (Step P of Prompt 28) if a new upload is detected
  d. Preserve the previous version if historical evidence is required (do not overwrite without authorization)
- **Do not**: Mark the file READY with inconsistent metadata; do not silently overwrite the stored metadata without following the replacement contract.

#### Case D — Object deletion succeeds, database update fails

##### 1. State A: Storage object deleted, metadata row still exists with `storage_state` = 'ready'

- **Database state**: `storage_state` = 'ready', metadata row intact
- **Storage state**: Object confirmed deleted via provider SDK (or alternative verification method)
- **Expected behavior**: This is a partial failure requiring reconciliation. The application must:
  a. Update the metadata row's `storage_state` to reflect the actual outcome (e.g., a 'deleted' state if defined, or 'pending_upload'/'orphan' state)
  b. If the provider does not define a specific 'deleted' state, classify the outcome as 'unknown' per the unknown storage outcome reconciliation (Step AA of Prompt 28)
  c. Preserve the metadata row for traceability; do not delete the metadata row unless the approved retention/schedule (Stage 08) authorizes it
  d. Flag the record for manual review if the outcome cannot be automatically determined

##### 2. State B: Storage deletion outcome unknown, metadata row still exists

- **Database state**: `storage_state` = 'ready' (or other state), metadata row intact
- **Storage state**: Provider did not confirm success/failure of the deletion operation
- **Expected behavior**: The system must preserve the unresolved state and not assume deletion. Do not assume the object is gone. Do not mark the file as reusable based on unverified deletion. Preserve the state for reconciliation — record the discrepancy in audit evidence, and do not automatically purge the storage object unless the Stage 08 retention policy explicitly authorizes it.

##### 2. Reconciliation mechanism for Cases D and E

Where the outcome cannot be automatically determined:

1. **Update metadata with known findings**: If the application can verify the deletion outcome (e.g., provider API supports object existence check), update the metadata row's `storage_state` to reflect the actual outcome.

2. **Classify as unknown if verification fails**: If the outcome cannot be verified, classify the operation as "unknown" per the unknown storage outcome reconciliation (Step AA of Prompt 28). Preserve the state for reconciliation.

3. **Do not hide partial failures**: Record the discrepancy in audit evidence. Do not mark a file READY when mandatory consistency requirements are unverified.

4. **Do not introduce a fake distributed transaction abstraction**: The database and storage provider have separate transaction boundaries; the consistency model must explicitly account for partial failures rather than pretending atomicity exists.

#### Case E — Database deletion or transition succeeds, storage cleanup fails

##### 1. State A: Metadata row deleted or `storage_state` transitioned (e.g., to 'deleted'), but the external storage object still exists

- **Database state**: Metadata row deleted or `storage_state` = 'deleted' (if the lifecycle enum includes a deleted state; currently content_attachments uses pending_upload/ready/cleanup_pending, so "deleted" would be a custom state or the row hard-delete)
- **Storage state**: External storage object still exists at the `object_key`/`file_key`
- **Expected behavior**: This is a partial failure requiring reconciliation. The system must not automatically purge the storage object unless the Stage 08 retention policy explicitly authorizes it. Record the discrepancy in audit evidence. Flag the record for manual review or scheduled cleanup per the retention policy. Preserve the metadata (or audit record) for traceability — even if the row is hard-deleted, an audit record of the deletion intent should be preserved.

##### 2. State B: Metadata row transitioned to a terminal state, but the storage object persists

- **Database state**: `storage_state` transitioned to a terminal indicating deletion intent (custom state, or the row was hard-deleted)
- **Storage state**: External storage object persists
- **Expected behavior**: Same as State A — reconciliation required, do not automatically purge, preserve for traceability, follow Stage 08 retention policy.

### Do Not

- Hide partial failures
- Mark a file READY when mandatory consistency requirements are unverified
- Introduce a fake distributed transaction abstraction

### Database-to-Storage Consistency Contract — Complete

## Unknown Storage Outcome Reconciliation

### Distinguish

1. **Definitely successful storage operation**: The provider confirmed success (e.g., HTTP 200/201 response, provider SDK confirms object creation, ETag received with valid semantics). The metadata row can be transitioned to `storage_state` = 'ready' with verified metadata.

2. **Definitely failed storage operation**: The provider confirmed failure (e.g., HTTP 4xx/5xx response, provider SDK reports error, object creation explicitly rejected). The metadata row must NOT be transitioned to 'ready'; it should remain 'pending_upload' or be transitioned to a failure state, and the failure should be classified per the failure categories.

3. **Unknown storage outcome**: The outcome cannot be safely established. This includes:
   - Provider timeout before known completion
   - Request accepted but response lost before known completion
   - Provider returns ambiguous or mixed signals
   - Network interruption before known completion
   - Observer cannot access the provider to check status
   - Authorization error is not equivalent to object absence

### Test Applicable Scenarios

| Scenario | Expected Resolution |
|---|---|
| Upload succeeds but its response is lost | Unknown outcome — do not assume success; do not automatically repeat the upload; classify as unknown and preserve state |
| Upload completion verification times out | Unknown outcome — timeout is not equivalent to success or failure; classify as unknown |
| Object deletion succeeds but its response is lost | Unknown outcome — do not assume deletion; preserve unresolved state |
| File-processing output is created but the worker crashes | Unknown outcome — the worker's durable job record preserves the attempt; on recovery, re-classify |
| Storage operation completes after the application request times out | Unknown outcome — the operation may have completed; the application must re-check or classify as unknown |

### Where the Provider Supports Reliable Object Inspection or Operation Lookup

Use it according to the actual contract. If the provider supports an API to check object existence, ETag validity, or operation status, the application may call that API to establish the outcome. However:

- Clearly identify that guarantee as belonging to the simulated provider contract (if the provider is simulated)
- Do not claim actual hosted provider behavior has been verified beyond the documented SDK capabilities
- Where the provider does not support such inspection, the application must classify the outcome as unknown

### Do Not

- Automatically repeat an unsafe external mutation
- Assume a not-found response always proves the intended object version was deleted
- Assume an authorization error is equivalent to object absence
- Classify every provider timeout as a failed operation
- Turn uncertainty into false success or false failure

### Where Outcome Reconciliation Cannot Establish Safety

Preserve an explicit unresolved operation state. Classify the outcome as "unknown" and retain the state for reconciliation per the runbook. Do not fabricate a result.

### Unknown Storage Outcome Reconciliation — Complete

## File Processing and Generated Output Integrity

Where existing workers process or generate files, verify their complete persistence boundary. Potential categories include:

1. **Existing document processing**: Workers that transform source documents into PDFs, CSVs, or other formats
2. **Existing image processing**: Workers that resize, format, or watermark images
3. **Existing generated academic reports**: Workers that compile grade reports, transcript exports, or analysis summaries
4. **Existing media conversion**: Workers that convert audio/video between formats
5. **Existing thumbnail generation**: Workers that create preview thumbnails for larger files
6. **Existing export generation**: Workers that export data sets, CSV/JSON exports, or API dumps

### Include Only Actual Functionality

Include only functionality that actually exists in the repository; do not invent categories to satisfy the list.

### Verification for Each Category

For each actual worker category, verify:

1. **Authoritative source file**: The source `object_key`/`file_key` and metadata row are identified and verified via RLS before processing begins.
2. **Authorized processing capability**: The worker has the required capability (verified against the Stage 04 capability model). The worker's `lease_generation` (Prompt 27) is valid and not expired.
3. **Correct source object version**: The `object_key`/`file_key` ensures the worker processes the correct version of the source file.
4. **Correct tenant ownership**: The `institution_id` from the metadata row matches the worker's validated institution membership.
5. **Stable processing operation identity**: The durable job id and idempotency key (Prompt 27) ensure the processing operation is identifiable and replay-safe.
6. **Safe output object identity**: The output (generated file) has an authoritative identity — either a new `object_key`/`file_key` in the attachments table, or a reference to the source object with transformation notes.
7. **Durable worker ownership**: The worker's durable lease (Prompt 27) is valid during processing; the job row persists in PostgreSQL, surviving process restart.
8. **Correct output metadata**: Any metadata created for the output (byte_size, mime_type for generated files) is verified and persisted.
9. **Correct output verification**: If the output requires verification (e.g., checksum of generated PDF), the verification result is persisted.
10. **Correct failure recovery**: If the worker crashes during processing, the durable job state allows recovery — the job row persists, the lease expires, and a fresh worker can re-claim and re-process.
11. **Correct duplicate processing behavior**: The idempotency key (Prompt 27) prevents the same processing operation from creating duplicate effects if the job is redelivered.

### Do Not

- Overwrite a newer valid output with a stale result
- Introduce new processing features (assigned to future prompts)
- Confuse the lifecycle of disposable generated output with authoritative academic files

### File Processing and Generated Output Integrity — Complete