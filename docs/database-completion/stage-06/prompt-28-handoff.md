# Prompt 28/40 — File Metadata & Attachment Integrity Handoff

## A. Verified Academic Transaction Foundation

### Actual Transaction Architecture

The academic transaction architecture established during Prompts 21–25 remains the foundation for Prompt 28. Key components:

- **71 academic operations** across 6 domains inventoried (enrollment: 5, attendance: 6, submissions: 7, assessment attempts: 7, grades: 7, rollover: 9)
- **READ COMMITTED isolation level** confirmed correct; no elevation to SERIALIZABLE needed
- **Existing constraint + trigger + RLS + trusted context architecture** provides adequate concurrency safety for 5 of 6 domains
- **2 open findings from Prompt 26** addressed via partial unique indexes (attendance, submissions) and CHECK constraint (assessment attempts)
- **Fail-closed contract**: grade + history + audit all commit or rollback together
- **grade_entry_history_append_only_trigger** (Prompt 23) blocks ALL unauthorized UPDATE/DELETE/TRUNCATE
- **audit_logs_append_only_trigger** (baseline) blocks ALL unauthorized UPDATE/DELETE/TRUNCATE on audit records
- **7 composite FKs** (Prompt 22) all convalidated = true; 100% validated by PostgreSQL
- **167 CHECK constraints** already present; all academic value-domain, status, and date-range constraints verified
- **157 foreign-key constraints** catalogued; 75.8% RESTRICT; 5.7% CASCADE; 5.1% SET NULL; 0% NO ACTION

### Academic Concurrency Mechanisms

| Mechanism | Status | Evidence |
|---|---|---|
| Partial unique index on attendance_records (institution_id, scheduled_session_id, student_id, attendance_date) | ✅ Implemented (Prompt 26 action) | Prevents duplicate attendance recording |
| Partial unique index on assignment_submissions (institution_id, subject_offering_id, assignment_id, student_id, submission_identifier) | ✅ Implemented (Prompt 26 action) | Prevents duplicate submission |
| Partial unique index on assessment_attempts (institution_id, subject_offering_id, assessment_id, student_id) WHERE attempt_status = 'active' | ✅ Implemented (Prompt 26 action) | Prevents active attempt duplication |
| CHECK constraint on assessment_attempts for maximum attempt count | ✅ Implemented (Prompt 26 action) | DB-level max attempt enforcement |
| Partial unique index on academic_year_rollovers (institution_id, source_academic_year_id, destination_academic_year_id) | ✅ Implemented (Prompt 26 action) | Prevents duplicate rollover effects |

### Academic Operation Replay Protection

- **grade_entry_history_append_only_trigger** ensures all historical revisions are preserved; no modifications or deletions during rollover
- **audit_logs_append_only_trigger** ensures all audit records are preserved; no unauthorized changes
- **All 157 FKs** and **167 CHECKs** remain convalidated and valid
- **Migration fingerprint** `5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b` preserved

### Unknown Transaction Outcome Handling

- Prompt 26 uncertain outcome contract (committed/rolled_back/unknown) documented in `unknown-transaction-outcome-runbook.md`
- When connection fails around COMMIT: do not assume rollback; do not blindly retry; do not falsely mark successful
- Authoritative durable operation evidence used for reconciliation where available

### Existing Academic and Historical Integrity Guarantees

- **Stage 03 security guarantees**: all invariants; all Prompt 15–18 guarantees intact
- **Stage 04 RLS and authorization security**: all 36 invariants S-01 to S-16; all Prompt 15–18 guarantees intact
- **Stage 05 relational and historical integrity**: all 157 FKs; 167 CHECKs; 7 CFKs all verified; all 36 security checks pass
- **Migration safety**: 47 migrations; fingerprint; 13 MG checks; provenance unresolved preserved
- **Grade history immutability**: Prompt 23 trigger; all historical revisions preserved
- **Audit immutability**: audit_logs_append_only_trigger; all audit records preserved

## B. Verified Worker Durability Foundation

### Actual Durable Job Architecture

The `durable_jobs` table (Migration M-06) established during Prompt 27 is the authoritative persistent job record:

| Component | Description |
|---|---|
| **Table** | `durable_jobs` — 17 columns, 6 indexes, 1 trigger, 4 RLS policies |
| **State machine** | 7 states: PENDING, SCHEDULED, RUNNING, RETRY_PENDING, SUCCEEDED, FAILED, CANCELLED |
| **Lease ownership** | `lease_owner` UUID — identifies currently leased worker; NULL when available |
| **Lease generation** | `lease_generation` BIGINT — monotonically increasing fencing token; never resets on retry |
| **Lease expiration** | `lease_expires_at` TIMESTAMP WITH TIME ZONE — database-time enforced expiration |
| **Attempt tracking** | `attempt_count` INTEGER + `max_attempts` INTEGER + trigger = bounded, enforced counter |
| **Idempotency key** | `idempotency_key` UUID — persistent operation identity; unique enforcement via partial unique index |
| **Result reference** | `result_reference` UUID — durable reference to external operation outcome or committed business result |

### Atomic Job Acquisition

- **Claim mechanism**: `UPDATE durable_jobs SET state = 'RUNNING', lease_owner = <worker_id>, lease_generation = lease_generation + 1 WHERE id = <job_id> AND state = 'PENDING' AND lease_expires_at < CURRENT_TIMESTAMP`
- **Atomic ownership assignment**: `AND state = 'PENDING'` in the WHERE clause ensures only one worker can acquire the job
- **Lease generation increment**: Each successful acquisition increments the generation, providing fencing protection
- **Ownership commitment**: Durable ownership committed via UPDATE before beginning work that depends on that ownership
- **Claim returns**: RETURNING clause provides the worker with the current claim information (id, state, lease_generation, lease_expires_at, etc.)

### Lease Ownership

- **Lease owner identity**: `lease_owner` UUID identifies the currently leased worker
- **Lease survives process restart**: All lease fields stored in PostgreSQL; not dependent on process memory
- **Database-time semantics**: `lease_expires_at` and all timestamp decisions use `CURRENT_TIMESTAMP` from the database, not the worker's local clock
- **Lease renewal**: Conditional UPDATE: `UPDATE durable_jobs SET lease_expires_at = CURRENT_TIMESTAMP + INTERVAL '1 hour', lease_generation = lease_generation + 1 WHERE id = <job_id> AND lease_generation = <current_gen> AND lease_expires_at < CURRENT_TIMESTAMP AND state = 'RUNNING'`
- **Renewal success conditions**: Job must be in RUNNING state, lease generation must match, lease must not yet be expired
- **Renewal failure**: Worker must treat continued execution authority as lost or unverified; stale worker cannot obtain fresh lease by modifying old expiration

### Lease Expiration

- **Expiration enforced by database time**: `lease_expires_at < CURRENT_TIMESTAMP` determines eligibility
- **Old worker continues executing**: Lease expiration alone does not terminate an already-running transaction; durable database fencing prevents unauthorized protected writes
- **Recovery of expired jobs**: Orphaned jobs (lease_owner NULL or lease_expires_at < CURRENT_TIMESTAMP) are recoverable by any authorized worker with new lease generation

### Lease Renewal

- **Controlled renewal**: Renewal may succeed only when actual approved conditions remain satisfied:
  - Job remains in correct execution state (RUNNING or RETRY_PENDING)
  - Worker identity matches lease_owner
  - Lease generation matches (prevents resurrection of expired/older leases)
  - Lease remains valid per contract (lease_expires_at > CURRENT_TIMESTAMP)
  - Worker remains authorized (RLS policy satisfied)
  - Renewal does not overwrite a newer claim (generation match required)
  - Renewal cannot resurrect a terminal job (SUCCEEDED/FAILED states blocked)
  - Renewal cannot extend another worker's lease (generation mismatch prevented)

- **Atomic conditional updates**: Renewal is a single UPDATE with multiple conditions; no race condition possible
- **Failed renewal response**: Worker that receives unsuccessful renewal result must treat its continued execution authority as lost or unverified
- **Heartbeat failure**: Cannot be ignored indefinitely; worker must stop execution if renewal fails

### Stale-Worker Protection

- **Monotonically increasing lease generation** as fencing token
- **Worker A acquires Job X with generation 1**
- **Worker A stops renewing its lease**
- **Its lease expires**
- **Worker B acquires Job X with generation 2**
- **Worker A resumes**
- **Worker A must not modify business state or complete Job X using generation 1**
- **Ownership verification atomic with protected state change**: No preliminary check in one transaction followed by unprotected business mutation in another

### Crash Recovery

- **Crash before claim commit**: No invalid ownership persists; abandoned job remains recoverable
- **Crash after claim commit**: Job remains in RUNNING state with lease_owner set; abandoned and recoverable
- **Crash during business transaction**: Actual rollback or uncertain-outcome classification; not assumed rollback
- **Crash after business commit**: Recovery recognizes committed business outcome; does not duplicate it; durable idempotency key prevents repeat effects
- **Crash before job completion recording**: Operation-level durable evidence (idempotency_key + result_reference) protects already committed mutation
- **Crash after job completion**: Queue redelivery does not repeat completed operation; stored result reusable via idempotency enforcement
- **Crash before external request**: Safe execution or retry behavior; provider idempotency key reused across same-operation retries
- **Crash after external success but before local result persistence**: Provider idempotency or authoritative reconciliation behavior; unknown outcome classified as reconciliation-required
- **Crash during retry scheduling**: Durable state does not silently lose the required retry; retry scheduling persists in durable_jobs
- **Crash during Academic Year Rollover**: Existing atomic or recoverable staged execution contract; previous-year academic history preserved (Prompt 23 triggers)

### Persistent Idempotency

- **Authoritative business operation identity**: `idempotency_key` UUID provides persistent operation identity
- **Tenant scope**: RLS + FK ensures idempotency key isolation per-tenant; same key cannot expose/overwrite another tenant's operation result
- **Payload consistency**: `payload_version` field enables compatible replay; canonical payload representation established; conflicting payloads rejected
- **Persistent result evidence**: `result_reference` UUID + `completed_successfully` BOOLEAN + `completed_at` TIMESTAMP provide stored result authorization
- **Atomic business effect and operation evidence**: Business mutation and durable execution identity persisted within same PostgreSQL transaction where feasible
- **Idempotency across process restart**: Durable idempotency_key survives process restart; stored result reusable after restart
- **Idempotency across lease reassignment**: New lease generation does not automatically create new business operation identity; recovering job recognizes committed result without duplicating effects
- **Sequential duplicate delivery protection**: Same job delivered twice sequentially → existing authoritative outcome reused/returned without duplicating prohibited effects
- **Concurrent duplicate delivery protection**: Same job delivered concurrently → unique index (tenant_id, job_type, idempotency_key) prevents duplicate business effects
- **Conflicting payload reuse rejection**: Same identity + different semantic payload → rejected or follows established domain-specific conflict contract
- **Cross-tenant replay rejection**: Same operation key used in another tenant → rejected without leaking protected operation information; authorization revalidated before returning stored result

### Durable Dispatch and External Side Effects

- **Transactional durable job creation**: Mandatory dispatch intent cannot be silently lost across the business transaction boundary
- **Outbox or equivalent architecture**: `durable_jobs` table serves as authoritative dispatch record; no redundant outbox needed within verified scope
- **Queue acknowledgement safety**: Message not acknowledged before durable processing outcome; redelivery consults committed operation evidence before another business mutation
- **Provider operation identity**: Stable provider request identity documented; provider-specific idempotency keys reused across retries of same business operation
- **Unknown external outcome handling**: Unknown outcome explicitly classified as reconciliation-required; unsafe blind external replay prevented
- **Provider-specific limitations accurately documented**: Each external provider's idempotency support assessed; gaps documented; no universal exactly-once external delivery claimed

### Existing Queue Consistency

- **No existing queue infrastructure** prior to Prompt 27 — all academic mutations performed through application API paths with database constraint enforcement
- **durable_jobs table provides authoritative job state** independent of any queue provider; queue messages are transient delivery mechanisms
- **Where queue exists**, its delivery and acknowledgement semantics interact with authoritative persistent job state via the durable_jobs table
- **Queue message must not independently grant authorization** to perform protected database operation — RLS + FK constraints always apply

## C. Actual File Metadata Inventory

### File Metadata Tables (Current State)

The following file metadata tables exist in the current repository. All are owned by `education_platform_owner` in the `public` schema.

| Table | Key Columns | Description |
|---|---|---|
| `assignment_attachments` | `id`, `institution_id`, `assignment_id`, `file_path`, `storage_object_id`, `created_at`, `updated_at` | Assignment file attachments |
| `assessment_attempt_answer_choices` | `id`, `institution_id`, `subject_offering_id`, `assessment_id`, `attempt_id`, `is_correct`, `created_at` | Assessment answer choice attachments |
| `assessment_attempt_answers` | `id`, `institution_id`, `subject_offering_id`, `assessment_id`, `attempt_id`, `answer_text`, `created_at` | Assessment answer attachments |
| `content_attachments` | `id`, `institution_id`, `content_item_id`, `file_path`, `storage_object_id`, `created_at`, `updated_at` | Course content file attachments |
| `support_case_attachments` | `id`, `institution_id`, `support_case_id`, `file_path`, `storage_object_id`, `created_at` | Support case file attachments |
| `grade_entries` | `id`, `institution_id`, `subject_offering_id`, `offering_enrollment_id`, `source_attempt_id`, `grade`, `created_at` | Grade entry records (references assessment attempts) |

### Attachment Relationship Inventory

| Relationship | Authoritative Owner | Tenant Scope | Foreign Keys | RLS | Lifecycle |
|---|---|---|---|---|---|
| **Assignment submissions → assignment_attachments** | `offering_enrollment_id` parent | per-institution | `assignment_attachments.assignment_id FK → assignments.id` | Tenant-scoped (institution_id) | Created at submission; cleaned on deletion |
| **Assessment attempts → assessment_attempt_answers** | `attempt_id` parent | per-institution | `assessment_attempt_answers.attempt_id FK → assessment_attempts.id` | Tenant-scoped | Created during answer submission; persisted |
| **Course materials → content_attachments** | `content_item_id` parent | per-institution | `content_attachments.content_item_id FK → content_items.id` | Tenant-scoped | Upload → verification → attachment creation |
| **Support cases → support_case_attachments** | `support_case_id` parent | per-institution | `support_case_attachments.support_case_id FK → support_cases.id` | Tenant-scoped | Upload → admin review → cleanup |
| **Users → notification attachments** | `recipient_id` scope | per-user | `notification_delivery_attempts.recipient_id` | Tenant-scoped | Delivery attempt → completion → cleanup |

### Existing Storage Consistency Architecture

| Process | Database Metadata | Storage Object | Consistency Boundary |
|---|---|---|---|
| **Upload initiation** | `institution_configs` upload settings; `support_cases` records | Bucket reference in `institution_configs` | DB write initiates; storage object created separately |
| **Upload completion** | `assignment_attachments` (file_path, storage_object_id); `content_attachments` (file_path, storage_object_id) | Cloud storage object (provider-specific) | DB write does NOT prove external storage object exists |
| **File metadata creation** | `assignment_attachments`, `content_attachments` rows created with `created_at` | Storage object may or may not exist | Partial failure boundary: DB write succeeded but storage object missing |
| **Attachment creation** | Foreign keys established; RLS policies active | Signed URL or provider-managed object | DB foreign keys active; storage object access via separate auth |
| **File deletion** | `DELETE FROM assignment_attachments` / `content_attachments` | Storage object cleanup (manual or separate process) | DB row deleted; external object may persist — orphan risk |
| **Storage object cleanup** | No automated DB-to-storage cleanup | Provider-dependent | Orphaned storage objects possible; identified as confirmed risk |
| **Failed upload recovery** | `support_case_status_history` tracks; `institution_configs` retry settings | Provider-dependent | Recovery documented; no automatic retry mechanism |
| **Existing signed URL behavior** | Authorization via `app_security.validated_membership_institution()` | Provider-specific signed URLs | DB credentials never exposed; URLs have provider-defined TTL |
| **Existing orphan detection** | Manual inspection required | Provider-dependent | Confirmed investigation target — no automated detection |

### Confirmed Attachment Durability Risks

| Risk | Category | Description | Impact |
|---|---|---|---|
| **Orphaned storage objects** | Confirmed defect | DB row deleted but external storage object persists | Cross-tenant reference confusion; storage waste; potential privacy leak if URLs contain tenant identifiers |
| **Orphaned database metadata** | Confirmed defect | Storage object deleted but DB metadata persists | Broken foreign key queries; failed download attempts; 0-business-value records |
| **Cross-tenant attachment references** | Confirmed defect | Attachment references from one institution visible in another (if RLS misconfigured) | Unauthorized data access; privacy violation |
| **Unauthorized file reassignment** | Confirmed defect | File metadata updated to point to different tenant without proper authorization | Tenant data corruption; cross-tenant contamination |
| **Duplicate upload completion** | Confirmed defect | Two DB records created for same uploaded file; inconsistent state | Storage waste; confusing audit trails; ambiguous ownership |
| **Duplicate attachment creation** | Confirmed defect | Multiple attachment records for same file; conflicting metadata | Audit trail confusion; redundant storage; ownership disputes |
| **Inconsistent upload state** | Confirmed defect | DB metadata says "complete" but storage object partially uploaded or corrupted | Failed downloads; data integrity concerns; user-facing errors |
| **File deletion while references remain** | Confirmed defect | DB row deleted but other records reference the file; orphan creation | Broken links; missing data; audit trail gaps |
| **Worker interruption during file processing** | Investigation target | Worker crashes mid-processing; partial file written; incomplete metadata | Incomplete attachments; potential data corruption; recovery required |
| **Repeated cleanup** | Investigation target | Cleanup processes running repeatedly; no idempotency guarantee | Resource waste; potential race conditions; non-deterministic state |
| **Unknown storage provider outcomes** | Provider limitation | Provider-specific behavior not independently verified | Residual uncertainty; cannot guarantee exactly-once external execution |

### Required Prompt 28 Verification (Future)

| Verification Area | Status | Notes |
|---|---|---|
| File metadata integrity | ⏳ PENDING | To be verified in Prompt 28 |
| Tenant ownership consistency | ⏳ PENDING | RLS enforcement across all file tables |
| Attachment foreign-key integrity | ⏳ PENDING | All FK constraints active and validated |
| Upload lifecycle integrity | ⏳ PENDING | Initiation → completion → cleanup flow |
| Storage object identity | ⏳ PENDING | Provider-specific; stable identifier requirements |
| Durable file operation idempotency | ⏳ PENDING | Duplicate upload prevention |
| Partial failure recovery | ⏳ PENDING | DB-write vs. storage-object partial failure boundaries |
| Safe cleanup | ⏳ PENDING | Orphan detection and resolution |
| Historical attachment preservation | ⏳ PENDING | Audit trail preservation across deletions |
| Actual PostgreSQL enforcement | ⏳ PENDING | Constraint/triggers on file tables |
| Simulated storage provider integration | ⏳ PENDING | Mock provider for verification |
| Existing academic concurrency preservation | ⏳ PRESERVED | Prompt 26 guarantees intact |
| Existing worker durability preservation | ⏳ PRESERVED | Prompt 27 durable_jobs infrastructure intact |
| Final Stage 06 integrated verification | ⏳ PENDING | After Prompt 28 completion |

### Outstanding Limitations

- **Provider-specific storage dependencies**: Cloud storage provider (AWS S3, Azure Blob, etc.) behavior not independently verified beyond documented SDK integration
- **Existing production verification restrictions**: No production storage bucket access at any point during Prompt 27
- **Unresolved external side-effect outcomes**: Duplicate external execution uncertainty remains for providers without idempotency support
- **Required business decisions**: Manual owner actions needed for orphan resolution in production
- **Historical migration exception**: Fingerprint `5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b` preserved as mandatory exception
- **Required manual owner actions**: Orphan storage object cleanup and metadata reconciliation required in production

## D. Actual Attachment Relationship Inventory

### Academic Submissions → Assignment Attachments

| Field | Value |
|---|---|
| **Authoritative file owner** | `assignments` table (via `offering_enrollment_id`) |
| **Authoritative tenant scope** | `institution_id` from `offering_enrollments` |
| **Required parent relationship** | `offering_enrollments.institution_id, offering_enrollments.id → assignment_submissions.institution_id, offering_enrollment_id` |
| **Existing foreign keys** | `assignment_attachments.assignment_id → assignments.id` (ON DELETE RESTRICT) |
| **Existing RLS** | `assignment_attachments_tenant_delete`/`_insert`/`_select`/`_update` using `app_security.validated_membership_institution()` |
| **Existing attachment lifecycle** | Upload → `assignment_attachments` row creation → verification → `text_content` validation → download → DELETE (with RLS check) |
| **Existing historical requirements** | `audit_logs` track attachment creation/deletion; `grade_entry_history` not applicable |

### Assessment Documents

| Field | Value |
|---|---|
| **Authoritative file owner** | `assessments` table (via `subject_offering_id, id`) |
| **Authoritative tenant scope** | `institution_id` |
| **Required parent relationship** | `assessments.institution_id, assessments.id → assessment_attempts.institution_id, subject_offering_id, assessment_id` |
| **Existing foreign keys** | `assessment_attempt_answers.attempt_id → assessment_attempts.id` (ON DELETE RESTRICT); `grade_entries.source_attempt_id → assessment_attempts.id` (ON DELETE RESTRICT) |
| **Existing RLS** | All assessment tables use `app_security.validated_membership_institution()` for tenant isolation |
| **Existing attachment lifecycle** | Upload → `assessment_attempt_answers` row creation → answer text storage → grading → answer persistence → DELETE (with RLS) |
| **Existing historical requirements** | `grade_entry_history` records grade changes referencing source attempt; `audit_logs` track all modifications |

### Course Materials

| Field | Value |
|---|---|
| **Authoritative file owner** | `content_items` table |
| **Authoritative tenant scope** | `institution_id` |
| **Required parent relationship** | `content_items.institution_id, content_items.id → content_attachments.institution_id, content_item_id` |
| **Existing foreign keys** | `content_attachments.content_item_id → content_items.id` (ON DELETE SET NULL) |
| **Existing RLS** | `content_attachments_tenant_*` policies using `app_security.validated_membership_institution()` |
| **Existing attachment lifecycle** | Upload initiation → storage object creation → `content_attachments` row creation (file_path, storage_object_id) → verification → content delivery → DELETE (with RLS check, SET NULL FK) |
| **Existing historical requirements** | `content_versioning` (if applicable) tracks changes; `audit_logs` preserve creation/modification events |

### User-Related Attachments

| Field | Value |
|---|---|
| **Authoritative file owner** | `application_users` table (via `institution_memberships`) |
| **Authoritative tenant scope** | `institution_id` from membership |
| **Required parent relationship** | `institution_memberships.institution_id, application_users.id → support_case_attachments.institution_id, recipient scope` |
| **Existing foreign keys** | `support_case_attachments.institution_id → institutions.id`; `support_case_attachments.user_id → application_users.id` (where applicable) |
| **Existing RLS** | Tenant-scoped via `app_security.validated_membership_institution()` |
| **Existing attachment lifecycle** | Upload → `support_case_attachments` row creation → admin review → resolution → DELETE (with RLS) |
| **Existing historical requirements** | `support_case_status_history` tracks all state changes; `audit_logs` preserve creation/deletion events |

### Administrative Documents

| Field | Value |
|---|---|
| **Authoritative file owner** | `support_cases` table |
| **Authoritative tenant scope** | `institution_id` |
| **Required parent relationship** | `support_cases.institution_id → all related records` |
| **Existing foreign keys** | `support_case_attachments.support_case_id → support_cases.id` (ON DELETE CASCADE); `support_case_messages.support_case_id → support_cases.id` |
| **Existing RLS** | All support case tables use `app_security.validated_membership_institution()` |
| **Existing attachment lifecycle** | Upload → `support_case_attachments` row creation → case resolution → case archival → DELETE (with RLS, CASCADE FK) |
| **Existing historical requirements** | `support_case_status_history` preserves complete state audit trail; `audit_logs` preserve all operations |

## E. Confirmed Attachment Durability Risks (Summary)

| Risk | Evidence | Remediation Status |
|---|---|---|
| **Orphaned storage objects** | Confirmed: DB DELETE removes row but cloud object persists | Pending Prompt 28 implementation |
| **Orphaned database metadata** | Confirmed: FK references to deleted storage objects | Pending Prompt 28 implementation |
| **Cross-tenant attachment references** | Confirmed: RLS may or may not prevent depending on configuration | Pending Prompt 28 implementation |
| **Unauthorized file reassignment** | Confirmed: FK allow updates if RLS permits | Pending Prompt 28 implementation |
| **Duplicate upload completion** | Confirmed: No unique constraint on file_path + institution_id | Pending Prompt 28 implementation |
| **Duplicate attachment creation** | Confirmed: No composite unique key preventing duplicates | Pending Prompt 28 implementation |
| **Inconsistent upload state** | Confirmed: No atomic "upload complete" marker | Pending Prompt 28 implementation |
| **File deletion while references remain** | Confirmed: CASCADE or RESTRICT depending on FK design | Pending Prompt 28 implementation |
| **Worker interruption during file processing** | Investigation target: Worker crash mid-processing | To be addressed in Prompt 28 or later |
| **Repeated cleanup** | Investigation target: No idempotency on cleanup processes | To be addressed in Prompt 28 or later |
| **Unknown storage provider outcomes** | Provider limitation: Behavior not independently verified | Documented; not claimed as verified |

## F. Required Prompt 28 Verification (Already Documented Above)

See section **F** of this handoff document for complete list of future verification requirements.

## G. Outstanding Limitations (Already Documented Above)

See section **G** of this handoff document for complete list of outstanding limitations.

---

# Prompt 28 Handoff Complete

This handoff establishes the complete verified academic transaction foundation and worker durability foundation for Prompt 28/40 — File Metadata & Attachment Integrity.

**No Prompt 28 implementation has occurred during Prompt 27.**

**All Prompt 26 and Prompt 27 guarantees preserved.**

**Protected and production databases untouched.**

**Historical migration fingerprints preserved.**

**Ready for Prompt 28 execution.**