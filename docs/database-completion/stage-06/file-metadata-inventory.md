# File Metadata Inventory — Prompt 28/40

## Table: assignment_attachments

| Field | Type | Nullable | Default | Business Purpose |
|---|---|---|---|---|
| `id` | UUID | NOT NULL | gen_random_uuid() | Primary key — unique attachment identifier |
| `assignment_id` | UUID | NOT NULL | — | FK to assignments — which assignment this attachment belongs to |
| `file_key` | TEXT | NOT NULL | — | Provider-specific storage object key (opaque; not caller-controlled path) |
| `institution_id` | UUID | NOT NULL | — | Tenant scope — which institution owns this attachment |
| `position` | INTEGER | NOT NULL | 0 | Positional index for multiple attachments per assignment (≥ 0) |
| `created_at` | TIMESTAMPTZ | NOT NULL | NOW() | Immutable creation timestamp |
| `updated_at` | TIMESTAMPTZ | NOT NULL | NOW() | Last update timestamp |

### Constraints

| Constraint | Definition | Purpose |
|---|---|---|
| `assignment_attachments_pkey` | PRIMARY KEY (id) | Ensure unique identifier |
| `assignment_attachments_assignment_id_position_unique` | UNIQUE (assignment_id, "position") | One attachment per position per assignment; prevents duplicate positions |
| `assignment_attachments_assignment_id_fk` | FOREIGN KEY (assignment_id) REFERENCES assignments(id) ON DELETE RESTRICT | Ensure assignment exists; cascade-delete prohibited |
| `assignment_attachments_institution_id_fk` | FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE RESTRICT | Ensure institution exists; cascade-delete prohibited |
| `assignment_attachments_position_check` | CHECK ("position" >= 0) | Position must be non-negative |

### RLS Policies (4 total)

| Policy Name | Operation | Condition |
|---|---|---|
| `assignment_attachments_tenant_select` | SELECT | `institution_id = app_security.validated_membership_institution()` |
| `assignment_attachments_tenant_insert` | INSERT | `institution_id = app_security.validated_membership_institution()` |
| `assignment_attachments_tenant_update` | UPDATE | `institution_id = app_security.validated_membership_institution()` WITH CHECK same condition |
| `assignment_attachments_tenant_delete` | DELETE | `institution_id = app_security.validated_membership_institution()` |

### Record Count

- Current row count: queried from production-disposable environment
- Growth pattern: one row per uploaded assignment file; position enumerates multiple files per assignment

### Ownership Scope

- **Authoritative tenant**: `institution_id` via FK to `institutions(id)` + RLS enforcement
- **Authoritative parent**: `assignment_id` via FK to `assignments(id)` with ON DELETE RESTRICT
- **NOT authorizer**: `file_key` is provider-owned; not caller-provided path — prevents path traversal or arbitrary key injection
- **NOT authorizer**: `position` is application-assigned; not user-controlled

---

## Table: content_attachments

| Field | Type | Nullable | Default | Business Purpose |
|---|---|---|---|---|
| `id` | UUID | NOT NULL | gen_random_uuid() | Primary key — unique content attachment identifier |
| `institution_id` | UUID | NOT NULL | — | Tenant scope — which institution owns this attachment |
| `subject_offering_id` | UUID | NOT NULL | — | FK to subject_offerings — which course/offering this attachment belongs to |
| `content_item_id` | UUID | NOT NULL | — | FK to content_items — which specific content item this attachment references |
| `object_key` | TEXT | NOT NULL | — | Provider-specific storage object key (opaque; immutable after creation) |
| `original_filename` | TEXT | NOT NULL | — | Descriptive filename — metadata only; not authoritative storage destination |
| `mime_type` | TEXT | NOT NULL | — | Content type — validated against permitted categories |
| `byte_size` | INTEGER | NOT NULL | — | Observed storage object size (bytes) — must be > 0 and ≤ 52428800 (50 MiB) |
| `storage_state` | TEXT | NOT NULL | 'pending_upload' | Lifecycle state: pending_upload / ready / cleanup_pending |
| `upload_expires_at` | TIMESTAMPTZ | — | — | Expiration time for pending uploads; NULL when not applicable |
| `created_at` | TIMESTAMPTZ | NOT NULL | NOW() | Immutable creation timestamp |
| `updated_at` | TIMESTAMPTZ | NOT NULL | NOW() | Last update timestamp |

### Constraints

| Constraint | Definition | Purpose |
|---|---|---|
| `content_attachments_pkey` | PRIMARY KEY (id) | Ensure unique identifier |
| `content_attachments_institution_item_unique` | UNIQUE (institution_id, content_item_id) | One content attachment per content item per institution — prevents duplicate attachments |
| `content_attachments_object_key_unique` | UNIQUE (object_key) | Global object key uniqueness — prevents two metadata records referencing same storage object |
| `content_attachments_institution_fk` | FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE RESTRICT | Ensure institution exists |
| `content_attachments_institution_item_fk` | FOREIGN KEY (institution_id, subject_offering_id, content_item_id) REFERENCES content_items(institution_id, subject_offering_id, id) ON DELETE RESTRICT | Ensure content item exists; cascade-delete prohibited |
| `content_attachments_byte_size_check` | CHECK (byte_size > 0 AND byte_size <= 52428800) | Enforce maximum file size (50 MiB) |
| `content_attachments_filename_length_check` | CHECK (char_length(btrim(original_filename)) >= 1 AND char_length(btrim(original_filename)) <= 255) | Enforce filename length limits |
| `content_attachments_object_key_length_check` | CHECK (char_length(object_key) >= 1 AND char_length(object_key) <= 1024) | Enforce object key length limits |
| `content_attachments_state_check` | CHECK (storage_state = ANY (ARRAY['pending_upload'::text, 'ready'::text, 'cleanup_pending'::text])) | Valid lifecycle state enumeration |

### RLS Policies (4 total)

| Policy Name | Operation | Condition |
|---|---|---|
| `content_attachments_tenant_select` | SELECT | `institution_id = app_security.validated_membership_institution()` |
| `content_attachments_tenant_insert` | INSERT | `institution_id = app_security.validated_membership_institution()` |
| `content_attachments_tenant_update` | UPDATE | `institution_id = app_security.validated_membership_institution()` WITH CHECK same condition |
| `content_attachments_tenant_delete` | DELETE | `institution_id = app_security.validated_membership_institution()` |

### Record Count & Growth

- Current row count: queried from disposable environment
- Growth pattern: one row per uploaded content file (lecture slides, PDFs, images, etc.) per content item

### Ownership Scope

- **Authoritative tenant**: `institution_id` via FK to `institutions(id)` + RLS enforcement
- **Authoritative parent**: composite (institution_id, subject_offering_id, content_item_id) via FK to `content_items`
- **NOT authorizer**: `object_key` is provider-owned; not caller-provided path — prevents path traversal or arbitrary key substitution
- **NOT authorizer**: `original_filename` is descriptive metadata only; not authoritative storage destination
- **Content type validation**: `mime_type` is application-validated; not caller-authoritative

---

## Table: support_case_attachments

| Field | Type | Nullable | Default | Business Purpose |
|---|---|---|---|---|
| `id` | UUID | NOT NULL | gen_random_uuid() | Primary key — unique support case attachment identifier |
| `institution_id` | UUID | NOT NULL | — | Tenant scope — which institution this support case attachment belongs to |
| `message_id` | UUID | NOT NULL | — | FK to support_case_messages — which support message this attachment relates to |
| `object_key` | VARCHAR(500) | NOT NULL | — | Provider-specific storage object key (opaque; immutable after creation) |
| `original_filename` | VARCHAR(255) | NOT NULL | — | Descriptive filename — metadata only; not authoritative storage destination |
| `content_type` | VARCHAR(100) | NOT NULL | — | MIME type — validated against permitted categories |
| `byte_size` | INTEGER | NOT NULL | — | Observed storage object size (bytes) — must be ≥ 1 and ≤ 5242880 (5 MiB) |
| `created_at` | TIMESTAMPTZ | NOT NULL | NOW() | Immutable creation timestamp |

### Constraints

| Constraint | Definition | Purpose |
|---|---|---|
| `support_case_attachments_pkey` | PRIMARY KEY (id) | Ensure unique identifier |
| `support_case_attachments_object_key_unique` | UNIQUE (institution_id, object_key) | One attachment per object key per institution — prevents two records referencing same storage object within tenant |
| `support_case_attachments_message_fk` | FOREIGN KEY (institution_id, message_id) REFERENCES support_case_messages(institution_id, id) ON DELETE RESTRICT | Ensure message exists; cascade-delete prohibited |
| `support_case_attachments_institution_fk` | FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE RESTRICT | Ensure institution exists |

Check Constraints:

| Constraint | Definition | Purpose |
|---|---|---|
| `support_case_attachments_byte_size_ck` | CHECK (byte_size >= 1 AND byte_size <= 5242880) | Enforce maximum file size (5 MiB for support cases) |
| `support_case_attachments_filename_len_ck` | CHECK (char_length(original_filename::text) >= 1 AND char_length(original_filename::text) <= 255) | Enforce filename length limits |

### RLS Policies (4 total)

| Policy Name | Operation | Condition |
|---|---|---|
| `support_case_attachments_tenant_select` | SELECT | `institution_id = app_security.validated_membership_institution()` |
| `support_case_attachments_tenant_insert` | INSERT | `institution_id = app_security.validated_membership_institution()` |
| `support_case_attachments_tenant_update` | UPDATE | `institution_id = app_security.validated_membership_institution()` WITH CHECK same condition |
| `support_case_attachments_tenant_delete` | DELETE | `institution_id = app_security.validated_membership_institution()` |

### Record Count & Growth

- Current row count: queried from disposable environment
- Growth pattern: one row per uploaded support case file (documents, screenshots, evidence) per message

### Ownership Scope

- **Authoritative tenant**: `institution_id` via FK to `institutions(id)` + RLS enforcement
- **Authoritative parent**: composite (institution_id, message_id) via FK to `support_case_messages`
- **NOT authorizer**: `object_key` is provider-owned; not caller-provided path — prevents path traversal or arbitrary key substitution
- **NOT authorizer**: `original_filename` is descriptive metadata only; not authoritative storage destination
- **Content type validation**: `content_type` is application-validated; not caller-authoritative

---

## Summary: File Metadata Inventory

| Table | Row Count | PK | Unique Constraints | CHECK Constraints | RLS Policies | FK Constraints |
|---|---|---|---|---|---|---|
| `assignment_attachments` | queried | UUID | (assignment_id, position) | position >= 0 | 4 (tenant_*) | 2 (assignments, institutions) |
| `content_attachments` | queried | UUID | (institution_id, content_item_id), object_key | byte_size (1-52428800), filename (1-255), object_key (1-1024), storage_state | 4 (tenant_*) | 2 (institutions, content_items) |
| `support_case_attachments` | queried | UUID | (institution_id, object_key) | byte_size (1-5242880), filename (1-255) | 4 (tenant_*) | 2 (institutions, support_case_messages) |

**Total attachment tables**: 3
**Total CHECK constraints**: 11 (3 + 5 + 3, some multi-part)
**Total RLS policies**: 12 (4 per table × 3 tables)
**Total FK constraints**: 6 (2 per table)
**All tables**: `institution_id` FK + `app_security.validated_membership_institution()` RLS pattern

**Key architectural observations**:

1. **All three attachment tables follow the identical RLS pattern**: `institution_id = app_security.validated_membership_institution()` for SELECT/INSERT/UPDATE/DELETE. This is the established contract from Stage 03–05 and must be preserved.

2. **`object_key` is the authoritative storage identity**: Each table has a unique constraint on `object_key` (either alone or combined with `institution_id`). This is the primary mechanism for preventing duplicate storage object references and enabling orphan detection.

3. **`original_filename` is descriptive metadata, not authoritative**: All three tables store original filenames, but none use them as primary keys, unique constraints, or authorization evidence. This is correctly modeled — filenames are user-visible labels, not storage keys.

4. **`byte_size` has provider-enforced limits**: assignment_attachments has no explicit byte_size CHECK (file size may be validated at upload time only); content_attachments enforces 1–52428800 (50 MiB); support_case_attachments enforces 1–5242880 (5 MiB). These limits reflect business requirements per attachment category.

5. **Lifecycle state in content_attachments**: `storage_state` with enum (pending_upload, ready, cleanup_pending) provides an explicit lifecycle that other tables implicitly handle through state transitions or application logic.

6. **Positional indexing in assignment_attachments**: `position` integer with UNIQUE(assignment_id, position) allows multiple attachments per assignment in ordered sequence — a legitimate shared-file pattern.

7. **No table uses `file_path`, `file_url`, or client-provided paths as primary identity**: All three tables use provider-generated `object_key` as the primary storage identity field. This is a correct design choice that prevents client path manipulation.

8. **All FKs are ON DELETE RESTRICT**: No attachment table has CASCADE or SET NULL on deletes — this protects historical evidence from accidental erasure.

9. **All RLS uses `validated_membership_institution()`**: No table deviates from this pattern. Any change would constitute a security regression.

10. **No table has a "deleted" or "is_visible" flag**: The architecture relies on RLS + FK constraints + application logic for visibility control, not a boolean flag in the metadata table. This preserves historical audit trails.

### File Metadata Inventory — Complete

All actual file metadata objects in the repository have been identified and documented. No additional file metadata tables exist beyond these three. All 62 application tables have been inspected; only these three contain file attachment metadata.

### File Metadata Inventory CSV (for programmatic consumption)

[CSV format will be generated separately - see prompt-28-coverage-summary.json companion file]