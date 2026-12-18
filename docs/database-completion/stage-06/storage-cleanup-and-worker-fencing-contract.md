# Storage Cleanup and Worker Fencing Contract — Prompt 28/40

## Cleanup Worker Requirements

Every applicable cleanup job must satisfy all of the following:

### 1. Authoritative Job Provenance

The cleanup job must be executed under a durable job (Prompt 27 `durable_jobs` table) with valid provenance — the job was created by an authorized source and its identity is persisted in PostgreSQL.

- **Verification**: The job row's `job_type`, `tenant_id`, and `payload` must be consistent with authorized file-operation patterns. The job's `idempotency_key` (if present) must match the operation's identity.
- **Verification**: The job was not created by an unrestricted or unknown process. The `lease_owner` and `lease_generation` must be valid (not NULL when the state is RUNNING, and the generation must be current).
- **PostgreSQL inspection**: Inspect the `durable_jobs` table to confirm the job's provenance before executing any cleanup operations.

### 2. Valid Cleanup Operation Identity

The cleanup operation must have an authoritative identity — not a caller-provided path or arbitrary key.

- **Identity**: The `object_key`/`file_key` from the authoritative metadata row (`assignment_attachments`, `content_attachments`, or `support_case_attachments`) is the authoritative identity.
- **Not a caller path**: The cleanup worker must not delete an object solely because a caller-provided queue payload contains its path. The `object_key`/`file_key` must be resolved from the metadata table first.
- **Verification**: Before executing any storage API call, the worker must query the metadata table and confirm the `object_key`/`file_key` matches the intended target. The worker must not use a caller-provided path as the primary identity.

### 3. Correct Tenant Scope

The cleanup job must operate within the correct tenant scope. RLS `institution_id = app_security.validated_membership_institution()` must be satisfied; the cleanup job must not have unrestricted access to every bucket or arbitrary object key.

- **Verification**: The job's `tenant_id` must match the institution being cleaned up. The worker must satisfy the RLS condition on the metadata table before proceeding.
- **PostgreSQL inspection**: `SELECT institution_id FROM <attachment_table> WHERE object_key = '<key>' AND institution_id = app_security.validated_membership_institution();`
- **Do not**: Give cleanup workers unrestricted access to every bucket or arbitrary object key.

### 4. Correct File Identity

The cleanup job must reference the correct file identity from the authoritative metadata row, not a caller-provided path or guess.

- **Identity**: The `object_key`/`file_key` value from the metadata row.
- **Verification**: `SELECT object_key FROM <attachment_table> WHERE id = <id> AND institution_id = app_security.validated_membership_institution();`
- **Do not**: Allow a cleanup worker to delete an object solely because a caller-provided queue payload contains its path.

### 5. Current Worker Capability

The worker process must have the required capability to perform cleanup. This is verified against the existing capability model established during Stage 04.

- **Verification**: The worker's capability profile must include `file-cleanup` or the relevant operation type. The capability model is enforced via RLS and trusted context; the worker's identity (via `app_security.validated_membership_institution()`) must have the appropriate permissions.
- **Do not**: Give workers unrestricted database privileges merely to perform cleanup.

### 6. Valid Durable Lease

The worker must hold a valid durable lease (Prompt 27 `lease_generation`, `lease_expires_at`) for the job it is processing. The lease must not be expired.

- **Lease fields**: `lease_owner` (worker identifier), `lease_generation` (monotonically increasing BIGINT), `lease_expires_at` (TIMESTAMPTZ).
- **Expiration check**: `lease_expires_at > CURRENT_TIMESTAMP` — if the lease has expired, the worker must cease execution and either renew (if still authorized) or exit gracefully and allow a fresh worker to claim the job.
- **Post-restart survival**: The durable lease survives process restart because all lease fields are persisted in PostgreSQL; they are not process-memory-only.
- **Do not**: Allow a worker to operate with an expired lease.

### 7. Current Fencing Generation

The worker's `lease_generation` must match the current generation in `durable_jobs`. A stale generation means the worker cannot safely perform cleanup.

- **Generation check**: The `lease_generation` stored in `durable_jobs` must be the most recent value. If another worker has acquired a newer generation, the current worker must cease execution of cleanup operations on that job.
- **Fencing principle** (Prompt 27): Monotonically increasing lease generation provides stale-worker protection. A worker that stops renewing its lease, whose lease expires, and whose generation is then reassigned to another worker cannot continue execution using its old generation.
- **Application of fencing to cleanup**: The same fencing principle applies. If the `lease_generation` in the job row does not match the worker's asserted generation, the worker must not perform cleanup operations. The worker must exit gracefully and allow the new owner to process the job.

### 8. Authorized Deletion Eligibility

The cleanup job must have authorized deletion eligibility — the metadata row's lifecycle state must permit deletion. The approved lifecycle states for deletion vary by attachment type:

- `content_attachments`: RLS + lifecycle state; typically `storage_state` = 'cleanup_pending' or another state approved per the lifecycle contract (Step T of Prompt 28). Deletion of records in `storage_state` = 'ready' or 'pending_upload' is prohibited unless the approved business model explicitly allows it.
- `assignment_attachments`: No explicit ENUM state; application logic determines eligibility. Typically, the row must not have active references (FK RESTRICT guards this). The application must check that no dependent records exist before attempting deletion.
- `support_case_attachments`: No explicit ENUM state; application logic determines eligibility. The ON DELETE RESTRICT on FKs from `support_case_messages` ensures deletion is blocked if messages still reference the attachment.

- **Do not**: Allow a worker to delete a protected object that has become eligible for reuse or restoration.

### 7. Existing Historical Protection

The cleanup job must respect historical protection requirements. ON DELETE RESTRICT on all FKs must not be circumvented; the cleanup job must not delete metadata rows that are referenced by other records.

- **Verification**: Before attempting deletion, check for referencing records via FK. If any dependent records exist, the DELETE will raise an error (SQLSTATE 23503). The worker must catch this error and abort, leaving the metadata row intact.
- **Do not**: Circumvent ON DELETE RESTRICT. This constraint is the primary protection for historical evidence and shared-files.

### 8. Persistent Retry Accounting

If the cleanup operation fails (e.g., storage provider error, network interruption), the retry behavior must be persistent and durable — recorded in the durable job's attempt counting system.

- **Attempt counting**: The durable job's `attempt_count` is incremented with each retry attempt. The `max_attempts` field provides a natural ceiling — after `max_attempts` attempts, the job auto-transitions to `FAILED` state via the `durable_jobs_auto_fail_trigger`.
- **Backoff strategy**: Recommended 1s / 2s / 4s + jitter between attempts. The application may implement this at the application layer; the durable job state survives process restart and retry scheduling.
- **Postel's Law be applied to retry**: Be conservative in what you send, be liberal in what you accept — but for retries, respect the max_attempts ceiling and do not exceed it.
- **Do not**: Allow unlimited retries that could loop indefinitely. The `max_attempts` CHECK constraint (`attempt_count <= max_attempts`) and the auto-FAIL trigger enforce the ceiling.

### 9. Authorized Deletion Eligibility

Same as #8 — included for emphasis that eligibility is a distinct required check, separate from lease validity and fencing. The cleanup job must have authorized deletion eligibility — the metadata row's lifecycle state must permit deletion, and all other checks (lease, fencing, historical protection) must pass.

### Do Not

- Give cleanup workers unrestricted access to every bucket or arbitrary object key
- Allow a cleanup worker to delete an object solely because a caller-provided queue payload contains its path
- Allow a worker to delete a protected object that has become eligible for reuse or restoration
- Bypass the RLS and FK constraints under the guise of "cleanup"

### Use the Approved Lifecycle Architecture

The cleanup workflow must follow the established lifecycle:

1. **Identify eligible files** via read-only diagnostics (Step Z of Prompt 28)
2. **Transition to DELETE_PENDING** (if the architecture uses a state machine) or directly attempt DELETE with FK RESTRICT
3. **Attempt external storage deletion** using the authoritative `object_key`/`file_key`
4. **Record the outcome** (success/failure/unknown) in durable audit evidence
5. **If deletion fails or outcome is unknown**, preserve the unresolved state and do not automatically reprocess

### Storage Cleanup and Worker Fencing Contract — Complete

## Database-to-Storage Consistency Contract — Already Documented

(Refer to the dedicated `database-to-storage-consistency-contract.md` for the full consistency model, including Cases A–E, partial failure handling, and unknown outcome reconciliation.)

## Storage Cleanup and Worker Fencing Contract — Complete