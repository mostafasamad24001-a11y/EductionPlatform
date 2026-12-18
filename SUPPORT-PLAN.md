# Support Requests Foundation V2 — Phase 8 Prompt 7

**Source:** Master Architecture audit (roadmap-audit trail) + Phase 8 program mandate + actual repository
**Status:** Authoritative — the single answer for every Support scope/behavior question

---

## Section 1: Master Architecture Support Audit

The repository contains no standalone Master Architecture document. The authoritative
source trail is the validated roadmap-audit series plus the Phase 8 program mandate:

| Source | Support finding |
|---|---|
| `POST-ANNOUNCEMENTS-ROADMAP-AUDIT.md` (§18) | Support / Tickets — **NOT ROADMAP-BACKED** — zero planning evidence |
| `POST-AUDIT-LOG-ROADMAP-AUDIT.md` (§19) | Support / Tickets — **NOT ROADMAP-BACKED** — 0 repo hits |
| `POST-PLATFORM-ADMIN-ROADMAP-AUDIT.md` | Support / Tickets — **ABSENT** — `support` matches are ordinary code words |
| Phase 8 program (Prompt 7 mandate) | **Creates the Support Requests domain** — governing mandate for this phase |

Conclusion: Support is **required by the Phase 8 program mandate**; every fine-grained
sub-feature (categories, priority, assignee, SLA, escalation, reopen windows, requester
close) has **zero source backing** and is therefore excluded unless the program text
itself directs the build (case domain, lifecycle, replies, internal notes, attachments,
notifications, security).

## Section 2: Existing Support-Like Features Audit (PART B)

| Candidate | Finding |
|---|---|
| Support case/ticket domain | **NONE** — 0 hits across schema, API routes, web routes, shared schemas, permissions, notification types, audit actions, tests |
| `SupportContact` web widget (`institution-settings/support-contact.tsx`, Phase 3 P8) | Static mailto/external-URL contact display from `supportEmail`/`supportUrl` institution settings — **not** a case domain; untouched |
| Q&A report / content report / abuse report | **NONE exist** — no confusion risk |
| Feedback form / help ticket form | **NONE** |
| Duplicate Support domain | **NO** |

## Section 3: Authoritative Answers (the 24 questions)

1. **What is a Support Case?** A tenant-local durable domain entity: one member's
   request for help from the institution's support staff, with a server-generated case
   number, a subject, and a public conversation.
2. **Who can create one?** Institution members holding `support.cases.create`
   (seeded to `student` and `teacher` roles). Admin is responder, not requester.
3. **What tenant/platform scope owns it?** **Tenant-local only.** The case's
   `institution_id` is server-derived from the authenticated tenant context.
   Platform Support: **N/A** — no source backing; Platform Admin stays a global
   operational plane with zero tenant-support access.
4. **Who can read it?** Requester (own case only) and institutional support staff
   (`support.cases.manage`, same tenant). Nobody else — same-tenant peers, ordinary
   teachers, other tenants, Platform Admin, anonymous: all blocked.
5. **Who can reply publicly?** The requester (own case) and support staff, while the
   case is `open`, `in_progress`, or `resolved`. Replies on a `closed` case are blocked
   for everyone until a staff reopen.
6. **Whether internal notes exist.** **YES** — same message table with a server-owned
   typed `visibility` column (`public` | `internal`). Requester-facing projections are
   built without internal rows at the repository level (not filtered in the client).
7. **Who can create internal notes.** Only holders of `support.cases.manage`.
   The requester reply route has no visibility parameter at all.
8. **Whether assignment exists.** **NO / N/A** — not source-backed; deferred to
   Prompt 8 decisions. No assignee column exists.
9. **Whether priority exists.** **NO / N/A** — not source-backed. No priority column.
10. **Whether categories exist.** **NO / N/A** — not source-backed. No category column.
11. **What status lifecycle exists.** `open → in_progress → resolved → closed` plus
    reopen (`resolved|closed → open`). Server-authoritative; every transition is an
    explicit command with a version precondition; there is no generic status PATCH.
12. **Whether requester can close.** **NO** — not source-backed. Requesters never
    mutate status.
13. **Whether requester can reopen.** **NO** — staff-only reopen.
14. **Whether support staff can resolve/close.** **YES** — resolve from
    `open`/`in_progress`, close from `resolved`, reopen from `resolved`/`closed`.
15. **How attachment access works.** Phase-5 generalized private storage: reserve a
    signed write capability under a server-generated object key, upload bytes directly
    to the provider, finalize links inside the message transaction after re-validating
    prefix/ownership/metadata; downloads mint short-lived signed read URLs on
    authorization; signed URLs are never persisted.
16. **How case history is preserved.** Messages, attachments, and
    `support_case_status_history` rows are append-only; resolve/close/reopen never
    delete anything; there is no delete endpoint for cases or messages.
17. **How Notifications are generated.** Canonical Prompt-4/5/6 path: the domain
    transaction writes the Notification row via `writeNotificationInTransaction`
    (dedupe by the (institution, source, event_type) unique index), then
    `runPostCommitNotificationEffects` fans out delivery; the Support module never
    sends email/SMS itself and never retries.
18. **How duplicate Notifications are prevented.** One logical event = one stable
    source identity: case-created → case id; reply → message id; status change →
    status-history row id. A replayed transaction cannot double-write; distinct
    replies get distinct notifications.
19. **How requester privacy is enforced.** Separate requester/staff DTOs and
    repository projections (internal notes never read for requester queries),
    authorization before every read/write, tenant RLS on all five tables, and
    notification payloads limited to case reference + safe summary.
20. **How cross-Tenant access is prevented.** Server-derived tenant on every query,
    RLS defense-in-depth (restricted role verified), case numbers unique per tenant,
    lookup by case number still authorization-bound.
21. **Whether Platform Admin participates.** **NO** — no implicit tenant support
    access, no fake membership, no RLS bypass.
22. **How case numbering works.** Per-tenant atomic counter
    (`support_case_number_counters`, `INSERT … ON CONFLICT DO UPDATE … RETURNING`),
    format `SC-` + 6-digit zero-padded number, immutable, never client-supplied,
    tenant-unique (no global volume leak), no COUNT(*).
23. **How concurrent replies/status changes remain safe.** Replies append
    independently (stable order `created_at, id`); status commands carry
    `expectedVersion` and CAS the case `version` (mismatch → 409
    `SUPPORT_STALE_VERSION`); notification rows are written inside the same
    transaction as the mutation.
24. **How Prompt 8 can extend this.** Assignment/queue/search/SLA can be added as new
    columns/tables and new commands without touching the case/message/history model,
    the notification contracts, or the requester DTOs.

## Section 4: Decision Matrix (explicit N/A answers)

| Feature | Decision | Rationale |
|---|---|---|
| Platform Support scope | N/A | No source; Platform Admin is a separate operational plane |
| Categories | NOT SOURCE-BACKED | No values exist anywhere; inventing TECHNICAL/BILLING etc. is forbidden |
| Priority | NOT SOURCE-BACKED | No levels, no authority rule in source |
| Assignee | NOT SOURCE-BACKED (Prompt 8) | Operations workflow; no source authority |
| Requester close/cancel/withdraw | NOT SOURCE-BACKED | Only staff mutate status |
| Reopen time window | NONE | No invented 7/14/30-day rule; reopen is an explicit staff action any time |
| Reply edit/delete | NOT SOURCE-BACKED | Messages immutable; history preserved |
| Case delete | ABSENT | No hard delete; closed ≠ deleted |
| SLA / first-response / escalation | NOT SOURCE-BACKED → deferred | Prompt 8 only if source-backed |
| Tags / custom fields / watchers / read receipts / merge | ABSENT | CRM overbuild, forbidden |
| Search | N/A in Prompt 7 | List filters: status only; full search → Prompt 8 |
| Realtime case events | N/A | Canonical notification realtime hint + refetch; no new realtime surface |
| Email-to-ticket / external helpdesk | NONE | Forbidden |
| Requester confirmation notification | NO | Staff notification is the functional need; create response confirms to requester ("do not assume both") |
| `in_progress` notification | NO | Internal working state |
| `closed` notification | NO | Requester already notified at resolve |

## Section 5: Schema (1 cohesive migration `0042_support_requests.sql`)

| Table | Ownership | Purpose |
|---|---|---|
| `support_cases` | DIRECT_TENANT | case number, subject, status, version, requester membership, timestamps (resolved_at/closed_at, last_activity_at) |
| `support_case_number_counters` | DIRECT_TENANT | per-tenant atomic case-number sequence |
| `support_case_messages` | TRANSITIVE (→ cases) | public replies + internal notes, `visibility` check-constrained, author membership, append-only |
| `support_case_status_history` | TRANSITIVE (→ cases) | from/to status, actor membership, occurred_at — requester-safe |
| `support_case_attachments` | TRANSITIVE (→ messages) | object key + filename/content-type/byte-size metadata (branding-logo precedent: metadata on owning entity; no files table exists) |

Initial message: the case's initial description is stored as the first
`public` message authored by the requester (one canonical conversation model — no
duplicated `case.description` column).

## Section 6: Permissions / Roles / Notifications

- Permissions (29 → 31): `support.cases.create` (student, teacher),
  `support.cases.manage` (admin). No new role.
- Role mappings (55 → 58): student 12, teacher 19, admin 27.
- Notification registry (7 → 10 types, all optional, BASE_CHANNELS):
  `support_case_created` (→ staff), `support_case_reply` (→ counterparty),
  `support_case_status_changed` (→ requester, resolved + reopened only).

## Section 7: Git / Operations Boundary

No commit, no push, no cloud, dependency delta 0, one migration, local-first only.

---

# Support Operations + Admin/User Workspace V2 — Phase 8 Prompt 8

Prompt 8 polishes and completes the Prompt-7 surface. It is **not** a feature
invention pass. Every capability below was re-derived from the actual Prompt-7
implementation (`packages/database/src/schema/support.ts` is the schema of
record) plus the Master Architecture. Prompt-7 already concluded several
workflow features are NOT SOURCE-BACKED; Prompt 8 does **not** invent them.

## Section 8: Operational Capability Matrix (re-audited against Prompt-7)

| Capability | Verdict | Basis |
|---|---|---|
| Work queue (ALL_AUTHORIZED scope) | **REQUIRED — implemented** | Read model over canonical `support_cases`; explicit `support.cases.manage` authorization; server-side search before results leave server |
| Queue scope UNASSIGNED | N/A | No `assignee` column exists → nothing is unassignable |
| Queue scope ASSIGNED_TO_ME | N/A | No `assignee` column exists |
| Assignment / self-assign / reassign / unassign | N/A | Not SOURCE-BACKED in Prompt 7 |
| Priority | N/A | No `priority` column exists |
| Category | N/A | No `category` column exists |
| SLA / first-response / overdue | N/A | No SLA columns exist; SLA state derived server-side only (nothing to derive from) |
| Escalation / auto-routing | N/A | Not SOURCE-BACKED; mandate forbids auto-assignment |
| Queue counts | **REQUIRED — implemented** | Server-computed `GROUP BY status` aggregate; same authorization as queue; unassigned/mine/overdue counts N/A |
| Advanced filtering (status + created/activity date range) | **REQUIRED — implemented** | Columns exist (`created_at`, `last_activity_at`); bounded, parameterized |
| Search: case-number exact lookup | **REQUIRED — implemented** | Normalized, authorization-scoped, anti-enumeration (empty result for foreign/unknown) |
| Search: subject substring | **REQUIRED — implemented** | Bounded (≤100), escaped/parameterized ILIKE, case-insensitive, within authorized tenant scope only |
| Search: requester directory | N/A | Not source-backed; would expose a broad email/name directory |
| Search: internal-note full text | N/A | Mandate: do not index internal notes |
| Search: full-text infra (Elasticsearch/etc.) | N/A | Forbidden; no extension added |
| Case activity timeline | **REQUIRED — implemented** | Derived read model (UNION over case_created + messages + status history); NOT the generic Audit table; no `support_events` duplication |
| Requester timeline projection | **REQUIRED — implemented** | `visibility='public'` at query layer; internal notes never read |
| Staff timeline projection | **REQUIRED — implemented** | Public + internal + status; distinct DTO from requester |
| Resolution / close / reopen workflow | **ALREADY_COMPLETE (Prompt 7)** | Explicit commands, CAS version, requester notified on resolve/reopen only; Prompt 8 adds no mutation |
| Resolution summary | N/A | Not in Prompt-7 schema; do not add |
| Requester reply auto-reopen | N/A (by design) | Prompt 7: reply on resolved does NOT auto-reopen |
| Internal notes UX | **ALREADY_COMPLETE (Prompt 7)** | Distinct composer + styling exists |
| Attachment UX | **REQUIRED — implemented** | Reserve → signed PUT/POST → finalize via `attachmentRefs`; upload/remove/error handled; attachment refs dropped on remove |
| Notification deep links | **ALREADY_COMPLETE (Prompt 7)** | Stable semantic IDs; `/support/:id` (requester) / `/admin/support/:id` (staff) via `targetPath`; internal notes never notify requester; count changes send nothing |
| Realtime | N/A | App has no websocket infra; invalidation via TanStack refetch/invalidate (documented actual mechanism) |
| Bulk actions | N/A | Mandate forbids |
| Generic PATCH of status/priority/assignee | N/A | Mandate forbids; explicit domain commands only |

## Section 9: Prompt-8 API surface (12 → 15 routes)

- Extend `GET /support/manage` query (shared schema): `q` (subject),
  `caseNumber`, `createdFrom/To`, `activityFrom/To`, `sortBy` (allowlist
  `lastActivity|createdAt`), `sortOrder` (`asc|desc`). Typed column map — no
  string interpolation. Stable tie-break `id`.
- `GET /support/manage/counts` — `GROUP BY status` aggregate, same
  authorization as queue.
- `GET /support/manage/:caseId/timeline` — staff projection (public + internal
  + status).
- `GET /support/cases/:caseId/timeline` — requester projection (public +
  status; `visibility='public'` at query layer; skip initial NULL→open event).

Timeline is a UNION ALL over canonical facts ordered `(occurred_at, id)`
descending, bounded, with attachments fetched per page. No queue/timeline
table duplication.

## Section 10: Migration (exactly 1)

`0043` adds exactly two justified indexes: `support_cases_institution_last_activity_idx (institution_id, last_activity_at DESC)` — the default queue sort, which the existing `support_cases_staff_queue_idx (institution_id, status, last_activity_at DESC)` cannot serve when no status filter is applied (status sits in the middle of that key) — and `support_cases_institution_created_idx (institution_id, created_at DESC)` backing the `createdAt` sort option and the created-date range filter. Status filtering and case-number lookup stay on the pre-existing `support_cases_staff_queue_idx` and `support_cases_institution_case_number_unique`. Journal pin 43 → 44. No empty migration.

## Section 11: Operations absolute rules honored

Queue ≠ all cases (explicit authorization); search authorized server-side
before results leave server; requester-safe timeline ≠ staff timeline ≠ audit
≠ notifications; SLA state server-derived only (N/A here); explicit domain
commands; no bulk mutations; no auto-assignment; fully local-first; no
commit/push/git add.

## Section 12: Prompt-8 implementation decisions (record)

- **Timeline (web)**: windowed replace-paging (limit 50) over the server
  timeline read model; events rendered reversed so the newest sits at the
  bottom; "Load earlier events" swaps in the older window, "Newest events"
  returns to offset 0. The generic messages/statusHistory sections were
  removed from both detail pages — the timeline is the single conversation
  surface on each plane.
- **Attachments**: reserve → upload (capability + required headers + CSRF,
  absolutized local-dev URL) → finalize refs. Parent-held drafts with
  functional updaters; submit blocked only while a row is uploading or failed
  after upload (`UPLOAD_FAILED`); pre-validation rejections (size/type/name/
  count) render removable rows and never block. Filename policy is
  printable-ASCII (mirrors server), surfaced as `attach.badName`.
- **Staff composer gating (documented degradation)**: the only reservation
  route requires `support.cases.create`, which the admin role does not hold
  (it has `manage`). Staff reply/internal-note composers therefore render the
  picker only for create-holders; no new reservation route was invented.
- **Queue (web)**: status tabs with server-computed counts; search applies on
  submit, with case-number-shaped terms sent as `caseNumber` (normalized
  server-side) and everything else as `q`; combined sortBy:sortOrder select;
  one date column at a time with inclusive day bounds; any change resets
  offset to 0.
- **Ledger ripple**: manual application of `0043` inserted the tracking row
  into `drizzle.__drizzle_migrations` on both DBs, so the two live pins on
  that ledger (`database-security-context.db.test.ts`,
  `postgrest-claim-compatibility.db.test.ts`) moved 37 → 38 — same precedent
  as Prompt 7's live-count pins; both tests green again and db:test returns to
  its 7-failed baseline (attendance registry canaries ×4 + migrate-runner ×3).

# Phase-8 Adversarial Hardening - Prompt 9

## Section 13: Defects found and fixed

- **D1 (critical, live-DB break) — frozen audit CHECKs**: migration `0031`
  froze `audit_logs` CHECK constraints at 85 actions / 31 entities while the
  shared enum grew to 91 / 32. The five `support_case.*` actions and
  `academic_year.rollover.completed` were rejected at INSERT time, and since
  `appendAuditEvent` runs inside the domain transaction (atomicity A2), every
  support mutation and the Phase-7 rollover were dead in production shape.
  Fixed by the prompt's single allowed migration
  `0044_audit_check_phase8.sql` (DROP IF EXISTS + ADD CONSTRAINT with the
  full 91/32 lists); applied to dev + test with ledger rows. Live parity
  proven (91/91, 32/32, forged values still rejected, append-only DELETE
  trigger intact); ledger pins moved 38 → 39. Permanent regression lock: the
  support adversarial suite asserts a live audit row per action type.
- **D2 (audit-completeness gap) — attendance ownership registry**:
  `attendance_risk_policies` and `attendance_alerts` (Phase-8 migrations
  0038/0039) were missing from `TENANT_OWNERSHIP_REGISTRY`, so the
  registry-driven live RLS/grant audits skipped them (4 db:test canaries).
  Added as `directTenant(...)` string entries (no Drizzle definitions — the
  chain has no snapshots for 0038/0039, so schema additions would make
  db:generate emit CREATE TABLE for existing tables). The three live suites
  (direct/transitive/global-identity, 81/81) now verify their four tenant
  policies + grants; registry pins moved (58 entries / 48 direct / 52 RLS /
  52 granted / 53 policy tables); the unit suite's stale checks carry a
  two-name documented schemaless exemption and sit at the pre-existing
  3-failure baseline (holidays/questions unclassified family, not Phase-8).

## Section 14: Adversarial suites (all real-DB unless marked pure)

- **Support ×18** (`support-adversarial.db.test.ts`): live audit commit per
  action + forged-action CHECK rejection; mass-assignment (.strict rejects 17
  forged fields); pagination bounds + SQL-fragment injection accepted as
  data; same-tenant peer IDOR + indistinguishable 404 + forged-authorship
  append blocked; cross-tenant staff isolation on every surface;
  internal-note inference (timeline, lastActivityAt, JSON-insensitivity);
  concurrent same-version status race (1 winner, 1 history row); stale
  version 409; invalid transitions + closed-state reply block; notification
  producer failure ×2 (domain mutation survives).
- **Notification ×10** (`notification-adversarial.db.test.ts`): dedupe x10
  sequential + concurrent on the REAL unique (institution, source, event)
  — the pre-existing "concurrency" suite mocks the DB and its dedupe test
  never asserts a row count; peer/cross-tenant mark-read IDOR (404, victim
  row untouched); cross-tenant mark-all-read changes 0 rows; composite-FK
  recipient injection rejected; mark-read x10 idempotent (one stable
  readAt); read-all race coherence (unreadCount == read_at IS NULL);
  mandatory-preference bypass lock (all-false override cannot disable
  attendance alerts; in_app never suppressible; push never invented).
- **Delivery ×6** (`delivery-adversarial.db.test.ts`): orchestrate x10
  sequential + concurrent (1 intent/channel, 1 attempt, 1 provider call per
  intent); deliverIntent x10 (attempt #1 exactly once via conflict-safe
  reservation); stolen-lease guard (forged token → "stale", zero sends, zero
  state change); same-valid-token x10 (exactly one attempt #2); processor
  x10 concurrent runOnce (per-intent exactly-once claim under real
  contention).
- **Attendance ×12** (`attendance-adversarial.db.test.ts`): the partial
  unique index `attendance_alerts_open_episode_unique` had never been
  exercised live (existing tests only string-match migration 0039) — x10
  sequential + concurrent identical open-episode inserts race the live index
  (1 survivor); live service RESOLVE path (disabled policy →
  not_evaluable → risk_not_evaluable) with the historical snapshot never
  rewritten; cross-tenant + peer read isolation on the real alert table;
  composite-FK alert injection (student + academic year) rejected;
  policy-less tenants write no alert; pure boundary matrix (strictly-below
  rate, at-or-above absences, zero-sessions not_evaluable, incomplete-data
  rule skipping).

## Section 15: Honest limitations (documented, not hidden)

- **Test-DB provisioning gap**: the test database lacks `holidays`
  (chain migration 0032 exports it in the schema module but the table is
  absent from the test target), so the metrics-backed CREATE path of the
  alert sync cannot run there; the dedupe defense itself (the partial unique
  index the service's ON CONFLICT targets) is what the x10 attacks exercise
  live. Fixing test-DB provisioning is a database-package concern outside
  this prompt's migration budget.
- **Connection ceiling**: the test server runs `max_connections = 20`; four
  adversarial suites in parallel workers exhausted it ("too many clients"),
  so every ten-way fan-out runs through an in-file gate of 3 in-flight
  calls — the database still races simultaneous writers per burst.
- **D5 unchanged**: `notifyAttendanceAlert` remains a dead producer;
  documented, deferred to Prompt 10.
- **Flaky band**: the api full suite (2991 tests) shows the known wholesale
  fail families (http-integration/structural/auth ≈ 700 tests); the two
  suspicious unit files suspected during the sweep pass 27/27 in isolation.

## Section 16: Verified final gates (Prompt 9)

- 4 adversarial suites: 46/46 — green individually, in parallel ×3, and
  under full-suite load; api typecheck 198 / lint 109 (exact baseline);
  database unit 3 failed / 76 passed (exact baseline family); database
  db:test 3 failed / 481 passed (was 7 — the 4 registry canaries are fixed);
  web 138 failed / 1611 passed of 1749 (exact baseline); shared lint 26
  (exact baseline); database typecheck 0; db:check + db:generate clean;
  migration journal 45; ledger 39.

## Section 17: Phase-8 closure record (Prompt 10)

Prompt 10 re-read the sources, re-ran every gate from zero, and fixed only
genuine, bounded, closure-blocking defects. What changed and what the numbers
are now:

**Chain and runtime repairs (all closure-blocking):**

- `0034_submission_files` removed from the chain (superseded Phase-5 design;
  FK'd a `file_metadata` table that exists in no migration, snapshot, or
  schema; never applied to any database; zero consumers after the dead-chain
  unwire). Journal entries 44; the idx gap at 34 is intentional.
- `0036_prompt1_question_bank` repaired in place: the inline 1-vs-2 column FK
  replaced with the canonical table-level composite
  `questions_created_by_membership_fk (institution_id, created_by_membership_id)
  → institution_memberships ON DELETE set null`, mirroring
  `src/schema/questions.ts` exactly. Never before applied anywhere.
- `0045_default_year_trigger_repair` added (justified migration): 0029's
  `app_security.ensure_default_year_is_current` referenced the unqualified
  enum under `SET search_path = pg_catalog, pg_temp`, so any
  `institution_configs.default_academic_year_id` change failed 42704 and
  blocked demo-seed repair (and therefore `local:verify`). The fix fully
  qualifies `public.academic_year_lifecycle_status`; the hardened proconfig is
  deliberately preserved (security tests pin it).
- `apps/api/src/modules/assignments/assignment.routes.ts`: `submissionFileRoutes`
  unwired — its static chain imports modules that exist nowhere in the repo,
  which made `app.ts` itself unloadable (tsx's `.ts` substitution had hidden
  this from the live server; vitest could not).
- Untracked build artifact `assessment-attempt.repository.attempts.js` (a
  TypeScript-content `.js` shadowing the real `.ts`) deleted: vitest/rollup
  resolved it literally, which killed the assessments chain at transform and
  was the root of ≈700 "wholesale" api-suite failures for multiple prompts.
- `packages/shared`: dead `file-openapi-schemas.ts` (0 importers) and
  `storage/storage-provider.ts` (only an unresolvable-subpath dead consumer)
  deleted; `file-metadata-types.ts` / `schemas/uid.schema.ts` compile-fixed.
  Shared build now exits 0 (was exit 2 with ≈90 errors).
- Stale closure pins refreshed to the seed source of truth (31 permissions /
  58 role_permissions): `scripts/local-verify.mjs`, and the live RBAC pins in
  `authorization-context.live-db.integration.test.ts` (12/19/27/22/19/19/12).
  `infra/supabase/readiness-manifest.json` re-synced to the chain (45,
  `0045_default_year_trigger_repair`).
- `packages/database/tests/migrate-runner.db.test.ts` pins certify the full
  from-zero replay (45 applied / 0 skipped; idempotent 0/45; 62 tables;
  journal 45 / sqlFiles 45).

**D5 final adjudication:** `notifyAttendanceAlert` stays a documented dead
producer. The attendance-alert module explicitly excludes notification
creation by design ("No Notification records, no recipients, no delivery"),
and the helper's own contract says it is "invoked explicitly by the alert
wiring" — a wiring step no prompt has delivered. No plan section mandates
alert→notification fan-out, so this is DEFERRED, not a Phase-8 defect; the
helper is the single designed entry point and nothing documents the behavior
as done.

**Final gates (Prompt 10 actuals):** fresh replay from zero: prepare →
45 applied/0 skipped → idempotent 0/45, exit 0 each, 62 tables / 55 RLS /
209 policies, ledger 45; migrate-runner 4/4; bootstrap ×2 exit 0; local:verify
×2 (42 checks each); adversarial ×2 46/46 with zero leftover rows; db:test
484/484 (32 files) exit 0; db unit 3 failed / 76 passed (pre-existing
holidays/questions/question_versions registry-classification family);
OpenAPI contract 13/13 (every registered route — including all 30 Phase-8
routes — documented, canonical envelopes, auth declared); web 138 failed /
1611 passed of 1749 (exact baseline); api typecheck 198 (exact baseline) /
lint 101 (baseline 109; the drop is the deleted shadow artifact's own
  lint debt — every file Prompt 10 touched contributes 0 issues); api suite
  34 failed /
3180 passed / 6 skipped of 3220 (was 738 failed before the artifact and
chain repairs).

**Remaining non-Phase-8 failures (all deterministic, root-caused, pre-existing,
never executable before Prompt 10's repairs):** assessments family
(~13: `AssessmentAttemptDefinitionError` is thrown in
`assessment-attempt.service.answers.ts`/`finalize.ts` without being imported,
plus deeper frozen-race assertions); assignments first-write contract
(`assignment_submissions.submitted_at` NOT NULL from 0014 vs the draft-first
200 contract; ~5 across routes/service/concurrency/instrumentation); auth
fixture drift (~10: `createDisposableAuthUser` inserts an `aud` column that
prepare's minimal `auth.users (id uuid)` does not have); grade item-sync
instrumentation (1) and ±2 race-timing tests under parallel load.
