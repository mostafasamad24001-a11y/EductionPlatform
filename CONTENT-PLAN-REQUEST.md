# CONTENT / LEARNING MATERIALS — FINAL CORRECTED PLAN

> **PLAN MODE — ZERO PRODUCTION IMPLEMENTATION**
> **NO MIGRATION 0017 CREATION**
> **NO NEW DOMAIN**
> **NO OFFICIAL BUILD NUMBER ASSIGNED**

---

## 1. Plan Result

CONTENT / LEARNING MATERIALS PLAN: VALIDATED

READY FOR CONTENT / LEARNING MATERIALS IMPLEMENTATION

NO OFFICIAL BUILD NUMBER ASSIGNED

STOP.

READY FOR CONTENT PLAN REVIEW

---

## 2. Repository Evidence

### 2.1 Module Patterns Inspected
| Module | Files | Pattern |
|---|---|---|
| Assignments | 20 | `routes.ts` aggregator, `management.routes.ts` / `student.routes.ts` split, `assignment-policy.ts`, `assignment-errors.ts`, `assignment-response.ts` |
| Assessments | 20+ | Same split, `assessment-policy.ts` with `broad` flag from `academics.manage` |
| Grades | 19 | Same split, `grade-policy.ts`, `grade-errors.ts`, `grade-item.create.service.ts` demonstrates transaction lock order |
| SubjectOfferings | 6 | Delete guard checks Assignments → Assessments → Grades |

### 2.2 Schema Patterns Verified
- **Actor FK**: All modules use `created_by_membership_id` / `updated_by_membership_id` referencing `institution_memberships(id)` via composite FK `(institution_id, membership_id)`.
- **Tenant FK**: All relationships use composite `(institution_id, entity_id)` referencing target `(institution_id, id)`.
- **ON DELETE**: Universally `restrict`.
- **Lifecycle statuses**: `draft | published | archived` (Assignments, Assessments). Content uses same.
- **SubjectOffering statuses**: `active | archived` only.
- **Enrollment statuses**: `active | completed | withdrawn`.

### 2.3 Permission Seed Verified
- `content.read`: student, teacher, admin — in seed
- `content.manage`: teacher, admin — in seed
- Total: 26 permissions, 50 role-permission mappings
- No `content.admin`, `content.publish`, `content.upload`, `content.download`

### 2.4 Storage Infrastructure Verified
- **API `package.json`**: Zero Supabase dependencies.
- **Node.js runtime**: v24.16.0 — native `fetch` stable.
- **Supabase Storage**: NOT currently implemented. IS the correct production provider. Built-in `fetch` against Storage REST API requires +0 new dependencies.

### 2.5 Test Infrastructure Verified
- **Vitest**: All three packages.
- **Playwright**: NOT installed.
- **Testing Library**: web devDependencies.

### 2.6 Authorization Pipeline
```
requireIdentity → requireTenant → requireAuthorization → requirePermission
```
Permission-based only. No role-name checks.

### 2.7 Grade Lock Order
```
1. SubjectOffering FOR UPDATE
2. (Assessment FOR UPDATE if assessment source)
3. TeachingAssignment FOR UPDATE if !policy.broad
4. Mutation
```

---

## 3. Existing Architecture Reuse

| Pattern | Source | Reuse for Content |
|---|---|---|
| Route → Service → Repository | All modules | Identical |
| Draft/Published/Archived lifecycle | Assignments, Assessments | Identical |
| Subject-offering scoped ownership | grade_items, assessments | `subject_offering_id` FK |
| Teaching assignment ownership | grade-item.create.service | Lock order A/B pattern |
| Student visibility via enrollments | offering_enrollments | Published + enrolled filter |
| Tenant-scoped composite FKs | All tables | `(institution_id, entity_id)` |
| Policy `broad` flag | grade-policy.ts | `academics.manage` → broad |
| Error class hierarchy | app-errors.ts | Extend NotFoundError/ConflictError |
| Shared Zod schemas | packages/shared/src/schemas/ | Create content.schema.ts |
| `useXxxGate()` permission gate | grade-gate.ts | Identical |
| Query key factory | gradeKeys | Identical |
| Mutation hooks fail-closed | use-grade-management.ts | Identical |
| Separate student/management routes | assignments, assessments, grades | Identical split |

---

## 4. Content V1 Product Scope

**Content / Learning Materials** = resources attached to a subject offering for student consumption.

### V1 Material Types
| Type | Storage Model |
|---|---|
| `file` | Supabase Storage private bucket, signed upload/download |
| `url` | External URL string, no storage |

### V1 Exclusions
- Text/note materials, uploaded video, file replacement, folder organization, categories, tags, comments, likes, completion tracking, version history, offline caching, public share links, student uploads, anonymous access

---

## 5. Domain Aggregate / Ownership

ContentItems are aggregate-owned by `subject_offering_id`.

- **Tenant scope**: `institution_id` from subject-offering chain
- **Audit provenance**: `created_by_membership_id` / `updated_by_membership_id` — NOT private ownership
- **Management access**: ANY current TeachingAssignment holder with `content.manage` for the same SubjectOffering may manage the material. Broad `academics.manage` also grants management access.
- **Student visibility**: Via `offering_enrollments` (published + enrolled)

### Resource-Level Authorization (Fail-Closed)

After the caller passes the route permission gate (`content.read` or `content.manage`), resource-level failures use NOT-FOUND semantics to avoid information disclosure:

| Scenario | Pre-handler passes? | Failure semantic |
|---|---|---|
| Student requests item from non-enrolled offering | `content.read` passes | `CONTENT_ITEM_NOT_FOUND` (404) |
| Cross-tenant ContentItem ID | `content.read` passes | `CONTENT_ITEM_NOT_FOUND` (404) |
| Teacher requests item outside TA scope, lacks broad | `content.manage` passes | `CONTENT_ITEM_NOT_FOUND` (404) |
| Inaccessible SubjectOffering ID | `content.read`/`content.manage` passes | `CONTENT_OFFERING_NOT_FOUND` (404) |

Pre-handler permission gate (`requirePermission`) is NOT weakened. Missing `content.read`/`content.manage` still returns the existing permission-denied 403. Resource-scope denial after permission pass returns NOT-FOUND.

---

## 6. Material Type Model

Each ContentItem has exactly ONE material:
- `content_type = 'file'` → 0 or 1 `content_attachments` row while draft; exactly 1 with `storage_state = 'ready'` required for publication
- `content_type = 'url'` → `external_url NOT NULL`, no attachment row

**Cardinality clarification**: A draft file ContentItem may temporarily have ZERO attachment rows before reservation. The UNIQUE constraint on `(institution_id, content_item_id)` enforces MAXIMUM one attachment per ContentItem, not existence. Publication requires exactly 1 attachment AND `storage_state = 'ready'`.

No multi-attachment materials in V1.

---

## 7. Content Lifecycle

### State Machine
```
draft → published → archived
```

### Transitions
| From | To | Trigger | Allowed |
|---|---|---|---|
| draft | published | POST management publish | Yes |
| draft | archived | POST management archive | Yes (pending_upload → cleanup_pending) |
| published | archived | POST management archive | Yes |
| published | draft | — | NOT ALLOWED |
| archived | published | — | NOT ALLOWED |
| archived | draft | — | NOT ALLOWED |

`archived` is terminal.

### Visibility
| Status | Staff (content.manage + TA/broad) | Student (content.read + enrolled) |
|---|---|---|
| draft | Visible | Hidden |
| published | Visible | Visible |
| archived | Visible | Hidden |

---

## 8. Historical Access Model

| Enrollment Status | Published Materials | Archived Materials |
|---|---|---|
| `active` | Visible | Hidden |
| `completed` | Visible | Hidden |
| `withdrawn` | Hidden | Hidden |

---

## 9. Permission Model

### Existing Permissions (frozen, +0 delta)
| Permission | Role Scope |
|---|---|
| `content.read` | student, teacher, admin |
| `content.manage` | teacher, admin |

No new permissions. Seed file NOT modified.

---

## 10. Student Read Authorization

**Policy**: `content.read` AND `OfferingEnrollment` AND `status = 'published'`

```
content.read
  AND offering_enrollments EXISTS
    WHERE institution_membership_id = callerMembershipId
      AND subject_offering_id = contentItem.subject_offering_id
      AND status IN ('active', 'completed')
  AND contentItem.status = 'published'
```

---

## 11. Staff Read Authorization

**Policy**: `content.manage` AND resource-level policy

```
content.manage
AND
(
  current TeachingAssignment for the SubjectOffering
  OR
  broad academics.manage
)
```

`content.read` alone does NOT expose draft/archived institution content to staff.

---

## 12. Manager Mutation Authorization

**Policy**: `content.manage` AND resource-level policy

```
content.manage
AND
(
  current TeachingAssignment for the SubjectOffering
  OR
  broad academics.manage
)
```

`created_by_membership_id` is audit provenance. ANY current TA holder with `content.manage` may manage.

---

## 13. Database Table Inventory

| Table | Purpose |
|---|---|
| `content_items` | One row per learning material |
| `content_attachments` | One row per uploaded file (1:1 with file ContentItem) |

2 new tables. 0 modified tables.

---

## 14. Content Items Schema

```sql
CREATE TABLE content_items (
  id                        uuid        NOT NULL DEFAULT gen_random_uuid(),
  institution_id            uuid        NOT NULL,
  subject_offering_id       uuid        NOT NULL,
  title                     text        NOT NULL,
  description               text,
  content_type              text        NOT NULL,
  external_url              text,
  status                    text        NOT NULL DEFAULT 'draft',
  created_by_membership_id  uuid        NOT NULL,
  updated_by_membership_id  uuid        NOT NULL,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT content_items_pkey PRIMARY KEY (id),
  CONSTRAINT content_items_institution_offering_id_unique UNIQUE (institution_id, subject_offering_id, id),
  CONSTRAINT content_items_institution_fk
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE RESTRICT,
  CONSTRAINT content_items_institution_offering_fk
    FOREIGN KEY (institution_id, subject_offering_id)
    REFERENCES subject_offerings(institution_id, id) ON DELETE RESTRICT,
  CONSTRAINT content_items_institution_creator_fk
    FOREIGN KEY (institution_id, created_by_membership_id)
    REFERENCES institution_memberships(institution_id, id) ON DELETE RESTRICT,
  CONSTRAINT content_items_institution_updater_fk
    FOREIGN KEY (institution_id, updated_by_membership_id)
    REFERENCES institution_memberships(institution_id, id) ON DELETE RESTRICT,
  CONSTRAINT content_items_type_check
    CHECK (content_type IN ('file', 'url')),
  CONSTRAINT content_items_status_check
    CHECK (status IN ('draft', 'published', 'archived')),
  CONSTRAINT content_items_type_url_check
    CHECK (
      (content_type = 'url' AND external_url IS NOT NULL) OR
      (content_type = 'file' AND external_url IS NULL)
    ),
  CONSTRAINT content_items_title_length_check
    CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  CONSTRAINT content_items_url_length_check
    CHECK (external_url IS NULL OR char_length(external_url) <= 2048)
);
```

---

## 15. Attachment / File Metadata Schema

```sql
CREATE TABLE content_attachments (
  id                  uuid        NOT NULL DEFAULT gen_random_uuid(),
  institution_id      uuid        NOT NULL,
  subject_offering_id uuid        NOT NULL,
  content_item_id     uuid        NOT NULL,
  object_key          text        NOT NULL,
  original_filename   text        NOT NULL,
  mime_type           text        NOT NULL,
  byte_size           integer     NOT NULL,
  storage_state       text        NOT NULL DEFAULT 'pending_upload',
  upload_expires_at   timestamptz NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT content_attachments_pkey PRIMARY KEY (id),
  CONSTRAINT content_attachments_institution_item_unique UNIQUE (institution_id, content_item_id),
  CONSTRAINT content_attachments_object_key_unique UNIQUE (object_key),
  CONSTRAINT content_attachments_institution_fk
    FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE RESTRICT,
  CONSTRAINT content_attachments_institution_item_fk
    FOREIGN KEY (institution_id, subject_offering_id, content_item_id)
    REFERENCES content_items(institution_id, subject_offering_id, id) ON DELETE RESTRICT,
  CONSTRAINT content_attachments_state_check
    CHECK (storage_state IN ('pending_upload', 'ready', 'cleanup_pending')),
  CONSTRAINT content_attachments_byte_size_check
    CHECK (byte_size > 0 AND byte_size <= 52428800),
  CONSTRAINT content_attachments_filename_length_check
    CHECK (char_length(btrim(original_filename)) BETWEEN 1 AND 255),
  CONSTRAINT content_attachments_object_key_length_check
    CHECK (char_length(object_key) BETWEEN 1 AND 1024)
);
```

---

## 16. Composite Key / FK Strategy

### content_items FKs
| Name | Columns | References | On Delete |
|---|---|---|---|
| `content_items_institution_fk` | `(institution_id)` | `institutions(id)` | RESTRICT |
| `content_items_institution_offering_fk` | `(institution_id, subject_offering_id)` | `subject_offerings(institution_id, id)` | RESTRICT |
| `content_items_institution_creator_fk` | `(institution_id, created_by_membership_id)` | `institution_memberships(institution_id, id)` | RESTRICT |
| `content_items_institution_updater_fk` | `(institution_id, updated_by_membership_id)` | `institution_memberships(institution_id, id)` | RESTRICT |

### content_attachments FKs
| Name | Columns | References | On Delete |
|---|---|---|---|
| `content_attachments_institution_fk` | `(institution_id)` | `institutions(id)` | RESTRICT |
| `content_attachments_institution_item_fk` | `(institution_id, subject_offering_id, content_item_id)` | `content_items(institution_id, subject_offering_id, id)` | RESTRICT |

The attachment composite FK is backed by `content_items_institution_offering_id_unique` UNIQUE on the referenced columns.

---

## 17. Constraint Inventory

### content_items (11 constraints)
| # | Name | Type | Definition |
|---|---|---|---|
| 1 | `content_items_pkey` | PRIMARY KEY | `(id)` |
| 2 | `content_items_institution_offering_id_unique` | UNIQUE | `(institution_id, subject_offering_id, id)` |
| 3 | `content_items_institution_fk` | FOREIGN KEY | `(institution_id) → institutions(id)` |
| 4 | `content_items_institution_offering_fk` | FOREIGN KEY | `(institution_id, subject_offering_id) → subject_offerings(institution_id, id)` |
| 5 | `content_items_institution_creator_fk` | FOREIGN KEY | `(institution_id, created_by_membership_id) → institution_memberships(institution_id, id)` |
| 6 | `content_items_institution_updater_fk` | FOREIGN KEY | `(institution_id, updated_by_membership_id) → institution_memberships(institution_id, id)` |
| 7 | `content_items_type_check` | CHECK | `content_type IN ('file', 'url')` |
| 8 | `content_items_status_check` | CHECK | `status IN ('draft', 'published', 'archived')` |
| 9 | `content_items_type_url_check` | CHECK | URL/file consistency |
| 10 | `content_items_title_length_check` | CHECK | `char_length(btrim(title)) BETWEEN 1 AND 200` |
| 11 | `content_items_url_length_check` | CHECK | `external_url IS NULL OR char_length(external_url) <= 2048` |

### content_attachments (9 constraints)
| # | Name | Type | Definition |
|---|---|---|---|
| 1 | `content_attachments_pkey` | PRIMARY KEY | `(id)` |
| 2 | `content_attachments_institution_item_unique` | UNIQUE | `(institution_id, content_item_id)` |
| 3 | `content_attachments_object_key_unique` | UNIQUE | `(object_key)` |
| 4 | `content_attachments_institution_fk` | FOREIGN KEY | `(institution_id) → institutions(id)` |
| 5 | `content_attachments_institution_item_fk` | FOREIGN KEY | `(institution_id, subject_offering_id, content_item_id) → content_items(...)` |
| 6 | `content_attachments_state_check` | CHECK | `storage_state IN ('pending_upload', 'ready', 'cleanup_pending')` |
| 7 | `content_attachments_byte_size_check` | CHECK | `byte_size > 0 AND byte_size <= 52428800` |
| 8 | `content_attachments_filename_length_check` | CHECK | `char_length(btrim(original_filename)) BETWEEN 1 AND 255` |
| 9 | `content_attachments_object_key_length_check` | CHECK | `char_length(object_key) BETWEEN 1 AND 1024` |

### Totals
| Category | content_items | content_attachments | Total |
|---|---|---|---|
| PRIMARY KEY | 1 | 1 | **2** |
| UNIQUE | 1 | 2 | **3** |
| FOREIGN KEY | 4 | 2 | **6** |
| CHECK | 5 | 4 | **9** |
| **Constraints** | **11** | **9** | **20** |

---

## 18. Index Inventory

### content_items
| # | Name | Columns | Purpose |
|---|---|---|---|
| 1 | `content_items_institution_offering_status_idx` | `(institution_id, subject_offering_id, status)` | Filter by status within offering |
| 2 | `content_items_institution_offering_created_id_idx` | `(institution_id, subject_offering_id, created_at DESC, id DESC)` | Pagination + deterministic ordering |

### content_attachments
(No secondary non-unique indexes. The UNIQUE constraints `content_attachments_institution_item_unique` and `content_attachments_object_key_unique` each create an implicit index.)

**Total secondary indexes: 2**

### Grand Total: 20 constraints + 2 indexes = **22 database objects**

---

## 19. Storage Architecture Decision

### Decision: Supabase Storage Private Bucket

**Production provider**: Supabase Storage with private bucket.

**Implementation**: Built-in `fetch` (Node v24.16.0) against Supabase Storage REST API. No SDK dependency.

**Dependency delta**: +0 production, +0 development.

### Environment Variables
| Variable | Status | File to Modify |
|---|---|---|
| `SUPABASE_URL` | Existing (JWT issuer) | None |
| `SUPABASE_SERVICE_ROLE_KEY` | Must be added | `.env.example` (add), env validation (add) |
| `SUPABASE_STORAGE_BUCKET` | Must be added | `.env.example` (add, default: `'content'`), env validation (add) |

### StorageAdapter Interface
```typescript
interface StorageAdapter {
  createSignedUploadUrl(params: {
    bucket: string;
    objectKey: string;
    contentType: string;
    upsert: false;
  }): Promise<{ uploadUrl: string; expiresAt: string; requiredHeaders: Record<string, string> }>;

  createSignedDownloadUrl(params: {
    bucket: string;
    objectKey: string;
  }): Promise<{ url: string; expiresAt: string }>;

  deleteObject(params: {
    bucket: string;
    objectKey: string;
  }): Promise<{ deleted: boolean }>;

  statObject(params: {
    bucket: string;
    objectKey: string;
  }): Promise<{ size: number; contentType: string | null }>;
}
```

### Bucket Provisioning (Deployment Prerequisite)

Bucket setup is NOT migration 0017 and NOT runtime code. It is a one-time idempotent deployment/setup step.

**Frozen mechanism**: Idempotent API-side/deployment setup script using Supabase Storage HTTP API with server-side service-role credentials.

**Frozen script location**: `packages/database/setup-content-storage.mjs`
(Located alongside existing `packages/database/migrate.mjs` — consistent with repository `.mjs` script convention.)

The script must:
- Read `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` from environment
- Create bucket `SUPABASE_STORAGE_BUCKET` if absent
- If bucket exists, inspect/update configuration
- Enforce `public = false`
- Enforce `file_size_limit = 52428800` bytes
- Enforce the exact Content MIME allowlist (§25)
- Never expose service-role credentials to Web
- Fail deployment/setup if configuration cannot be verified

**Verification gate**: Before Content production readiness, script output must confirm bucket state matches specification.

V1 implementation: `SupabaseStorageAdapter` using built-in `fetch`. Test adapter: in-memory or local filesystem.

---

## 20. Storage Provider Boundary

### Responsibilities
| Operation | Responsibility |
|---|---|
| `createSignedUploadUrl` | Generate signed upload URL for exact object key, upsert=false |
| `createSignedDownloadUrl` | Generate signed download URL for exact object key |
| `deleteObject` | Remove object; idempotent (object deleted OR already absent = success) |
| `statObject` | Get object metadata (size, contentType) for confirmation |

### NOT Exposed
- Provider-specific types, bucket names, credentials, signed URL internals beyond adapter-normalized result

---

## 21. Object Key Strategy

### Path Format
```
content/{institutionId}/{subjectOfferingId}/{contentItemId}/{attachmentId}.{ext}
```

### Rules
- Server-generated UUIDs, no user-controlled path components
- Extension derived from validated MIME type
- `object_key` immutable after creation
- Enforced by `content_attachments_object_key_unique` UNIQUE constraint

### Extension Mapping
| MIME Type | Extension |
|---|---|
| application/pdf | .pdf |
| application/msword | .doc |
| application/vnd.openxmlformats-officedocument.wordprocessingml.document | .docx |
| application/vnd.ms-powerpoint | .ppt |
| application/vnd.openxmlformats-officedocument.presentationml.presentation | .pptx |
| application/vnd.ms-excel | .xls |
| application/vnd.openxmlformats-officedocument.spreadsheetml.sheet | .xlsx |
| image/png | .png |
| image/jpeg | .jpg |
| image/gif | .gif |
| audio/mpeg | .mp3 |
| audio/wav | .wav |

---

## 22. Upload Flow

### Canonical Direct-Upload Workflow
```
1. Client creates draft ContentItem
   POST management offerings/:subjectOfferingId/items
   → 201 ContentItem

2. Client requests attachment reservation
   POST management items/:contentItemId/attachment
   Body: { originalFilename, mimeType, byteSize }
   Transaction: SO → ContentItem → TA (scoped) → INSERT attachment
   COMMIT
   (obtain signed URL OUTSIDE transaction)

3. Client uploads directly to Supabase Storage
   PUT {uploadUrl}
   Content-Type: {mimeType}
   Body: <file binary>
   → file stored

4. Client confirms upload
   statObject OUTSIDE DB transaction
   BEGIN transaction:
     SO → ContentItem → TA (scoped) → Attachment FOR UPDATE
     Verify: not expired, storage_state = pending_upload, item still draft
     Verify: provider byte_size matches reservation
     SET storage_state = ready
   COMMIT
   → 200 ContentAttachment

5. Client publishes
   POST management items/:contentItemId/publish
   → 200 ContentItem
```

### Confirmation Flow — Canonical Order (Frozen)

```
A. Load attachment reservation identity (read-only, no locks)
B. If clearly expired (upload_expires_at <= now()):
   Run short transaction:
     SO → ContentItem → TA (if scoped) → Attachment FOR UPDATE
     Re-check expiry and state transactionally
     If still pending_upload + expired:
       SET storage_state = 'cleanup_pending'
     COMMIT
   Return CONTENT_UPLOAD_EXPIRED.
   (Early exit — skips remote I/O for obvious expiry.)

C. statObject OUTSIDE any DB transaction.
D. Begin normal confirmation transaction.
E. Lock: SO → ContentItem → TA (scoped) → Attachment FOR UPDATE.
F. Re-check expiry.
   If it became expired between statObject and lock:
     SET storage_state = 'cleanup_pending'
     COMMIT
     Return CONTENT_UPLOAD_EXPIRED.
G. Verify: storage_state = pending_upload, item still draft, provider byte_size matches.
H. If provider Content-Type metadata present: must equal reserved mime_type.
I. SET storage_state = 'ready'.
J. Commit.
```

**MUST NOT merely throw and leave an expired row as `pending_upload`.** Expired rows MUST transition to `cleanup_pending` transactionally before returning `CONTENT_UPLOAD_EXPIRED`.

**NO Storage REST call while row locks are held.**

---

## 23. Upload State Machine

### Persisted DB States
| State | DB Value | Entry Condition | Outgoing Transitions | Publishable |
|---|---|---|---|---|
| Pending Upload | `pending_upload` | Attachment row created, signed URL issued | `ready`, `cleanup_pending` | No |
| Ready | `ready` | Confirm endpoint verifies object | None (terminal) | Yes |
| Cleanup Pending | `cleanup_pending` | Expired reservation, archived draft, or signing failure compensation | None (terminal) | No |

### State Diagram (NOT linear)
```
pending_upload ──── ready (terminal)
       │
       └──────── cleanup_pending (terminal)
```

`ready` does NOT transition to `cleanup_pending`. `pending_upload` can transition to either `ready` (on successful confirmation) or `cleanup_pending` (on expiry, archive, or signing failure). Both `ready` and `cleanup_pending` are terminal states.

### Expiry
- **Upload reservation TTL**: 2 hours (matches Supabase signed upload URL provider expiry)
- `upload_expires_at` = `now() + interval '2 hours'` at INSERT time
- **Download signed URL TTL**: 15 minutes

### Reservation Retry Semantics
| Existing State | Action |
|---|---|
| `ready` | Reject with `CONTENT_ATTACHMENT_EXISTS` |
| `pending_upload` NOT expired | Reject with `CONTENT_ATTACHMENT_EXISTS` (existing attempt may still complete) |
| `pending_upload` EXPIRED | Transition to `cleanup_pending`; provider cleanup; only after cleanup succeeds may a new reservation be inserted |
| `cleanup_pending` | Do NOT delete DB row or create new reservation until provider object cleanup succeeds |

---

## 24. Upload Validation

### At Reservation Time
| Check | Rule | Error |
|---|---|---|
| Content type | Must be 'file' | `CONTENT_ITEM_STATE_INVALID` |
| Item status | Must be 'draft' | `CONTENT_ITEM_STATE_INVALID` |
| MIME type | Must be in allowlist | `CONTENT_FILE_TYPE_UNSUPPORTED` |
| byteSize | 1 ≤ byteSize ≤ 52428800 | `CONTENT_FILE_TOO_LARGE` |
| Existing attachment | Only one per ContentItem | `CONTENT_ATTACHMENT_EXISTS` |

### At Confirmation Time (statObject BEFORE locks)
| Check | Rule | Error |
|---|---|---|
| Reservation not expired | `upload_expires_at > now()` | `CONTENT_UPLOAD_EXPIRED` |
| Storage state | Must be 'pending_upload' | `CONTENT_UPLOAD_STATE_INVALID` |
| Object exists | Provider statObject succeeds | `CONTENT_STORAGE_OBJECT_MISSING` |
| Byte size | Provider-reported size matches reservation byte_size | `CONTENT_UPLOAD_SIZE_MISMATCH` |
| Content-Type metadata | If provider metadata present: must equal reserved mime_type | `CONTENT_UPLOAD_TYPE_MISMATCH` |

### Expiry Handling (Frozen)
If reservation is expired at confirmation time (step B or step F of §22):
1. Transactionally set `storage_state = 'cleanup_pending'`
2. Return `CONTENT_UPLOAD_EXPIRED`
3. Expired row MUST NOT remain as `pending_upload`

### Defense-in-Depth (three layers)
1. API validates declared `byteSize` at reservation (≤ 50 MB)
2. Private bucket `fileSizeLimit = 50 MB` rejects oversized uploads at provider level
3. Provider `statObject` verification at confirmation

---

## 25. MIME / File-Type Policy

### Allowed MIME Types
| Category | Types |
|---|---|
| Documents | application/pdf, application/msword, application/vnd.openxmlformats-officedocument.wordprocessingml.document, application/vnd.ms-powerpoint, application/vnd.openxmlformats-officedocument.presentationml.presentation, application/vnd.ms-excel, application/vnd.openxmlformats-officedocument.spreadsheetml.sheet |
| Images | image/png, image/jpeg, image/gif |
| Audio | audio/mpeg, audio/wav |

### Rejected
- video/*, application/zip, application/x-executable, application/x-msdownload, text/html, text/javascript, any MIME not in allowlist

### Verification Semantics (V1)
- API validates requested MIME against exact allowlist at reservation
- Private bucket has same `allowedMimeTypes` restriction
- Upload sends expected Content-Type header
- At confirmation: if provider Content-Type metadata is present, it MUST equal the reserved `mime_type`; if provider metadata omits Content-Type, V1 does not perform deep sniffing and confirmation may rely on bucket allowlist + reserved MIME
- No magic-byte sniffing, no ZIP introspection, no DOCX/PPTX/XLSX deep inspection

### MIME Mismatch Error
If provider Content-Type metadata is present and does not match reserved `mime_type`, confirmation fails with `CONTENT_UPLOAD_TYPE_MISMATCH` (HTTP 409). This is an explicit upload-metadata mismatch error distinct from size mismatch.

---

## 26. File-Size Policy

| Limit | Value |
|---|---|
| Max file size | 50 MB (52428800 bytes) |
| Min file size | 1 byte |
| Max filename length | 255 chars |
| Max title length | 200 chars |
| Max description length | 2000 chars |
| Max URL length | 2048 chars |
| Max object_key length | 1024 chars |

---

## 27. Download / Open Flow

### Authorization Chain (Student)
```
1. requireIdentity → verify JWT
2. requireTenant → resolve institution
3. requireAuthorization → resolve permissions
4. requirePermission("content.read")
5. Load ContentItem by ID (institution-scoped)
6. Verify enrollment + status IN ('active', 'completed')
7. Verify contentItem.status = 'published'
8. Verify attachment exists with storage_state = 'ready'
9. Generate signed download URL via StorageAdapter (15 min TTL)
10. Return { url, expiresAt }
```

### Authorization Chain (Management)
```
1. requireIdentity → verify JWT
2. requireTenant → resolve institution
3. requireAuthorization → resolve permissions
4. requirePermission("content.manage")
5. Load ContentItem by ID (institution-scoped)
6. Verify: current TeachingAssignment for the SubjectOffering OR broad academics.manage
7. Verify content_type = 'file'
8. Verify attachment exists with storage_state = 'ready'
9. Generate signed download URL via StorageAdapter (15 min TTL)
10. Return { url, expiresAt }
```

Management can download files from draft, published, OR archived items (any status).

### Response
```json
{
  "success": true,
  "data": {
    "url": "https://...",
    "expiresAt": "2026-09-11T12:00:00Z"
  }
}
```

### URL Material Access
For published URL ContentItems, the student list/detail response includes `externalUrl`. Web opens it with `rel="noopener noreferrer"`. No separate `/open` endpoint.

---

## 28. Signed Access Policy

### Upload
- API generates signed upload URL via `StorageAdapter.createSignedUploadUrl(...)`
- Provider TTL: 2 hours
- Unique `object_key`; signed upload authorization created with `upsert: false`
- V1 never requests overwrite/upsert behavior
- Client sends frozen `requiredHeaders`: `Content-Type` (reserved MIME) + `x-upsert: "false"`

### Download
- API generates signed download URL via `StorageAdapter.createSignedDownloadUrl(...)`
- TTL: 15 minutes
- Never persisted in PostgreSQL

---

## 29. Delete / Cleanup Semantics

### No HTTP DELETE
V1 has no `DELETE /content/:id` endpoint. Archive is the only removal lifecycle action.

### Archive Behavior
- Sets `content_items.status = 'archived'`
- If attachment `storage_state = 'pending_upload'`: set to `cleanup_pending` in same transaction
- If attachment `storage_state = 'ready'`: no change to attachment (historical staff visibility)
- Does NOT delete storage objects directly

### Cleanup Mechanism
- **Expired reservations**: Confirmation attempt after `upload_expires_at` transitions attachment to `cleanup_pending` transactionally (§22 frozen expiry behavior), then returns `CONTENT_UPLOAD_EXPIRED`. Attachment stays `cleanup_pending`.
- **Archived drafts**: Pending upload attachments become `cleanup_pending`.
- **Cleanup execution**: Subsequent API actions detect `cleanup_pending` attachments and attempt provider delete via `StorageAdapter.deleteObject`. `deleteObject` is idempotent: object deleted OR object already absent/not-found both count as success. Only real provider failure prevents DB cleanup.
- **Cleanup flow**: Provider delete success → short transaction → lock/re-check same cleanup_pending attachment → delete attachment row → new reservation may be created afterward.
- **Replacement after cleanup**: Only after provider delete succeeds may a new reservation be inserted. Old DB row is deleted first.
- **No background workers.** Cleanup is lazy, triggered by API operations.

---

## 30. Storage Failure Recovery

| Failure | Outcome | Recovery |
|---|---|---|
| createSignedUploadUrl fails | Compensating transaction sets `cleanup_pending`; error returned | Client retries reservation |
| Client upload to signed URL fails | Attachment stays `pending_upload` | Client retries with new reservation if expired |
| createSignedDownloadUrl fails | Returns `CONTENT_STORAGE_UNAVAILABLE` (HTTP 503) | Retry |
| deleteObject fails during cleanup | Orphan object remains; row stays `cleanup_pending` | Retry on next API access |
| deleteObject returns "not found" | Counts as success; DB row deleted | Cleanup complete |
| statObject fails during confirmation | Returns `CONTENT_STORAGE_UNAVAILABLE` (HTTP 503) | Client retries confirmation |
| Object metadata Content-Type mismatches reservation | 409 `CONTENT_UPLOAD_TYPE_MISMATCH`, confirmation rejected | Client re-uploads |
| Byte size mismatches reservation | 409 `CONTENT_UPLOAD_SIZE_MISMATCH`, confirmation rejected | Client re-uploads |
| Storage unavailable | `CONTENT_STORAGE_UNAVAILABLE` (HTTP 503) | Retry after recovery |
| DB transaction fails after signed URL issued | Signed URL unused, expires naturally | Attachment cleaned up on expiry |

---

## 31. Exact API Route Inventory

### Student Routes (`/api/v1/content/student`)
| # | Method | Path | Permission |
|---|---|---|---|
| 1 | GET | `/api/v1/content/student/offerings` | `content.read` |
| 2 | GET | `/api/v1/content/student/offerings/:subjectOfferingId/items` | `content.read` |
| 3 | GET | `/api/v1/content/student/items/:contentItemId` | `content.read` |
| 4 | GET | `/api/v1/content/student/items/:contentItemId/download` | `content.read` |

### Management Routes (`/api/v1/content/management`)
| # | Method | Path | Permission |
|---|---|---|---|
| 5 | GET | `/api/v1/content/management/offerings` | `content.manage` |
| 6 | GET | `/api/v1/content/management/offerings/:subjectOfferingId/items` | `content.manage` |
| 7 | POST | `/api/v1/content/management/offerings/:subjectOfferingId/items` | `content.manage` |
| 8 | GET | `/api/v1/content/management/items/:contentItemId` | `content.manage` |
| 9 | PATCH | `/api/v1/content/management/items/:contentItemId` | `content.manage` |
| 10 | POST | `/api/v1/content/management/items/:contentItemId/publish` | `content.manage` |
| 11 | POST | `/api/v1/content/management/items/:contentItemId/archive` | `content.manage` |
| 12 | POST | `/api/v1/content/management/items/:contentItemId/attachment` | `content.manage` |
| 13 | POST | `/api/v1/content/management/items/:contentItemId/attachment/confirm` | `content.manage` |
| 14 | GET | `/api/v1/content/management/items/:contentItemId/download` | `content.manage` |

**Total: 14 routes** (4 student + 10 management).

---

## 32. Student API Contracts

### GET /api/v1/content/student/offerings
**Permission**: `content.read`
**Resource policy**: Enrolled student (status IN ('active', 'completed'))
**Params**: none
**Query**: `?limit=<int 1-100>&offset=<int ≥ 0>` (defaults: limit=20, offset=0)

**Success 200**:
```json
{
  "success": true,
  "data": {
    "offerings": [
      {
        "subjectOfferingId": "uuid",
        "subjectName": "string",
        "termName": "string",
        "publishedCount": 3
      }
    ],
    "limit": 20,
    "offset": 0,
    "hasMore": false
  }
}
```

**Response fields**: `offerings` (array of `StudentContentOfferingSummary`), `limit` (integer), `offset` (integer), `hasMore` (boolean).

**`StudentContentOfferingSummary`**: `subjectOfferingId` (uuid), `subjectName` (string), `termName` (string), `publishedCount` (integer ≥ 0).

**Pagination**: Bounded. Returns at most `limit` offerings using `limit+1 hasMore` pattern. Default limit 20, max 100.

**Domain errors**: none (empty array if no enrollments).

---

### GET /api/v1/content/student/offerings/:subjectOfferingId/items
**Permission**: `content.read`
**Params**: `subjectOfferingId` (uuid)
**Query**: `?limit=<int 1-100>&offset=<int ≥ 0>` (defaults: limit=20, offset=0)

**Success 200**:
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "uuid",
        "title": "string",
        "description": "string | null",
        "contentType": "file | url",
        "externalUrl": "string | null",
        "createdAt": "iso8601"
      }
    ],
    "limit": 20,
    "offset": 0,
    "hasMore": false
  }
}
```

**Response fields**: `items` (array), `limit` (integer), `offset` (integer), `hasMore` (boolean).

**Item fields**: `id` (uuid), `title` (string 1-200), `description` (string|null), `contentType` (`"file"` | `"url"`), `externalUrl` (string for url items, null for file items), `createdAt` (iso8601).

**Domain errors**:
| Code | HTTP | Trigger |
|---|---|---|
| `CONTENT_OFFERING_NOT_FOUND` | 404 | Offering not found or student not enrolled |

---

### GET /api/v1/content/student/items/:contentItemId
**Permission**: `content.read`
**Params**: `contentItemId` (uuid)
**Query**: none

**Success 200**:
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "subjectOfferingId": "uuid",
    "title": "string",
    "description": "string | null",
    "contentType": "file | url",
    "externalUrl": "string | null",
    "status": "published",
    "createdAt": "iso8601",
    "updatedAt": "iso8601"
  }
}
```

**Response fields**: `id`, `subjectOfferingId`, `title`, `description`, `contentType`, `externalUrl`, `status` (always `"published"` for students), `createdAt`, `updatedAt`.

**Domain errors**:
| Code | HTTP | Trigger |
|---|---|---|
| `CONTENT_ITEM_NOT_FOUND` | 404 | Item not found, not enrolled, or not published |

---

### GET /api/v1/content/student/items/:contentItemId/download
**Permission**: `content.read`
**Params**: `contentItemId` (uuid)
**Query**: none

**Success 200**:
```json
{
  "success": true,
  "data": {
    "url": "https://...",
    "expiresAt": "2026-09-11T12:00:00Z"
  }
}
```

**Response fields**: `url` (string, signed download URL, 15 min TTL), `expiresAt` (ISO 8601 timestamp).

**Domain errors**:
| Code | HTTP | Trigger |
|---|---|---|
| `CONTENT_ITEM_NOT_FOUND` | 404 | Item not found, not enrolled, not published, or not file type |
| `CONTENT_ITEM_STATE_INVALID` | 409 | Attachment not in `ready` state |

---

## 33. Manager API Contracts

### GET /api/v1/content/management/offerings
**Permission**: `content.manage`
**Resource policy**: current TeachingAssignment for offering OR broad `academics.manage`
**Params**: none
**Query**: `?limit=<int 1-100>&offset=<int ≥ 0>` (defaults: limit=20, offset=0)

**Success 200**:
```json
{
  "success": true,
  "data": {
    "offerings": [
      {
        "subjectOfferingId": "uuid",
        "subjectName": "string",
        "termName": "string",
        "totalCount": 5,
        "draftCount": 2,
        "publishedCount": 2,
        "archivedCount": 1
      }
    ],
    "limit": 20,
    "offset": 0,
    "hasMore": false
  }
}
```

**Response fields**: `offerings` (array of `ManagerContentOfferingSummary`), `limit` (integer), `offset` (integer), `hasMore` (boolean).

**`ManagerContentOfferingSummary`**: `subjectOfferingId`, `subjectName`, `termName`, `totalCount` (integer), `draftCount`, `publishedCount`, `archivedCount`.

**Pagination**: Bounded. Returns at most `limit` offerings using `limit+1 hasMore` pattern. Default limit 20, max 100.

**Domain errors**: none (empty array if no TA and not broad).

---

### GET /api/v1/content/management/offerings/:subjectOfferingId/items
**Permission**: `content.manage`
**Params**: `subjectOfferingId` (uuid)
**Query**: `?limit=<int 1-100>&offset=<int ≥ 0>&status=<draft|published|archived>` (defaults: limit=20, offset=0)

**Success 200**:
```json
{
  "success": true,
  "data": {
    "items": [
      {
        "id": "uuid",
        "title": "string",
        "description": "string | null",
        "contentType": "file | url",
        "status": "draft | published | archived",
        "createdAt": "iso8601",
        "updatedAt": "iso8601"
      }
    ],
    "limit": 20,
    "offset": 0,
    "hasMore": false
  }
}
```

**Response fields**: `items` (array), `limit` (integer), `offset` (integer), `hasMore` (boolean).

**Item fields**: `id`, `title`, `description`, `contentType`, `status`, `createdAt`, `updatedAt`.

**Domain errors**:
| Code | HTTP | Trigger |
|---|---|---|
| `CONTENT_OFFERING_NOT_FOUND` | 404 | Offering not found or caller has no TA/broad |

---

### POST /api/v1/content/management/offerings/:subjectOfferingId/items
**Permission**: `content.manage`
**Params**: `subjectOfferingId` (uuid)
**Body**:
```json
{
  "contentType": "file",
  "title": "string (1-200)",
  "description": "string (0-2000) | null"
}
```
OR
```json
{
  "contentType": "url",
  "title": "string (1-200)",
  "description": "string (0-2000) | null",
  "externalUrl": "string (https, ≤2048)"
}
```

**Success 201**: Returns `ManagerContentItem` (§36 canonical shape).

**Response fields**: `id`, `subjectOfferingId`, `title`, `description`, `contentType`, `externalUrl`, `status` (always `"draft"`), `attachment` (null for both url and new file items before reservation), `createdAt`, `updatedAt`.

**Domain errors**:
| Code | HTTP | Trigger |
|---|---|---|
| `CONTENT_OFFERING_NOT_FOUND` | 404 | Offering not found or caller has no TA/broad |

---

### GET /api/v1/content/management/items/:contentItemId
**Permission**: `content.manage`
**Params**: `contentItemId` (uuid)
**Query**: none

**Success 200**: Returns `ManagerContentItem` (§36 canonical shape).

**Response fields**: `id`, `subjectOfferingId`, `title`, `description`, `contentType`, `externalUrl`, `status`, `attachment` (null for url items; object with `id`, `originalFilename`, `mimeType`, `byteSize`, `storageState`, `uploadExpiresAt` for file items with attachment row), `createdAt`, `updatedAt`.

**Domain errors**:
| Code | HTTP | Trigger |
|---|---|---|
| `CONTENT_ITEM_NOT_FOUND` | 404 | Item not found or caller has no TA/broad for the offering |

---

### PATCH /api/v1/content/management/items/:contentItemId
**Permission**: `content.manage`
**Params**: `contentItemId` (uuid)
**Body** (partial, all fields optional):
```json
{
  "title": "string (1-200)",
  "description": "string (0-2000) | null",
  "externalUrl": "string (https, ≤2048)"
}
```

**Field rules**:
- `title`: optional, NOT nullable. If provided, must be 1-200 chars.
- `description`: optional, nullable. Set to null to clear. If provided, max 2000 chars.
- `externalUrl`: optional, NOT nullable. HTTPS only, max 2048 chars. Only editable when `status = 'draft'` AND `content_type = 'url'`. Cannot be cleared to null.
- `contentType`: IMMUTABLE (not accepted in body)
- `subjectOfferingId`: IMMUTABLE (not accepted in body)

**Success 200**: Returns `ManagerContentItem` (§36 canonical shape).

**Domain errors**:
| Code | HTTP | Trigger |
|---|---|---|
| `CONTENT_ITEM_NOT_FOUND` | 404 | Item not found or caller has no TA/broad |
| `CONTENT_ITEM_STATE_INVALID` | 409 | Lifecycle transition not allowed (e.g., published item) |
| `CONTENT_URL_IMMUTABLE` | 409 | Patching externalUrl on non-draft or file-type item |

---

### POST /api/v1/content/management/items/:contentItemId/publish
**Permission**: `content.manage`
**Params**: `contentItemId` (uuid)
**Body**: `z.object({}).strict()` (empty)

**Success 200**: Returns `ManagerContentItem` (§36 canonical shape).

**Domain errors**:
| Code | HTTP | Trigger |
|---|---|---|
| `CONTENT_ITEM_NOT_FOUND` | 404 | Item not found or caller has no TA/broad |
| `CONTENT_ITEM_STATE_INVALID` | 409 | Item not in draft state, or file item without ready attachment |

---

### POST /api/v1/content/management/items/:contentItemId/archive
**Permission**: `content.manage`
**Params**: `contentItemId` (uuid)
**Body**: `z.object({}).strict()` (empty)

**Success 200**: Returns `ManagerContentItem` (§36 canonical shape).

**Domain errors**:
| Code | HTTP | Trigger |
|---|---|---|
| `CONTENT_ITEM_NOT_FOUND` | 404 | Item not found or caller has no TA/broad |
| `CONTENT_ITEM_STATE_INVALID` | 409 | Item already archived (terminal) |

---

### POST /api/v1/content/management/items/:contentItemId/attachment
**Permission**: `content.manage`
**Params**: `contentItemId` (uuid)
**Body**:
```json
{
  "originalFilename": "string (1-255)",
  "mimeType": "application/pdf",
  "byteSize": 12345
}
```

**Success 201**:
```json
{
  "success": true,
  "data": {
    "attachmentId": "uuid",
    "uploadUrl": "https://...",
    "expiresAt": "2026-09-11T14:00:00Z",
    "requiredHeaders": {
      "Content-Type": "application/pdf"
    }
  }
}
```

**Response fields**: `attachmentId` (uuid), `uploadUrl` (exact provider-authorized upload endpoint), `expiresAt` (ISO 8601, 2-hour TTL), `requiredHeaders` (object containing the exact headers the client must send with the PUT request). No service-role credential. No arbitrary browser-provided object path. `upsert` is false. `object_key` is NOT exposed (encapsulated in `uploadUrl`).

**`requiredHeaders` freeze**: The V1 signed-upload PUT requires exactly:
```json
{
  "Content-Type": "<reserved mime_type>",
  "x-upsert": "false"
}
```
The browser must send BOTH. No service-role credential. No `Authorization` header. No browser-selected object key. The signed upload token remains encapsulated by `uploadUrl`.

**Domain errors**:
| Code | HTTP | Trigger |
|---|---|---|
| `CONTENT_ITEM_NOT_FOUND` | 404 | Item not found or caller has no TA/broad |
| `CONTENT_ITEM_STATE_INVALID` | 409 | Item not in draft state or not file type |
| `CONTENT_FILE_TOO_LARGE` | 400 | byteSize > 52428800 |
| `CONTENT_FILE_TYPE_UNSUPPORTED` | 400 | MIME not in allowlist |
| `CONTENT_ATTACHMENT_EXISTS` | 409 | Attachment already exists for this ContentItem |
| `CONTENT_STORAGE_UNAVAILABLE` | 503 | Provider signing failed |

---

### POST /api/v1/content/management/items/:contentItemId/attachment/confirm
**Permission**: `content.manage`
**Params**: `contentItemId` (uuid)
**Body**: `z.object({}).strict()` (empty)

**Success 200**:
```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "contentItemId": "uuid",
    "originalFilename": "string",
    "mimeType": "string",
    "byteSize": 12345,
    "storageState": "ready",
    "createdAt": "iso8601"
  }
}
```

**Domain errors**:
| Code | HTTP | Trigger |
|---|---|---|
| `CONTENT_ITEM_NOT_FOUND` | 404 | Item not found or caller has no TA/broad |
| `CONTENT_UPLOAD_EXPIRED` | 409 | Reservation expired (attachment transactionally moved to `cleanup_pending` per §22 frozen expiry) |
| `CONTENT_UPLOAD_STATE_INVALID` | 409 | Attachment not in `pending_upload` state |
| `CONTENT_STORAGE_OBJECT_MISSING` | 409 | Object not found in storage |
| `CONTENT_UPLOAD_SIZE_MISMATCH` | 409 | Provider byte size ≠ reservation byte_size |
| `CONTENT_UPLOAD_TYPE_MISMATCH` | 409 | Provider Content-Type ≠ reserved mime_type (when provider metadata present) |
| `CONTENT_STORAGE_UNAVAILABLE` | 503 | Provider statObject failed |

---

### GET /api/v1/content/management/items/:contentItemId/download
**Permission**: `content.manage`
**Params**: `contentItemId` (uuid)
**Query**: none

**Success 200**:
```json
{
  "success": true,
  "data": {
    "url": "https://...",
    "expiresAt": "2026-09-11T12:00:00Z"
  }
}
```

**Response fields**: `url` (signed download URL, 15 min TTL), `expiresAt` (ISO 8601).

**Resource policy**: current TeachingAssignment for the offering OR broad `academics.manage`. Draft/published/archived ALL readable to authorized management staff.

**Domain errors**:
| Code | HTTP | Trigger |
|---|---|---|
| `CONTENT_ITEM_NOT_FOUND` | 404 | Item not found or caller has no TA/broad |
| `CONTENT_ITEM_STATE_INVALID` | 409 | Attachment not in `ready` state (content_type=file required) |

---

## 34. Upload API Contracts

See §33 for exact request/response schemas.

### Signed Upload Authorization Result (Adapter Normalized)
The `StorageAdapter.createSignedUploadUrl` returns:
```typescript
{
  uploadUrl: string;     // exact provider-authorized upload endpoint
  expiresAt: string;     // ISO 8601, 2-hour TTL
  requiredHeaders: Record<string, string>;  // { "Content-Type": "<mime>", "x-upsert": "false" }
}
```

The `requiredHeaders` object is frozen for V1:
- `Content-Type`: set to the reserved MIME type
- `x-upsert`: `"false"` — V1 never requests overwrite/upsert behavior

The API maps this to the route response:
```typescript
{
  attachmentId: string;  // DB row ID
  uploadUrl: string;     // from adapter — fully encodes all provider authorization
  expiresAt: string;     // from adapter
  requiredHeaders: Record<string, string>;  // from adapter — { Content-Type, x-upsert }
}
```

The client performs:
```
PUT {uploadUrl}
Content-Type: <reserved mime_type>
x-upsert: false
Body: <file binary>
```

No additional headers or service-role credentials are needed. The StorageAdapter provider-specific mechanics (token as query parameter, etc.) remain encapsulated inside `uploadUrl`. The browser does not guess provider mechanics.

---

## 35. Request Contract Inventory

### Shared Zod Schemas (packages/shared/src/schemas/content.schema.ts)

| Schema | Used By |
|---|---|
| `createContentRequestSchema` | POST management items |
| `patchContentRequestSchema` | PATCH management items |
| `createContentAttachmentReservationRequestSchema` | POST management attachment |
| `confirmContentAttachmentRequestSchema` | POST management confirm |
| `listStudentOfferingsQuerySchema` | GET student offerings |
| `listStudentContentQuerySchema` | GET student items |
| `listManagementOfferingsQuerySchema` | GET management offerings |
| `listManagementContentQuerySchema` | GET management items |
| `contentItemIdParamsSchema` | GET/PATCH/POST items/:id |
| `subjectOfferingIdParamsSchema` | GET/POST offerings/:id/items |

### createContentRequestSchema (discriminated union)
```typescript
const fileContentSchema = z.object({
  contentType: z.literal("file"),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  externalUrl: z.null().optional(),
});

const urlContentSchema = z.object({
  contentType: z.literal("url"),
  title: z.string().min(1).max(200),
  description: z.string().max(2000).nullable().optional(),
  externalUrl: httpsUrl.max(2048),
});

export const createContentRequestSchema = z.discriminatedUnion("contentType", [
  fileContentSchema,
  urlContentSchema,
]);
```

### patchContentRequestSchema
```typescript
export const patchContentRequestSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).nullable().optional(),
  externalUrl: httpsUrl.max(2048).optional(),
}).strict();
```

**Field rules**:
- `title`: optional, NOT nullable
- `description`: optional, nullable (set to null to clear)
- `externalUrl`: optional, NOT nullable. HTTPS only, max 2048 chars. Cannot be cleared to null. Only valid for `content_type = 'url'` + `status = 'draft'` (enforced in service layer, not Zod).

### HTTPS Enforcement
```typescript
const httpsUrl = z.string().refine(
  (val) => {
    try {
      return new URL(val).protocol === "https:";
    } catch {
      return false;
    }
  },
  { message: "URL must use HTTPS protocol" }
);
```

Enforces: syntactically valid URL AND `protocol === "https:"`. Does NOT reject `https://localhost` (no hostname restrictions in V1).

### Shared Pagination Query Schemas

```typescript
const limitParam = z.coerce.number().int().min(1).max(100).default(20);
const offsetParam = z.coerce.number().int().min(0).default(0);

export const listStudentOfferingsQuerySchema = z.object({
  limit: limitParam,
  offset: offsetParam,
});

export const listManagementOfferingsQuerySchema = z.object({
  limit: limitParam,
  offset: offsetParam,
});

export const listStudentContentQuerySchema = z.object({
  limit: limitParam,
  offset: offsetParam,
});

export const listManagementContentQuerySchema = z.object({
  limit: limitParam,
  offset: offsetParam,
  status: z.enum(["draft", "published", "archived"]).optional(),
});
```

### createContentAttachmentReservationRequestSchema
```typescript
export const createContentAttachmentReservationRequestSchema = z.object({
  originalFilename: z.string().trim().min(1).max(255),
  mimeType: z.enum([
    "application/pdf",
    "application/msword",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "application/vnd.ms-powerpoint",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "application/vnd.ms-excel",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "image/png",
    "image/jpeg",
    "image/gif",
    "audio/mpeg",
    "audio/wav",
  ]),
  byteSize: z.number().int().min(1).max(52428800),
});
```

### confirmContentAttachmentRequestSchema
```typescript
export const confirmContentAttachmentRequestSchema = z.object({}).strict();
```

---

## 36. Response Contract Inventory

### Success Envelope
```json
{ "success": true, "data": { ... } }
```

### Error Envelope
```json
{ "success": false, "error": { "code": "string", "message": "string" } }
```

### Validation Error Envelope
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "path": "string", "message": "string" }]
  }
}
```

### ManagerContentItem (Canonical — used by all 5 manager mutation/detail routes)

Returned by: POST create, GET detail, PATCH, POST publish, POST archive.

```json
{
  "id": "uuid",
  "subjectOfferingId": "uuid",
  "title": "string",
  "description": "string | null",
  "contentType": "file | url",
  "externalUrl": "string | null",
  "status": "draft | published | archived",
  "attachment": null | {
    "id": "uuid",
    "originalFilename": "string",
    "mimeType": "string",
    "byteSize": 12345,
    "storageState": "pending_upload | ready | cleanup_pending",
    "uploadExpiresAt": "iso8601"
  },
  "createdAt": "iso8601",
  "updatedAt": "iso8601"
}
```

| Field | Type | Notes |
|---|---|---|
| `id` | uuid | ContentItem ID |
| `subjectOfferingId` | uuid | Subject offering |
| `title` | string | 1-200 chars |
| `description` | string \| null | Max 2000 chars, nullable |
| `contentType` | `"file"` \| `"url"` | Immutable |
| `externalUrl` | string \| null | For url items only; null for file items |
| `status` | `"draft"` \| `"published"` \| `"archived"` | Lifecycle |
| `attachment` | object \| null | null for url items; null for new file items before reservation; object when attachment row exists |
| `attachment.id` | uuid | Attachment ID |
| `attachment.originalFilename` | string | Original filename |
| `attachment.mimeType` | string | MIME type |
| `attachment.byteSize` | integer | File size in bytes |
| `attachment.storageState` | `"pending_upload"` \| `"ready"` \| `"cleanup_pending"` | Upload state |
| `attachment.uploadExpiresAt` | iso8601 | Reservation expiry |
| `createdAt` | iso8601 | Creation timestamp |
| `updatedAt` | iso8601 | Last update timestamp |

### Management List Item Response Fields (GET management items)
| Field | Type | Notes |
|---|---|---|
| `id` | uuid | ContentItem ID |
| `title` | string | 1-200 chars |
| `description` | string \| null | Max 2000 chars |
| `contentType` | `"file"` \| `"url"` | Type |
| `status` | `"draft"` \| `"published"` \| `"archived"` | Lifecycle |
| `createdAt` | iso8601 | Creation timestamp |
| `updatedAt` | iso8601 | Last update timestamp |

### Student List Item Response Fields (GET student items)
| Field | Type | Notes |
|---|---|---|
| `id` | uuid | ContentItem ID |
| `title` | string | 1-200 chars |
| `description` | string \| null | Max 2000 chars |
| `contentType` | `"file"` \| `"url"` | Type |
| `externalUrl` | string \| null | For url items |
| `createdAt` | iso8601 | Creation timestamp |

### Paginated Offering List Response (both student and management)
```json
{
  "success": true,
  "data": {
    "offerings": [...],
    "limit": 20,
    "offset": 0,
    "hasMore": false
  }
}
```

### Paginated Item List Response (both student and management)
```json
{
  "success": true,
  "data": {
    "items": [...],
    "limit": 20,
    "offset": 0,
    "hasMore": false
  }
}
```

### NOT Exposed in Any Response
- Service-role credentials
- Bucket name
- Raw provider token
- Internal signed upload secrets after reservation
- `object_key` (encapsulated in `uploadUrl`)

---

## 37. Pagination / Ordering

### Pagination
| Parameter | Default | Max |
|---|---|---|
| `limit` | 20 | 100 |
| `offset` | 0 | — |

### hasMore Pattern
Query `limit + 1`. If result length === `limit + 1`, `hasMore = true` and return `limit` items. No COUNT query.

### Response Shape
All paginated responses use:
```json
{
  "items" | "offerings": [...],
  "limit": 20,
  "offset": 0,
  "hasMore": false
}
```
The `limit`, `offset`, and `hasMore` fields are always present alongside the item/offering array. Raw arrays are never returned.

### Ordering
`created_at DESC, id DESC` (deterministic).

### Supporting Index
`(institution_id, subject_offering_id, created_at DESC, id DESC)`

### Offering List Boundedness
Both student and management offering-list endpoints use the same `limit+1 hasMore` pattern with default limit 20, max 100. Institution-wide offering discovery is bounded. Offering-list responses use the paginated shape with `offerings`, `limit`, `offset`, `hasMore`.

---

## 38. Error Catalog

| # | Code | HTTP | Trigger |
|---|---|---|---|
| 1 | `CONTENT_ITEM_NOT_FOUND` | 404 | ContentItem ID not found in institution, or resource-scope denial after permission pass |
| 2 | `CONTENT_ITEM_STATE_INVALID` | 409 | Lifecycle transition not allowed or wrong item state |
| 3 | `CONTENT_URL_IMMUTABLE` | 409 | Patching externalUrl on non-draft or file-type item |
| 4 | `CONTENT_FILE_TOO_LARGE` | 400 | byteSize > 52428800 |
| 5 | `CONTENT_FILE_TYPE_UNSUPPORTED` | 400 | MIME not in allowlist |
| 6 | `CONTENT_ATTACHMENT_EXISTS` | 409 | Attachment already exists for this ContentItem |
| 7 | `CONTENT_UPLOAD_EXPIRED` | 409 | Reservation expired (attachment moved to `cleanup_pending` per §22 frozen expiry) |
| 8 | `CONTENT_UPLOAD_STATE_INVALID` | 409 | Upload state machine violation |
| 9 | `CONTENT_UPLOAD_SIZE_MISMATCH` | 409 | Provider size ≠ reservation byte_size |
| 10 | `CONTENT_STORAGE_OBJECT_MISSING` | 409 | Object not found in storage at confirmation |
| 11 | `CONTENT_OFFERING_NOT_FOUND` | 404 | Subject offering not found or not managed by caller |
| 12 | `CONTENT_UPLOAD_TYPE_MISMATCH` | 409 | Provider Content-Type ≠ reserved mime_type (when provider metadata present) |
| 13 | `CONTENT_STORAGE_UNAVAILABLE` | 503 | Provider signing/stat/delete unavailable (Content-local error — no central 503 `ServiceUnavailableError` exists in `apps/api/src/lib/errors/app-errors.ts`) |

**Total: 13 domain errors.**

This is the authoritative Content-local error catalog. `SubjectOfferingHasContentError` (§42) is an adjacent central error and is NOT counted among these 13.

`CONTENT_URL_REQUIRED` is REMOVED. It is unreachable because: (a) URL create uses a discriminated union requiring `externalUrl`, (b) URL PATCH cannot clear `externalUrl` to null, (c) the DB CHECK constraint `content_items_type_url_check` enforces consistency. No dead defensive domain error is retained.

---

## 39. PostgreSQL Error Mapping

### Content-Specific (1 addition)
| PG Code | Constraint | Mapped Error |
|---|---|---|
| 23505 | `content_attachments_institution_item_unique` | `CONTENT_ATTACHMENT_EXISTS` |

### Generic (inherited, 0 additions)
| PG Code | Mapped Error |
|---|---|
| 23505 (other) | `ConflictError` / CONFLICT |
| 23503 | `ConflictError` / CONFLICT |
| 23514 | `BadRequestError` / CHECK_VIOLATION |

---

## 40. Transaction Model

| Mutation | Transaction | Storage I/O Inside Locks? |
|---|---|---|
| Create ContentItem | Yes (short) | No |
| Patch ContentItem | Yes (short) | No |
| Publish ContentItem | Yes (short) | No |
| Archive ContentItem | Yes (short) | No |
| Create Reservation | Yes (short) | No — signed URL obtained AFTER commit |
| Confirm Upload | Yes (short) | No — statObject BEFORE transaction |
| Confirm Upload (expired early exit) | Yes (short, before remote I/O) | No |
| Download (student) | No transaction | No — signed URL outside locks |
| Download (management) | No transaction | No — signed URL outside locks |

### Confirmation Flow (canonical, frozen)
```
A. Load attachment reservation identity (read-only, no locks)
B. If clearly expired (upload_expires_at <= now()):
   Run short transaction:
     SO → ContentItem → TA (if scoped) → Attachment FOR UPDATE
     Re-check expiry and state transactionally
     If still pending_upload + expired:
       SET storage_state = 'cleanup_pending'
     COMMIT
   Return CONTENT_UPLOAD_EXPIRED.

C. StorageAdapter.statObject(objectKey) — OUTSIDE any DB transaction
D. Begin short DB transaction
E. Lock: SO → ContentItem → TA (scoped) → Attachment FOR UPDATE
F. Re-check expiry
   If expired between statObject and lock:
     SET storage_state = 'cleanup_pending'
     COMMIT
     Return CONTENT_UPLOAD_EXPIRED.
G. Verify: storage_state = pending_upload, item still draft, provider byte_size matches
H. If provider Content-Type metadata present: must equal reserved mime_type
I. SET storage_state = 'ready'
J. Commit
```

**MUST NOT merely throw and leave an expired row as `pending_upload`.** Expired rows MUST transition to `cleanup_pending` transactionally.

**NO Storage REST call while row locks are held.**

---

## 41. Lock Ordering

### Create
```
1. SubjectOffering FOR UPDATE
2. TeachingAssignment FOR UPDATE (if !policy.broad)
3. INSERT content_items
```

### Patch / Publish / Archive
```
1. SubjectOffering FOR UPDATE
2. ContentItem FOR UPDATE
3. TeachingAssignment FOR UPDATE (if !policy.broad)
4. UPDATE content_items
```

### Create Reservation
```
1. SubjectOffering FOR UPDATE
2. ContentItem FOR UPDATE
3. TeachingAssignment FOR UPDATE (if !policy.broad)
4. Verify no existing attachment
5. INSERT content_attachments
COMMIT
(obtain signed URL OUTSIDE transaction)
```

### Confirm Upload (expired early exit)
```
1. SubjectOffering FOR UPDATE
2. ContentItem FOR UPDATE
3. TeachingAssignment FOR UPDATE (if !policy.broad)
4. ContentAttachment FOR UPDATE
5. Re-check: upload_expires_at > now(), state = pending_upload
6. If still expired + pending_upload: SET storage_state = 'cleanup_pending'
COMMIT
Return CONTENT_UPLOAD_EXPIRED.
```

### Confirm Upload (normal path)
```
(statObject OUTSIDE locks)
1. SubjectOffering FOR UPDATE
2. ContentItem FOR UPDATE
3. TeachingAssignment FOR UPDATE (if !policy.broad)
4. ContentAttachment FOR UPDATE
5. Re-check: not expired, state = pending_upload, item still draft
6. Verify provider byte_size matches
7. Verify provider Content-Type matches (if present)
8. UPDATE storage_state = 'ready'
COMMIT
```

### Signing Failure Compensation
```
If createSignedUploadUrl fails after DB commit:
1. Start short transaction
2. Lock Attachment
3. If still pending_upload and no URL was returned to caller:
   SET storage_state = 'cleanup_pending'
4. Commit
5. Return error to caller
If compensation also fails: leave row as retryable pending_upload, log error.
```

---

## 42. SubjectOffering Delete Guard

### Precedence Chain

The existing SubjectOffering delete guards remain UNCHANGED. Content is appended as the final guard:

```
1. existing Assignments guard (preserved exactly as currently implemented)
2. existing Assessments guard (preserved exactly as currently implemented)
3. existing Grades guard (preserved exactly as currently implemented)
4. Content existence guard (NEW) → BLOCKED if ANY content_items row exists
5. Delete allowed
```

Do NOT redefine the already-closed domain semantics of guards 1–3 in this Content PLAN. Their conditions are preserved EXACTLY AS CURRENTLY IMPLEMENTED in their closed domains.

### Content Guard (new)
ANY `content_items` row (draft, published, or archived) for the SubjectOffering → `SUBJECT_OFFERING_HAS_CONTENT` (HTTP 409) → hard delete blocked.

### Error
`SubjectOfferingHasContentError` — **adjacent central** error, not Content-local. Follows the pattern of existing `SubjectOfferingHasAssignmentsError`, `SubjectOfferingHasAssessmentsError`, `SubjectOfferingHasGradeItemsError` in `apps/api/src/lib/errors/app-errors.ts`. Added to the central error hierarchy alongside those existing guard errors.

---

## 43. TeachingAssignment Race Safety

Lock acquired INSIDE transaction via `FOR UPDATE`. If TA deleted concurrently, lock blocks until deleting transaction commits, then returns null → `CONTENT_OFFERING_NOT_FOUND`.

---

## 44. Concurrency Matrix

### C1: Same ContentItem Concurrent PATCH
- **Lock**: SO → ContentItem FOR UPDATE
- **Outcome**: Serial execution. Last-write-wins.
- **Forbidden**: Lost updates.

### C2: Publish vs Archive
- **Lock**: SO → ContentItem FOR UPDATE
- **Outcome**: Serial. If archive commits first, publish fails with `CONTENT_ITEM_STATE_INVALID`.
- **Forbidden**: Conflicting lifecycle state.

### C3: Content Mutation vs TA Delete
- **Lock**: SO → ContentItem → TA FOR UPDATE
- **Outcome**: If TA deleted first, mutation fails. If mutation first, TA delete blocks.
- **Forbidden**: Write without valid TA.

### C4: Content Create vs SO Delete
- **Lock**: SO FOR UPDATE
- **Outcome**: Serial. If SO deleted, create fails.
- **Forbidden**: Content on deleted offering.

### C5: Upload Reservation vs Archive
- **Lock**: SO → ContentItem FOR UPDATE
- **Outcome**: If archive first, reservation fails with `CONTENT_ITEM_STATE_INVALID`. If reservation first, archive blocks then succeeds (sets `cleanup_pending`).
- **Forbidden**: New reservation on archived item.

### C6: Confirm vs Archive
- **Lock**: SO → ContentItem → Attachment FOR UPDATE
- **If archive commits first**: ContentItem = archived, attachment = `cleanup_pending`, confirm FAILS with `CONTENT_ITEM_STATE_INVALID`. ZERO transition to ready.
- **If confirm commits first**: attachment = ready, archive then succeeds, item = archived, ready attachment remains.
- **Forbidden**: Archived item with successful late `pending_upload → ready` confirmation.

### C7: Duplicate Confirm
- **Lock**: SO → ContentItem → Attachment FOR UPDATE
- **Outcome**: First sets `ready`. Second finds `ready`, returns `CONTENT_UPLOAD_STATE_INVALID`.
- **Forbidden**: Two transitions to `ready`.

### C8: File Access vs Archive
- **Access**: No row locks (generates signed URL).
- **Outcome**: If signed URL issued before archive, short TTL (15 min) bounds exposure.
- **Forbidden**: Persistent access after archive.

### C9: Scoped vs Broad Mutation
- **Lock**: SO → ContentItem FOR UPDATE → TA FOR UPDATE (if scoped)
- **Outcome**: Serial via ContentItem lock.
- **Forbidden**: Concurrent mutations bypassing lock.

### C10: Expired Reservation / New Reservation / Cleanup
- **Lock**: SO → ContentItem FOR UPDATE
- **Case A — pending_upload NOT expired**: New reservation rejected with `CONTENT_ATTACHMENT_EXISTS`.
- **Case B — pending_upload EXPIRED**: Confirm transactionally transitions to `cleanup_pending` (per §22 frozen expiry) and returns `CONTENT_UPLOAD_EXPIRED`. Provider delete outside locks (idempotent: object deleted OR already absent = success); after delete succeeds, old row deleted; only then new reservation inserted.
- **Case C — cleanup_pending**: Do NOT delete DB row or create new reservation until provider object cleanup succeeds. If provider delete fails, row remains `cleanup_pending`, retryable.
- **Forbidden**: Leaking old provider objects; replacing before cleanup; permanent stuck state from signing-failure compensation on nonexistent provider object (deleteObject idempotent handles this); expired row remaining as `pending_upload` after confirmation attempt.

---

## 45. Web Route Inventory

| # | Path | Component | Access |
|---|---|---|---|
| 1 | `/content` | ContentStudentListPage | `content.read` + enrolled |
| 2 | `/content/:contentItemId` | ContentStudentDetailPage | `content.read` + enrolled |
| 3 | `/content/manage` | ContentManageListPage | `content.manage` + TA/broad |
| 4 | `/content/manage/new` | ContentCreatePage | `content.manage` + TA/broad |
| 5 | `/content/manage/:contentItemId` | ContentManageDetailPage | `content.manage` + TA/broad |

---

## 46. Navigation Rules

```typescript
if (!isLoading && !isError && (can("content.read") || can("content.manage"))) {
  groups.push({
    label: "Content",
    items: [{
      label: "Content",
      to: can("content.manage") ? "/content/manage" : "/content",
    }],
  });
}
```

---

## 47. Query Cache Isolation

```typescript
export const contentKeys = {
  all: ["content"] as const,

  // Student cache keys — include applicationUserId for cross-user isolation
  studentOfferings: (gate: ContentGate, query: ListStudentOfferingsQuery) =>
    [...contentKeys.all, "student-offerings", gate.applicationUserId, gate.institutionMembershipId, gate.institutionId, query] as const,
  studentItems: (gate: ContentGate, offeringId: string, query: ListStudentContentQuery) =>
    [...contentKeys.all, "student-items", gate.applicationUserId, gate.institutionMembershipId, gate.institutionId, offeringId, query] as const,
  studentDetail: (applicationUserId: string, institutionMembershipId: string, institutionId: string, contentItemId: string) =>
    [...contentKeys.all, "student-detail", applicationUserId, institutionMembershipId, institutionId, contentItemId] as const,

  // Management cache keys — include broadManageScope to isolate scoped vs broad
  manageOfferings: (gate: ContentGate, query: ListManagementOfferingsQuery) =>
    [...contentKeys.all, "manage-offerings", gate.applicationUserId, gate.institutionMembershipId, gate.institutionId, gate.broadManageScope, query] as const,
  manageItems: (gate: ContentGate, offeringId: string, query: ListManagementContentQuery) =>
    [...contentKeys.all, "manage-items", gate.applicationUserId, gate.institutionMembershipId, gate.institutionId, gate.broadManageScope, offeringId, query] as const,
  manageDetail: (applicationUserId: string, institutionMembershipId: string, institutionId: string, broadManageScope: boolean, contentItemId: string) =>
    [...contentKeys.all, "manage-detail", applicationUserId, institutionMembershipId, institutionId, broadManageScope, contentItemId] as const,
};
```

Student and management detail responses occupy DIFFERENT cache slots. `["content"]` is only the invalidation root.

The `query` parameter in `studentOfferings`, `manageOfferings`, `studentItems`, and `manageItems` includes `limit`, `offset`, and (management items only) `status` — ensuring paginated results and page/offset variants are cached separately. Page 1 and page 2 of any offering list produce distinct cache keys.

---

## 48. Mutation Fail-Closed

Every mutation hook verifies before transport: auth readiness, applicationUserId, institutionMembershipId, institutionId, content.manage. Failure → ZERO network request. No optimistic writes.

---

## 49. Student UX

- Offering list with published content counts
- Material list: title, type indicator, published date
- File items: click → download endpoint → signed URL → open/download
- URL items: `externalUrl` shown in detail; opens with `rel="noopener noreferrer"`
- Historical: `completed` → visible, `withdrawn` → hidden
- Navigation to student content route only if `content.read` permission present

---

## 50. Manager UX

- Offering picker (TA-scoped or broad)
- Material list with **status filter only** (no type filter in V1)
- Create form: title, description, content type, file upload or URL
- Edit: title (always), description (nullable), externalUrl (draft + url only, non-null)
- Lifecycle: Draft → Publish, Published → Archive, Archived → terminal
- Publish gated until attachment ready or URL valid
- Management detail shows attachment metadata (filename, size, type, upload state)
- Management download button for file items (any status: draft/published/archived)

---

## 51. Upload UX

- Drag-and-drop or click-to-browse
- Accept: `.pdf, .doc, .docx, .ppt, .pptx, .xls, .xlsx, .png, .jpg, .gif, .mp3, .wav`
- Progress via `XMLHttpRequest` `upload.onprogress`
- Cancel aborts XHR; reservation expires naturally
- Double-submit prevention (button disabled during upload)
- `beforeunload` warning if navigating away; upload aborts
- Publish gated until attachment `ready`

---

## 52. Responsive / Accessibility

- Desktop: table view. Tablet: card view. Mobile: card view + hamburger.
- Keyboard navigation, focus rings, `aria-live="polite"` for progress.
- Touch targets ≥ 44×44px. Long filenames truncated with tooltip.

---

## 53. Shared Zod Contracts

See §35 for complete schemas. File: `packages/shared/src/schemas/content.schema.ts`.

Includes all shared pagination query schemas for both offering-list and item-list routes.

---

## 54. Dependency Audit

**Production delta: +0. Development delta: +0.**

### Environment Variables
| Variable | Status | Delta | File to Modify |
|---|---|---|---|
| `SUPABASE_URL` | Existing | +0 | None |
| `SUPABASE_SERVICE_ROLE_KEY` | Must be added to `.env` | +1 env var | `.env.example` (uncomment + add), API env validation |
| `SUPABASE_STORAGE_BUCKET` | Must be added to `.env` | +1 env var | `.env.example` (add with default `'content'`), API env validation |

### Env Config Validation (frozen)
The API must validate these variables at startup:
- `SUPABASE_URL`: required, string, valid URL
- `SUPABASE_SERVICE_ROLE_KEY`: required for storage operations, string, never exposed to VITE_* or Web
- `SUPABASE_STORAGE_BUCKET`: required for storage operations, string, defaults to `'content'`

Files to modify:
- `.env.example`: Add `SUPABASE_SERVICE_ROLE_KEY=` (uncomment) and `SUPABASE_STORAGE_BUCKET=content`
- API env validation: Add validation for both new variables, ensuring service-role key never enters browser bundle

### Implementation Inventory Addition
`packages/database/setup-content-storage.mjs` — idempotent bucket provisioning script (§19).

---

## 55. Migration 0017 Specification

### DO NOT CREATE — PLAN ONLY

### Final Object Inventory
| Object Type | Count | Names |
|---|---|---|
| Tables | 2 | `content_items`, `content_attachments` |
| PRIMARY KEY | 2 | `content_items_pkey`, `content_attachments_pkey` |
| UNIQUE | 3 | `content_items_institution_offering_id_unique`, `content_attachments_institution_item_unique`, `content_attachments_object_key_unique` |
| FOREIGN KEY | 6 | `content_items_institution_fk`, `content_items_institution_offering_fk`, `content_items_institution_creator_fk`, `content_items_institution_updater_fk`, `content_attachments_institution_fk`, `content_attachments_institution_item_fk` |
| CHECK | 9 | `content_items_type_check`, `content_items_status_check`, `content_items_type_url_check`, `content_items_title_length_check`, `content_items_url_length_check`, `content_attachments_state_check`, `content_attachments_byte_size_check`, `content_attachments_filename_length_check`, `content_attachments_object_key_length_check` |
| Secondary Index | 2 | `content_items_institution_offering_status_idx`, `content_items_institution_offering_created_id_idx` |

**Total: 2 tables, 20 constraints, 2 secondary indexes = 22 database objects**

This inventory is identical to §17.

---

## 56. File / Module Decomposition

### API Files (all < 300 lines)
| File | Purpose |
|---|---|
| `content.routes.ts` | Route aggregator |
| `content-management.routes.ts` | Staff CRUD + lifecycle + upload + management download |
| `content-student.routes.ts` | Student read-only + student download |
| `content-policy.ts` | Permission + resource policy |
| `content.service.ts` | Business logic |
| `content-read.service.ts` | Read operations |
| `content-upload.service.ts` | Reservation + confirmation |
| `content.repository.ts` | DB queries |
| `content-attachment.repository.ts` | Attachment DB queries |
| `content-storage.adapter.ts` | StorageAdapter + SupabaseStorageAdapter |
| `content-errors.ts` | Domain errors |
| `content-response.ts` | Response mapping |

### Web Files
| File | Purpose |
|---|---|
| `content-student-list.tsx` | Student list page |
| `content-student-detail.tsx` | Student detail page |
| `content-manage-list.tsx` | Manager list page |
| `content-create.tsx` | Create form |
| `content-manage-detail.tsx` | Manager detail/edit |
| `content-upload.tsx` | Upload component (XHR) |
| `use-content-management.ts` | Mutation hooks |
| `use-content-student.ts` | Student query hooks |
| `use-content-management-list.ts` | Manager query hooks |
| `content-gate.ts` | Permission gate |
| `content-keys.ts` | Query key factory |

### Setup / Deployment Script
| File | Purpose |
|---|---|
| `packages/database/setup-content-storage.mjs` | Idempotent bucket provisioning (§19) |

---

## 57. DB Test Plan

| Test | Verifies |
|---|---|
| Insert content_items valid states | Schema |
| Insert invalid status/type/title/url | CHECK constraints |
| Insert attachment byte_size=0 or >52428800 | CHECK |
| Insert attachment invalid storage_state | CHECK |
| Insert attachment filename >255 | CHECK |
| Insert attachment object_key >1024 | CHECK |
| Insert second attachment per item | UNIQUE |
| Duplicate object_key rejected | UNIQUE |
| Cross-offering attachment parent FK | FK (backed by candidate UNIQUE) |
| Delete institution/SO with content | RESTRICT |
| Composite FK succeeds because parent candidate UNIQUE exists | FK |
| Draft file item with 0 attachments is valid (cardinality §6) | Schema cardinality |

---

## 58. API Test Plan

### Student Routes
| Test | Verifies |
|---|---|
| Enrolled student sees published items | Authorization |
| Non-enrolled student → `CONTENT_ITEM_NOT_FOUND` (fail-closed not-found) | Authorization |
| Cross-tenant access → `CONTENT_ITEM_NOT_FOUND` (fail-closed not-found) | Security |
| Download returns signed URL | Flow |
| externalUrl exposed in student response | URL access |
| Student detail query key includes applicationUserId | Cache isolation (§47) |
| Student offerings pagination returns `{ offerings, limit, offset, hasMore }` | §32 offering pagination |
| Student items pagination returns `{ items, limit, offset, hasMore }` | §32 item pagination |

### Management Routes
| Test | Verifies |
|---|---|
| Create draft with file content → returns ManagerContentItem with attachment=null | Flow + §36 shape |
| Create draft with url content + valid HTTPS → returns ManagerContentItem | Flow + §36 shape |
| Create draft with url + http → Zod rejection | Validation |
| Create draft with file + externalUrl set → Zod rejection | Discriminated union |
| Patch title only → returns ManagerContentItem | Update + §36 shape |
| Patch description to null | Clear |
| Patch externalUrl to null → Zod rejection (non-nullable) | §33 PATCH contract |
| Patch externalUrl when published → `CONTENT_URL_IMMUTABLE` | Lifecycle |
| Patch externalUrl on file-type item → `CONTENT_URL_IMMUTABLE` | Type guard |
| Publish with file + no attachment → `CONTENT_ITEM_STATE_INVALID` | State |
| Publish with file + ready attachment → returns ManagerContentItem | Flow + §36 shape |
| Archive from draft → returns ManagerContentItem | Lifecycle + §36 shape |
| Archive with pending_upload → cleanup_pending | State transition |
| Confirm after archive → `CONTENT_ITEM_STATE_INVALID` (C6 forbidden) | C6 |
| Confirm first → archive succeeds (C6 allowed) | C6 |
| Reservation byteSize >50MB → Zod rejection | Validation |
| Expired reservation confirm → `CONTENT_UPLOAD_EXPIRED` + attachment = `cleanup_pending` | Expiry (§22 frozen) |
| Expired reservation confirm does NOT leave row as `pending_upload` | §22 frozen expiry |
| Duplicate attachment → `CONTENT_ATTACHMENT_EXISTS` | UNIQUE |
| Signed URL generation failure → compensation (`cleanup_pending`) | Cleanup |
| Expired reservation cleanup before replacement | C10 |
| Pagination + ordering | Correctness |
| Management offerings pagination returns `{ offerings, limit, offset, hasMore }` | §33 offering pagination |
| Management items pagination returns `{ items, limit, offset, hasMore }` | §33 item pagination |
| content.manage + no TA + not broad → `CONTENT_OFFERING_NOT_FOUND` | Authorization |
| Management download authorized by content.manage + TA | §33 management download |
| Management download broad academics.manage path | §33 management download |
| Management download outside TA/broad → `CONTENT_ITEM_NOT_FOUND` (fail-closed) | §5 resource authorization |
| Resource-level student cross-tenant item → `CONTENT_ITEM_NOT_FOUND` after permission passed | §5 fail-closed |
| Resource-level student non-enrolled item → `CONTENT_ITEM_NOT_FOUND` after permission passed | §5 fail-closed |
| Management detail query key includes broadManageScope | Cache isolation (§47) |
| Provider MIME metadata mismatch → `CONTENT_UPLOAD_TYPE_MISMATCH` | §25 MIME mismatch |
| Storage unavailable → `CONTENT_STORAGE_UNAVAILABLE` (503) | §30/§38 |
| deleteObject not-found counts as successful cleanup | §29 idempotent delete |
| No replacement reservation before cleanup completes | C10 |
| Offering discovery pagination bounded (limit+1 hasMore) | §37 offering list boundedness |
| URL PATCH externalUrl=null rejected (non-nullable) | §33 PATCH contract |
| SubjectOffering old guard precedence unchanged, Content appended | §42 |
| `requiredHeaders` contains Content-Type for signed upload | §33/§34 requiredHeaders freeze |

---

## 59. Web Test Plan

| Test | Verifies |
|---|---|
| Route /content requires content.read | Guard |
| Route /content/manage requires content.manage | Guard |
| useContentGate fail-closed | Security |
| Mutation hooks zero request without gate | Fail-closed |
| Query keys include institutionMembershipId | Cache isolation |
| Student and management detail query keys cannot collide | §47 cache isolation |
| Student offering page 1 cache key ≠ page 2 cache key | §47 offering pagination isolation |
| Management offering page 1 cache key ≠ page 2 cache key | §47 offering pagination isolation |
| Management broad vs scoped offering keys differ | §47 broadManageScope isolation |
| Upload progress displays | UI |
| Navigation warning during upload | UX |
| Double-submit prevention | UX |

---

## 60. Storage Test Plan

### Mock Strategy
- `StorageAdapter` mocked via vitest
- PostgreSQL real (test DB)
- Authorization/business logic NOT mocked

### Tests
| Test | Verifies |
|---|---|
| createSignedUploadUrl correct object_key + upsert=false | Key generation |
| createSignedDownloadUrl returns URL + expiresAt | Download auth |
| statObject called BEFORE confirmation transaction | Flow ordering |
| deleteObject called during cleanup | Cleanup |
| deleteObject not-found returns success (idempotent) | §29 idempotent delete |
| createSignedUploadUrl failure → compensation transaction (`cleanup_pending`) | Compensation |
| Compensation failure → row remains retryable | Error handling |
| Object key uniqueness enforced by DB | UNIQUE constraint |
| No user filename in object_key | Security |
| Bucket setup verification checks private + 50MB + MIME allowlist | §19 bucket provisioning via `setup-content-storage.mjs` |
| Signed upload uses upsert=false | §28 signed access |
| Provider MIME metadata mismatch has `CONTENT_UPLOAD_TYPE_MISMATCH` error | §25 MIME mismatch |
| Storage unavailable returns `CONTENT_STORAGE_UNAVAILABLE` (503) | §30/§38 |
| No replacement reservation before cleanup completes | C10 |
| `requiredHeaders` in signed upload response contains Content-Type | §33/§34 requiredHeaders |
| `requiredHeaders` contains `x-upsert: "false"` | §33/§34 requiredHeaders freeze |
| Client upload sends both Content-Type and x-upsert headers | §34 client contract |
| No service-role/API authorization credential returned to Web | §62 service-role exposure |
| Expired confirm transitions to `cleanup_pending` (not left as `pending_upload`) | §22 frozen expiry |
| `setup-content-storage.mjs` is idempotent (run twice = no error) | §19 script |

---

## 61. Regression Plan

### Focused
| Suite | Command |
|---|---|
| DB | `pnpm db:test` |
| Content API | `pnpm --filter @education-template/api run test -- --grep "content"` |
| Content Web | `pnpm --filter @education-template/web run test -- --grep "content"` |

### Full
| Suite | Command |
|---|---|
| Full DB/API/Web | `pnpm test` per package |
| Typecheck | `pnpm typecheck` (4 packages) |
| Lint | `pnpm lint` (4 packages) |
| Build | `pnpm build` |
| db:check / db:generate | Per package |
| Fresh migration | Reset + run 0017 |
| Upgrade 0016→0017 | Apply 0017 to existing |
| Hash forensics | 0016 unchanged |
| 0018 absence | No 0018 file |
| Bucket provisioning | `node packages/database/setup-content-storage.mjs` (idempotent verification) |

---

## 62. Security Threat Model

| Threat | Mitigation |
|---|---|
| Cross-tenant IDOR | Composite FK + service check |
| Cross-offering IDOR | Composite FK |
| Object-key guessing | Server UUIDs |
| Signed URL leakage | Short TTL (15 min / 2 hr), never persisted |
| Path traversal | UUID-only object keys |
| Filename injection | Stored separately from object_key |
| MIME spoofing | Allowlist + provider metadata |
| Oversize upload | 3-layer: API check + bucket limit + statObject |
| Upload token replay | Short TTL, upsert=false |
| Stale reservation | 2-hour expiry, cleanup_pending |
| Orphan object | Reservation + confirmation pattern |
| Deleted TA during write | FOR UPDATE in transaction |
| Withdrawn student | Enrollment status check |
| Service-role exposure | Server-side only (env var) |
| Arbitrary URL schemes | HTTPS-only Zod |
| Private bucket bypass | All access server-authorized |
| Resource-scope info leak | Fail-closed: NOT-FOUND after permission pass (§5) |
| Expired row left as pending_upload | Frozen expiry: transactional transition to cleanup_pending (§22) |

---

## 63. Performance / Scale

| Aspect | Decision |
|---|---|
| Pagination | limit+1 hasMore, max 100 |
| No COUNT query | Yes |
| File transfer | Direct to Supabase Storage |
| File size limit | 50 MB (3-layer enforcement) |
| Video | Excluded V1 |
| Index strategy | Composite including `(created_at DESC, id DESC)` |
| Signed URL TTL | 15 min download, 2 hr upload |

### Non-Blocking Tradeoff: Standard Upload vs TUS Resumable

Supabase recommends resumable TUS uploads for files larger than 6 MB. Content V1 uses standard signed uploads up to 50 MB. This is an intentional V1 tradeoff:

- Uploads >6 MB are supported by the chosen provider path but may be less resilient on unstable networks
- V1 provides retry/restart (new reservation after expiry), not resumability
- TUS/resumable upload is deferred to a future iteration
- The selected path is not claimed to be optimal for unstable 50 MB transfers

V1 intentionally retains the standard signed-upload architecture and 50 MB ceiling.

---

## 64. Observability

### Logged
- Storage adapter failures
- Confirmation metadata mismatches
- Cleanup failures
- Reservation expiry events

### NEVER Logged
- Signed URLs, credentials, JWTs, file contents, bucket names

---

## 65. Scope Exclusions

Text/note materials, uploaded video, file replacement, manual reordering, folders, categories, comments, likes, completion tracking, analytics, AI summaries, OCR, document conversion, video transcoding, realtime collaboration, global search, version history, offline caching, public share links, anonymous access, branding, localization, student uploads, **TUS/resumable upload** (deferred; V1 uses standard signed upload — §63 tradeoff).

---

## 66. Future Integration With Notifications

No implementation now. Stable `content_items.id` is sufficient surface.

---

## 67. Future Integration With Reports

No implementation now. Stable `content_items.id` is sufficient surface.

---

## 68. Implementation Sequence

| Step | Description | Dependencies |
|---|---|---|
| 1 | Create `packages/shared/src/schemas/content.schema.ts` | None |
| 2 | Create `packages/database/src/schema/content-items.ts` | 1 |
| 3 | Create `packages/database/src/schema/content-attachments.ts` | 1 |
| 4 | Register in `packages/database/src/schema/index.ts` | 2-3 |
| 5 | Create migration `0017_content_learning_materials.sql` | 2-4 |
| 6 | Create `content-errors.ts` | None |
| 7 | Update `.env.example` — add `SUPABASE_SERVICE_ROLE_KEY` and `SUPABASE_STORAGE_BUCKET` | None |
| 8 | Update API env-validation/config module — validate both new variables, enforce server-only | 7 |
| 9 | Create `content-storage.adapter.ts` | 6, 8 |
| 10 | Create `content.repository.ts` | 5-6 |
| 11 | Create `content-attachment.repository.ts` | 5-6 |
| 12 | Create `content-policy.ts` | None |
| 13 | Create `content.service.ts` | 6, 10-12 |
| 14 | Create `content-read.service.ts` | 6, 10-12 |
| 15 | Create `content-upload.service.ts` | 9, 11 |
| 16 | Create `content-response.ts` | None |
| 17 | Create `content-management.routes.ts` | 13-16 |
| 18 | Create `content-student.routes.ts` | 14, 16 |
| 19 | Create `content.routes.ts` | 17-18 |
| 20 | Register in `apps/api/src/app.ts` | 19 |
| 21 | Create `packages/database/setup-content-storage.mjs` | 8 |
| 22-34 | Web features + nav | 20 |
| 35-39 | Tests | All |
| 40-50 | Regression + migration forensics | All |

---

## 69. Frozen Decision Table

| # | Decision | Choice |
|---|---|---|
| D1 | Storage provider | Supabase Storage private bucket |
| D2 | Storage client | Built-in `fetch` (Node 24), +0 deps |
| D3 | Upload model | Direct signed upload |
| D4 | Download model | `{ url, expiresAt }` signed URL |
| D5 | Material types | `file` + `url` |
| D6 | Lifecycle | `draft → published → archived` |
| D7 | Delete | No HTTP DELETE; archive only |
| D8 | Tables | `content_items` + `content_attachments` |
| D9 | Attachment cardinality | 0..1 draft, exactly 1 ready for publish; UNIQUE enforces maximum not existence |
| D10 | Actor model | membership_id (audit) |
| D11 | Management access | TA OR broad |
| D12 | Student visibility | Published + enrolled |
| D13 | File validation | 3-layer: API + bucket + statObject |
| D14 | Object key | Server-generated UUIDs |
| D15 | Permissions | `content.read` + `content.manage` (+0) |
| D16 | Delete guard | Content blocks SO delete (appended to existing chain) |
| D17 | Tests | Vitest + Testing Library |
| D18 | Dependencies | +0 |
| D19 | URL scheme | HTTPS only |
| D20 | Archived terminal | Yes |
| D21 | File replacement | Not allowed |
| D22 | RLS | Not in v1 |
| D23 | Seed changes | None |
| D24 | Pagination | limit+1 hasMore; responses include `{ items|offerings, limit, offset, hasMore }` |
| D25 | Ordering | created_at DESC, id DESC |
| D26 | Upload state | `pending_upload → ready` OR `pending_upload → cleanup_pending` (NOT linear chain) |
| D27 | Upload TTL | 2 hours (provider match) |
| D28 | Download TTL | 15 minutes |
| D29 | Storage I/O outside DB locks | Mandatory |
| D30 | Upload progress | XMLHttpRequest |
| D31 | Navigation | beforeunload warning |
| D32 | Staff reads | content.manage + TA/broad |
| D33 | Creator is audit | Any TA holder |
| D34 | Student URL access | externalUrl in response |
| D35 | File access response | `{ url, expiresAt }` |
| D36 | Checksum | Removed V1 |
| D37 | Constraints | 20 named, 2 indexes |
| D38 | Errors | 13 Content-local errors + 1 adjacent central = 14 Content-relevant errors |
| D39 | Routes | 14 (4 student + 10 management) |
| D40 | Conditional validation | Zod discriminated union |
| D41 | Cache isolation | Student/management detail keys separate |
| D42 | Bucket provisioning | Idempotent setup script at `packages/database/setup-content-storage.mjs` |
| D43 | Upload upsert | false (provider default; never requested true) |
| D44 | MIME mismatch error | CONTENT_UPLOAD_TYPE_MISMATCH (HTTP 409) |
| D45 | Storage unavailable error | CONTENT_STORAGE_UNAVAILABLE (HTTP 503) — Content-local, no central 503 exists |
| D46 | Cleanup deleteObject | Idempotent (not-found = success) |
| D47 | Management download | Separate route, same signed-URL contract |
| D48 | Manager response shape | ManagerContentItem — identical for create, GET detail, PATCH, publish, archive |
| D49 | Manager UX filters | Status only (no type filter in V1) |
| D50 | Expired confirmation | Transactional transition to cleanup_pending; never left as pending_upload |
| D51 | CONTENT_URL_REQUIRED | REMOVED — unreachable under discriminated union + non-null PATCH + DB CHECK |
| D52 | Signed upload requiredHeaders | `{ "Content-Type": "<reserved mime_type>", "x-upsert": "false" }` — both mandatory, no service-role credential |

---

## 70. Deviations / Open Conflicts

None. All listed reconciliation items addressed:

| # | Problem | Resolution |
|---|---|---|
| 1 | Invalid PK DDL | Single table-level PK per table |
| 2 | Missing candidate key | `content_items_institution_offering_id_unique` added |
| 3 | object_key defense | UNIQUE + length CHECK added |
| 4 | Constraint counts | Recomputed: 20 constraints, 2 indexes |
| 5 | Redundant index | `content_attachments_institution_item_idx` removed |
| 6 | Confirmation flow | statObject OUTSIDE locks, canonical flow frozen (§22) |
| 7 | Upload TTL | 2 hours (matches provider) |
| 8 | Bucket config | Frozen: private, 50MB, MIME allowlist, upsert=false at adapter level |
| 9 | Single-use claim | Removed; upsert disabled instead |
| 10 | Signing failure | Compensation transaction model |
| 11 | Reservation retry | 4-case semantics frozen |
| 12 | Archive + pending | Allowed; pending → cleanup_pending |
| 13 | C6 confirm vs archive | Confirm first → ready then archive; archive first → confirm fails |
| 14 | /open route | Removed; externalUrl in response |
| 15 | Reservation request | Full Zod schema added |
| 16 | Discriminated union | file/url branches exact |
| 17 | localhost claim | Removed; only protocol check |
| 18 | Bucket defense | 3-layer enforcement stated |
| 19 | MIME wording | Metadata/allowlist, not sniffing |
| 20 | Upload contract | uploadUrl fully encodes authorization; requiredHeaders enumerates exact needed headers |
| 21 | C10 cleanup | Old row deleted only after provider cleanup |
| 22 | Inventory recomputed | §17 and §55 identical |
| 23 | Test additions | 13 new tests specified |
| 24 | Provider facts | 2-hr upload, 15-min download |
| 25 | Verdict tail | STOP. READY FOR CONTENT PLAN REVIEW |
| 26 | Stop conditions | All respected |
| 27 | URL PATCH nullability | externalUrl non-nullable in PATCH; CONTENT_URL_REQUIRED removed (unreachable) |
| 28 | Route count | 14 routes (added management download) |
| 29 | Cache isolation | Student/management detail keys split |
| 30 | Resource fail-closed | NOT-FOUND after permission pass |
| 31 | Delete guard precedence | Existing guards unchanged; Content appended |
| 32 | Constraint labels | §17 heading fixed to 9 constraints |
| 33 | Bucket provisioning | Idempotent setup script frozen at `packages/database/setup-content-storage.mjs` |
| 34 | Upsert wording | upsert=false at adapter level, not bucket config |
| 35 | Adapter contract | Exact normalized result with uploadUrl/requiredHeaders |
| 36 | MIME mismatch error | CONTENT_UPLOAD_TYPE_MISMATCH (HTTP 409) |
| 37 | Storage unavailable | CONTENT_STORAGE_UNAVAILABLE (HTTP 503) — Content-local; no central ServiceUnavailableError exists in app-errors.ts |
| 38 | Cleanup idempotent delete | deleteObject not-found = success |
| 39 | Upload state D26 | Not linear; ready and cleanup_pending both terminal |
| 40 | Confirmation diagram | statObject shown BEFORE transaction |
| 41 | Offering list bounded | limit+1 hasMore applied to offering lists; paginated shape frozen |
| 42 | Management response fields | ManagerContentItem — single canonical shape for all 5 mutation/detail routes |
| 43 | All route contracts | Exact wire contracts for all 14 routes in §32/§33 |
| 44 | Test plan additions | All new tests added to §58/§59/§60 |
| 45 | Decision table D39 | Updated to 14 routes |
| 46 | Decision table D38 | Updated to 13 errors |
| 47 | Decision table D26 | Fixed to non-linear state machine |
| 48 | Offering-list pagination | Both student and management offering-list use `{ offerings, limit, offset, hasMore }` shape; shared Zod query schemas added |
| 49 | File cardinality | UNIQUE enforces maximum (0..1 draft, 1 ready for publish); not existence |
| 50 | CONTENT_URL_REQUIRED removed | Unreachable: discriminated union create + non-null PATCH + DB CHECK; not counted in error catalog |
| 51 | CONTENT_STORAGE_UNAVAILABLE frozen | Content-local; no central 503 exists; exact code/class stated |
| 52 | Expired confirmation frozen | Transactional cleanup_pending transition; never left as pending_upload |
| 53 | Manager UX filters | Status only; type filter removed |
| 54 | Storage setup script | Added to implementation inventory, §19, §56, §60, §61, §68 |
| 55 | Env config frozen | .env.example + API validation for SUPABASE_SERVICE_ROLE_KEY, SUPABASE_STORAGE_BUCKET |
| 56 | Required headers | Exact provider-required headers enumerated; no "e.g." wording |
| 57 | §70 stale wording | Rewritten: "bucket ... no upsert" → "upsert=false at adapter level"; "signedUrl fully encodes" → "uploadUrl fully encodes; requiredHeaders enumerates exact needed headers" |
| 58 | Adjacent central error | SubjectOfferingHasContentError identified as adjacent central (not Content-local) |
| 59 | Error arithmetic | 13 Content-local + 1 adjacent central = 14 Content-relevant |
| 60 | Offering query keys | `studentOfferings(gate, query)` and `manageOfferings(gate, query)` include pagination query for cache isolation |
| 61 | Required headers frozen | `{ "Content-Type": "<mime>", "x-upsert": "false" }` — both mandatory; no conditional wording |
| 62 | Delete guard phrasing | Closed guard conditions not restated; only Content guard specified |
| 63 | Env config in sequence | §68 schedules .env.example + API validation before StorageAdapter |
| 64 | TUS/resumable tradeoff | Standard upload retained for V1; TUS deferred; documented in §63/§65 |

---

## 71. Remaining Blockers

None. All implementation-dependent choices are frozen.

---

## 72. Final Verdict

CONTENT / LEARNING MATERIALS PLAN: VALIDATED

READY FOR CONTENT / LEARNING MATERIALS IMPLEMENTATION

NO OFFICIAL BUILD NUMBER ASSIGNED

STOP.

READY FOR CONTENT PLAN REVIEW
