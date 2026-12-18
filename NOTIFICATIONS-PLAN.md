# NOTIFICATIONS V1 — FULL ARCHITECTURE / DOMAIN PLAN

> **Domain**: Notifications V1
> **Status**: PLAN — 73 SECTIONS (0–72)
> **Date**: 2026-09-12
> **Planned Migration**: `0018_notifications.sql` (index 18 in journal, migration chain 0000→0018 = 19 migrations)
> **Reconciliation**: Final read-API contract closure (21 corrections applied, all contradictions resolved)

---

## Section 0: Plan Result

**Required**: Validate that the Notifications V1 plan is ready for implementation.

**Planned**: In-app notifications only. Two tables, 4 user routes, 0 management routes, 2 seeded permissions reused.

**Evidence**: This plan covers all 73 sections. Every section below carries a FROZEN decision.

**Verdict**: PASS

---

## Section 1: Repository Evidence

**Required**: Inspect existing module patterns to establish architectural conventions for Notifications.

**Implemented**: All conventions derived from actual repository inspection:

- Service pattern: object literal export, `getDb()`, `db.transaction()`, policy passed in
- Repository pattern: `DbExecutor` first param, Drizzle ORM + raw SQL, `FOR UPDATE` locking
- Route pattern: `FastifyInstance` function, `preHandler` array, `schema.parse()`, `{ success: true, data }` envelope
- Authorization: 4-handler pipeline: `requireIdentity → requireTenant → requireAuthorization → requirePermission`
- Errors: extend `AppError` subclasses, stable codes, module-specific `*-errors.ts`
- Pagination: `limit+1` probe, `hasMore = rows.length > limit`, return `{ limit, offset, hasMore }`
- Transactions: `db.transaction(async (tx) => { ... })` at service level
- Tests: Vitest, `vi.hoisted()` + `vi.mock()`, `app.inject()`, mock DB with `transaction` callback
- Query keys: `scope()` helper + `all` root + hierarchical sub-keys
- Gates: compose 4 hooks, compute `scopeReady`, derive permission booleans, assert function
- Logging: no service-level logger exists in any service module; services throw typed `AppError` subclasses; the global Fastify error handler uses `app.log.error(error)` for unknown errors

**Evidence**:
- `apps/api/src/modules/content/content.service.ts` — service pattern (199 lines)
- `apps/api/src/modules/content/content.repository.ts` — repository pattern (157 lines)
- `apps/api/src/modules/content/content-management.routes.ts` — route pattern (116 lines)
- `apps/api/src/authorization/require-permission.ts` — authorization pattern (46 lines)
- `apps/api/src/lib/errors/app-errors.ts` — error hierarchy (610 lines)
- `apps/api/src/modules/content/content-read.service.ts` — pagination pattern (262 lines)
- `apps/web/src/features/content/content-keys.ts` — query key pattern (46 lines)
- `apps/web/src/features/content/content-gate.ts` — gate pattern (43 lines)
- `apps/api/src/app.ts:52-54` — Fastify logger configuration (only framework-level logging)

**Verdict**: PASS

---

## Section 2: Existing Architecture Reuse

**Required**: Reuse all established patterns identically.

**Planned**: Notifications follows identical patterns.

| Pattern | Source | Notifications Implementation |
|---|---|---|
| Service | `content.service.ts` | `notification.service.ts` — object literal, `getDb()`, `db.transaction()` |
| Repository | `content.repository.ts` | `notification.repository.ts` — `DbExecutor` first param, Drizzle ORM |
| Routes | `content-management.routes.ts` | `notification.routes.ts` — `FastifyInstance`, `preHandler`, `schema.parse()` |
| Authorization | `require-permission.ts` | Reuse `requirePermission("notifications.read")` |
| Errors | `content-errors.ts` | `notification-errors.ts` — extend `AppError` |
| Pagination | `content-read.service.ts` | `limit+1` probe, `hasMore` |
| Query keys | `content-keys.ts` | `notification-keys.ts` — `scope()` + `all` root |
| Gate | `content-gate.ts` | `notification-gate.ts` — compose 4 hooks, `canRead` |

**Verdict**: PASS

---

## Section 3: Closed Domains Must Remain Closed

**Required**: Do NOT redesign closed domains.

**Planned**: Notifications consumes stable identifiers from closed domains. No closed domain is reopened.

| Closed Domain | What Notifications Reads | Write Impact |
|---|---|---|
| Assignments | `assignments.id`, `assignments.title`, `assignments.subject_offering_id` | NONE |
| Assessments | `assessments.id`, `assessments.title`, `assessments.subject_offering_id` | NONE |
| Grades | `grade_items.id`, `grade_items.name`, `grade_items.subject_offering_id` | NONE |
| Content | `content_items.id`, `content_items.title`, `content_items.subject_offering_id` | NONE |
| Academic Structure | `academic_enrollments`, `offering_enrollments`, `teaching_assignments` | NONE |
| Memberships | `institution_memberships.id` | NONE |

**Verdict**: PASS

---

## Section 4: V1 Product-Scope Decision

**Required**: Freeze exact Notifications V1 scope.

**Planned**: IN-APP NOTIFICATIONS ONLY.

| Feature | V1 Scope |
|---|---|
| In-app notification list | ✅ INCLUDED |
| Unread badge/count | ✅ INCLUDED |
| Mark one read | ✅ INCLUDED |
| Mark all read | ✅ INCLUDED |
| Event-triggered creation | ✅ INCLUDED |
| Email delivery | ❌ OUT OF SCOPE |
| SMS delivery | ❌ OUT OF SCOPE |
| Mobile push (APNs/FCM) | ❌ OUT OF SCOPE |
| Web Push | ❌ OUT OF SCOPE |
| WebSocket/SSE realtime | ❌ OUT OF SCOPE |
| Scheduled reminders | ❌ OUT OF SCOPE |
| Notification preferences | ❌ OUT OF SCOPE |
| Digest emails | ❌ OUT OF SCOPE |
| Admin broadcast/announcements | ❌ OUT OF SCOPE |
| Template editor | ❌ OUT OF SCOPE |

**Evidence**: No repository evidence requires external delivery channels. No WebSocket/SSE infrastructure exists. No email/push integration exists.

**Verdict**: PASS

---

## Section 5: Realtime Decision

**Required**: Choose V1 delivery model.

**Planned**: Persistent in-app notifications + normal HTTP retrieval + TanStack Query polling/refetch behavior. NO WebSocket/SSE dependency.

| Mechanism | V1 Status |
|---|---|
| Persistent DB storage | ✅ INCLUDED |
| HTTP GET retrieval | ✅ INCLUDED |
| TanStack Query `refetchOnWindowFocus` | ✅ INCLUDED |
| TanStack Query `refetchInterval` (30s) | ✅ INCLUDED |
| Badge query (unread count) | ✅ INCLUDED |
| WebSocket | ❌ OUT OF SCOPE |
| SSE | ❌ OUT OF SCOPE |
| Event-bus | ❌ OUT OF SCOPE |

**Evidence**: `refetchOnWindowFocus` + `refetchInterval: 30000` provides sufficient freshness for V1. No repository infrastructure supports realtime.

**Verdict**: PASS

---

## Section 6: Notification Purpose

**Required**: Define what a Notification represents.

**Planned**: Notifications are system-executed records from authorized human-triggered domain transitions. A single notification may be shared by multiple recipients. Per-recipient delivery state (read/unread) is tracked separately in `notification_recipients`.

| Aspect | Decision |
|---|---|
| `notifications` table | Durable event/message record — potentially shared by multiple recipients |
| `notification_recipients` table | Per-membership delivery/read-state row — exactly one row per recipient per notification |
| Origin | System-executed from authorized human-triggered domain transitions |
| Actor | `actor_membership_id` — the authenticated membership that performed the originating domain mutation (required for all 4 V1 events) |
| Recipient | One or more `institution_membership_id` rows in `notification_recipients` |
| Content | Snapshotted text (title + body) at creation time — identical for all recipients of a shared notification |
| Target | Internal deep-link path — built internally by Notifications from source IDs |
| Mutability | Immutable after creation (read_at is the only mutable field per recipient) |

**V1 event actor model**: All 4 V1 events are triggered by a human actor (teacher publishes assignment, teacher publishes assessment, teacher releases grades, teacher publishes content). The `actor_membership_id` column is nullable only for future truly system-originated events.

**Evidence**: Permissions are membership-scoped. Academic participation is membership-scoped. Notifications must be membership-scoped for consistent tenant isolation. The two-table model avoids duplicating content for each recipient.

**Verdict**: PASS

---

## Section 7: Tenant Model

**Required**: Freeze exact tenant isolation.

**Planned**: Every notification record is institution-scoped via composite FK.

| Table | FK Pattern | Tenant Enforcement |
|---|---|---|
| `notifications` | `institution_id → institutions(id)` | Composite FK with institution match |
| `notification_recipients` | `(institution_id, notification_id) → notifications(institution_id, id)` | Composite FK enforces same institution |
| `notification_recipients` | `(institution_id, membership_id) → institution_memberships(institution_id, id)` | Composite FK enforces same institution |

**Forbidden**:
- ❌ Cross-institution reads
- ❌ Cross-institution writes
- ❌ Cross-institution recipient references

**No PostgreSQL RLS** — application-layer authorization remains primary (consistent with all closed domains).

**Verdict**: PASS

---

## Section 8: Actor / Recipient Model

**Required**: Freeze recipient and actor identity.

**Planned**:

| Field | Type | Nullable | Description |
|---|---|---|---|
| `actor_membership_id` | uuid | NULLABLE (REQUIRED for V1) | The authenticated membership that performed the originating domain mutation |
| `recipient_membership_id` | uuid | NOT NULL | The membership receiving the notification (in `notification_recipients`) |

**Actor semantics (exact)**:
- `actor_membership_id` is set to the `callerMembershipId` of the human who performed the domain mutation
- For V1, `actor_membership_id` is REQUIRED (not NULL) for all 4 event types — each is triggered by a human action
- The DB column remains nullable only for future truly system-originated events
- Actor references `institution_memberships(id)` via composite FK
- Role names are NOT used as ownership identifiers

**Evidence**: Follows the `institution_membership_id` pattern used throughout closed domains. All 4 source-domain methods receive `callerMembershipId` (Assignments, Grades) or `policy.callerMembershipId` (Assessments, Content).

**Verdict**: PASS

---

## Section 9: Notification Generation Model

**Required**: Determine how closed domains create notifications.

**Planned**: Source domains call an event-specific Notification service method after their domain transaction commits. Notifications owns all recipient resolution, event_type strings, source_entity_type strings, target-path construction, and body templates.

| Aspect | Decision |
|---|---|
| Trigger location | Source-domain service methods call `notificationService.notifyXxx(...)` |
| Timing | After source-domain transaction commits successfully |
| Transaction scope | Notification creation has its own transaction (NOT in the source-domain transaction) |
| Dispatch pattern | `await notificationService.notifyXxx(...)` wrapped in try/catch |
| Failure semantics | Source-domain success remains success; notification failure silently caught |
| Consistency | Best-effort — source success guarantees, notification delivery is best-effort post-commit |
| Infrastructure | No outbox, no event bus, no queue |
| Module ownership | Source domains pass ONLY domain IDs/titles/actor; Notifications owns all notification-specific logic |

**Dispatch pattern (exact)**:
```typescript
// In source-domain service, AFTER domain tx commits:
if (outcome.notificationContext) {
  try {
    await notificationService.notifyAssignmentPublished(outcome.notificationContext);
  } catch {
    // V1 best-effort policy — notification failure does not affect committed domain result.
  }
}
return outcome.result;
```

**Module ownership boundary**: Source domains MUST NOT know:
- recipient fan-out resolution
- event_type strings
- source_entity_type strings
- target-path construction
- notification body templates

Source domains pass only: `institutionId`, `subjectOfferingId`, source resource ID/title/name, `actorMembershipId`.

**Failure semantics justification**:
- Notifications are non-critical UX enhancements, not business-logic requirements
- A missed notification does not break enrollment, grades, or content access
- An outbox pattern adds significant complexity without proportional V1 value
- No service-level logging infrastructure exists; failures are silently caught for V1

**Evidence**: All 37 existing `db.transaction()` call sites follow the synchronous service pattern. No event infrastructure exists. No service modules perform logging (verified from all 4 source-domain service files).

**Verdict**: PASS

---

## Section 10: Event Source Inventory

**Required**: Propose the exact V1 notification event catalog.

**Planned**: 4 event types. Meaningful student-facing events only.

### Source Domain Lifecycle Evidence (VERIFIED FROM ACTUAL CODEBASE)

| Domain | Lifecycle | Re-Publish/Re-Release Possible? | Evidence |
|---|---|---|---|
| Assignments | `draft → published → archived` | NO | `patchAssignmentRequestSchema` status is `z.enum(["published", "archived"])` — `"draft"` not accepted. |
| Assessments | `draft → published → archived` | NO | `patchAssessmentRequestSchema` status is `z.enum(["published", "archived"])` — `"draft"` not accepted. |
| Grades | `draft → released → archived` | NO | `ALLOWED_TRANSITIONS` matrix: `released: new Set(["released", "archived"])` — `"draft"` absent. |
| Content | `draft → published → archived` | NO | `patchContentRequestSchema` has no `status` field. Publish route only accepts draft items. |

**All four domains are strictly forward-only.** Publication/release is ONE-TIME per source entity.

### Event Catalog

| # | Event Code | Triggering Action | Recipients | Title | Body | Target Path |
|---|---|---|---|---|---|---|
| 1 | `assignment_published` | `assignmentManagementService.patch()` | Active/completed offering enrollments | `New assignment: {assignmentTitle}` | `A new assignment has been published.` | `/assignments/{assignmentId}` |
| 2 | `assessment_published` | `crudHandlers.patch()` | Active/completed offering enrollments | `New assessment: {assessmentTitle}` | `A new assessment has been published.` | `/assessments/{assessmentId}` |
| 3 | `grade_released` | `patchGradeItem()` | Active/completed offering enrollments | `Grade released: {gradeItemName}` | `Your grade is now available.` | `/grades/{subjectOfferingId}` |
| 4 | `content_published` | `contentManagementService.publish()` | Active/completed offering enrollments | `New learning material: {contentTitle}` | `New learning material is available.` | `/academic/content/{contentItemId}` |

### Event-Specific Internal Service Methods (FROZEN)

Notifications exposes four internal methods. Source domains call exactly one. These are NOT HTTP routes.

```typescript
// In notification.service.ts:

async function notifyAssignmentPublished(input: {
  institutionId: string;
  subjectOfferingId: string;
  assignmentId: string;
  assignmentTitle: string;
  actorMembershipId: string;
}): Promise<void>

async function notifyAssessmentPublished(input: {
  institutionId: string;
  subjectOfferingId: string;
  assessmentId: string;
  assessmentTitle: string;
  actorMembershipId: string;
}): Promise<void>

async function notifyGradeReleased(input: {
  institutionId: string;
  subjectOfferingId: string;
  gradeItemId: string;
  gradeItemName: string;
  actorMembershipId: string;
}): Promise<void>

async function notifyContentPublished(input: {
  institutionId: string;
  subjectOfferingId: string;
  contentItemId: string;
  contentTitle: string;
  actorMembershipId: string;
}): Promise<void>
```

Inside each method, the Notifications service:
1. Resolves eligible recipients by querying `offering_enrollments` (§12)
2. Builds the target path from source IDs (§17)
3. Constructs the title and body from templates above
4. Normalizes into a private create input (recipientMembershipIds, eventType, title, body, targetPath, actorMembershipId, sourceEntityType, sourceEntityId)
5. Executes the notification creation transaction (§36)

The generic normalized create helper is PRIVATE to the notification module — not exported to source domains.

### grade_released Shared/Generic Body Model (FROZEN)

The `grade_released` event uses the same shared-event model as the other three events:

- **One** `notifications` row per released grade_item
- **N** `notification_recipients` rows (one per eligible enrolled student)
- **Body is generic and identical** for every recipient: "Your grade is now available."
- **No score/points/maxPoints** stored in notification text
- **No personalized body** per student
- Student sees actual score only after navigating to the Grades feature

### Dedup Key Rationale

**All four event types use the same dedup key pattern**: `(institution_id, source_entity_type, source_entity_id, event_type)`.

This is sufficient because:
- All four source domains are strictly forward-only — no re-publish/re-release is possible
- The same source entity + same event type = legitimate retry (dedup is safe)
- The same source entity + same event type ≠ different occurrence (lifecycle forbids it)

### Grade Recipient Eligibility (FROZEN)

All students with an active or completed offering enrollment receive the grade_released notification. No grade_entry existence check required — the notification is generic and does not depend on whether a score exists.

**Rationale**: The closed Grades domain shows released grade_items to all enrolled students even without a grade_entry (verified from `grade-gradebook.service.ts:177-178`). The notification mirrors this visibility.

### No Release-Occurrence Marker Exists in Grades

The Grades domain has **no** `released_at`, `release_version`, or any release-specific field. Since the lifecycle is forward-only, no release-occurrence marker is needed.

### Excluded Events (with justification)

- Assignment due soon — requires scheduled reminders (OUT OF SCOPE §11)
- Assessment available — same as assessment_published
- Grade updated after release — rare edge case, defer to V2
- Timetable session changed — no change-tracking infrastructure
- Attendance recorded — high volume, low student value per notification
- Enrollment changes — administrative, not student-facing notification

**Evidence**: All 4 source domains have stable service methods with clear trigger points. Lifecycle verified from actual codebase.

**Verdict**: PASS

---

## Section 11: Avoid Premature Reminder Scheduling

**Required**: Do NOT include scheduled reminder notifications.

**Planned**: All V1 notifications are event-triggered. No scheduled reminders.

| Reminder Type | V1 Status | Justification |
|---|---|---|
| "Assignment due tomorrow" | ❌ DEFERRED | Requires cron/scheduler infrastructure (does not exist) |
| "Assessment starts in one hour" | ❌ DEFERRED | Requires cron/scheduler infrastructure |
| "Grade released" event | ✅ INCLUDED | Event-triggered, no scheduler needed |

**Evidence**: No background job infrastructure exists in the repository.

**Verdict**: PASS

---

## Section 12: Recipient Resolution

**Required**: For each event, freeze how recipients are resolved.

**Planned**: Notifications owns recipient resolution. Source domains pass only `institutionId` and `subjectOfferingId`.

| Event | Recipient Query (inside Notifications) | Participation Filter |
|---|---|---|
| `assignment_published` | `offering_enrollments` WHERE `institution_id = ? AND subject_offering_id = ?` | `status IN ('active', 'completed')` |
| `assessment_published` | `offering_enrollments` WHERE `institution_id = ? AND subject_offering_id = ?` | `status IN ('active', 'completed')` |
| `grade_released` | `offering_enrollments` WHERE `institution_id = ? AND subject_offering_id = ?` | `status IN ('active', 'completed')` |
| `content_published` | `offering_enrollments` WHERE `institution_id = ? AND subject_offering_id = ?` | `status IN ('active', 'completed')` |

All four events use the same recipient resolution query. The query is identical across all events.

**Participation status treatment**:
- `active` → receives notification ✅
- `completed` → receives notification ✅ (may need to see historical updates)
- `withdrawn` → does NOT receive notification ❌

**Unique resolution**: SELECT DISTINCT `institution_membership_id` from the enrollment query. No duplicate recipients.

**Zero-recipient semantics (FROZEN)**:

After the recipient resolution query:

```sql
SELECT DISTINCT institution_membership_id
FROM offering_enrollments
WHERE institution_id = ?
  AND subject_offering_id = ?
  AND status IN ('active', 'completed')
```

If the eligible recipient set is EMPTY:

- Create NO `notifications` row
- Create NO `notification_recipients` rows
- Return success/no-op
- Do NOT consume the event dedupe key

This avoids orphan notification records. The dedup key remains available for a future successful delivery.

**Source domains MUST NOT resolve or pass recipientMembershipIds.** Recipient resolution is entirely owned by Notifications.

**Evidence**: Follows existing Content student visibility model. Grades eligibility verified from `grade-gradebook.service.ts:177-178`.

**Verdict**: PASS

---

## Section 13: Read / Unread Model

**Required**: Freeze exact read/unread semantics.

**Planned**:

| Aspect | Decision |
|---|---|
| Unread indicator | `read_at IS NULL` |
| Read indicator | `read_at IS NOT NULL` |
| Mark one read | Idempotent — uses `notification_id` (NOT `notification_recipients.id`) |
| Mark all read | `UPDATE notification_recipients SET read_at = now() WHERE institution_id = ? AND membership_id = ? AND read_at IS NULL` — returns count of newly marked |
| Mark unread again | ❌ NOT ALLOWED in V1 |
| Read timestamp | `read_at timestamptz NULLABLE` — stores exact read time |

### Canonical Client-Facing Notification ID (FROZEN)

`notificationId` in all HTTP routes ALWAYS means `notifications.id`.

The `notification_recipients.id` primary key is INTERNAL ONLY. It is never exposed to or used by the HTTP client.

### Mark-One Exact Algorithm (FROZEN)

```
UPDATE notification_recipients
SET read_at = now()
WHERE institution_id = :institutionId
  AND membership_id = :membershipId
  AND notification_id = :notificationId
  AND read_at IS NULL
RETURNING read_at;
```

If UPDATE returns a row:
- Return 200: `{ success: true, data: { readAt } }`

If UPDATE returns zero rows:
```
SELECT read_at
FROM notification_recipients
WHERE institution_id = :institutionId
  AND membership_id = :membershipId
  AND notification_id = :notificationId;
```

If no recipient row exists:
- Throw `NOTIFICATION_NOT_FOUND` (404)

If recipient row exists (already read):
- Return 200: `{ success: true, data: { readAt: existingReadAt } }`

No timestamp overwrite. First read wins. Compatible with mark-one vs mark-all concurrency.

**Mark-one idempotency**: If `read_at IS NOT NULL` (already read), the first UPDATE matches zero rows. The fallback SELECT returns the existing `read_at`. The service returns 200 with the existing value — no error.

**Evidence**: Simple `read_at` pattern is sufficient for V1. No product evidence requires mark-unread.

**Verdict**: PASS

---

## Section 14: Delete / Archive / Retention

**Required**: Freeze lifecycle semantics.

**Planned**:

| Aspect | Decision |
|---|---|
| User delete | ❌ NOT ALLOWED — notifications are immutable records |
| Admin delete | ❌ NOT ALLOWED in V1 |
| Retention period | INDEFINITE in V1 |
| Auto-purge | ❌ NOT IMPLEMENTED — no background job infrastructure |
| Hard deletion | ❌ NOT IMPLEMENTED |

**Evidence**: Notifications are historical audit records. No background job infrastructure exists.

**Verdict**: PASS

---

## Section 15: Notification Immutability

**Required**: Determine whether notification content is snapshotted at creation.

**Planned**: YES — all notification content is snapshotted at creation time. The same content is shared by all recipients of a notification.

| Field | Stored at Creation | Mutable After |
|---|---|---|
| `title` | ✅ Rendered text (shared) | ❌ Immutable |
| `body` | ✅ Rendered text (shared, generic) | ❌ Immutable |
| `event_type` | ✅ Code string | ❌ Immutable |
| `target_path` | ✅ Internal path (built by Notifications) | ❌ Immutable |
| `actor_membership_id` | ✅ UUID (required for V1) | ❌ Immutable |
| `read_at` | NULL | ✅ Set on mark-read (per recipient) |

**Grade notification immutability**:
- Body is generic and shared: "Your grade is now available."
- No score/points/maxPoints stored in notification text

**Evidence**: Content plan §15 used the same snapshot approach.

**Verdict**: PASS

---

## Section 16: Localization Strategy

**Required**: Freeze V1 localization approach.

**Planned**: Store rendered text (English). Structured metadata for future localization.

| Aspect | Decision |
|---|---|
| V1 storage | Rendered English text in `title` and `body` |
| Future localization | Event code + structured metadata can drive localized rendering in V2 |
| Templating system | ❌ NOT INTRODUCED in V1 |

**Evidence**: The `event_type` field preserves the ability to re-render with localized templates later.

**Verdict**: PASS

---

## Section 17: Target / Deep-Link Model

**Required**: Define how clicking a notification navigates the user.

**Planned**: Internal application paths only. Target paths are built internally by Notifications — source domains never pass target paths.

| Field | Type | Description |
|---|---|---|
| `target_path` | varchar(255) NOT NULL | Internal application route (built by Notifications) |

**Target path construction (Notifications owns this)**:
```typescript
// Private route builders inside notification.service.ts:
function assignmentTargetPath(assignmentId: string): string {
  return `/assignments/${encodeURIComponent(assignmentId)}`;
}
function assessmentTargetPath(assessmentId: string): string {
  return `/assessments/${encodeURIComponent(assessmentId)}`;
}
function gradeTargetPath(subjectOfferingId: string): string {
  return `/grades/${encodeURIComponent(subjectOfferingId)}`;
}
function contentTargetPath(contentItemId: string): string {
  return `/academic/content/${encodeURIComponent(contentItemId)}`;
}
```

**Internal target-path security**: The four private builders produce safe paths from UUID inputs only. No arbitrary string concatenation. Architecture makes arbitrary paths impossible because only four internal builders exist and they accept UUID inputs only. Each event-specific method receives validated UUID identifiers only. No exported API accepts arbitrary `targetPath`. The private normalized helper receives only builder-generated paths. This is the V1 path-security boundary.

**Source domains never pass targetPath.** Event-specific methods accept IDs, not paths.

**Evidence**: Path-based navigation matches existing React Router patterns. Content path `/academic/content/:contentItemId` verified from `App.tsx:429`.

**Verdict**: PASS

---

## Section 18: Database Table Design

**Required**: Design the exact V1 persistence model.

**Planned**: Two tables — `notifications` + `notification_recipients`.

### Table 1: `notifications`

Stores the notification event/message record. For all four event types: one row shared across all recipients. The body is generic and identical for every recipient.

### Table 2: `notification_recipients`

Stores per-membership delivery state (read/unread). Exactly one row per notification per recipient.

**Justification for two tables**:
- Multiple recipients share the same notification content
- Two-table avoids duplicating title/body for every recipient
- Mark-all-read is a single UPDATE on `notification_recipients`
- Read state is per-recipient, not per-notification
- All four event types use the same model — consistent pattern

**Verdict**: PASS

---

## Section 19: Exact Table Inventory

**Required**: For every table specify all columns, types, constraints, indexes.

### `notifications` Table

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | uuid | NOT NULL | `gen_random_uuid()` | Primary key |
| `institution_id` | uuid | NOT NULL | — | Tenant scope |
| `event_type` | varchar(100) | NOT NULL | — | Event code (e.g., `assignment_published`) |
| `title` | varchar(255) | NOT NULL | — | Snapshotted title (shared) |
| `body` | text | NOT NULL | — | Snapshotted body (shared, generic) |
| `target_path` | varchar(255) | NOT NULL | — | Internal deep-link (built by Notifications) |
| `actor_membership_id` | uuid | NULLABLE | — | Who performed the mutation (required for V1) |
| `source_entity_type` | varchar(50) | NOT NULL | — | Source type (e.g., `assignment`) |
| `source_entity_id` | uuid | NOT NULL | — | Source entity ID |
| `created_at` | timestamptz | NOT NULL | `now()` | Creation timestamp |

**Columns**: 10

**Constraints**:
- PK: `notifications_pkey` ON `id`
- FK: `notifications_institution_fk` ON `institution_id` → `institutions(id)` — ON DELETE restrict, ON UPDATE no action
- FK: `notifications_actor_fk` ON `(institution_id, actor_membership_id)` → `institution_memberships(institution_id, id)` — ON DELETE restrict, ON UPDATE no action, NULLABLE
- UNIQUE: `notifications_institution_id_unique` ON `(institution_id, id)` — supports composite FK from notification_recipients
- UNIQUE: `notifications_institution_source_unique` ON `(institution_id, source_entity_type, source_entity_id, event_type)` — deduplication
- CHECK: `notifications_event_type_length_check` ON `length(event_type) >= 1 AND length(event_type) <= 100`
- CHECK: `notifications_title_length_check` ON `length(title) >= 1 AND length(title) <= 255`
- CHECK: `notifications_body_length_check` ON `length(body) >= 1 AND length(body) <= 1000`
- CHECK: `notifications_target_path_length_check` ON `length(target_path) >= 1 AND length(target_path) <= 255`
- CHECK: `notifications_source_entity_type_length_check` ON `length(source_entity_type) >= 1 AND length(source_entity_type) <= 50`

### `notification_recipients` Table

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | uuid | NOT NULL | `gen_random_uuid()` | Primary key (INTERNAL ONLY) |
| `institution_id` | uuid | NOT NULL | — | Tenant scope |
| `notification_id` | uuid | NOT NULL | — | Parent notification |
| `membership_id` | uuid | NOT NULL | — | Recipient membership |
| `read_at` | timestamptz | NULLABLE | NULL | Read timestamp (NULL = unread) |
| `created_at` | timestamptz | NOT NULL | `now()` | Delivery timestamp |

**Columns**: 6

**Constraints**:
- PK: `notification_recipients_pkey` ON `id`
- FK: `notification_recipients_institution_fk` ON `institution_id` → `institutions(id)` — ON DELETE restrict, ON UPDATE no action
- FK: `notification_recipients_notification_fk` ON `(institution_id, notification_id)` → `notifications(institution_id, id)` — ON DELETE restrict, ON UPDATE no action
- FK: `notification_recipients_membership_fk` ON `(institution_id, membership_id)` → `institution_memberships(institution_id, id)` — ON DELETE restrict, ON UPDATE no action
- UNIQUE: `notification_recipients_notification_membership_unique` ON `(notification_id, membership_id)` — one row per recipient per notification
- CHECK: `notification_recipients_read_at_check` ON `read_at IS NULL OR read_at >= created_at`

### FK Semantics Summary

| FK | ON DELETE | ON UPDATE | Rationale |
|---|---|---|---|
| `notifications_institution_fk` | RESTRICT | NO ACTION | Institutions cannot be deleted while notifications exist |
| `notifications_actor_fk` | RESTRICT | NO ACTION | Memberships are soft-deleted, never hard-deleted |
| `notification_recipients_institution_fk` | RESTRICT | NO ACTION | Same pattern |
| `notification_recipients_notification_fk` | RESTRICT | NO ACTION | Notifications are immutable; deletion not supported in V1 |
| `notification_recipients_membership_fk` | RESTRICT | NO ACTION | Memberships are soft-deleted, never hard-deleted |

### Final Inventory

| Object Type | Count |
|---|---|
| Tables | 2 |
| Columns | 16 |
| PRIMARY KEY | 2 |
| UNIQUE | 3 |
| FOREIGN KEY | 5 |
| CHECK | 6 |
| Named Constraints | 16 |
| Secondary Indexes | 2 |
| **Total Database Objects** | **20** |

### §19.1: Secondary Indexes

| # | Name | Table | Columns | Partial Predicate | Query Supported |
|---|---|---|---|---|---|
| 1 | `notification_recipients_membership_notification_idx` | `notification_recipients` | `(institution_id, membership_id, created_at DESC, id DESC)` | NONE | Recipient list query (§23, §24) |
| 2 | `notification_recipients_membership_unread_count_idx` | `notification_recipients` | `(institution_id, membership_id)` | `WHERE read_at IS NULL` | Unread count query (§25) |

**Removed index**: `notifications_institution_created_idx` — admin-level listing is OUT OF SCOPE in V1.

**Verdict**: PASS

---

## Section 20: Composite FKs

**Required**: Use tenant-safe composite FK patterns.

**Planned**: All FKs use composite `(institution_id, ...)` pattern.

| FK | Columns | Target | Enforces |
|---|---|---|---|
| `notifications_institution_fk` | `(institution_id)` | `institutions(id)` | Tenant scope |
| `notifications_actor_fk` | `(institution_id, actor_membership_id)` | `institution_memberships(institution_id, id)` | Actor within same institution |
| `notification_recipients_institution_fk` | `(institution_id)` | `institutions(id)` | Tenant scope |
| `notification_recipients_notification_fk` | `(institution_id, notification_id)` | `notifications(institution_id, id)` | Same notification in same institution |
| `notification_recipients_membership_fk` | `(institution_id, membership_id)` | `institution_memberships(institution_id, id)` | Same institution |

**Candidate UNIQUEs required for composite FKs**:
- `notifications(institution_id, id)` → `notifications_institution_id_unique`
- `institution_memberships(institution_id, id)` → exists

**Evidence**: Follows identical composite FK patterns from Content, Assignments, Grades.

**Verdict**: PASS

---

## Section 21: Target Referential Integrity

**Required**: Handle polymorphic target references.

**Planned**: Logical polymorphic reference without DB FK.

| Approach | Decision |
|---|---|
| `target_path` | Internal application route (built by Notifications) |
| DB FK to source | ❌ NOT FEASIBLE — notifications target heterogeneous resources |
| Source tracking | `source_entity_type` + `source_entity_id` (logical reference) |
| Integrity | Application-layer only |

**Evidence**: Common pattern for polymorphic references in relational databases.

**Verdict**: PASS

---

## Section 22: Deduplication / Idempotency

**Required**: Design exact deduplication model.

**Planned**: All four event types use the same notification-level dedup key pattern.

### Exact Event Dedupe Contract

| Event | `event_type` | `source_entity_type` | `source_entity_id` | Notification-Level Dedupe |
|---|---|---|---|---|
| `assignment_published` | `assignment_published` | `assignment` | `assignment.id` | `(institution_id, source_entity_type, source_entity_id, event_type)` UNIQUE |
| `assessment_published` | `assessment_published` | `assessment` | `assessment.id` | Same pattern |
| `grade_released` | `grade_released` | `grade_item` | `grade_item.id` | Same pattern |
| `content_published` | `content_published` | `content` | `content.id` | Same pattern |

All four events use shared (1:N) model: one notification row, multiple recipient rows.

### Lifecycle Safety Proof

All four source domains are strictly forward-only. No re-publish/re-release is possible. Source entity ID is sufficient for deduplication.

### Exact Duplicate-Event Insert Algorithm (FROZEN)

**Step-by-step transaction protocol**:

```
BEGIN

1. Resolve unique eligible recipients:
   eligibleRecipients =
     SELECT DISTINCT institution_membership_id
     FROM offering_enrollments
     WHERE institution_id = ?
       AND subject_offering_id = ?
       AND status IN ('active', 'completed')

2. If eligibleRecipients.length === 0:
   COMMIT — return successful no-op
   (No notification row. No recipient rows. Dedupe key NOT consumed.)

3. Attempt:
   INSERT INTO notifications (...)
   VALUES (...)
   ON CONFLICT ON CONSTRAINT notifications_institution_source_unique
   DO NOTHING
   RETURNING id;

4. If RETURNING produces NO row:
   The logical event already has a successfully committed notification.
   Treat this call as an idempotent duplicate.
   DO NOT perform another fan-out.
   COMMIT — return success from the Notifications transaction.

5. If RETURNING produces a new notification id:
   INSERT ALL resolved recipient rows using that id.
   Use a parameter-safe bulk insert.
   The recipient insert defensively uses:
     ON CONFLICT ON CONSTRAINT
       notification_recipients_notification_membership_unique
     DO NOTHING
   (although SELECT DISTINCT should already prevent duplicate recipient IDs)

6. COMMIT.

END
```

**Frozen semantics**:

- **FIRST SUCCESSFUL EVENT CREATION OWNS THE RECIPIENT SNAPSHOT.**
- A later duplicate invocation does NOT add recipients who became eligible after the original notification was successfully created.
- This prevents historical event fan-out from changing on retries.
- No notification ID lookup is necessary on the duplicate path because duplicate attempts intentionally perform no second fan-out.

### Zero-Recipient Semantics (FROZEN)

If the eligible recipient set is EMPTY after step 1:

- Create NO `notifications` row
- Create NO `notification_recipients` rows
- Return success/no-op
- Do NOT consume the event dedupe key

This avoids orphan notification records.

### Concurrent Duplicate Semantics (FROZEN — C1)

If two transactions concurrently attempt the SAME logical event:

- Both may independently resolve eligible recipients
- Only one notification INSERT wins
- PostgreSQL conflict handling serializes against the UNIQUE constraint
- Winner receives the new notification id from `RETURNING id`
- Winner performs fan-out (step 5)
- Loser receives no row from `INSERT ... DO NOTHING RETURNING`
- Loser performs NO fan-out
- Final notification rows = exactly 1
- Final recipient rows = exactly N from the winning creation transaction
- Raw 23505 leakage = 0
- Duplicate recipient rows = 0
- Deadlocks = 0

N is NOT defined as a union across duplicate attempts. N is the recipient set resolved by the winning transaction only.

### Evidence

Follows Content's idempotent duplicate pattern.

**Verdict**: PASS

---

## Section 23: Notification Ordering

**Required**: Freeze deterministic ordering.

**Planned**:

| Aspect | Decision |
|---|---|
| Primary ordering | `nr.created_at DESC, nr.id DESC` |
| Query tables | `notification_recipients nr JOIN notifications n ON n.institution_id = nr.institution_id AND n.id = nr.notification_id` |
| Index support | `notification_recipients_membership_notification_idx` |
| `nr.id` meaning | `notification_recipients.id` — used for deterministic tiebreaking only, never exposed to client |

The `nr.id` in the ORDER BY clause ensures deterministic pagination when multiple rows share the same `created_at`. It is an internal implementation detail. The client-facing identifier is always `notifications.id` (returned as `id` in the DTO).

**Evidence**: Consistent with existing ordering convention.

**Verdict**: PASS

---

## Section 24: Pagination

**Required**: Freeze pagination model.

**Planned**: Identical to existing `limit+1` probe pattern.

| Aspect | Decision |
|---|---|
| Default limit | 20 |
| Max limit | 100 |
| Model | `limit+1` probe, `hasMore` |
| COUNT query | ❌ NOT USED |
| Offset | `>= 0` |
| Response includes | `limit`, `offset`, `hasMore` |

**Evidence**: Matches Content pagination.

**Verdict**: PASS

---

## Section 25: Unread Count

**Required**: Design unread badge/count API.

**Planned**: COUNT query with partial index.

| Aspect | Decision |
|---|---|
| Query | `SELECT COUNT(*) FROM notification_recipients WHERE institution_id = ? AND membership_id = ? AND read_at IS NULL` |
| Index | Partial: `(institution_id, membership_id) WHERE read_at IS NULL` |
| Response | `{ success: true, data: { count: number } }` |

No hidden lifecycle filters.

**Evidence**: Simple COUNT with partial index is sufficient.

**Verdict**: PASS

---

## Section 26: notifications.read Authorization

**Required**: Freeze exact semantics.

**Planned**: `notifications.read` allows a caller to read ONLY notifications where a `notification_recipients` row exists for their own membership.

| Aspect | Decision |
|---|---|
| Permission gate | `requirePermission("notifications.read")` |
| Resource policy | `WHERE membership_id = request.tenant.membership.id` on `notification_recipients` |
| Cross-tenant | ❌ BLOCKED |
| Cross-recipient | ❌ BLOCKED |

Every read/mutation repository operation uses BOTH `institution_id` AND `membership_id` from the authenticated current tenant context. For mark-one, also requires `notification_id = route notificationId`. Cross-recipient or cross-tenant access returns 404 `NOTIFICATION_NOT_FOUND`. Does not reveal whether another membership owns the notification.

**Evidence**: Follows Content student routes pattern.

**Verdict**: PASS

---

## Section 27: notifications.manage Authorization

**Required**: Determine exact meaning.

**Planned**: Seeded to admin, NO HTTP surface in V1.

| Aspect | Decision |
|---|---|
| Seeded to | `admin` role only |
| V1 HTTP surface | ❌ NONE |
| V1 purpose | Reserved for V2 |
| Event creation | NOT gated by `notifications.manage` |
| Admin inbox access | NOT granted |

**Evidence**: Permission remains seeded without requiring seed migration.

**Verdict**: PASS

---

## Section 28: Manual / Admin Notifications

**Required**: Determine whether admins can manually broadcast.

**Planned**: NO. Event-triggered only.

**Evidence**: Admin broadcast is a separate domain (Announcements).

**Verdict**: PASS

---

## Section 29: Permission Delta

**Required**: Expected permission changes.

**Planned**:

| Metric | Delta |
|---|---|
| New permissions | +0 |
| New role mappings | +0 |

No permission migration required.

**Verdict**: PASS

---

## Section 30: API Module Design

**Required**: Define exact module decomposition.

**Planned**: Single module with 4 files.

| File | Responsibility |
|---|---|
| `notification.routes.ts` | Route registration, validation, response shaping |
| `notification.service.ts` | Business logic: list, unread count, mark read, 4 event-specific methods, internal create |
| `notification.repository.ts` | DB queries: list (returns `NotificationListItem[]`), count, mark read, insert, recipient resolution |
| `notification-errors.ts` | Domain errors |

All files < 300 lines.

**Evidence**: Follows Content module pattern.

**Verdict**: PASS

---

## Section 31: Student / User API

**Required**: Define exact read API with frozen response shapes.

**Planned**: 4 user routes.

### NotificationListItem DTO (FROZEN)

```typescript
interface NotificationListItem {
  id: string;           // notifications.id — the canonical client-facing notification ID
  eventType: "assignment_published" | "assessment_published" | "grade_released" | "content_published";
  title: string;        // notifications.title
  body: string;         // notifications.body
  targetPath: string;   // notifications.target_path
  createdAt: string;    // notification_recipients.created_at serialized as API timestamp
  readAt: string | null; // notification_recipients.read_at serialized or null
}
```

**Field meanings**:
- `id` = `notifications.id` (NOT `notification_recipients.id`)
- `eventType` = `notifications.event_type`
- `title` = `notifications.title`
- `body` = `notifications.body`
- `targetPath` = `notifications.target_path`
- `createdAt` = `notification_recipients.created_at` serialized as the repository's normal API timestamp format
- `readAt` = `notification_recipients.read_at` serialized or null

**Not exposed in V1**: recipient row id, recipient membership id, actor membership id, source entity internals.

The Web derives: `unread = readAt === null`.

### GET /api/v1/notifications
- Permission: `notifications.read`
- Query: `{ limit?, offset?, unreadOnly? }`
- Defaults: `limit = 20`, `offset = 0`, `unreadOnly = false`
- Response:
```json
{
  "success": true,
  "data": {
    "notifications": "NotificationListItem[]",
    "limit": "number",
    "offset": "number",
    "hasMore": "boolean"
  }
}
```

### GET /api/v1/notifications/unread-count
- Permission: `notifications.read`
- Response:
```json
{
  "success": true,
  "data": {
    "count": "number"
  }
}
```

### POST /api/v1/notifications/:notificationId/read
- Permission: `notifications.read`
- `notificationId` = `notifications.id` (canonical client-facing ID)
- Idempotent: 200 with existing readAt if already read
- Response:
```json
{
  "success": true,
  "data": {
    "readAt": "string"
  }
}
```
- Errors: `NOTIFICATION_NOT_FOUND` (404)

### POST /api/v1/notifications/read-all
- Permission: `notifications.read`
- Response:
```json
{
  "success": true,
  "data": {
    "updatedCount": "number"
  }
}
```

**Route count**: 4.

**Evidence**: Follows Fastify route patterns.

**Verdict**: PASS

---

## Section 32: Management API

**Required**: Only define if §27–28 prove required.

**Planned**: NO management routes in V1.

**Verdict**: PASS

---

## Section 33: Route Count

**Required**: Freeze exact total.

**Planned**: 4 user + 0 management = **4**.

**Verdict**: PASS

---

## Section 34: Error Catalog

**Required**: Define exact Notifications-local errors.

**Planned**: 1 domain-specific error.

| # | Code | HTTP | Trigger |
|---|---|---|---|
| 1 | `NOTIFICATION_NOT_FOUND` | 404 | Notification ID not found for this recipient's membership (or cross-tenant/cross-recipient access attempted) |

**Removed**: `NOTIFICATION_ALREADY_READ` — mark-read is idempotent.

**Evidence**: Minimal error set.

**Verdict**: PASS

---

## Section 35: PostgreSQL Error Mapping

**Required**: Determine PG error mappings.

**Planned**: Two constraint categories with distinct handling.

### EXPECTED IDEMPOTENCY HANDLING

| Constraint | Mechanism | Behavior |
|---|---|---|
| `notifications_institution_source_unique` | `ON CONFLICT DO NOTHING RETURNING id` | Expected duplicates produce no row from RETURNING. No fan-out. Silent success. |
| `notification_recipients_notification_membership_unique` | `ON CONFLICT DO NOTHING` (defensive) | Expected duplicates are silently ignored. Already prevented by SELECT DISTINCT. |

Expected duplicate-event/fan-out paths MUST NOT leak raw PostgreSQL error codes. The `ON CONFLICT DO NOTHING` clause handles them at the SQL level before any error is raised.

### UNEXPECTED RESIDUAL ERRORS

Any PostgreSQL constraint exception that escapes the `ON CONFLICT DO NOTHING` handling (e.g., `23505`, `23503`, `23514`) continues through the repository/API's existing generic safe database-error handling.

Do NOT catch a PostgreSQL constraint exception inside an already-aborted transaction and pretend execution can continue.

**Evidence**: Follows Content pattern with corrected language.

**Verdict**: PASS

---

## Section 36: Transaction Model

**Required**: Specify exact transaction boundaries.

**Planned**:

| Operation | Transaction |
|---|---|
| Create notification + fan-out | YES — resolve recipients + insert notification + insert ALL recipients in one atomic tx |
| Mark one read | YES — single UPDATE with fallback SELECT |
| Mark all read | YES — single UPDATE with WHERE |
| List notifications | NO — read-only |
| Unread count | NO — read-only |

**Notification creation transaction (exact pseudocode)**:

```
BEGIN

eligibleRecipients =
  SELECT DISTINCT institution_membership_id
  FROM offering_enrollments
  WHERE institution_id = ?
    AND subject_offering_id = ?
    AND status IN ('active', 'completed')

IF eligibleRecipients.length === 0:
  COMMIT
  RETURN successful no-op
  (No notification row. No recipient rows. Dedupe key NOT consumed.)

insertedNotification =
  INSERT INTO notifications (...)
  VALUES (...)
  ON CONFLICT ON CONSTRAINT notifications_institution_source_unique
  DO NOTHING
  RETURNING id

IF insertedNotification is empty:
  COMMIT
  RETURN successful duplicate-event no-op
  (Logical event already committed. No second fan-out.)

INSERT INTO notification_recipients (...)
  SELECT ... FROM unnest($eligibleRecipients)
  ON CONFLICT ON CONSTRAINT notification_recipients_notification_membership_unique
  DO NOTHING

COMMIT

END
```

**Frozen semantics**:
- `shouldNotify` is derived INSIDE the transaction from transaction-local row state
- Only immutable primitive notification context escapes the tx callback
- No transaction-local row/variable escapes its callback
- Notification creation is OUTSIDE the source-domain DB transaction
- Notification failure does NOT change the already-committed domain result
- No notification ID lookup is necessary on the duplicate path

All steps are in ONE transaction. Zero partial fan-out. No source-domain transaction is open. No source-domain locks are held.

**Evidence**: Short transactions consistent with Content pattern.

**Verdict**: PASS

---

## Section 37: Lock Order

**Required**: Freeze deterministic lock order.

**Planned**: No pessimistic locking needed.

| Operation | Lock Strategy |
|---|---|
| Create notification | No FOR UPDATE — INSERT with ON CONFLICT |
| Mark one read | No FOR UPDATE — single UPDATE with WHERE |
| Mark all read | No FOR UPDATE — single UPDATE with WHERE |

**Evidence**: Simple operations don't need FOR UPDATE.

**Verdict**: PASS

---

## Section 38: Concurrency Matrix

**Required**: Define explicit race cases.

**Planned**: 4 scenarios.

| Case | Scenario | Expected Outcome | Forbidden |
|---|---|---|---|
| C1 | Same event delivered concurrently | UNIQUE → 1 notification + N recipient rows (N = unique eligible memberships from winning tx) | Duplicate notifications or multiplied recipient rows |
| C2 | Mark-read vs mark-all | Both succeed, first-write-wins, no error | Error or inconsistent state |
| C3 | Mark-read vs notification creation | Independent | Cross-interference |
| C4 | List during concurrent mark-all | Consistent snapshot | Partial committed state |

**C1 detail**: N = number of UNIQUE eligible recipient memberships resolved by the winning creation transaction. Concurrent attempts do NOT multiply N. The loser's INSERT produces no row from `RETURNING id` and performs no fan-out.

**C1 test invariant**: For a stable pre-created enrollment set, both concurrent attempts resolve the same expected N. Exactly one wins. Final state: exactly 1 notification, exactly N recipients, zero raw 23505, zero duplicate recipients, zero deadlocks.

**Evidence**: No FOR UPDATE eliminates deadlock risk.

**Verdict**: PASS

---

## Section 39: Closed-Domain Event Integration

**Required**: For every source-domain hook, specify exact executable structural form.

**Planned**: 4 integration points. All use the same transaction-outcome pattern.

### Canonical Transaction-Outcome Pattern

```typescript
// In source-domain service:
const outcome = await db.transaction(async (tx) => {
  // existing read/lock/validation/mutation

  const shouldNotify = <derived INSIDE tx from transaction-local row>;

  const notificationContext = shouldNotify
    ? { institutionId, subjectOfferingId, sourceId, sourceTitleOrName, actorMembershipId }
    : null;

  return { result: finalDomainResult, notificationContext };
});

if (outcome.notificationContext) {
  try {
    await notificationService.notifyAssignmentPublished(outcome.notificationContext);
  } catch {
    // V1 best-effort
  }
}

return outcome.result;
```

**Key constraints**:
- `shouldNotify` is derived INSIDE the transaction from transaction-local row state
- Only immutable primitive notification context escapes the tx callback
- No transaction-local row/variable escapes its callback
- Notification creation is OUTSIDE the source-domain DB transaction
- Notification failure does NOT change the already-committed domain result

### Integration Point 1: Assignments

| Aspect | Exact Value |
|---|---|
| File | `apps/api/src/modules/assignments/assignment-management.service.ts` |
| Export | `assignmentManagementService` (object, line 27) |
| Method | `.patch()` (line 65) |
| Transaction-local transition detection | `const shouldNotify = input.status === "published" && row.status === "draft";` — `row` is the Fetched-and-locked assignment inside tx |
| Context returned | `{ institutionId, subjectOfferingId: row.subjectOfferingId, assignmentId: row.assignmentId, assignmentTitle: row.title, actorMembershipId: policy.callerMembershipId }` |
| Post-commit call | `notificationService.notifyAssignmentPublished(outcome.notificationContext)` |
| Final return | `outcome.result` (unchanged) |

### Integration Point 2: Assessments

| Aspect | Exact Value |
|---|---|
| File | `apps/api/src/modules/assessments/assessment-management.service.crud.ts` |
| Export | `crudHandlers` (object, line 27) |
| Method | `.patch()` (line 102) |
| Transaction-local transition detection | `const shouldNotify = request.status === "published" && locked.status === "draft";` — `locked` is the fetched assessment inside tx |
| Context returned | `{ institutionId, subjectOfferingId: locked.subject_offeringId, assessmentId: locked.id, assessmentTitle: locked.title, actorMembershipId: callerMembershipId }` |
| Post-commit call | `notificationService.notifyAssessmentPublished(outcome.notificationContext)` |
| Final return | `outcome.result` (unchanged) |

### Integration Point 3: Grades

| Aspect | Exact Value |
|---|---|
| File | `apps/api/src/modules/grades/grade-item.lifecycle.service.ts` |
| Export | `patchGradeItem` (standalone function, line 57) |
| Transaction-local transition detection | `const shouldNotify = request.status === "released" && item.status === "draft";` — `item` is the fetched grade_item inside tx |
| Context returned | `{ institutionId, subjectOfferingId: item.subject_offering_id, gradeItemId: item.id, gradeItemName: item.name, actorMembershipId: callerMembershipId }` |
| Post-commit call | `notificationService.notifyGradeReleased(outcome.notificationContext)` |
| Final return | `outcome.result` (unchanged) |

### Integration Point 4: Content

| Aspect | Exact Value |
|---|---|
| File | `apps/api/src/modules/content/content.service.ts` |
| Export | `contentManagementService` (object, line 38) |
| Method | `.publish()` (line 119) |
| Transaction-local transition detection | `const shouldNotify = initial.status === "draft";` — `initial` is the fetched content item inside tx |
| Context returned | `{ institutionId, subjectOfferingId: initial.subjectOfferingId, contentItemId: initial.contentItemId, contentTitle: initial.title, actorMembershipId: policy.callerMembershipId }` |
| Post-commit call | `notificationService.notifyContentPublished(outcome.notificationContext)` |
| Final return | `outcome.result` (unchanged) |

**No route-level event generation.** No `notifications.manage` check.

**Evidence**: Each point verified against actual exports, method signatures, and tx boundaries.

**Verdict**: PASS

---

## Section 40: Failure Semantics

**Required**: Freeze what happens when source mutation succeeds but notification fails.

**Planned**: Source success remains success.

| Scenario | Outcome |
|---|---|
| Source tx succeeds + notification succeeds | Normal success |
| Source tx succeeds + notification fails | Source result returned; error silently caught |
| Source tx succeeds + recipient fan-out partially fails | Entire notification tx rolls back — zero partial recipients |
| Source tx fails | Source error returned; no notification attempted |

**Evidence**: Consistent with V1 simplicity.

**Verdict**: PASS

---

## Section 41: Event Payload Contract

**Required**: Define internal notification-creation contract.

**Planned**: Event-specific methods are the PUBLIC contract (exported to source domains). A PRIVATE normalized create input is INTERNAL to Notifications.

### Public Contract (exported from notification.service.ts)

```typescript
// Source domains call exactly ONE of these:
notificationService.notifyAssignmentPublished({
  institutionId, subjectOfferingId, assignmentId, assignmentTitle, actorMembershipId
})
notificationService.notifyAssessmentPublished({
  institutionId, subjectOfferingId, assessmentId, assessmentTitle, actorMembershipId
})
notificationService.notifyGradeReleased({
  institutionId, subjectOfferingId, gradeItemId, gradeItemName, actorMembershipId
})
notificationService.notifyContentPublished({
  institutionId, subjectOfferingId, contentItemId, contentTitle, actorMembershipId
})
```

### Private Normalized Create Input (INTERNAL to Notifications only)

```typescript
// NOT exported to source domains:
interface NotificationCreateInput {
  institutionId: string;
  recipientMembershipIds: string[];  // resolved by Notifications
  eventType: string;                 // set by Notifications
  title: string;                     // built by Notifications
  body: string;                      // built by Notifications
  targetPath: string;                // built by Notifications (from private builders)
  actorMembershipId: string;         // passed through from source
  sourceEntityType: string;          // set by Notifications
  sourceEntityId: string;            // passed through from source
}
```

Source domains MUST NOT see or use `NotificationCreateInput`. Target-path builders and normalized create helper are PRIVATE — not exported for testing. Target-path behavior is tested through the four public internal event methods.

**Evidence**: Module ownership boundary preserves closed-domain isolation.

**Verdict**: PASS

---

## Section 42: Content Security

**Required**: Notification body/title must be plain safe text.

**Planned**:

| Aspect | Decision |
|---|---|
| HTML in title/body | ❌ NOT ALLOWED |
| Max title length | 255 chars |
| Max body length | 1000 chars |
| Max target_path length | 255 chars |

**Evidence**: Plain text eliminates XSS vectors.

**Verdict**: PASS

---

## Section 43: Notification Web Routes

**Required**: Design exact Web route inventory.

**Planned**: 1 route.

| # | Path | Component | Access |
|---|---|---|---|
| 1 | `/notifications` | `NotificationListPage` | `notifications.read` |

**Verdict**: PASS

---

## Section 44: Navigation / Badge

**Required**: Define where Notifications appears in AppShell.

**Planned**:

| Aspect | Decision |
|---|---|
| Nav group label | "Notifications" |
| Nav item path | `/notifications` |
| Permission gate | `notifications.read` |
| Unread badge | Yes — red badge with count |

**Evidence**: Follows AppShell pattern.

**Verdict**: PASS

---

## Section 45: Query Cache Isolation

**Required**: Every user-specific key must contain identity dimensions.

**Planned**:

```typescript
const notificationKeys = {
  all: ["notifications"] as const,
  list: (gate, query) => [...notificationKeys.all, "list", scope(gate), query] as const,
  unreadCount: (gate) => [...notificationKeys.all, "unread-count", scope(gate)] as const,
};
function scope(gate) {
  return [gate.applicationUserId, gate.institutionMembershipId, gate.institutionId] as const;
}
```

**Evidence**: Identical pattern from Content.

**Verdict**: PASS

---

## Section 46: Mutation Fail-Closed

**Required**: Verify auth readiness before mutations.

**Planned**: `assertNotificationWriteReady(gate)` pattern.

```typescript
function assertNotificationWriteReady(gate: NotificationGate) {
  if (!gate.scopeReady || !gate.canRead || !gate.applicationUserId || !gate.institutionMembershipId || !gate.institutionId) {
    throw new Error("Notification write is unavailable");
  }
}
```

**Evidence**: Identical to Content `assertContentWriteReady`.

**Verdict**: PASS

---

## Section 47: Unread / All Filters

**Required**: Decide whether V1 list supports unread filter.

**Planned**: YES — `unreadOnly` boolean query parameter.

**Evidence**: Simple boolean filter.

**Verdict**: PASS

---

## Section 48: Web UX

**Required**: Specify loading, empty, error states.

**Planned**:

| State | Rendering |
|---|---|
| Loading | `<p>Loading notifications...</p>` |
| Error | `<p role="alert">Notifications could not be loaded.</p>` |
| Empty | `<p>No notifications yet.</p>` |
| Card | `item.title`, `item.body`, `item.createdAt` timestamp, read/unread styling via `item.readAt` |
| Card click | Navigate to `item.targetPath` |
| Tabs | "All" / "Unread" |
| Badge | Red circle with count |

**ID usage in Web**: `item.id` is `notifications.id`, passed directly to mark-read mutation. The `notification_recipients.id` is never stored or used in the UI.

After mark-one success: invalidate relevant list query + unread-count query.
After mark-all success: invalidate all Notifications list variants for current identity scope + unread-count query.

**Evidence**: Follows Content list patterns.

**Verdict**: PASS

---

## Section 49: Accessibility

**Required**: Specify keyboard, ARIA, touch targets.

**Planned**: Full keyboard nav, visible focus rings, ARIA labels, ≥44×44px touch targets.

**Evidence**: Follows existing accessibility patterns.

**Verdict**: PASS

---

## Section 50: Polling / Refresh Policy

**Required**: Freeze exact polling behavior.

**Planned**:

| Query | Polls? | Interval | `refetchOnWindowFocus` | `refetchIntervalInBackground` |
|---|---|---|---|---|
| Unread count (badge) | YES | 30s | YES | false |
| Notification list | CONDITIONAL | 30s | YES | false |

**Behavior by Page**:

| User Location | Unread Count Polls? | List Polls? |
|---|---|---|
| Any page (not /notifications) | YES (30s) | NO |
| `/notifications` page | YES (30s) | YES (30s) |

### Load Model

**Worst case**: 2,000 concurrent users on `/notifications`:

- 2 queries × 30s = 4 req/min/user
- 2,000 × 4 = 8,000 req/min ≈ **133 req/s**

Both queries are index-friendly. Query planner behavior is deployment/data dependent. No absolute performance claims. 30-second polling is initial V1 policy. Production measurement may justify interval tuning later.

**Evidence**: Index-friendly queries at projected scale.

**Verdict**: PASS

---

## Section 51: Performance / Scale

**Required**: Evaluate fan-out, indexes, pagination, retention.

**Planned**:

| Aspect | Analysis |
|---|---|
| Fan-out cardinality | N eligible enrollments per offering |
| List index | Covers list query with sort |
| Unread count index | Covers COUNT predicate |
| Pagination | limit+1 probe, no COUNT |
| Retention | Indefinite V1 |
| High-volume storm | 4 event types, human-triggered |

No benchmark promise.

**Evidence**: Human-triggered events.

**Verdict**: PASS

---

## Section 52: Retention

**Required**: Choose V1 retention policy.

**Planned**: Indefinite. No auto-purge. No background jobs.

**Verdict**: PASS

---

## Section 53: Privacy

**Required**: Define rules for sensitive academic information.

**Planned**: No sensitive data in notification text.

| Event | Title | Body | Sensitive? |
|---|---|---|---|
| `assignment_published` | `New assignment: {assignmentTitle}` | `A new assignment has been published.` | ❌ NO |
| `assessment_published` | `New assessment: {assessmentTitle}` | `A new assessment has been published.` | ❌ NO |
| `grade_released` | `Grade released: {gradeItemName}` | `Your grade is now available.` | ❌ NO |
| `content_published` | `New learning material: {contentTitle}` | `New learning material is available.` | ❌ NO |

No grade values in notification text. Student sees score only in Grades feature.

**Evidence**: Simplest privacy model.

**Verdict**: PASS

---

## Section 54: Observability

**Required**: Define what may be logged.

**Planned**: No service-level logging in V1. No logger utility exists. Notification failures silently caught.

**Evidence**: All 4 source-domain service files contain zero logging calls.

**Verdict**: PASS

---

## Section 55: Database Migration 0018 Plan

**Required**: PLAN ONLY.

**Planned migration objects**: 2 tables, 16 named constraints, 2 indexes = **20 database objects**.

**FK ON DELETE/ON UPDATE**: All 5 FKs use ON DELETE restrict, ON UPDATE no action.

**Next migration position**: 0018. Must remain ABSENT.

**Evidence**: Follows Content migration pattern.

**Verdict**: PASS

---

## Section 56: Seed Impact

**Required**: Verify seed changes.

**Planned**: +0 permissions, +0 mappings. Both already seeded.

**Verdict**: PASS

---

## Section 57: Dependency Audit

**Required**: Prefer +0 dependencies.

**Planned**: +0 production, +0 dev.

**Verdict**: PASS

---

## Section 58: File / Module Decomposition

**Required**: Propose exact future files with precise classification.

### A. New Maintained Production Source Files (12)

**Shared (1)**:
- `packages/shared/src/schemas/notification.schema.ts`

**Database (2)**:
- `packages/database/src/schema/notifications.ts`
- `packages/database/src/schema/notification-recipients.ts`

**API (4)**:
- `apps/api/src/modules/notification/notification.routes.ts`
- `apps/api/src/modules/notification/notification.service.ts`
- `apps/api/src/modules/notification/notification.repository.ts`
- `apps/api/src/modules/notification/notification-errors.ts`

**Web (5)**:
- `apps/web/src/features/notifications/notification-keys.ts`
- `apps/web/src/features/notifications/notification-gate.ts`
- `apps/web/src/features/notifications/NotificationListPage.tsx`
- `apps/web/src/features/notifications/use-notifications.ts`
- `apps/web/src/features/notifications/use-notification-mutations.ts`

### B. New Test Files (4)

- `packages/database/tests/notifications.db.test.ts`
- `apps/api/src/modules/notification/notification.http.integration.test.ts`
- `apps/api/src/modules/notification/notification.concurrency.integration.test.ts`
- `apps/web/src/features/notifications/notification.test.tsx`

### C. New Migration SQL Files (1)

- `packages/database/drizzle/0018_notifications.sql`

### D. New Generated Migration Metadata Files (1)

- `packages/database/drizzle/meta/0018_snapshot.json`

### E. Modified Maintained Production Files (2)

- `apps/api/src/app.ts` — register `notificationRoutes`
- `apps/web/src/app/App.tsx` — add `/notifications` route

### F. Modified Source-Domain Service Files (4)

- `apps/api/src/modules/assignments/assignment-management.service.ts` — outcome model refactor (§39)
- `apps/api/src/modules/assessments/assessment-management.service.crud.ts` — outcome model refactor (§39)
- `apps/api/src/modules/grades/grade-item.lifecycle.service.ts` — outcome model refactor (§39)
- `apps/api/src/modules/content/content.service.ts` — outcome model refactor (§39)

### G. Modified Export/Config Files (2)

- `packages/shared/src/index.ts` — add re-exports for `notification.schema.ts`
- `packages/database/src/schema/index.ts` — add re-exports for notification schemas

### H. Modified Navigation Files (1)

- `apps/web/src/app/AppShell.tsx` — add Notifications nav group

### I. Modified Generated Migration Metadata Files (1)

- `packages/database/drizzle/meta/_journal.json` — new entry idx 18: `0018_notifications` (auto-generated by Drizzle)

### Summary

| Category | Count |
|---|---|
| New maintained production source files | 12 |
| New test files | 4 |
| New migration SQL files | 1 |
| New generated migration metadata files | 1 |
| Modified maintained production files | 2 |
| Modified source-domain service files | 4 |
| Modified export/config files | 2 |
| Modified navigation files | 1 |
| Modified generated migration metadata files | 1 |
| **TOTAL NEW FILES** | **18** |
| **TOTAL MODIFIED FILES** | **10** |

All maintained production files < 300 lines.

**Evidence**: Counts verified against actual repository conventions. Drizzle generates both SQL and snapshot JSON per migration.

**Verdict**: PASS

---

## Section 59: Database Test Plan

**Required**: Specify real PostgreSQL tests with exact counts.

**Planned**: 21 DB tests.

| # | Test | Verifies |
|---|---|---|
| 1 | Insert valid notification row | Schema |
| 2 | Insert valid recipient row | Schema |
| 3 | Duplicate source event → idempotent (ON CONFLICT DO NOTHING) | UNIQUE `notifications_institution_source_unique` |
| 4 | Duplicate recipient → rejected (23505) | UNIQUE `notification_recipients_notification_membership_unique` |
| 5 | Invalid event_type length → rejected | CHECK `notifications_event_type_length_check` |
| 6 | Invalid title length → rejected | CHECK `notifications_title_length_check` |
| 7 | Invalid body length → rejected | CHECK `notifications_body_length_check` |
| 8 | Invalid target_path length → rejected | CHECK `notifications_target_path_length_check` |
| 9 | Invalid source_entity_type length → rejected | CHECK `notifications_source_entity_type_length_check` |
| 10 | read_at before created_at → rejected | CHECK `notification_recipients_read_at_check` |
| 11 | FK: invalid institution → rejected | FK `notifications_institution_fk` |
| 12 | FK: invalid notification → rejected | FK `notification_recipients_notification_fk` |
| 13 | FK: invalid membership → rejected | FK `notification_recipients_membership_fk` |
| 14 | FK: invalid actor_membership → rejected | FK `notifications_actor_fk` |
| 15 | FK: invalid recipient institution → rejected | FK `notification_recipients_institution_fk` |
| 16 | Composite FK same-tenant → succeeds | FK + UNIQUE |
| 17 | Cross-tenant composite FK → rejected | FK + composite constraint |
| 18 | Mark read: read_at set | State mutation |
| 19 | Mark all read: bulk update | State mutation |
| 20 | Unread count: partial index correct | Query correctness |
| 21 | Zero eligible recipients → no notification row, no recipient rows, no dedupe key consumed | Zero-recipient semantics |

**Constraint coverage**: 6 CHECK (#5–#10), 5 FK (#11–#15), 3 UNIQUE (#3, #4, #16–#17), 2 indexes (#20 + API list), 1 zero-recipient semantic (#21).

**Evidence**: Follows Content DB test pattern.

**Verdict**: PASS

---

## Section 60: API Test Plan

**Required**: Specify comprehensive API tests with exact counts.

**Planned**: 46 functional/service/HTTP tests (§60) + 4 concurrency tests (§62) = **50 total API tests**.

### Core Notification Operations (17)

| # | Test | Verifies |
|---|---|---|
| 1 | List without auth → 401 | Auth |
| 2 | List without permission → 403 | Permission |
| 3 | List with permission → 200 | Happy path |
| 4 | List empty → 200 empty array | Empty state |
| 5 | List with notifications → 200 | Pagination |
| 6 | List unreadOnly → 200 | Filter |
| 7 | Unread count → 200 | Count |
| 8 | Unread count (none unread) → 200 zero | Count |
| 9 | Mark one read → 200 | Mark read |
| 10 | Mark one already-read → 200 same readAt | Idempotent |
| 11 | Mark one invalid ID → 404 | Not found |
| 12 | Mark all read → 200 | Mark all |
| 13 | Mark all already-read → 200 zero | Idempotent |
| 14 | Cross-tenant read → 404 | Tenant isolation |
| 15 | Cross-recipient read → 404 | Recipient isolation |
| 16 | Dedup: duplicate event → one notification | Deduplication |
| 17 | Pagination limits respected | Pagination |

### Source Integration + Failure (7)

| # | Test | Verifies |
|---|---|---|
| 18 | Assignment publish → notification created | Integration |
| 19 | Assessment publish → notification created | Integration |
| 20 | Grade release → notification created | Integration |
| 21 | Content publish → notification created | Integration |
| 22 | Source success + notification failure → source still success | §40 contract |
| 23 | Notification tx failure → zero partial recipients | Atomicity |
| 24 | Zero eligible recipients → successful no-op, no notification row, no recipient rows | Zero-recipient semantics |

### Event-Service Contract (5)

| # | Test | Verifies |
|---|---|---|
| 25 | notifyAssignmentPublished: correct event_type, source, title, body, target, actor, recipients | Contract |
| 26 | notifyAssessmentPublished: correct event_type, source, title, body, target, actor, recipients | Contract |
| 27 | notifyGradeReleased: correct event_type, source, title, body, target, actor, recipients, no score/points | Contract |
| 28 | notifyContentPublished: correct event_type, source, title, body, target, actor, recipients | Contract |
| 29 | Withdrawn enrollment excluded from recipients | Recipient filter |

### Privacy + Security (4)

| # | Test | Verifies |
|---|---|---|
| 30 | Grade notification body contains no score/points/maxPoints | Privacy |
| 31 | No public creation route → 404 | No creation API |
| 32 | Management routes → 404 | No management API |
| 33 | Actor membership propagated for 4 events | Actor tracking |

### ID Contract (7)

| # | Test | Verifies |
|---|---|---|
| 34 | GET /notifications returns `id` = `notifications.id`, NOT `notification_recipients.id` | Canonical ID |
| 35 | ID from GET /notifications usable in POST /notifications/:notificationId/read → correct recipient row becomes read | ID round-trip |
| 36 | Another recipient sharing same `notifications.id` maintains independent `read_at` — marking A read does NOT mark B read | Recipient independence |
| 37 | User who was never a recipient of supplied `notifications.id` gets 404 NOTIFICATION_NOT_FOUND | Non-recipient access |
| 38 | Cross-institution use of notification ID cannot modify any row | Cross-tenant IDOR |
| 39 | Repeated mark-read returns same persisted readAt | Idempotent timestamp |
| 40 | Mark-all is institution + membership scoped | Tenant-scoped bulk |

### State Integrity (2)

| # | Test | Verifies |
|---|---|---|
| 41 | Mark-all does not overwrite prior readAt | Read state integrity |
| 42 | Repeated mark-all idempotent | Idempotent |

### Sequential Dedupe (1)

| # | Test | Verifies |
|---|---|---|
| 43 | Duplicate event called twice sequentially → one notification, one fan-out, second call performs no fan-out | Sequential dedupe idempotency |

### Deep-Link Correctness (1)

| # | Test | Verifies |
|---|---|---|
| 44 | Exact target paths for 4 events (tested through public event methods, not private builders) | Deep-link correctness |

### Mark-Read Timestamp Persistence (2)

| # | Test | Verifies |
|---|---|---|
| 45 | First mark-read sets timestamp | Timestamp |
| 46 | Second mark-read returns same persisted timestamp | Idempotent timestamp |

**Lifecycle-specific**: Grade dedup safe (forward-only). Assignment/assessment/content dedup safe.

**No direct private helper/builder tests.** Target-path behavior is verified through the four public event-service contract tests (#25–#28) and the deep-link correctness test (#44). The normalized create helper and route builders remain PRIVATE — no test-only exports.

**Evidence**: Uses real PostgreSQL via established test infrastructure.

**Verdict**: PASS

---

## Section 61: Web Test Plan

**Required**: Use Vitest + Testing Library with exact counts.

**Planned**: 13 Web tests.

| # | Test | Verifies |
|---|---|---|
| 1 | Route requires notifications.read | Guard |
| 2 | Gate fail-closed | Security |
| 3 | Query keys include institutionMembershipId | Cache isolation |
| 4 | Different institution/membership keys differ | Cache isolation |
| 5 | Unread/all query keys differ | Cache key isolation |
| 6 | Unread badge displays | UI |
| 7 | All/Unread filter switching | Filter |
| 8 | Mark one read mutation (uses `item.id` = `notifications.id`) | Mutation |
| 9 | Mark all read mutation | Mutation |
| 10 | Mutation hooks zero request without gate | Fail-closed |
| 11 | Navigation to target on click (`item.targetPath`) | Deep-link |
| 12 | Polling enabled under frozen conditions | Polling |
| 13 | Repeated mark-read cache behavior | Cache |

**Evidence**: Uses Vitest + Testing Library.

**Verdict**: PASS

---

## Section 62: Concurrency Test Plan

**Required**: Every C-case gets an integration test.

**Planned**: 4 concurrency tests (real-PostgreSQL, physically additional to §60).

| Case | Test | Invariant |
|---|---|---|
| C1 | Concurrent duplicate delivery (stable pre-created enrollment set) | Exactly 1 notification + N recipient rows (N = unique eligible memberships from winning tx). Loser performs no fan-out. Zero raw 23505. Zero duplicate recipients. Zero deadlocks. |
| C2 | Mark-read vs mark-all | Both succeed, timestamp unchanged |
| C3 | Mark-read vs creation | Independent |
| C4 | List during mark-all | Consistent snapshot |

**C1 test structure**:
1. Pre-create stable enrollment set (M active students)
2. Launch 2 concurrent `notifyAssignmentPublished` calls with identical dedupe key
3. Both resolve same expected N = M (same enrollment set)
4. One INSERT wins, one gets empty RETURNING
5. Assert: 1 notification row, N recipient rows, zero raw 23505, zero duplicate recipients

**Evidence**: Follows Content concurrency pattern.

**Verdict**: PASS

---

## Section 63: Regression Plan

**Required**: Freeze current baseline.

**Planned**:

| Package | Before | Delta | After (Expected) |
|---|---|---|---|
| DB | 231 | +21 | 252 |
| API | 1160 | +50 | 1210 |
| Web | 1114 | +13 | 1127 |
| **TOTAL** | **2505** | **+84** | **2589** |

API delta breakdown: §60 = 46 functional + §62 = 4 concurrency = 50 total.

All existing tests must remain green. Adjacent suites to rerun: Assignments, Assessments, Grades, Content.

**Evidence**: Baseline frozen.

**Verdict**: PASS

---

## Section 64: Migration Validation Plan

**Required**: Future implementation must prove migration correctness.

**Planned**:

### FRESH VALIDATION

| Check | Expected |
|---|---|
| Fresh: 0000 → 0018 PASS | 19 migrations apply cleanly |
| Fresh rerun: 0 newly applied | Idempotent |

### UPGRADE VALIDATION

| Check | Expected |
|---|---|
| Apply/prepare existing: 0000–0017 | PASS |
| Apply: 0018 only | PASS |
| Upgrade rerun: 0 newly applied | Idempotent |

### FORENSICS

| Check | Expected |
|---|---|
| 0000–0017 unchanged | TRUE |
| 0019 absent | TRUE |
| SHA256 of `packages/database/drizzle/0018_notifications.sql` | Computed and recorded |
| Journal contains exactly expected 0018 entry | TRUE |
| 0018 snapshot metadata exists and matches generated schema | TRUE |
| 0 missing migrations | TRUE |
| 0 extra migrations | TRUE |
| 0 migration hash mismatches | TRUE |

### SCHEMA CATALOG VERIFICATION

| Check | Expected |
|---|---|
| Tables | 2 |
| PRIMARY KEY | 2 |
| UNIQUE | 3 |
| FOREIGN KEY | 5 |
| CHECK | 6 |
| Named Constraints | 16 |
| Secondary Indexes | 2 |
| Total Database Objects | 20 |

### POST-IMPLEMENTATION CHECKS

| Check | Expected |
|---|---|
| `db:check` PASS | TRUE |
| `db:generate` CLEAN | TRUE |

**Do NOT execute these during PLAN.**

**Evidence**: Follows Content validation.

**Verdict**: PASS

---

## Section 65: Security Threat Model

**Required**: Cover listed threats.

| Threat | Mitigation |
|---|---|
| Cross-tenant IDOR | Composite FK + WHERE clause with institution_id + membership_id |
| Reading another's notification | `membership_id` filter |
| Marking another's read | `membership_id` filter + `notification_id` match |
| Forged event creation | No HTTP surface; domain-only |
| Notification spam | No public route + forward-only + dedup |
| Duplicate fan-out | ON CONFLICT DO NOTHING + atomic tx |
| Unsafe target paths | Internal builders with UUID inputs only; no exported API accepts arbitrary targetPath |
| HTML/script injection | Plain text only |
| Sensitive data leakage | Per-membership scoping |
| Grade score leakage | Generic body, no values |
| Stale membership | FK ON DELETE restrict |
| Cache leakage | Scoped query keys |
| Non-recipient ID access | 404 NOTIFICATION_NOT_FOUND (no information leakage) |
| Cross-institution ID use | Cannot modify any row (institution_id in WHERE) |

**Evidence**: All threats mitigated.

**Verdict**: PASS

---

## Section 66: Performance Test / Scale Plan

**Required**: Estimate plausible scenarios.

**Planned**: Test during implementation. No benchmark promises.

| Scenario | Expected |
|---|---|
| N students → publish | N INSERTs in one atomic tx |
| 100 notifications → list | Paginated, index-friendly |
| 50 unread → count | COUNT with partial index |
| Mark all (50) | Single UPDATE |
| 2,000 users on /notifications | ~133 req/s theoretical worst case |

**Evidence**: Human-triggered events.

**Verdict**: PASS

---

## Section 67: Scope Exclusions

**Required**: Freeze all V1 exclusions.

20 features excluded: Email, SMS, Mobile push, Web Push, WebSocket, SSE, Scheduled reminders, Notification preferences, Quiet hours, Per-event subscriptions, Digest emails, Template editor, Announcements, Marketing, Cross-institution broadcasts, Admin broadcast, Deletion, Mark unread, Rich text/HTML, Localization.

**Verdict**: PASS

---

## Section 68: Future Extension Points

**Required**: Describe without implementing.

| Extension | V1 Impact |
|---|---|
| Push delivery | Schema extension |
| Email | Schema extension |
| Scheduled reminders | New table |
| Preferences | New table |
| Realtime (WebSocket) | Infrastructure only |
| Announcements | Separate domain |
| Localization | No schema change |
| Admin listing index | New index |
| Personalized grade bodies | Schema extension |

**Evidence**: V1 schema blocks no extension.

**Verdict**: PASS

---

## Section 69: Implementation Sequence

**Required**: Provide exact implementation order.

**Planned**:

| Step | Description | Dependencies |
|---|---|---|
| 1 | Create `notification.schema.ts` | None |
| 2 | Create `notifications.ts` schema | None |
| 3 | Create `notification-recipients.ts` schema | None |
| 4 | Register in `schema/index.ts` | Steps 2–3 |
| 5 | Register in `shared/src/index.ts` | Step 1 |
| 6 | Create migration `0018_notifications.sql` | Steps 2–4 |
| 7 | Create `notification-errors.ts` | None |
| 8 | Create `notification.repository.ts` | Steps 2–6 |
| 9 | Create `notification.service.ts` (4 event methods + internal create) | Steps 7–8 |
| 10 | Create `notification.routes.ts` | Step 9 |
| 11 | Register in `app.ts` | Step 10 |
| 12 | Create `notification-keys.ts` | None |
| 13 | Create `notification-gate.ts` | None |
| 14 | Create `use-notifications.ts` | Steps 12–13 |
| 15 | Create `use-notification-mutations.ts` | Steps 12–13 |
| 16 | Create `NotificationListPage.tsx` | Steps 14–15 |
| 17 | Add route to `App.tsx` | Step 16 |
| 18 | Add nav group to `AppShell.tsx` | Step 16 |
| 19 | Refactor 4 source-domain services (§39) | Step 9 |
| 20 | Create DB tests | Step 6 |
| 21 | Create API tests | Steps 10–11 |
| 22 | Create Web tests | Steps 17–18 |
| 23 | Create concurrency tests | Steps 10–11 |
| 24 | Run full regression | Steps 19–23 |
| 25 | Migration forensics | Step 6 |

**Evidence**: Dependencies follow implementation patterns.

**Verdict**: PASS

---

## Section 70: Frozen Decision Table

**Required**: Every decision has ONE frozen answer.

| # | Decision | Frozen Answer |
|---|---|---|
| D1 | Scope | In-app only |
| D2 | Realtime | HTTP + polling, no WebSocket/SSE |
| D3 | Notification purpose | System-executed from human-triggered transitions, shared event record |
| D4 | Tenant model | Composite FK, institution-scoped |
| D5 | Recipient identity | `institution_membership_id` |
| D6 | Actor identity | `actor_membership_id` (required for V1) |
| D7 | Generation model | Event-specific methods, after source tx commits |
| D8 | Failure semantics | Source success stays, notification best-effort |
| D9 | Event catalog | 4 events |
| D10 | Scheduled reminders | OUT OF SCOPE |
| D11 | Recipient resolution | Notifications-owned, offering enrollments (active/completed), zero-recipient = no-op |
| D12 | Read/unread | `read_at IS NULL` |
| D13 | Mark one read | ✅ Idempotent via `notification_id` (notifications.id), first-read-wins |
| D14 | Mark all read | ✅ WHERE institution_id + membership_id + read_at IS NULL |
| D15 | Mark unread | ❌ NOT ALLOWED |
| D16 | Delete/archive | ❌ NOT ALLOWED |
| D17 | Retention | Indefinite |
| D18 | Immutability | Snapshotted at creation |
| D19 | Localization | English V1 |
| D20 | Target model | Built internally by Notifications |
| D21 | Tables | 2 |
| D22 | Constraints | 16 |
| D23 | Indexes | 2 |
| D24 | FK pattern | Composite, ON DELETE restrict |
| D25 | Target integrity | Logical polymorphic |
| D26 | Deduplication | ON CONFLICT DO NOTHING, first success owns recipient snapshot |
| D27 | Ordering | `nr.created_at DESC, nr.id DESC` (internal tiebreak, not exposed) |
| D28 | Pagination | limit+1 hasMore, offset ≥ 0 |
| D29 | Unread count | COUNT with partial index |
| D30 | notifications.read | Per-recipient, uses notifications.id as client-facing ID |
| D31 | notifications.manage | Reserved, no V1 surface |
| D32 | Admin broadcast | OUT OF SCOPE |
| D33 | Permission delta | +0 |
| D34 | Route count | 4 |
| D35 | Errors | 1 (NOTIFICATION_NOT_FOUND) |
| D36 | PG error mapping | ON CONFLICT DO NOTHING for expected; generic handler for unexpected |
| D37 | Transactions | Atomic notification creation tx |
| D38 | Lock order | No FOR UPDATE |
| D39 | Concurrency | 4 scenarios |
| D40 | Source integration | 4 event-specific methods, outcome model |
| D41 | Payload contract | Event-specific public, normalized private, no private exports for testing |
| D42 | Content security | Plain text, max lengths |
| D43 | Web routes | 1 (`/notifications`) |
| D44 | Navigation | Nav group + badge |
| D45 | Cache keys | Scoped with identity |
| D46 | Fail-closed | `assertNotificationWriteReady` |
| D47 | Unread filter | Boolean param |
| D48 | Web UX | Card list, tabs, uses item.id (notifications.id) |
| D49 | Accessibility | Keyboard, ARIA, touch |
| D50 | Polling | 30s unread + 30s list |
| D51 | Scale | Human-triggered |
| D52 | Retention | Indefinite |
| D53 | Privacy | No grade values in text |
| D54 | Observability | No service logging V1 |
| D55 | Migration | 0018, 20 objects |
| D56 | Seed impact | +0 |
| D57 | Dependencies | +0 |
| D58 | Files | 18 new, 10 modified |
| D59 | DB tests | 21 |
| D60 | API tests | 46 functional + 4 concurrency = 50 |
| D61 | Web tests | 13 |
| D62 | Concurrency tests | 4 (additional to §60) |
| D63 | Regression | +84 expected |
| D64 | Migration validation | 19 migrations, full forensics |
| D65 | Security | All mitigated |
| D66 | Performance | No benchmark |
| D67 | Scope exclusions | 20 excluded |
| D68 | Future extensions | Schema compatible |
| D69 | Implementation | 25 steps |
| D70 | Decision table | 70 frozen |

**Evidence**: All 70 decisions have exactly one frozen answer.

**Verdict**: PASS

---

## Section 71: Deviations / Open Conflicts

**Required**: List resolved conflicts.

**Planned**: Zero deviations. Zero open conflicts.

| # | Item | Resolution |
|---|---|---|
| 1 | notifications.manage has no V1 use | Reserved for V2 |
| 2 | Grade notification uses generic body | No score in text; student sees score in Grades only |
| 3 | No outbox pattern | Acceptable for V1 |
| 4 | Indefinite retention | Defer cleanup to V2 |
| 5 | English-only text | event_type preserves future localization |
| 6 | No admin broadcast | Separate domain |
| 7 | Grades lifecycle forward-only | Verified from ALLOWED_TRANSITIONS |
| 8 | Grade eligibility: all enrolled | Verified from grade-gradebook.service.ts:177-178 |
| 9 | Content deep-link `/academic/content/:id` | Verified from App.tsx:429 |
| 10 | `patchGradeItem` standalone fn | Verified from export |
| 11 | No service-level logger | Verified from all 4 source files |
| 12 | Source domains own no notification logic | Event-specific methods keep module boundary |
| 13 | Notifications owns recipient resolution | Source passes IDs only |
| 14 | Zero-recipient = no-op, dedupe key not consumed | Frozen in §12, §22 |
| 15 | First success owns recipient snapshot | Frozen in §22 |
| 16 | Concurrent duplicates: exactly 1 notification, N recipients from winning tx | Frozen in §22, §38 |
| 17 | ON CONFLICT DO NOTHING handles expected duplicates | Frozen in §35 |
| 18 | `notificationId` = `notifications.id` (NOT `notification_recipients.id`) | Frozen in §13, §31 |
| 19 | `notification_recipients.id` is INTERNAL ONLY, never exposed to HTTP | Frozen in §13, §19, §31 |
| 20 | Private helpers not exported for testing | Frozen in §41 |
| 21 | No duplicate sequential-dedupe tests | Single test #43 covers sequential dedupe |

**Verdict**: PASS

---

## Section 72: Final Verdict

**Required**: Final assessment.

**Planned**: Notifications V1 plan is VALIDATED.

### Final Frozen Counts

| Metric | Value |
|---|---|
| Tables | 2 |
| Columns | 16 |
| PRIMARY KEY | 2 |
| UNIQUE | 3 |
| FOREIGN KEY | 5 |
| CHECK | 6 |
| Named Constraints | 16 |
| Secondary Indexes | 2 |
| Total DB Objects | 20 |
| Migration | `0018_notifications.sql` (19 migrations total) |
| API Routes | 4 |
| Web Routes | 1 |
| Domain Errors | 1 |
| Event Types | 4 |
| Concurrency Cases | 4 |
| Event-Specific Service Methods | 4 (notifyXxx) |
| Permissions | 2 (existing, +0 delta) |
| Role Mappings | 0 delta |
| Dependencies | +0 production, +0 dev |
| Frozen Decisions | 70 |

### New/Modified Files

| Category | Count |
|---|---|
| New maintained production source files | 12 |
| New test files | 4 |
| New migration SQL files | 1 |
| New generated migration metadata files | 1 |
| Modified maintained production files | 2 |
| Modified source-domain service files | 4 |
| Modified export/config files | 2 |
| Modified navigation files | 1 |
| Modified generated migration metadata files | 1 |
| **TOTAL NEW** | **18** |
| **TOTAL MODIFIED** | **10** |

### Planned Test Deltas

| Package | Before | Delta | After (Expected) |
|---|---|---|---|
| DB | 231 | +21 | 252 |
| API | 1160 | +50 | 1210 |
| Web | 1114 | +13 | 1127 |
| **TOTAL** | **2505** | **+84** | **2589** |

API delta breakdown: §60 = 46 functional tests + §62 = 4 concurrency tests = 50 total.

### Source Domain Integration Points (Exact)

| Domain | File | Export | Method | Transition Detection (INSIDE tx) | Post-commit Call |
|---|---|---|---|---|---|
| Assignments | `assignment-management.service.ts` | `assignmentManagementService` | `.patch()` | `input.status === "published" && row.status === "draft"` | `notifyAssignmentPublished(...)` |
| Assessments | `assessment-management.service.crud.ts` | `crudHandlers` | `.patch()` | `request.status === "published" && locked.status === "draft"` | `notifyAssessmentPublished(...)` |
| Grades | `grade-item.lifecycle.service.ts` | `patchGradeItem` | standalone fn | `request.status === "released" && item.status === "draft"` | `notifyGradeReleased(...)` |
| Content | `content.service.ts` | `contentManagementService` | `.publish()` | `initial.status === "draft"` | `notifyContentPublished(...)` |

### Grades Data Model (Verified)

- `grade_items.name` (NOT `title`)
- `grade_entries.points` (NOT `score`)
- Student: `offering_enrollments.institution_membership_id` (NOT grade_entries column)
- Released items visible to all enrolled without grade_entry

### Deep-Link Paths (Verified)

| Source | Path |
|---|---|
| Assignments | `/assignments/:assignmentId` |
| Assessments | `/assessments/:assessmentId` |
| Grades | `/grades/:subjectOfferingId` |
| Content | `/academic/content/:contentItemId` |

### Read/Mark-Read API Identity (Frozen)

- `notificationId` in HTTP routes = `notifications.id` (canonical client-facing ID)
- `notification_recipients.id` is INTERNAL ONLY — never exposed to HTTP
- Mark-one predicate uses `notification_id` (NOT `notification_recipients.id`)
- `NotificationListItem.id` = `notifications.id`
- Client derives `unread = readAt === null`

### Logging

No service-level logger. Failures silently caught.

### Duplicate-Event Semantics (Frozen)

- Zero-recipient = no-op, dedupe key not consumed
- First successful event creation owns the recipient snapshot
- Concurrent duplicates: exactly 1 notification, N recipients from winning tx only
- ON CONFLICT DO NOTHING handles all expected duplicates
- Raw 23505 leakage = 0 for expected paths

---

NOTIFICATIONS PLAN: VALIDATED

READY FOR NOTIFICATIONS IMPLEMENTATION

POST-CONTENT BASELINE:
DB 231
API 1160
WEB 1114
TOTAL 2505

EXPECTED POST-NOTIFICATIONS BASELINE (PLANNED ONLY):
DB 252
API 1210
WEB 1127
TOTAL 2589

NEXT MIGRATION POSITION:
0018

0018:
ABSENT

PERMISSION DELTA:
+0

ROLE-MAPPING DELTA:
+0

NO OFFICIAL BUILD NUMBER ASSIGNED

STOP.

READY FOR NOTIFICATIONS PLAN REVIEW

---

## Prompt 6 Addendum — Retry / Scheduling / Reminder Engine V2 (Implementation Record)

All numbers below are actual measured values from the live environment at completion.

### Driver Defect Proven (Do Not Reintroduce)
- postgres-js 3.4.9 + drizzle 0.38.4: raw `db.execute(sql\`INSERT ... ON CONFLICT ... DO NOTHING RETURNING\`)`
  inside a transaction returns ZERO rows even when the row was really inserted (silent). Builder
  `.onConflictDoNothing().returning()` inside a transaction is correct; plain INSERT/UPDATE ... RETURNING
  in a transaction is correct. All finalize/release/materialize UPDATEs and ON CONFLICT sites therefore use
  the query builder; raw `sql` survives only in the three claim CTEs of `due-work.processor.ts`
  (`WITH due AS (... FOR UPDATE SKIP LOCKED) UPDATE ... RETURNING`), which contain no ON CONFLICT.
- Pre-existing same-defect site (reported, not fixed): `attendance-alert.service.ts` ~L252.

### Lease Semantics
- `leaseEndFor(now) = Math.max(now.getTime() + claimLeaseMs, Date.now() + claimLeaseMs)` with
  `claimLeaseMs = 30_000`. The injected clock stays authoritative for due-ness; the `Date.now()` floor
  prevents a frozen injected clock from producing born-expired leases. Claim timestamps are bound as
  ISO strings in the raw CTEs. `timestampParam` was removed from db-executor.ts.

### Cross-Suite Claim Races (Test Architecture)
- `runOnce()` claims globally across every suite sharing one test DB. `DueWorkProcessorDeps.phases?: readonly DueWorkPhase[]`
  (`"uncertain" | "retries" | "reminders"`; production passes nothing = all three) isolates suites:
  the processor suite runs `["uncertain","retries"]`, the reminder suite runs `["reminders"]`.
- Per-intent fake-provider counters (`INVOCATIONS_BY_INTENT` / `DELIVERIES_BY_INTENT` / `REPLAYS_BY_INTENT`
  + `...ForIntent` accessors) replace channel-global counts; every assertion is scoped to its own
  notification/intent id. Channel-global counts are forbidden under a shared DB.

### Reminder State Machine (as shipped)
- `processing` never re-stomped; `materialized` never re-armed; `cancelled` re-armable; live-lease
  `processing` not claimable; expired-lease `processing` reclaimable. Retry re-resolves the plan
  (policy + preference + destination) from current state; plan-ineligible before retry clears the
  schedule, consumes no attempt, records no failure.
- `createNotification` split into `writeNotificationInTransaction` + `runPostCommitNotificationEffects`;
  `processReminder` gates post-commit effects on a non-null notification id.
- `REMINDER_POLICIES` is intentionally empty (strict infrastructure, 0 registered reminder types);
  reminder-behavior tests inject fixture policies and report N/A for production reminder types.

### db:test Freeze Updates (Rationale)
- Frozen counts were updated to live-query values, never blanket-patched: 53 public tables,
  50 RLS-enabled, 189 policies, 36 applied migrations, 41 DIRECT, 4 TRANSITIVE, 45 tenant-RLS,
  restricted-role granted tables 45.
- `deferredPolicyTables` in the direct suite gained `notification_reminder_schedules` (0041, pinned by
  its own migration gate suite) so the declared-0022 policy count reconciles (148 = (41−4)x4). The
  transitive suite defers the two delivery tables the same way (0040) and its 0023 exact-expression
  loop now iterates only 0023's two tables. migrate-runner's 3 failures (fresh-apply aborts at 0034;
  frozen file count 32 vs 42 files on disk) are left failing — pre-existing 0034/0036 breakage.

### Remaining db:test Failures (7, every one pre-existing at the pre-Prompt-6 baseline)
- 3 x migrate-runner (0034/0036 fresh-apply + stale file-count freeze).
- 4 x attendance registry canaries: `attendance_alerts` and `attendance_risk_policies` (migrations
  0038/0039) have `institution_id`, RLS enabled and full 4-policy tenant sets, but no
  `TENANT_OWNERSHIP_REGISTRY` entry. The registry-derived equality canaries in direct (:570, :594),
  global (RLS-enabled list) and transitive (:537) fail with a +2 delta. Classification: pre-existing
  Phase-8 P1/P2 gap — reported, not patched; the canaries stay red until the tables are registered.
- db:test trajectory: 17 failed / 6 files (before this prompt's freeze updates) -> 7 failed / 4 files;
  pre-Prompt-6 baseline was 10 failed / 6 files.

### Gate Results at Completion (actual)
- typecheck (api): 198 errors = baseline; 0 in changed files.
- Lint: api 109 errors (assignments/assessments, all pre-existing), web 42 (calendar /
  `CalendarPage is not defined` family), shared 26 (file-service family), database clean —
  0 errors in any changed file.
- database build PASS; db:check PASS; db:generate CLEAN (no schema delta).
- database unit: 3 failed / 76 passed (pre-existing holidays/questions/question_versions trio).
- api full suite: 2085 passed / 720 failed / 22 skipped (2827 tests, 66 files). Dominant cause is the
  pre-existing missing `src/storage/file-service.ts`: `auth-session.routes.test.ts` fails 19/19
  standalone on `Cannot find module '../../storage/file-service.js'`; same cause for
  `notification.http.integration` (10), `openapi-contract`, `health.readiness`, `health.test`.
  No full-suite baseline exists; no Prompt-6 surface is implicated.
- Notification+delivery module set (stability): 132 passed / 10 failed — identical to the
  pre-addendum gate; the 10 are http integration blocked by the file-service load error.
  Reminder 23, processor 14, functional 44, concurrency 4, P5 delivery 21, migration 8: all green.
- Attendance suites: 63/63 green. Web gated surface (notification 13 + attendance 6 +
  attendance-security 3): 22/22.

STOP. PROMPT 7 NOT STARTED.
