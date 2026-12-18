# File Deletion Safety Contract — Prompt 28/40

## Authorized Deletion Requests

### Who May Request Deletion

1. **assignment_attachments**: Instructor or tenant administrator with RLS-verified membership. The `assignment_attachments_tenant_delete` RLS policy enforces `institution_id = app_security.validated_membership_institution()`.

2. **content_attachments**: Instructor or tenant administrator with RLS-verified membership. The `content_attachments_tenant_delete` RLS policy enforces the same condition.

3. **support_case_attachments**: Admin user or tenant administrator with RLS-verified membership. The `support_case_attachments_tenant_delete` RLS policy enforces the same condition.

4. **No ordinary user or worker may delete attachments** without RLS-verified membership. Do not give ordinary runtime identities DELETE privilege on protected file metadata tables.

### Active File Reference Protection

The primary mechanism protecting attachments from unauthorized deletion is the **ON DELETE RESTRICT** foreign key constraint on all FK references from attachment parent tables.

#### How RESTRICT Works

When a DELETE request targets an attachment metadata row, PostgreSQL checks whether any existing records in the parent table reference the attachment's primary key via the foreign key. If such records exist, the DELETE raises an error (SQLSTATE 23503 — foreign key violation) and **no rows are deleted**.

#### Examples

| Attachment Type | Parent Table | FK Direction | RESTRICT Effect |
|---|---|---|---|
| `assignment_attachments.id` | `assignments` | `assignments.id` ← `assignment_attachments.assignment_id` (ON DELETE RESTRICT) | If the assignment exists, attachment DELETE is rejected. If the assignment is being deleted, the DELETE on assignments is blocked if attachments exist, OR the attachment DELETE is blocked regardless. |
| `content_attachments.id` | `content_items` | `content_items.id` ← `content_attachments.content_item_id` (ON DELETE RESTRICT) | Same pattern — content item deletion blocked if attachment exists; attachment deletion independently blocked by its own RESTRICT. |
| `support_case_attachments.id` | `support_case_messages` | `support_case_messages.id` ← `support_case_attachments.message_id` (ON DELETE RESTRICT) | Same pattern. |

#### Do Not

- Use the following unsafe pattern as the sole protection:
  1. Count references (application-level query)
  2. Observe zero references
  3. Commit or release the lock
  4. Delete the object while a new attachment may be created concurrently

This pattern is unsafe because a new attachment may be created between steps 2 and 4, resulting in the deleted object being referenced again. The DB-level FK RESTRICT constraint prevents this at the database level, but the application must not rely on application-only counting + deletion.

#### Correct Atomic Coordination Boundary

1. **Attempt deletion with FK RESTRICT**: The database engine natively enforces the boundary. If any dependent records exist, the DELETE raises an error and no rows are deleted. This is the primary, correct protection.

2. **Transition to DELETE_PENDING state** (if the architecture uses a lifecycle state machine): Transition the row to a `DELETE_PENDING` state atomically, then schedule irreversible cleanup after a verified delay. This gives concurrent attachment creation paths time to respect the pending deletion boundary.

   ```sql
   -- Example: transition to pending deletion state
   UPDATE content_attachments 
   SET storage_state = 'cleanup_pending'
   WHERE id = <id>
     AND institution_id = app_security.validated_membership_institution();
   -- The WHERE clause ensures only authorized tenants can transition; 
   -- the state change signals to all paths that deletion is in progress.
   ```

3. **Prevent new protected references while deletion is in flight**: Where the architecture uses a `DELETE_PENDING` state, ensure every attachment creation path checks the state before creating a new reference. If the state is `DELETE_PENDING`, new attachment creation is rejected or must reference a different file.

   ```sql
   -- Example: check before creating attachment
   SELECT storage_state FROM content_attachments WHERE id = <id>;
   -- If storage_state = 'cleanup_pending', reject new attachment creation 
   -- or require referencing a different file.
   ```

4. **Irreversible deletion eligibility tied to specific object identity**: Where external storage cleanup is required, preserve the durable deletion intent and the exact immutable object identity (`object_key`/`file_key`). Do not remove the only metadata needed for safe cleanup before the operation is recoverably recorded.

5. **If restoration or cancellation of pending deletion is supported, define how it interacts with in-flight external deletion**: Define the contract explicitly. If a deletion is cancelled or restored, the re-activated attachment creation paths must resume normal operation.

6. **Do not allow resurrection of an object whose external deletion outcome is unknown**: If the deletion outcome (success/failure/unknown) is not recorded, the system must preserve the unresolved state and not assume the object is gone.

### Shared-File Deletion Protection

Where a file is shared across multiple resources, removing one attachment must not delete content required by another attachment.

1. **assignment_attachments**: `UNIQUE(assignment_id, position)` — each position is independent. Deleting one attachment (position) does not affect other positions. The storage object may be shared; deletion of one position's metadata does not delete the underlying storage object unless no other references exist.

2. **content_attachments**: `UNIQUE(institution_id, content_item_id)` — one content item has exactly one attachment. Deleting the attachment record removes the link between the content item and the storage object. The storage object may persist as an orphan unless explicitly cleaned up per the orphan reconciliation runbook (Step Z of Prompt 28). The ON DELETE RESTRICT on the content_item FK ensures the attachment cannot be deleted if the content_item still "requires" it — but since content_item has exactly one attachment, deleting the attachment row removes the logical link; the storage object may persist as an orphan unless explicitly cleaned up.

   **Important**: The application must understand that content_attachments has a 1:1 relationship with content_items. Deleting the attachment row does not delete the content_item; it removes the attachment link. The storage object's fate depends on whether other references exist.

3. **support_case_attachments**: `UNIQUE(institution_id, object_key)` — same object_key within same institution is prevented; multiple attachments per message have different object_keys. Deleting one attachment does not affect others since each has a unique key.

4. **General principle**: Before deleting any attachment, verify that no other active references exist that would be erased. Use the FK RESTRICT behavior as the primary guard; application-level checks supplement but do not replace the database enforcement.

### Historical File Deletion Protection

1. **Mandatory historical evidence**: Where academic records require preservation of attachments as historical evidence, deletion is prohibited if the attachment is referenced by historical records.

2. **ON DELETE RESTRICT on all FKs**: No CASCADE or SET NULL on any FK from attachment tables. This is the primary mechanism protecting historical evidence.

3. **Do not allow ordinary file deletion to erase mandatory historical evidence**: The ON DELETE RESTRICT constraint raises an error if deletion would violate a FK reference; the application catches this error and rejects the deletion request.

4. **Do not fabricate missing historical files**: If a historical attachment is referenced but the metadata row is missing, the application must not delete the row or must reconstruct the missing evidence through approved channels.

5. **Preserve existing audit immutability**: The `audit_logs_append_only_trigger` (Prompt 23) and `grade_entry_history_append_only_trigger` preserve all historical records; deletion operations that would violate this are rejected at the database level.

### Durable Deletion Intent

Where external storage cleanup is required, preserve a durable deletion intent and its exact immutable object identity:

1. **Durable deletion intent**: Record the intention to delete in a durable fashion. Example: add a record to `support_case_status_history` or `grade_entry_history` with the `object_key`/`file_key`, `deleted_at`, `deleted_by`, and `deletion_intent` = 'removing orphaned attachment per approved workflow'. Alternatively, if the architecture uses a `deleted_attachments` audit table, persist the intent there.

2. **Exact immutable object identity**: The `object_key`/`file_key` is the immutable target identity. Do not delete based on a caller-provided path or filename that could change.

3. **Do not remove the only metadata needed for safe cleanup before the operation is recoverably recorded**: The metadata row (or audit record) must exist and be durable before the external storage cleanup operation is initiated. The `object_key`/`file_key` in the durable audit record ensures the cleanup can be identified and potentially reversed if restoration is needed.

3. **Safe cleanup retry behavior**: If the external deletion outcome is unknown (provider did not confirm success/failure), the system must preserve the unresolved state and not blindly retry or assume deletion. The orphan reconciliation runbook (Step Z of Prompt 28) applies.

### Active Reference Protection — Complete

## Shared-File Deletion Protection

### Shared-File Deletion Protection Details

Where a file is shared across multiple resources, removing one attachment must not delete content required by another attachment.

1. **assignment_attachments**: `UNIQUE(assignment_id, position)` — each position is independent. Deleting one attachment (position) does not affect other positions. The storage object may be shared; deletion of one position's metadata does not delete the underlying storage object unless no other references exist.

   **Mechanism**: The storage object at `object_key`/`file_key` is identified by the metadata row. If one position's metadata row is deleted, the `object_key`/`file_key` may still be referenced by other positions' metadata rows. The storage object persists until all referencing metadata rows are deleted AND the external storage cleanup is explicitly performed.

2. **content_attachments**: `UNIQUE(institution_id, content_item_id)` — one content item has exactly one attachment. Deleting the attachment record removes the link between the content item and the storage object. The storage object may persist as an orphan unless explicitly cleaned up.

   **Mechanism**: The content_item row no longer has an attachment link after the attachment row is deleted. The storage object persists unless the orphan reconciliation runbook (Step Z of Prompt 28) explicitly cleans it up. The application must understand that content_attachments is 1:1 with content_items; deleting the attachment does not delete the content_item.

3. **support_case_attachments**: `UNIQUE(institution_id, object_key)` — same object_key within same institution is prevented; multiple attachments per message have different object_keys. Deleting one attachment does not affect others since each has a unique key.

   **Mechanism**: Each attachment has a unique `object_key` within the institution; deleting one removes only that metadata row. The storage object may persist if other metadata rows reference the same `object_key` — but the UNIQUE constraint prevents that within the same institution, so each attachment's storage object is unique to that attachment.

4. **General principle**: Before deleting any attachment, verify that no other active references exist that would be erased. Use the FK RESTRICT behavior as the primary guard; application-level checks supplement but do not replace the database enforcement.

### Historical File Deletion Protection — Complete

## Orphaned File Detection

### Classification Criteria

Distinguish between the following categories through read-only diagnostics:

1. **Database orphan**: A metadata record references a required storage object that is missing (the provider reports the object does not exist at the `object_key`/`file_key`).

   - **Diagnostics**: Query the metadata row; attempt storage object verification via provider SDK; if the object is not found, classify as database orphan.
   - **Action**: Do not automatically delete. Classify for review per the runbook. May be a failed upload that was partially recorded, or an object that was deleted externally.

2. **Storage orphan candidate**: A storage object exists without a currently matching authoritative file record or upload session.

   - **Diagnostics**: 
     - List bucket objects (via provider SDK) and compare against metadata rows' `object_key`/`file_key` values
     - Identify rows in metadata tables where no matching object exists
     - Identify objects in the bucket with no matching metadata row
   - **Action**: Do not automatically classify as safe to delete. Establish exact storage identity, authoritative metadata, upload session status, current references, historical dependencies, active worker operations, unknown external outcome state, and required lifecycle policy. Default to read-only diagnostics.

3. **Temporary upload**: An object is legitimately awaiting completion or attachment.

   - **Diagnostics**: Check metadata row's `storage_state` = 'pending_upload' and `upload_expires_at` (content_attachments) — if expiration has not passed, it's a temporary upload, not an orphan.
   - **Action**: Not an orphan; wait for completion or expiration.

4. **Pending cleanup**: An object is associated with an authorized durable deletion operation.

   - **Diagnostics**: Check metadata row's `storage_state` = 'cleanup_pending' (or equivalent approved state). Verify the deletion is in progress per the durable job (Prompt 27) or authorized workflow.
   - **Action**: Not an orphan; pending cleanup — do not perturb.

5. **Historical object**: An object must remain preserved even if it is no longer used by current application state.

   - **Diagnostics**: Check for references from historical academic records, grade entries, audit logs, and historical parent resource records. The ON DELETE RESTRICT constraints protect these; if references exist, the attachment is a historical object.
   - **Action**: Must be preserved; do not delete.

### Safe Recovery Decision

Based on the diagnostics, make one of the following decisions:

- **Read-only diagnostics only**: If ownership or deletion eligibility is uncertain, perform read-only diagnostics only. Do not mutate records or storage objects.
- **Temporary upload classification**: If the metadata row has `storage_state` = 'pending_upload' and the upload has not expired, classify as a temporary upload — not an orphan, not eligible for deletion.
- **Orphan marked for cleanup**: If the metadata row has `storage_state` = 'cleanup_pending' and the authorized deletion is in progress, classify as pending cleanup — not eligible for orphan purge.
- **Historical object classification**: If the attachment is referenced by historical academic records, classify as a historical object — must be preserved; do not delete.
- **Orphan purged per Stage 08 retention**: If all above classifications are negative and the Stage 08 retention policy explicitly authorizes deletion, schedule the deletion per that policy. (Stage 08 is outside Prompt 28 scope.)

### Orphan Detection — Complete

## Database-to-Storage Consistency Contract — Already Documented Above

(This section overlaps with the earlier database-to-storage-consistency-contract.md — content preserved there; this section summarizes the consistency model for the deletion safety contract.)

## File Deletion Safety Contract — Complete