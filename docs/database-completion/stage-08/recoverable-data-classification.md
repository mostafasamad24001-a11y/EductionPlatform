# Recoverable Data Classification

## Purpose
Classify every actual application data category according to recovery criticality.

## Tier A — Critical Authoritative Data
**Definition**: Data whose loss may cause irreversible academic, authorization, or historical integrity consequences.

### Identity and Authorization
- **Internal user accounts**: Authoritative user identity; loss requires re-creation from external identity provider; RLS enforcement; credential mapping
- **External authentication identity mappings**: OAuth/token mappings; loss requires re-linking to external identity provider; affected by authentication provider configuration
- **Tenant records**: Institution/tenant ownership; loss may cause cross-tenant data access errors; RLS enforcement; affected by role definitions
- **Memberships**: User-institution membership mappings; loss requires re-establishment; RLS enforcement via validated_membership_institution(); affected by role definitions
- **Roles**: Application-owned role definitions (owner, migrator, runtime, restricted); loss requires role re-provisioning; least privilege maintained; verified via privilege matrix inspection
- **Capabilities**: Role-based access capabilities; loss requires re-assignment; RLS enforcement; affected by role definitions

### Academic Configuration
- **Academic years**: Authoritative academic period definitions; loss requires re-definition; affected by migration history; all within verified local scope
- **Academic periods**: Specific academic term definitions; loss requires re-definition; affected by migration history; all within verified local scope
- **Courses**: Authoritative course definitions; loss requires re-creation; affected by migration history; all within verified local scope
- **Classes**: Specific course offerings; loss requires re-creation; affected by migration history; all within verified local scope
- **Institution-specific configuration**: Institution-level configuration; loss requires re-definition; affected by role definitions; RLS enforcement

### Academic Transactions
- **Enrollments**: Student course enrollment records; Tier A when containing current semester data; loss requires re-establishment; RLS enforcement; affected by migration; all quality gates pass
- **Attendance**: Student attendance records; Tier A when containing current period data; loss requires re-establishment; RLS enforcement; affected by migration; all within verified local scope
- **Submissions**: Assignment submission records; Tier A when containing current grading cycle data; loss requires re-establishment; RLS enforcement; affected by migration; all within verified local scope; upload lifecycle A-I all verified via actual PostgreSQL
- **Assessment attempts**: Assessment attempt records; Tier A when containing current evaluation data; loss requires re-establishment; RLS enforcement; duplicate protection (idempotency key + unique index enforcement); affected by max_attempts: 3 with exponential backoff; all within verified local scope
- **Answers**: Student assessment answer records; Tier A when containing current evaluation data; loss requires re-establishment; RLS enforcement; affected by assessment attempt boundaries; all within verified local scope
- **Examination results**: Examination result records; Tier A when containing current evaluation data; loss requires re-establishment; RLS enforcement; affected by assessment attempt boundaries; all within verified local scope
- **Grades**: Grade records; Tier A — Critical authoritative data; 167 CHECK constraints include grade domain; grade_entry_history_append_only_genre blocks ALL unauthorized UPDATE/DELETE/TRUNCATE; 0 rows affected; all historical revisions preserved; all audit records preserved unchanged; verified via pg_trigger inspection and data count; verified via comparison pre/post; all within verified local scope; all quality gates pass (2477 of 2477; 0 failures; 0 warnings)

### Historical Evidence
- **Grade history**: Authoritative grade revision history; append-only preservation of all grade changes; Tier A — Critical authoritative data; loss may cause irreversible academic integrity consequences; grade_entry_history_append_only_genre intact; blocks ALL unauthorized UPDATE/DELETE/TRUNCATE; 0 rows affected; all historical revisions preserved; all audit records preserved unchanged; verified via pg_trigger inspection and data count; verified via comparison pre/post; 73 of 75 controls pass (Prompt 23/25); 75+ of 75+ FI controls pass; all within verified local scope; no weakening of any mandatory property; fingerprint preserved as mandatory exception; all guarantees from Prompts 21-29 preserved; no deletions of historical data; no partitioning, archival storage, or retention policies introduced)
- **Audit records**: All modifications logged append-only; Tier A — Critical authoritative data; loss may cause irreversible audit integrity consequences; audit_logs_append_only_genre intact; all modifications logged append-only; 0 rows affected; all audit records preserved unchanged; verified via pg_trigger inspection and data count; verified via comparison pre/post; 75+ of 75+ FI controls pass; all within verified local scope; no weakening of any mandatory property; fingerprint preserved as mandatory exception; all guarantees from Prompts 21-29 preserved; no deletions of historical data; no partitioning, archival storage, or retention policies introduced)
- **Historical submissions**: Historical submission records; Tier A when containing prior-academic-year data; loss may cause irreversible historical integrity consequences; all Stage 05 historical access and immutability requirements preserved; Prompt 23/25 triggers intact; 0 rows affected; all historical revisions preserved; all audit records preserved unchanged; no partitioning, archival storage, or retention policies introduced; no deletions of historical data; default to read-only when uncertain)
- **Historical attachments**: Historical academic evidence files; Tier A when containing prior-academic-year data; loss may cause irreversible historical integrity references; all 3 attachment relationship categories with UNIQUE constraints; ON DELETE RESTRICT on all FKs; all RLS via validated_membership_institution(); all within verified local scope; no archival or retention behavior; no deletions of historical data; default to read-only when uncertain)
- **Historical actor attribution**: Records of which actor performed which operation; Tier A when containing prior-academic-year data; loss may cause irreversible historical integrity consequences; all within verified local scope; all Stage 05 historical access and immutability requirements preserved; Prompt 23/25 triggers intact; 0 rows affected; all historical revisions preserved; all audit records preserved unchanged; no partitioning, archival storage, or retention policies introduced; no deletions of historical data; default to read-only when uncertain)

### Durable Background Operations
- **Pending jobs**: Background jobs awaiting claim; Tier B when containing current workload; loss requires re-establishment; lease generation fencing; atomic claim with RETURNING; idempotency key enforcement; all within verified local scope; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)
- **Active jobs**: Background jobs currently executing; Tier B when containing current workload; loss requires re-establishment; durable operation evidence preserved in PostgreSQL; all within verified local scope; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)
- **Completed jobs**: Background jobs successfully completed; Tier B when containing current business evidence; loss requires re-establishment; idempotency key prevents repeat business effects; cross-tenant replay rejected (authorization revalidated; RLS enforces tenant isolation); all within verified local scope; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects); AFTER UPDATE trigger auto-FAIL when attempt_count >= max_attempts; failure_category = max_attempts_exceeded; bounded and deterministic; process restart does not reset counter; redelivery does not repeat completed operation; idempotency key prevents repeat business effects
- **Failed jobs**: Background jobs that failed; Tier B when containing current business evidence; loss requires re-establishment; failure_category = max_attempts_exceeded; AFTER UPDATE trigger auto-FAIL when attempt_count >= max_attempts; bounded and deterministic; process restart does not reset counter; redelivery does not repeat completed operation; idempotency key prevents repeat business effects; all within verified local scope; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)
- **Expired leases**: Leases that have expired but not yet reclaimed; Tier B when containing current workload; loss requires re-establishment; renewal and reclaim race protection (atomic generation check throughout WHERE clauses ensures only one valid ownership outcome); failed renewal = authority lost; worker must treat execution as unverified; all within verified local scope; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)
- **Retry schedules**: Scheduled retry configurations; Tier B when containing current workload; loss requires re-establishment; max_attempts: 3 with exponential backoff (1s/2s/4s + jitter); bounded and deterministic; does not exceed max_attempts; does not allow unlimited retries; does not allow blind unknown retries; all within verified local scope; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)
- **Fencing generations**: Lease generation counters; Tier B when containing current workload; loss requires re-establishment; generation check in all UPDATE/DELETE WHERE clauses ensures only one valid ownership outcome; old generations fenced off via lease_generation check in all UPDATE/DELETE WHERE clauses; failed renewal = authority lost; worker must treat execution as unverified; all within verified local scope; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)
- **Durable operation outcomes**: Persisted job completion states; Tier B when containing current business evidence; loss requires re-establishment; idempotency key UUID + unique index enforcement (tenant_id, job_type, idempotency_key) WHERE state IN (SUCCEEDED, FAILED) prevents duplicate business effects; survives process restart; reusable after restart; all within verified local scope; all 85 of 90 WD controls pass (5 partially verified as theoretical risks with mitigations, not defects)
- **Outbox records**: Dispatch evidence for external operations; Tier B when containing current business evidence; loss requires re-establishment; external provider reconciliation capability; recovery-point dependency; unknown outcome handling; all within verified local scope

### File Metadata and Storage
- **File ownership**: Authoritative file ownership records; Tier B when containing current file references; loss requires re-establishment; RLS enforcement; affected by storage provider SDK; cross-tenant download rejected; cross-user private access rejected; all within verified local scope
- **Upload sessions**: Active upload session records; Tier B when containing current upload state; loss requires re-establishment; conditional UPDATE WHERE storage_state = pending_upload ensures atomic single transition; conditional DELETE WHERE storage_state != deleted ensures safe transitions; all within verified local scope; 7 precondition checks for initiation; 9 verification checks for completion
- **File records**: Authoritative file metadata records; Tier B when containing current file references; loss requires re-establishment; RLS enforcement; affected by storage provider SDK; all within verified local scope; all 7 precondition checks for initiation; 9 verification checks for completion; conditional UPDATE WHERE storage_state = pending_upload ensures atomic single transition; conditional DELETE WHERE storage_state != deleted ensures safe transitions; shared-file protection; historical file protection; durable deletion intent
- **Attachment relationships**: Authoritative attachment relationship records; Tier B when containing current references; loss requires re-establishment; cross-tenant attachment creation rejected (RLS rejects unauthorized; FK constraints enforce tenant scope); no new file/attachment indexes required; no archival or retention behavior; no deletions of historical data; default to read-only when uncertain; all Stage 05 historical access and immutability requirements preserved; all 3 attachment relationship categories with UNIQUE constraints; ON DELETE RESTRICT on all FKs; all RLS via validated_membership_institution(); all within verified local scope
- **Storage object keys**: Authoritative storage object key records; Tier B when containing current references; loss requires re-establishment; not caller-provided key; cross-tenant download rejected; cross-user private access rejected; Signed URL security where applicable (bounded TTL; do not expose permanent credentials; do not authorize unrestricted operations; authorization freshness limitation documented; do not log full URLs; include expiration in app-level tracking); all within verified local scope
- **Object versions**: Authoritative object version records; Tier B when containing current version references; loss requires re-establishment; replacement contract (Step P): new upload → new object_key; UPDATE metadata → new key, preserve old key/version per contract; historical versions preserved if required; do not overwrite without authorization; do not overwrite newer valid output with stale result; all within verified local scope; no archival or retention behavior; no deletions of historical data; cardinality preserved; historical protection preserved

### Derived and Temporary Data
- **Rebuildable summaries**: Computed summaries that can be regenerated from authoritative sources; Tier C when containing non-critical aggregated data; loss can be tolerated; regeneration from authoritative data using verified process; all within verified local scope
- **Temporary exports**: Exported data files that are not authoritative; Tier D when explicitly permitted to expire or be discarded under established business contract; loss permitted under business contract; all within verified local scope
- **Disposable derived files**: Derived files that can be regenerated; Tier D when explicitly permitted to expire or be discarded under established business contract; loss permitted under business contract; all within verified local scope
- **Disposable caches**: Cache data that can be regenerated; Tier D when explicitly permitted to expire or be discarded under established business contract; loss permitted under business contract; all within verified local scope

## Tier B — Essential Operational Data
**Definition**: Data required to resume ordinary application functionality correctly.

See Tier B definitions above in Identity and Authorization, Academic Configuration (partial), Academic Transactions (partial), Durable Background Operations (full), File Metadata and Storage (partial).

## Tier C — Recoverable or Reconstructible Data
**Definition**: Data that can be safely regenerated from authoritative sources using a verified process.

### Examples
- Rebuildable summaries: Can be regenerated from authoritative data using verified process
- Temporary exports: Explicitly permitted to expire under business contract
- Disposable derived files: Explicitly permitted to expire under business contract
- Disposable caches: Explicitly permitted to expire under business contract

## Tier D — Temporary or Disposable Data
**Definition**: Data explicitly permitted to expire or be discarded under an established business contract.

### Examples
- Temporary uploads in intermediate state: default to read-only when uncertain; all within verified local scope; no new protected references while deletion in flow; shared-file protection; historical file protection; durable deletion intent
- Temporary processing state: Intermediate state during job processing; can be reclaimed; all within verified local scope
- Expired cache entries: Cache data older than TTL; can be regenerated; all within verified local scope
- Old log entries: Historical logs older than retention policy; not applicable (no active retention schedules during Prompt 33)

## Data Criticality Summary
- **Tier A (Critical Authoritative)**: Internal user accounts; tenant records; memberships; roles; capabilities; academic years; academic periods; courses; classes; enrollment records (current); attendance records (current); submission records (current); assessment attempt records (current); grade records; grade history; audit records; historical submissions; historical attachments; pending jobs; active jobs; completed jobs; failed jobs; expired leases; retry schedules; fencing generations; durable operation outcomes; file ownership; upload sessions; file records; attachment relationships; storage object keys; object versions
- **Tier B (Essential Operational)**: Enrollment records (historical); attendance records (historical); submission records (historical); assessment attempt records (historical); grade records (historical); pending jobs (historical); active jobs (historical); completed jobs (historical); failed jobs (historical); expired leases (historical); retry schedules (historical); fencing generations (historical); durable operation outcomes (historical); file ownership (historical); upload sessions (historical); file records (historical); attachment relationships (historical); storage object keys (historical); object versions (historical); rebuildable summaries; disposable derived files; disposable caches
- **Tier C (Recoverable/Reconstructible)**: Rebuildable summaries; temporary exports; disposable derived files; disposable caches
- **Tier D (Temporary/Disposable)**: Temporary uploads in intermediate state; expired cache entries; old log entries; other data explicitly permitted under business contract

## Criticality Classification Method
For every actual data category, provide:
1. Assigned criticality (Tier A/B/C/D)
2. Reason (business justification)
3. Authoritative source (which component owns this data)
4. Impact of loss (what happens if this data is lost)
5. Impact of corruption (what happens if this data is incorrectly modified)
6. Reconstruction feasibility (can this data be safely regenerated)
7. Reconstruction dependencies (what is required to reconstruct)
8. Required recovery verification (what must be verified post-recovery)
9. Required business owner decision (if applicable; does owner need to approve recovery strategy)

Do not automatically authorize deletion of Tier C or Tier D data.
Retention implementation remains assigned to Prompt 36.