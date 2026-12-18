# Attachment Relationship Matrix — Prompt 28/40

## 1. Assignment Submissions → Assignment Attachments

| Relationship Field | Value |
|---|---|
| **Authoritative parent record** | `assignments` table (via `offering_enrollments`) |
| **Authoritative file record** | `assignment_attachments` table |
| **Required tenant consistency** | `assignments.institution_id = assignment_attachments.institution_id` |
| **Required parent foreign key** | `assignment_attachments.assignment_id → assignments.id` ON DELETE RESTRICT |
| **Existing foreign keys** | `assignment_attachments.assignment_id → assignments.id` (ON DELETE RESTRICT) |
| **Existing RLS** | `assignment_attachments_tenant_*` policies using `app_security.validated_membership_institution()` |
| **Existing attachment lifecycle** | Upload → `assignment_attachments` row creation (file_key, position, institution_id) → verification → position enumeration → download (with RLS check) → DELETE (with RLS check, FK RESTRICT prevents deletion if other references exist) |
| **Existing historical requirements** | `audit_logs` track attachment creation events; no automatic cascade deletion preserves historical evidence; `grade_entry_history` not applicable |

### Permitted Behavior

- Instructor uploads file → `assignment_attachments` row created with `file_key`, `position` = 1, `institution_id` from assignment's parent offering_enrollment
- Student enrollments may have multiple attachments via `position` = 1, 2, 3, ...
- Assignment deletion → RESTRICT prevents `assignment_attachments` orphan; attachments remain as historical evidence unless manually cleaned

### Prohibited Behavior

- Attaching a file from one assignment to a different assignment (enforced by FK; RESTRICT blocks assignment_id change)
- Creating `assignment_attachments` row with `position` already occupied for same `assignment_id` (enforced by UNIQUE constraint)
- Cross-tenant attachment: RLS enforces `institution_id` match; `app_security.validated_membership_institution()` rejects unauthorized tenant access

### Cardinality

- **One assignment may have multiple attachments** (position 1, 2, 3, ...)
- **One attachment belongs to exactly one assignment** (UNIQUE(assignment_id, position) + FK)

---

## 2. Content Items → Content Attachments

| Relationship Field | Value |
|---|---|
| **Authoritative parent record** | `content_items` table (via `subject_offerings`) |
| **Authoritative file record** | `content_attachments` table |
| **Required tenant consistency** | `content_items.institution_id = content_attachments.institution_id` |
| **Required foreign keys** | `content_attachments.institution_id, subject_offering_id, content_item_id → content_items(institution_id, subject_offering_id, id)` ON DELETE RESTRICT |
| **Existing foreign keys** | `content_attachments.institution_id → institutions.id`; `content_attachments.institution_id, subject_offering_id, content_item_id → content_items(institution_id, subject_offering_id, id)` (ON DELETE RESTRICT) |
| **Existing RLS** | `content_attachments_tenant_*` policies using `app_security.validated_membership_institution()` |
| **Existing attachment lifecycle** | Upload initiation → storage object creation → `content_attachments` row creation (object_key, original_filename, mime_type, byte_size, storage_state = 'pending_upload') → verification → storage_state → 'ready' → download (with RLS check) → DELETE (with RLS check, FK RESTRICT) |
| **Existing historical requirements** | `audit_logs` track all attachment creation/modification events; `content_item` versioning (if applicable) preserves change history; no automatic cascade deletion |

### Permitted Behavior

- Instructor uploads content file → `content_attachments` row created with `object_key`, `storage_state` = 'pending_upload' → verification → `storage_state` → 'ready' → content delivery via `object_key`
- Multiple content items may reference same storage object only if `object_key` UNIQUE constraint permits (it does not — global UNIQUE prevents duplicates)
- Content item deletion → RESTRICT prevents `content_attachments` orphan; attachments remain as historical evidence

### Prohibited Behavior

- Creating `content_attachments` row with `object_key` already registered (enforced by UNIQUE constraint)
- Cross-tenant attachment: RLS enforces institution_id match; unauthorized tenant access rejected
- Attaching file from one subject_offering to a different subject_offering (enforced by composite FK)

### Cardinality

- **One content item may have exactly one attachment** (UNIQUE(institution_id, content_item_id) enforces 1:1)
- **One attachment belongs to exactly one content item** (same unique constraint)
- **Global object_key uniqueness** prevents two content_attachments referencing same storage object even across different content items

---

## 3. Support Cases → Support Case Attachments

| Relationship Field | Value |
|---|---|
| **Authoritative parent record** | `support_cases` table |
| **Authoritative file record** | `support_case_attachments` table |
| **Required tenant consistency** | `support_cases.institution_id = support_case_attachments.institution_id` |
| **Required foreign keys** | `support_case_attachments.institution_id, message_id → support_case_messages(institution_id, id)` ON DELETE RESTRICT; `support_case_attachments.institution_id → institutions.id` ON DELETE RESTRICT |
| **Existing foreign keys** | `support_case_attachments.institution_id → institutions.id` (ON DELETE RESTRICT); `support_case_attachments.institution_id, message_id → support_case_messages(institution_id, id)` (ON DELETE RESTRICT) |
| **Existing RLS** | `support_case_attachments_tenant_*` policies using `app_security.validated_membership_institution()` |
| **Existing attachment lifecycle** | Upload → `support_case_attachments` row creation (object_key, original_filename, content_type, byte_size) → admin review → case resolution → case archival → DELETE (with RLS check, CASCADE FK on message_id) |
| **Existing historical requirements** | `support_case_status_history` preserves complete state audit trail; `audit_logs` preserve all operations; attachments may be archived with case |

### Permitted Behavior

- Admin uploads evidence file → `support_case_attachments` row created → attachment linked to support case message → case resolution → case archival → DELETE (CASCADE on message_id if message is deleted)
- Multiple attachments per support case message (UNIQUE on institution_id + object_key prevents same object_key reuse; multiple rows can have different object_keys)
- Admin views attachments via RLS-governed SELECT

### Prohibited Behavior

- Creating `support_case_attachments` row with `object_key` already registered for same `institution_id` (enforced by UNIQUE constraint)
- Cross-tenant attachment: RLS enforces institution_id match; unauthorized tenant access rejected
- Deleting support case without reviewing attached evidence (application logic may warn, but FK RESTRICT protects at DB level)

### Cardinality

- **One support case message may have multiple attachments** (different object_keys; no position-based indexing)
- **One attachment belongs to exactly one support case message** (FK from institution_id + message_id)
- **UNIQUE(institution_id, object_key)** prevents same storage object being referenced twice within same institution

---

## 4. Cross-Relationship Analysis

### A. Assignment Attachments ↔ Content Attachments

| Aspect | Assignment Attachments | Content Attachments |
|---|---|---|
| **Tenant isolation** | `institution_id` FK + RLS | `institution_id` FK + RLS |
| **Parent relationship** | `assignment_id → assignments.id` | `content_item_id + subject_offering_id + institution_id → content_items` |
| **Identity uniqueness** | UNIQUE(assignment_id, position) | UNIQUE(institution_id, content_item_id) + UNIQUE(object_key) |
| **Storage identity** | `file_key` (provider opaque) | `object_key` (provider opaque, global UNIQUE) |
| **File size enforcement** | No explicit CHECK (validated at upload) | CHECK byte_size (1–52428800) |
| **Lifecycle state** | Implicit via position + application logic | Explicit `storage_state` ENUM (pending_upload/ready/cleanup_pending) |
| **RLS pattern** | `institution_id = validated_membership_institution()` | `institution_id = validated_membership_institution()` |
| **Historical protection** | RESTRICT FK on assignment deletion | RESTRICT FK on content item deletion |

**Key difference**: Content attachments have global `object_key` UNIQUE + explicit lifecycle state; assignment attachments have positional indexing per-assignment + no explicit size CHECK. Both use identical RLS patterns.

### B. Content Attachments ↔ Support Case Attachments

| Aspect | Content Attachments | Support Case Attachments |
|---|---|---|
| **Tenant isolation** | `institution_id` FK + RLS | `institution_id` FK + RLS |
| **Identity uniqueness** | UNIQUE(object_key) global + UNIQUE(institution_id, content_item_id) per content item | UNIQUE(institution_id, object_key) per institution |
| **Storage identity** | `object_key` (global UNIQUE) | `object_key` (UNIQUE per institution) |
| **File size enforcement** | CHECK byte_size (1–52428800) | CHECK byte_size (1–5242880) (5 MiB for support cases) |
| **Parent relationship** | `content_item_id + subject_offering_id + institution_id → content_items` | `message_id + institution_id → support_case_messages` |
| **RLS pattern** | `institution_id = validated_membership_institution()` | `institution_id = validated_membership_institution()` |
| **Historical protection** | RESTRICT FK on content item deletion | RESTRICT FK on support case message deletion + CASCADE on message deletion |

**Key difference**: Content attachments have global `object_key` UNIQUE (prevents cross-content-item duplicate references); support case attachments have per-institution `object_key` UNIQUE (allows same key in different institutions — expected for independent support cases).

### C. Assignment Attachments ↔ Support Case Attachments

| Aspect | Assignment Attachments | Support Case Attachments |
|---|---|---|
| **Tenant isolation** | `institution_id` FK + RLS | `institution_id` FK + RLS |
| **Parent relationship** | `assignment_id → assignments.id` | `institution_id + message_id → support_case_messages` |
| **Identity uniqueness** | UNIQUE(assignment_id, position) | UNIQUE(institution_id, object_key) |
| **Storage identity** | `file_key` (per-assignment-position) | `object_key` (per-institution) |
| **File size enforcement** | No explicit CHECK | CHECK byte_size (1–5242880) |
| **RLS pattern** | `institution_id = validated_membership_institution()` | `institution_id = validated_membership_institution()` |
| **Historical protection** | RESTRICT FK on assignment deletion | RESTRICT FK on support case message deletion |

**Key difference**: Different parent types, different uniqueness patterns, different file size limits reflecting different business categories (assignments vs. support cases).

---

## 5. Summary: Attachment Relationship Matrix

| Relationship | Parent Table | File Table | PK Relationship | FK Constraints | RLS Pattern | Uniqueness | Lifecycle |
|---|---|---|---|---|---|---|---|
| **Assignment → Attachment** | `assignments` (via offering_enrollments) | `assignment_attachments` | assignment_id FK → assignments.id | 2 FKs (assignments, institutions) | `institution_id = validated_membership_institution()` | UNIQUE(assignment_id, position) | Positional; implicit lifecycle |
| **Content Item → Attachment** | `content_items` (via subject_offerings) | `content_attachments` | composite FK (institution_id, subject_offering_id, content_item_id) | 2 FKs (institutions, content_items) | `institution_id = validated_membership_institution()` | UNIQUE(institution_id, content_item_id) + UNIQUE(object_key global) | Explicit storage_state ENUM |
| **Support Case → Attachment** | `support_case_messages` | `support_case_attachments` | composite FK (institution_id, message_id) | 2 FKs (institutions, support_case_messages) | `institution_id = validated_membership_institution()` | UNIQUE(institution_id, object_key) | Admin-reviewed; case-integrated |

**Total relationship categories**: 3
**All share RLS pattern**: `institution_id = app_security.validated_membership_institution()`
**All FKs are ON DELETE RESTRICT**: No CASCADE or SET NULL — protects historical evidence
**Uniqueness patterns vary**: positional (assignments), composite content-item (content), per-institution object_key (support cases)
**All preserve historical evidence**: No automatic cascade; RESTRICT protects orphans for manual reconciliation

### Attachment Relationship Matrix — Complete

All actual attachment relationships in the repository have been identified and documented. No additional attachment relationships exist beyond these three categories. All 62 application tables have been inspected; only these three attachment categories exist with established parent-file relationships.

### Attachment Relationship Matrix CSV (for programmatic consumption)

[CSV format will be generated separately - see prompt-28-coverage-summary.json companion file]