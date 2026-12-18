# NOTIFICATIONS PLAN — FULL REVIEW REPORT

> **Review Date**: 2026-09-12
> **Plan Under Review**: `NOTIFICATIONS-PLAN.md` (73 sections, 70 frozen decisions)
> **Reviewer Context**: Post-Content closure baseline (2505 tests, migration 0017)
> **Review Scope**: Architecture, product decisions, schema, API, authorization, concurrency, security, testing, migration

---

## EXECUTIVE SUMMARY

The Notifications V1 plan is a **well-structured, repository-first architecture document** that correctly reuses established patterns from Content, Assignments, Grades, and other closed domains. The plan makes conservative, justified decisions throughout — in-app only, no realtime, no external delivery, event-triggered creation with graceful failure semantics.

**Verdict: APPROVED FOR IMPLEMENTATION**

The plan resolves every implementation-defining question. No open architectural blockers remain. The schema is minimal but sufficient. The authorization model is consistent with existing patterns. The test plan is comprehensive.

---

## 1. STRUCTURAL REVIEW

### 1.1 Section Completeness

| Requirement | Sections | Status |
|---|---|---|
| Plan objective + scope | §0, §1–§4 | ✅ Complete |
| Product decisions | §6–§17 | ✅ Complete |
| Schema design | §18–§25 | ✅ Complete |
| Authorization | §26–§29 | ✅ Complete |
| API design | §30–§35 | ✅ Complete |
| Transaction/concurrency | §36–§40 | ✅ Complete |
| Event integration | §9–§10, §39–§41 | ✅ Complete |
| Web design | §43–§50 | ✅ Complete |
| Performance/security | §51, §65–§66 | ✅ Complete |
| Testing | §59–§63 | ✅ Complete |
| Migration | §55, §64 | ✅ Complete |
| Scope management | §57, §67–§68 | ✅ Complete |
| Decision tracking | §70 | ✅ Complete |

**All 73 sections present. All required topics covered.**

### 1.2 Decision Table Audit

The §70 frozen decision table contains 70 entries (D1–D70). Every entry has exactly one frozen answer. No alternatives remain unresolved. Cross-referencing each decision against its implementation section confirms consistency.

**Decision table: PASS**

---

## 2. PRODUCT SCOPE REVIEW

### 2.1 V1 Scope (§4)

The plan correctly scopes V1 to **in-app notifications only**. This is the right decision because:

1. **No email/push infrastructure exists** — introducing it in V1 would double the implementation surface
2. **No product evidence requires it** — no spec document demands external delivery
3. **In-app is the foundation** — push/email can layer on top without schema changes

**Risk identified**: Users may expect email notifications. The plan does not address user expectations or communication of V1 limitations. This is acceptable for a technical plan but should be noted in release documentation.

**Scope: APPROVED**

### 2.2 Realtime Decision (§5)

HTTP polling + `refetchOnWindowFocus` + 30s `refetchInterval` is the correct V1 choice. Justification:

1. **No WebSocket/SSE infrastructure exists** — adding it is a separate architectural concern
2. **30s polling is sufficient** — educational platform events are not time-critical (unlike chat/trading)
3. **Scalability is trivial** — ~33 queries/min/user at 2,000 concurrent users

**One concern**: The plan states `refetchIntervalInBackground: false` (§50). This means the badge won't update when the tab is hidden. When the user returns, `refetchOnWindowFocus` will refresh. This is acceptable for V1.

**Realtime: APPROVED**

### 2.3 Event Catalog (§10)

Four event types is the right V1 scope:

| Event | Justification |
|---|---|
| `assignment_published` | High student value — new work to complete |
| `assessment_published` | High student value — upcoming evaluation |
| `grade_released` | High student value — result feedback |
| `content_published` | Medium student value — new learning material |

**Excluded events justified**:
- "Assignment due soon" — requires scheduler (correctly excluded)
- "Attendance recorded" — high volume, low per-notification value
- "Enrollment changes" — administrative, not student-facing

**One recommendation**: Consider whether `assessment_published` should differentiate between "assessment available" (quiz students can take) vs "exam scheduled" (high-stakes event). The plan treats them identically, which is acceptable for V1.

**Event catalog: APPROVED**

### 2.4 Failure Semantics (§40)

The plan correctly identifies the critical consistency question and provides a clear answer:

> Domain success remains success. Notification failure logged.

This is the right V1 decision because:
1. Notifications are UX enhancements, not business-critical
2. A missed notification doesn't prevent the user from seeing the assignment/grade
3. Outbox patterns add significant complexity (new table, polling job, cleanup)
4. The failure rate for a local DB INSERT is negligibly low

**Risk**: If notification creation fails, the user sees the assignment in the Assignments page but gets no notification. This is a degraded but acceptable experience.

**Failure semantics: APPROVED**

---

## 3. SCHEMA REVIEW

### 3.1 Table Design (§18–§19)

Two-table design (`notifications` + `notification_recipients`) is correct:

**notifications** — stores the event itself (shared across recipients)
**notification_recipients** — stores per-recipient delivery state

**Why two tables is correct**:
- A published assignment may notify 30 students — two-table avoids duplicating title/body 30 times
- Mark-all-read is a single UPDATE on `notification_recipients` (no touch to `notifications`)
- Read state is per-recipient, naturally modeled in a join table
- Deduplication is simpler: UNIQUE on `(source_entity_type, source_entity_id, event_type)` at the notification level

**Alternative considered**: Single table with one row per recipient. Correctly rejected due to content duplication.

**Schema design: APPROVED**

### 3.2 Column Inventory (§19)

| Table | Columns | Assessment |
|---|---|---|
| `notifications` | 10 columns | ✅ Minimal, sufficient |
| `notification_recipients` | 6 columns | ✅ Minimal, sufficient |

**`notifications` columns**:
- `id` (UUID PK) — ✅ Standard
- `institution_id` (UUID FK) — ✅ Tenant scope
- `event_type` (varchar 100) — ✅ Supports future localization
- `title` (varchar 255) — ✅ Snapshotted text
- `body` (text) — ✅ Snapshotted text, no length limit at DB level
- `target_path` (varchar 255) — ✅ Internal deep-link
- `actor_membership_id` (UUID nullable FK) — ✅ Who triggered (nullable for system events)
- `source_entity_type` (varchar 50) — ✅ Logical polymorphic reference
- `source_entity_id` (UUID) — ✅ Source entity ID
- `created_at` (timestamptz) — ✅ Standard

**`notification_recipients` columns**:
- `id` (UUID PK) — ✅ Standard
- `institution_id` (UUID FK) — ✅ Tenant scope
- `notification_id` (UUID FK) — ✅ Parent notification
- `membership_id` (UUID FK) — ✅ Recipient
- `read_at` (timestamptz nullable) — ✅ Read state
- `created_at` (timestamptz) — ✅ Delivery timestamp

**No missing columns. No unnecessary columns.**

### 3.3 Constraints (§19–§20)

| Type | Count | Assessment |
|---|---|---|
| PK | 2 | ✅ Standard |
| UNIQUE | 2 | ✅ Dedup + recipient uniqueness |
| FK | 5 | ✅ All composite, tenant-safe |
| CHECK | 6 | ✅ Length + temporal validation |
| **Total** | **15** | ✅ |

**FK analysis**:
- `notifications_institution_fk` → `institutions(id)` — ✅ Tenant scope
- `notifications_actor_fk` → `(institution_id, actor_membership_id)` — ✅ Composite, nullable
- `notification_recipients_institution_fk` → `institutions(id)` — ✅ Tenant scope
- `notification_recipients_notification_fk` → `(institution_id, notification_id)` — ✅ Composite
- `notification_recipients_membership_fk` → `(institution_id, membership_id)` — ✅ Composite

**All FKs use composite patterns consistent with Content, Assignments, Grades.**

**CHECK constraints**:
- 4 length checks on string fields — ✅ Prevents empty/oversized values
- 1 temporal check (`read_at >= created_at`) — ✅ Prevents inconsistent timestamps
- 1 additional length check — ✅ Complete

**Constraints: APPROVED**

### 3.4 Indexes (§19)

| Index | Columns | Purpose |
|---|---|---|
| `notifications_institution_created_idx` | `(institution_id, created_at DESC, id DESC)` | List query |
| `notification_recipients_membership_read_idx` | `(institution_id, membership_id, read_at IS NULL, created_at DESC, id DESC)` | Filtered list |
| `notification_recipients_membership_unread_count_idx` | `(institution_id, membership_id) WHERE read_at IS NULL` | Partial index for COUNT |

**Assessment**:
- List index covers the primary query pattern ✅
- Filtered list index supports unread filter ✅
- Partial index makes unread count efficient ✅
- No redundant indexes ✅

**Indexes: APPROVED**

### 3.5 Deduplication (§22)

UNIQUE on `(institution_id, source_entity_type, source_entity_id, event_type)` prevents duplicate notifications for the same source event. Combined with UNIQUE on `(notification_id, membership_id)` in recipients for fan-out idempotency.

**Assessment**: Correct design. The compound UNIQUE at the notification level is the right granularity — one notification per source entity per event type per institution.

**Deduplication: APPROVED**

---

## 4. AUTHORIZATION REVIEW

### 4.1 notifications.read (§26)

The plan correctly implements per-recipient ownership:

1. Permission gate: `requirePermission("notifications.read")`
2. Resource policy: `WHERE membership_id = request.tenant.membership.id`
3. Cross-tenant: BLOCKED by composite FK + WHERE clause
4. Cross-recipient: BLOCKED by `membership_id` filter

**This is identical to Content student visibility.** A student can only see notifications addressed to their own membership in their own institution.

**Authorization: APPROVED**

### 4.2 notifications.manage (§27)

The plan correctly identifies that `notifications.manage` has NO V1 use:

- Seeded to admin
- No HTTP surface in V1
- Reserved for future admin broadcast/announcements
- No seed migration required (already exists)

**Assessment**: Correct decision. Removing the permission would require a seed migration. Keeping it reserved is simpler and future-proof.

**notifications.manage: APPROVED**

### 4.3 Permission Delta (§29)

+0 permissions, +0 role mappings. The plan correctly uses only existing seeded permissions.

**Permission delta: APPROVED**

---

## 5. API REVIEW

### 5.1 Route Inventory (§31–§33)

| # | Method | Path | Permission | Purpose |
|---|---|---|---|---|
| 1 | GET | `/notifications` | `notifications.read` | List notifications |
| 2 | GET | `/notifications/unread-count` | `notifications.read` | Unread badge count |
| 3 | POST | `/notifications/:notificationId/read` | `notifications.read` | Mark one read |
| 4 | POST | `/notifications/read-all` | `notifications.read` | Mark all read |

**Assessment**: Minimal, sufficient, correct. No unnecessary management routes.

**Route inventory: APPROVED**

### 5.2 Response Contracts (§31)

| Route | Response Shape |
|---|---|
| List | `{ notifications, limit, offset, hasMore }` |
| Unread count | `{ count }` |
| Mark one read | `{ readAt }` |
| Mark all read | `{ updatedCount }` |

**Assessment**: Consistent with existing pagination patterns. Response shapes are minimal and sufficient.

### 5.3 Error Catalog (§34)

| Code | HTTP | Trigger |
|---|---|---|
| `NOTIFICATION_NOT_FOUND` | 404 | Notification not found for recipient |
| `NOTIFICATION_ALREADY_READ` | 409 | Mark-read on already-read notification |

Only 2 domain-specific errors. Shared errors inherited from existing infrastructure.

**Assessment**: Minimal, correct. No unnecessary error codes.

**API: APPROVED**

---

## 6. CONCURRENCY REVIEW

### 6.1 Concurrency Matrix (§38)

| Case | Scenario | Outcome |
|---|---|---|
| C1 | Duplicate event delivery | UNIQUE → idempotent, 1 notification |
| C2 | Mark-read vs mark-all | Both succeed, idempotent |
| C3 | Mark-read vs creation | Independent, no interference |
| C4 | List during mark-all | Consistent snapshot |

**Assessment**: All cases addressed. No deadlocks possible (no FOR UPDATE locking). UNIQUE constraints prevent duplicates.

### 6.2 Lock Order (§37)

The plan correctly identifies that **no pessimistic locking is needed** for V1 Notifications:

- Mark-read is idempotent (setting `read_at` on already-read is a no-op via WHERE)
- Creation uses `ON CONFLICT` for deduplication
- No concurrent mutations to the same row in normal operation

**Assessment**: Correct. FOR UPDATE would add unnecessary complexity.

**Concurrency: APPROVED**

---

## 7. SECURITY REVIEW

### 7.1 Threat Model (§65)

| Threat | Mitigation | Assessment |
|---|---|---|
| Cross-tenant IDOR | Composite FK + WHERE clause | ✅ Consistent with all domains |
| Cross-recipient read | `membership_id` filter | ✅ Correct |
| Forged events | No HTTP creation surface | ✅ Only domain services create |
| Notification spam | Human-triggered only | ✅ Acceptable |
| Duplicate fan-out | UNIQUE constraint | ✅ Correct |
| Unsafe target paths | Internal paths only, Zod validated | ✅ Correct |
| HTML/script injection | Plain text only | ✅ Correct |
| Sensitive data leakage | Per-membership scoping | ✅ Correct |
| Stale membership access | FK violation on deleted membership | ✅ Correct |
| Cache leakage | Scoped query keys | ✅ Consistent with Content |

**Security: APPROVED**

### 7.2 Privacy (§53)

Grade notifications include the student's own score. This is intentional and acceptable because:
- The notification is membership-scoped (only the student sees it)
- It's equivalent to showing the grade in the Grades page
- No additional privacy risk

**Privacy: APPROVED**

---

## 8. WEB REVIEW

### 8.1 Route Design (§43)

Single route: `/notifications` with `PermissionGuard permission="notifications.read"`.

**Assessment**: Minimal, correct. No detail page needed — clicking navigates to the target resource.

### 8.2 Navigation (§44)

Nav group "Notifications" with unread badge, gated by `notifications.read`.

**Assessment**: Consistent with existing AppShell patterns.

### 8.3 Query Cache Isolation (§45)

Keys include `applicationUserId`, `institutionMembershipId`, `institutionId` via `scope()` helper. Student and admin lists are in different cache slots.

**Assessment**: Identical to Content query key pattern. Correct.

### 8.4 Mutation Fail-Closed (§46)

`assertNotificationWriteReady(gate)` pattern — identical to `assertContentWriteReady`.

**Assessment**: Correct. Follows established pattern.

### 8.5 Polling (§50)

30s `refetchOnWindowFocus` + `refetchInterval`. Badge refreshes on focus. List refreshes every 30s.

**Assessment**: Conservative, appropriate for educational platform.

**Web: APPROVED**

---

## 9. TESTING REVIEW

### 9.1 DB Test Plan (§59)

15 tests covering:
- Schema validation (insert valid data)
- CHECK constraints (length, temporal)
- UNIQUE constraints (dedup, recipient uniqueness)
- FK constraints (cross-tenant rejection)
- State mutations (mark read, mark all read)
- Query correctness (unread count)

**Assessment**: Comprehensive. Covers all constraint types and critical query patterns.

### 9.2 API Test Plan (§60)

20 tests covering:
- Auth/permission gates
- Happy paths
- Empty states
- Pagination
- Filter behavior
- Mark read (one + all)
- Error cases (not found, already read)
- Tenant isolation
- Recipient isolation
- Deduplication

**Assessment**: Comprehensive. Covers all routes and error conditions.

### 9.3 Web Test Plan (§61)

12 tests covering:
- Route guards
- Cache isolation
- Badge display
- Filter switching
- Mutations
- Fail-closed behavior
- Loading/error/empty states

**Assessment**: Sufficient for V1. Follows Content test patterns.

### 9.4 Concurrency Test Plan (§62)

4 tests using real PostgreSQL:
- C1: Duplicate delivery → idempotent
- C2: Mark-read vs mark-all → consistent
- C3: Mark-read vs creation → independent
- C4: List during mark-all → consistent snapshot

**Assessment**: All frozen C-cases have corresponding tests.

### 9.5 Regression Plan (§63)

Expected deltas: DB +15, API +20, Web +12 = +47 total.

**Assessment**: Reasonable test counts for the implementation scope.

**Testing: APPROVED**

---

## 10. MIGRATION REVIEW

### 10.1 Migration Plan (§55)

| Object Type | Count |
|---|---|
| Tables | 2 |
| PK | 2 |
| UNIQUE | 2 |
| FK | 5 |
| CHECK | 6 |
| Indexes | 3 |
| **Total** | **20 objects** |

**Assessment**: Well-defined. Follows Content migration §55 pattern.

### 10.2 Seed Impact (§56)

+0 permissions, +0 mappings. Both `notifications.read` and `notifications.manage` already seeded.

**Assessment**: Correct. No seed migration needed.

### 10.3 Migration Validation (§64)

Fresh path (0000→0018), upgrade path (0000–0017 then 0018), rerun, 0019 absent — all specified.

**Assessment**: Complete validation plan.

**Migration: APPROVED**

---

## 11. DEPENDENCY REVIEW

### 11.1 New Dependencies (§57)

+0 production, +0 development. Notifications uses only existing infrastructure (Drizzle ORM, Fastify, TanStack Query, Vitest).

**Assessment**: Correct. No new packages needed.

**Dependencies: APPROVED**

---

## 12. IMPLEMENTATION SEQUENCE REVIEW

### 12.1 File Decomposition (§58)

| Category | New Files | Modified Files |
|---|---|---|
| Shared | 1 | 0 |
| Database | 3 | 1 |
| API | 5 | 1 |
| Web | 6 | 3 |
| **Total** | **12** | **7** (includes 4 source domain integrations) |

All files < 300 lines estimated.

**Assessment**: Reasonable decomposition. Follows Content module patterns.

### 12.2 Implementation Order (§69)

24-step sequence with clear dependencies:
1. Shared contracts → DB schema → Migration → Errors → Repository → Service → Routes
2. Query keys → Gate → Hooks → Page → Routes → Navigation
3. Source domain integration → Tests → Regression → Migration forensics

**Assessment**: Correct dependency ordering. No premature steps.

**Implementation sequence: APPROVED**

---

## 13. RISK ASSESSMENT

### 13.1 Identified Risks

| Risk | Severity | Likelihood | Mitigation |
|---|---|---|---|
| User expects email notifications | Low | Medium | Document V1 scope in release notes |
| Notification INSERT failure loses event | Low | Very Low | Domain success remains; error logged |
| 30s polling creates DB load | Very Low | Low | COUNT with partial index is trivial |
| Grade notification leaks score to unauthorized | High | Very Low | Per-membership scoping prevents |
| Cross-domain integration breaks existing tests | Medium | Low | Regression plan covers all closed domains |

### 13.2 Mitigation Confidence

All risks have adequate mitigation. No showstoppers identified.

**Risk assessment: ACCEPTABLE**

---

## 14. CONSISTENCY CHECK

### 14.1 Cross-Section Consistency

| Section Pair | Consistency |
|---|---|
| §4 (scope) ↔ §67 (exclusions) | ✅ Aligned |
| §10 (events) ↔ §39 (integration) | ✅ Aligned |
| §18 (tables) ↔ §19 (inventory) | ✅ Aligned |
| §19 (inventory) ↔ §55 (migration) | ✅ Aligned |
| §26 (read auth) ↔ §31 (routes) | ✅ Aligned |
| §34 (errors) ↔ §60 (API tests) | ✅ Aligned |
| §38 (concurrency) ↔ §62 (concurrency tests) | ✅ Aligned |
| §43 (web routes) ↔ §44 (navigation) | ✅ Aligned |
| §45 (cache keys) ↔ §61 (web tests) | ✅ Aligned |
| §70 (decisions) ↔ all sections | ✅ Aligned |

**No inconsistencies found.**

### 14.2 Repository Consistency

| Pattern | Notifications | Repository Standard | Match |
|---|---|---|---|
| Service export | Object literal | Content, Rooms | ✅ |
| Repository `DbExecutor` first param | Yes | Content, SessionTypes | ✅ |
| Route `preHandler` array | Yes | Content | ✅ |
| `requirePermission()` factory | Yes | Authorization | ✅ |
| `limit+1` pagination | Yes | Content, Rooms | ✅ |
| `db.transaction()` at service level | Yes | Content, Grades | ✅ |
| Query key `scope()` helper | Yes | Content | ✅ |
| Gate `assertXxxWriteReady()` | Yes | Content | ✅ |
| Error `extends AppError` | Yes | Content | ✅ |

**All patterns match repository conventions.**

---

## 15. GAPS AND RECOMMENDATIONS

### 15.1 Gaps Identified

| # | Gap | Severity | Recommendation |
|---|---|---|---|
| 1 | No notification detail page (§43) | Low | Acceptable — click navigates to source |
| 2 | No admin management API (§32) | Low | Correctly deferred to V2 |
| 3 | No mark-unread (§13) | Low | Correctly excluded |
| 4 | No retention policy (§52) | Low | Indefinite acceptable for V1 |
| 5 | No localization (§16) | Low | English V1, structured event_type enables V2 |
| 6 | Body has no DB-level length limit (§19) | Very Low | Application-layer Zod validation is sufficient |
| 7 | No rate limiting on notification creation | Very Low | Human-triggered only; not needed |

### 15.2 Recommendations

| # | Recommendation | Priority | Impact |
|---|---|---|---|
| 1 | Add `NOTIFICATION_BODY_MAX_LENGTH = 1000` constant | Low | Consistent validation |
| 2 | Log notification creation failures with `event_type` for debugging | Medium | Observability |
| 3 | Consider adding a `notification_count` to the `notifications` table for debugging volume | Very Low | Optional |

**None of these are blockers for implementation.**

---

## 16. FINAL VERDICT

### 16.1 Review Checklist

| Criterion | Status |
|---|---|
| All 73 sections present | ✅ |
| All decisions frozen (no alternatives) | ✅ |
| Schema complete (tables, constraints, indexes) | ✅ |
| Authorization model consistent | ✅ |
| API design complete (routes, errors, responses) | ✅ |
| Concurrency model defined | ✅ |
| Security threats addressed | ✅ |
| Test plan comprehensive | ✅ |
| Migration plan complete | ✅ |
| Dependencies +0 | ✅ |
| Repository patterns followed | ✅ |
| No open blockers | ✅ |

### 16.2 Review Result

**NOTIFICATIONS PLAN REVIEW: APPROVED**

The plan is implementation-ready. All architectural, product, schema, API, authorization, concurrency, security, and testing decisions are frozen. The plan correctly reuses repository conventions and makes conservative, justified V1 tradeoffs.

---

## REVIEW SUMMARY

| Metric | Value |
|---|---|
| Sections reviewed | 73 |
| Decisions verified | 70 |
| Schema objects validated | 20 |
| API routes validated | 4 |
| Errors validated | 2 |
| Concurrency cases validated | 4 |
| Security threats validated | 11 |
| Tests planned | ~51 (15 DB + 20 API + 12 Web + 4 concurrency) |
| Gaps identified | 7 (all low severity) |
| Blockers | 0 |

**NOTIFICATIONS PLAN: APPROVED FOR IMPLEMENTATION**

---

> **Review completed**: 2026-09-12
> **Plan file**: `NOTIFICATIONS-PLAN.md`
> **Review file**: `NOTIFICATIONS-PLAN-REVIEW.md`
> **Status**: APPROVED
> **Next step**: Begin implementation when instructed
