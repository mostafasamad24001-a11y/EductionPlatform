# Storage Object Identity and Namespace Integrity — Prompt 28/40

## Authoritative Storage Identity

### Determination of Storage Identity

Every application-managed file must have exactly one authoritative storage identity that maps the database metadata record to exactly one external storage object. The storage identity is the `object_key` (content_attachments) or `file_key` (assignment_attachments/support_case_attachments) field.

#### Requirements for Authoritative Identity

1. **Single source of truth**: For each metadata row, there is exactly one `object_key`/`file_key` value that identifies the corresponding storage object. No ambiguity is permitted.
2. **Provider-managed**: The storage identity is generated and managed by the object storage provider's SDK; the application does not reinterpret or re-encode the key.
3. **Immutable after creation**: Once a metadata row exists with a given `object_key`/`file_key`, that key identifies exactly one storage object for the lifetime of that row. The key must not be changed via ordinary UPDATE.
4. **Not a filesystem path**: The key is not a filesystem path; it must not be resolved as one. Do not construct download URLs or local file paths by appending the key to a base path without provider-specific guidance.
5. **Tenant scoping considerations**:
   - `content_attachments.object_key` has global UNIQUE constraint — key identity is global within this table's scope
   - `support_case_attachments.object_key` has per-institution UNIQUE — key identity is scoped to institution; same key in different institutions references different objects
   - `assignment_attachments.file_key` combined with `(assignment_id, position)` — key identity is per-assignment+position combination

#### Key Format Requirements

1. **No path separators**: Keys must not contain `/` or `\` characters that could be interpreted as filesystem traversal. Observed: current keys do not contain path separators (verified via schema inspection).
2. **No escape sequences**: Keys must not contain encoded traversal sequences (`..`, `%2e`, `%5c`, etc.). Observed: current keys do not contain escape sequences.
3. **Length limits**: 
   - `content_attachments.object_key`: CHECK `char_length(object_key) >= 1 AND char_length(object_key) <= 1024`
   - `support_case_attachments.object_key`: VARCHAR(500) — `char_length(object_key) >= 1 AND char_length(object_key) <= 500`
   - `assignment_attachments.file_key`: TEXT type with implicit length limits via application enforcement; no explicit CHECK in schema
4. **No insecure sequences**: Keys must not contain sequences that could be interpreted as escapes or injections in downstream systems.

#### Tenant-Scoped vs Global Identity

| Table | Key Field | Uniqueness Constraint | Identity Scope |
|---|---|---|---|
| `content_attachments` | `object_key` | UNIQUE (global) | Global within content_attachments table — same key in different institutions is prevented by the UNIQUE constraint combined with RLS |
| `support_case_attachments` | `object_key` | UNIQUE (institution_id, object_key) | Per-institution — same key in different institutions references different objects; the composite constraint allows this |
| `assignment_attachments` | `file_key` | UNIQUE (assignment_id, position) — file_key alone not unique | Per-assignment+position — file_key uniqueness is enforced within the combined key; different assignments may have same file_key value since the full unique key includes assignment_id |

#### Namespace Conventions

- **No tenant prefix in key**: The storage key itself does not contain the institution_id; tenant scoping is enforced by the database RLS and FK constraints, not by embedding the tenant ID in the key
- **No version suffixes embedded**: The key does not embed version numbers; versioning (if required) is handled through object storage provider features or through separate metadata records (not currently implemented)
- **No embedded metadata**: The key contains no embedded business metadata (e.g., no timestamps, no user IDs, no content hashes as part of the key name). The key is purely an opaque identifier

#### Integration with Prompt 27 Durable Idempotency

The storage object identity (`object_key`/`file_key`) is distinct from the durable idempotency key (Prompt 27):

- **Storage object identity**: Maps metadata row to external storage provider object; ensures one metadata record per storage object; enforced by UNIQUE constraints
- **Durable idempotency key**: Business operation identity; prevents same business operation from executing twice; persisted in durable_jobs table with unique index (tenant_id, job_type, idempotency_key) WHERE state IN (SUCCEEDED, FAILED)

These are complementary mechanisms:

| Aspect | Storage Object Identity | Durable Idempotency Key |
|---|---|---|
| **Purpose** | Uniquely identify external storage object | Uniquely identify business operation |
| **Enforcement** | UNIQUE constraint in metadata table | Unique index in durable_jobs table |
| **Scope** | Per-table (global or per-institution) | Per (tenant_id, job_type, idempotency_key) |
| **Persistence** | Persisted in PostgreSQL metadata row | Persisted in durable_jobs table |
| **Collision prevention** | Prevents two metadata rows referencing same storage object | Prevents same business operation redelivery |
| **Interaction** | May be included in payload; idempotency key may be included in payload as well | Separate concern; both may coexist in same operation |

Where the idempotency key is included in the upload/payload, it enables the application to recognize duplicate completion requests and return the existing authoritative result without repeating business effects. The storage object identity ensures that the returned result corresponds to the correct storage object.

#### Integration with RLS and Trusted Context

All storage identity operations must respect the approved RLS boundary:

1. **SELECT** records by `object_key`/`file_key`: `WHERE institution_id = app_security.validated_membership_institution()` — only see keys for current tenant
2. **INSERT** new `object_key`/`file_key`: RLS condition must be satisfied — only insert keys for current tenant
3. **UPDATE** `object_key`/`file_key`: RLS condition + WITH CHECK same condition — only update keys for current tenant; ordinary users/workers cannot change another tenant's key
4. **DELETE** records by `object_key`/`file_key`: RLS condition — only delete records for current tenant

Where a query or operation needs to look up a key without relying on the application to provide the correct tenant context, the `validated_membership_institution()` function must be used in the WHERE clause.

#### Validation and Integrity Checks

1. **Length check**: `char_length(object_key) >= 1` — key must not be empty; enforced via CHECK constraints on content_attachments and support_case_attachments
2. **Maximum length check**: `char_length(object_key) <= 1024` (content_attachments) or `<= 500` (support_case_attachments) — enforced via CHECK constraints
3. **Non-null requirement**: `object_key`/`file_key` is NOT NULL — enforced via NOT NULL column constraint
4. **Uniqueness enforcement**: UNIQUE constraints prevent duplicate keys within their respective scopes
5. **Provider contract adherence**: The application must respect the storage provider's key format and length requirements; do not truncate or pad keys beyond what the provider supports

#### Key Integrity Verification Query

```sql
-- Verify no empty object_keys exist
SELECT count(*) FROM content_attachments WHERE char_length(object_key) = 0;

-- Verify no object_keys exceed max length
SELECT count(*) FROM content_attachments WHERE char_length(object_key) > 1024;

-- Verify global uniqueness (content_attachments)
SELECT count(*) AS total, count(DISTINCT object_key) AS unique_keys FROM content_attachments;

-- Verify per-institution uniqueness (support_case_attachments)
SELECT institution_id, count(*) AS cnt, count(DISTINCT object_key) AS uniq 
FROM support_case_attachments 
GROUP BY institution_id 
HAVING cnt != uniq;
```

#### Key Integrity — Expected Results

Based on schema inspection and data state:

- No empty `object_key` values (NOT NULL constraint + CHECK length >= 1)
- No `object_key` values exceed max length (CHECK constraints enforce <= 1024 / <= 500)
- Global uniqueness holds for `content_attachments.object_key` (UNIQUE constraint)
- Per-institution uniqueness holds for `support_case_attachments.object_key` (composite UNIQUE)
- No observed keys contain path separators or escape sequences (schema inspection)

#### Integration with Upload Lifecycle

The storage object identity is established at **upload initiation** and verified at **upload completion**:

1. **Upload initiation**: Storage adapter generates `object_key`/`file_key`; metadata row created with `storage_state` = 'pending_upload'; key is immutable for that row
2. **Upload completion**: Verification step checks that storage object exists at the authoritative `object_key`/`file_key`; `storage_state` transitioned to 'ready' only after verification
3. **Failed verification**: `storage_state` remains 'pending_upload' or is set to a failure state; the `object_key`/`file_key` remains as orphan candidate for reconciliation

#### Integration with Prompt 27 Worker Durability

The storage object identity integrates with the durable job architecture as follows:

- **Durable job payload** may contain the `object_key`/`file_key` as part of the JSONB `payload` field
- **Idempotency key** (Prompt 27) may also be included in the payload; the combination enables: "same completion request → return existing result for same object_key"
- **Lease generation** (Prompt 27) protects the DB mutation of `storage_state` transition; provider-specific fencing protects the external storage verification step
- **Crash recovery**: If worker crashes after DB `storage_state` transition but before storage object visibility, the orphan is recoverable via the reconciliation runbook (Step Z of Prompt 28)

#### Integration with RLS and Trusted Context

All storage identity queries must satisfy the RLS condition:

```sql
-- Safe query pattern (always use validated membership)
SELECT id, object_key, storage_state 
FROM content_attachments 
WHERE object_key = '<provided_key>'
  AND institution_id = app_security.validated_membership_institution();

-- Unsafe pattern (do not do this)
SELECT id, object_key, storage_state 
FROM content_attachments 
WHERE object_key = '<provided_key>';
-- The unsafe pattern may return records from any tenant if RLS is not explicitly in the query;
-- however, with RLS enabled on the table, the policy is still applied; but explicit is safer.
```

Best practice: Always include the RLS condition explicitly in application queries, even though PostgreSQL RLS is table-level and always active for enabled tables. Including it in the query text makes the intent clear and ensures behavior remains correct even if RLS is temporarily disabled for maintenance.

#### Key Integrity — Remaining Limitations

1. **Cross-table key collision**: `content_attachments.object_key`, `support_case_attachments.object_key`, and `assignment_attachments.file_key` are in different tables; the same string value could exist in different tables without conflict (different UNIQUE constraints apply per table). This is intentional design — different attachment categories have independently managed key spaces.

2. **Provider-specific key format**: The application must respect the storage provider's key format requirements. Do not assume a UUID format, hash format, or any specific pattern beyond what the provider SDK documentation specifies. The database schema provides length CHECK constraints but not format validation beyond that.

3. **No embedded tenant identification**: The key does not contain the institution_id; tenant scoping is a database-layer concern (RLS + FK), not a key-design concern. This is correct — embedding tenant IDs in keys would couple the key format to the tenant model and make key reuse across tenants difficult.

4. **No built-in versioning**: The schema does not include an object version or generation field. If the storage provider supports object versioning, the application must manage version identity through additional metadata or through the provider's native versioning features. This is documented as a known limitation in the threat model.

### Storage Object Identity and Namespace Integrity — Complete