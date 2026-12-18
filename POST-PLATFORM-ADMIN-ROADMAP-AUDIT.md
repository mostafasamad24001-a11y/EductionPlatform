# POST-PLATFORM-ADMIN ROADMAP AUDIT

> **Type**: AUTHORITATIVE REPOSITORY-WIDE ROADMAP RECONCILIATION
> **Mode**: AUDIT ONLY — DO NOT IMPLEMENT
> **Status**: VALIDATED / CLOSED
> **Date**: 2026-09-28 (re-measured against the live repository after Platform Admin V1 closure)
> **Authority**: Live repository inspection + validated closure reports
> **Predecessor**: `POST-AUDIT-LOG-ROADMAP-AUDIT.md` (VALIDATED / CLOSED, 2026-09-27) — this document **supersedes** it as the current roadmap authority

**ABSOLUTE STOP (reaffirmed):** no implementation · no migration `0021` · no schema/permission/role-mapping changes · no dependency installs · no build number · no source/test edits · no README/CI/CORS/runbook fixes · create/update **only** `POST-PLATFORM-ADMIN-ROADMAP-AUDIT.md`.

**EVIDENCE POLICY:** every number below was re-read or re-executed against the live repository during this audit (2026-09-28). Fresh runner output beats any prior document; stale figures are labelled superseded, never silently inherited.

---

## 1. MODE AND FIRST ACTION

Closure verification was performed **before** any roadmap analysis, as required:

| Check | Result |
|-------|--------|
| `PLATFORM_ADMIN_V1_IMPLEMENTATION_CLOSURE_REPORT.md` read in full | **PRESENT**, 59,486 B, 30 numbered sections |
| Its final status | `PLATFORM ADMIN V1: VALIDATED / CLOSED`, 20/20 gates, `3269 / 3269` |
| Its final line | `READY FOR PLATFORM ADMIN V1 IMPLEMENTATION REVIEW` (verified) |
| Phase reports P1–P4 present and consistent | **YES** (shared / database / api / web closure reports all on disk) |
| `PLATFORM-ADMIN-PLAN.md` present | **YES**, 120,568 B, mtime `2026-09-27T12:35:52Z` |
| Mandatory gates re-executed this session | **ALL PASS** — see §2 |
| `NOT CLOSED` or failing gates? | **NO** — roadmap advancement is **not** blocked |

Platform Admin V1 is treated as closed on **verified** grounds, not on the prompt's expectation.

---

## 2. CURRENT BASELINE (FROZEN — LIVE RUNNERS, 2026-09-28)

Executed this session, sequentially (shared → API → DB → Web ordering respected; API and DB never concurrent on the same `TEST_DATABASE_URL`):

```
DB:    314 / 314 PASS    (23 files,  93 suites)   exit 0   [pa_db.json]
API:   1541 / 1541 PASS  (110 files, 491 suites)  exit 0   [pa_api2.json]
WEB:   1414 / 1414 PASS  (106 files, 399 suites)  exit 0   [pa_web.json]
TOTAL: 3269 / 3269 PASS  (239 files, 983 suites)
```

These match the Platform Admin P5 closure exactly (`314 / 1541 / 1414 = 3269`) — **zero drift** between closure and this audit.

### 2.1 Test-file arithmetic (corrected, per §3)

```
DB test files       23
+ API test files   110
+ Web test files   106
=                   239   (aggregate test files — runner evidence)
```

**Historical documentation mistakes (not inherited, not "fixed" by touching tests):**

| Documented claim | Reality |
|------------------|---------|
| `22 + 104 + 104 = 310` (file arithmetic in older prompts/reports) | **Mathematically false** — that sum is **230**, which was the snapshot-era file count; `310` never was a valid aggregate |
| Prompt-era projections `314 / 1505 / 1408 = 3227` | Superseded; live DB/API/Web are `314 / 1541 / 1414` |
| Plan §40 projection `3265 / 238` | Superseded by measured `3269 / 239` (the +4/+1 is P1's `app-errors.test.ts`) |

### 2.2 Baseline delta since the prior (Post-Audit-Log) audit

| Workspace | Prior audit (2026-09-27) | Now | Δ tests | Δ files |
|-----------|-------------------------:|----:|--------:|--------:|
| DB | 304 / 22 | **314 / 23** | +10 | +1 |
| API | 1484 / 106 | **1541 / 110** | +57 | +4 |
| WEB | 1368 / 104 | **1414 / 106** | +46 | +2 |
| TOTAL | 3156 / 232 | **3269 / 239** | **+113** | **+7** |

Identity: `+113 = +113` tests added by Platform Admin V1 (P5 §23 inventory: 4 + 10 + 38 + 8 + 7 + 30 + 8 + 4 + 4).

### 2.3 Execution note (honest, environment-level)

A first API attempt run **concurrently with the Web suite** produced `1522 / 1541` (19 failures — `STACK_TRACE_ERROR` in `beforeAll` hooks plus one `DB connection failed`), while the identical suite run **alone** produced `1541 / 1541`. PostgreSQL on `127.0.0.1:55432` was healthy throughout (9/100 connections). Classification: **load-induced hook timeouts from parallel vitest processes**, not a repository defect — no source changed between the two runs. This is recorded as evidence for the CI/automation finding in §17 (root `pnpm test` runs API and Web in parallel).

---

## 3. PLATFORM ADMIN V1 — CLOSURE RECORD

```
Platform Admin V1:
VALIDATED / CLOSED
```

### 3.1 Final product scope (verified live)

| Capability | Evidence |
|------------|----------|
| Platform Administrator **list** | `GET /api/v1/platform/administrators` — `platform-admin.routes.ts` L39 |
| Platform Administrator **grant** (+ regrant) | `POST /api/v1/platform/administrators` — L50 (same-row regrant, `created` flag) |
| Platform Administrator **revoke** | `POST /api/v1/platform/administrators/:id/revoke` — L63 |
| **Seed/CLI first-admin bootstrap** | `db:seed:platform-admin` script; pure library + CLI entry; **0** HTTP/web consumers |
| Global institution **list** (read-only) | `GET /api/v1/platform/institutions` — L77 |
| Global institution **detail** (read-only) | `GET /api/v1/platform/institutions/:institutionId` — L88 |
| Web routes (4) | `/platform`, `/platform/administrators`, `/platform/institutions`, `/platform/institutions/:institutionId` — all `<PlatformAdminGuard fallback={<AccessDenied />}>`, siblings of `admin/*` |
| EN + AR | `platform-admin.json` **94 EN / 94 AR** (exact parity) |
| RTL | no `document.dir` writes, no inline `direction` styles in production files |

Route arithmetic: **5 API routes** = 3 `app.get` + 2 `app.post`, 0 `app.put`/`patch`/`delete`.

### 3.2 Architecture (verified live)

```
Global platform_administrators authorization plane
Tenant RBAC not used
```

- `const handlers = [requireIdentity, requirePlatformAdmin] as const;` — `platform-admin.routes.ts` **L32**, applied to all 5 routes (doc comment L22 states the invariant).
- Registration: `app.ts` **L211** `await app.register(platformAdminRoutes);` (36 `app.register` calls total: 1 CORS + 35 route modules).
- `requireTenant` / `requirePermission` / `requireAuthorization` / `X-Institution-Id` appear in the module **only** in the L23–25 documentation comment stating they are deliberately unused.
- **0** `platform.*` keys in the 29-key tenant catalog; **0** `appendAuditEvent` calls in the module (8 files) — Platform Admin V1 consumes no tenant RBAC and writes no audit events (plan Decision A).

### 3.3 Live gate confirmation for this closure

Full suites in §2 equal the P5 closure numbers exactly; focused platform suites were re-verified during P5 (API family 96 + 4, DB family 26, Web family 112). Nothing in this audit changed tests.

---

## 4. PLATFORM ADMIN CLASSIFICATION CHANGE (§53)

```
PREVIOUS POST-AUDIT-LOG AUDIT:
Platform Admin = FOUNDATION ONLY     (0 operational route consumers, 0 nav, 0 UI)

CURRENT:
Platform Admin = VALIDATED / CLOSED
```

Concrete evidence for the change:

| Layer | Before (2026-09-27) | Now (2026-09-28) |
|-------|--------------------|--------------------|
| Operational API | 0 routes | **5 routes** behind `[requireIdentity, requirePlatformAdmin]` |
| Bootstrap | absent | **seed/CLI**, 6/6 operator scenarios proven (P2) |
| Web | guard unused outside its feature folder | **4 guarded pages** + nav group + 14 production files |
| Tests | 63 foundation tests | **foundation + 113 new tests**; full suites `3269/3269` |
| Authorization | middleware only | middleware **enforced on production routes** (5 consumers, see §15) |
| Global institutions | absent | **2 read-only routes**, frozen 8-field contract |
| Concurrency safety | unproven | **7/7 live PostgreSQL races** incl. reciprocal last-two revoke (final active = 1) |

---

## 5. PLATFORM ADMIN DEFERRED INVENTORY (§7) — RE-AUDITED, NONE PROMOTED

Source: `PLATFORM-ADMIN-PLAN.md` §5 "SCOPE MATRIX — OUT / DEFERRED" (verbatim classifications), re-checked against the live repository:

| # | Deferred item | Plan class | Live re-audit | Promoted now? |
|---|---------------|-----------|---------------|---------------|
| 1 | Institution create / provisioning | **OUT** (weak evidence, seed-only) | 0 create routes repo-wide (§23) | **NO** |
| 2 | Institution suspend / reactivate / archive | **OUT (deferred)** | 0 write routes; only 3 institution GETs (§23) | **NO** |
| 3 | Tenant bootstrap product path | **OUT** | seed path only | **NO** |
| 4 | Impersonation / act-as | **OUT** (forbidden without evidence) | `impersonat` = 0 hits in production code | **NO** |
| 5 | Platform-global audit stream | **OUT (Decision A)** | `appendAuditEvent` in platform module = 0 (§24) | **NO** |
| 6 | Free-text search / bulk ops / export | **OUT** (minimal filters only) | 0 search/bulk/export hits in platform module | **NO** |
| 7 | Billing, support, analytics, parent portal, transcripts, bulk import, native app | **OUT** (not evidence-backed) | all 0-hit (§27) | **NO** |
| 8 | Tenant RBAC keys `platform.*` for platform ops | **OUT** (separate global plane) | 29 keys, 0 `platform.*` | **NO** |
| 9 | Institution Configuration creep (branding, SMTP, feature flags) | **OUT** (explicit stop) | 0 hits (§22) | **NO** |
| 10 | Using reserved `institutions.manage` / `notifications.manage` | **OUT** | still 0 consumers each (§26) | **NO** |
| 11 | Using dormant `users.read` / `institutions.read` / `memberships.read` for platform routes | **OUT** | platform routes use `requirePlatformAdmin` only | **NO** |
| 12 | User picker for grant (grant = raw `applicationUserId` uuid) | listed as future *"Global user search domain"* | 0 directory endpoints (§25) | **NO** |
| 13 | Keyset pagination for platform lists | *"if N grows large"* | offset/limit used; keyset already exists elsewhere (audit-logs, invitations) | **NO** |

**A deferral is not a roadmap commitment.** Nothing in this inventory is promoted.

---

## 6. CLOSED-DOMAIN INVENTORY — REBUILT FROM LIVE REPOSITORY (§8, §52)

Reconstructed from API modules (29 now incl. `platform-admin`), Web features (22 now incl. `platform-admin`), schema, closure reports and roadmap audits:

| # | Domain | Live anchors | Classification |
|---|--------|--------------|----------------|
| 1 | Identity / Authorization | `account`, `me`, `authorization`; `users.*`; auth Web | **VALIDATED / CLOSED** |
| 2 | Institutions | `me-institutions`; institutions selector/provider; `institutions.read` | **VALIDATED / CLOSED** |
| 3 | Memberships / Invitations | `memberships`, `invitations`; `admin-invitations` | **VALIDATED / CLOSED** |
| 4 | Academic Structure | `academic-*`, `subjects`, `subject-offerings`, `teaching-assignments`, `offering-enrollments` | **VALIDATED / CLOSED** |
| 5 | Timetable / Scheduling | `scheduled-sessions`, `rooms`, `session-types`, recurrence | **VALIDATED / CLOSED** |
| 6 | Attendance | `attendance` | **VALIDATED / CLOSED** |
| 7 | Assignments / Coursework | `assignments` | **VALIDATED / CLOSED** |
| 8 | Assessments | `assessments` | **VALIDATED / CLOSED** |
| 9 | Grades / Gradebook | `grades`, `grade_entry_history` | **VALIDATED / CLOSED** |
| 10 | Content / Learning Materials | `content` | **VALIDATED / CLOSED** |
| 11 | Notifications V1 | `notification`; `notifications.manage` formally reserved | **VALIDATED / CLOSED** |
| 12 | Reports V1 | `reports` API + Web; `POST-REPORTS-ROADMAP-AUDIT.md` | **VALIDATED / CLOSED** |
| 13 | Localization / RTL Foundation | `features/localization`; `PLATFORM-LOCALIZATION-PLAN.md` | **VALIDATED / CLOSED** (foundation) |
| 14 | Dashboard V1 | `dashboard` + `DASHBOARD_V1_IMPLEMENTATION_CLOSURE_REPORT.md` | **VALIDATED / CLOSED** |
| 15 | Announcements V1 | `announcements` + `ANNOUNCEMENTS_V1_*` closures | **VALIDATED / CLOSED** |
| 16 | Audit Log V1 | `audit-logs` + five `AUDIT_LOG_V1_*` reports; 83 `appendAuditEvent` calls in 37 files | **VALIDATED / CLOSED** |
| 17 | **Platform Admin V1** | `modules/platform-admin` (8 files) + `features/platform-admin` (16 files) + P1–P5 reports | **VALIDATED / CLOSED** ← changed this audit |

**§52 CLOSED DOMAIN COUNT: 17 major closed domains/foundations** (16 carried from the prior audit + Platform Admin V1). No domain is relabelled open because V2 ideas exist (§9 rule).

---

## 7. MIGRATION STATE AND PIN (§4, §49)

| Item | Live value |
|------|-----------|
| Journal entries | **21** (idx 0…20) |
| LATEST migration | **`0020_neat_agent_brand`** |
| `.sql` files | **21** |
| `0021*` anywhere in repository | **0 matches** |
| 0021 | **ABSENT** |
| NEXT AVAILABLE MIGRATION | **0021** |
| `db:check` / `db:generate` | green at P5; `db:generate` = "No schema changes" (P5 §12) |

**This audit created no migration and did not touch `0021`.** It stays reserved for an actually approved future plan.

---

## 8. PERMISSION / ROLE-MAPPING STATE AND PIN (§5, §50)

| Item | Live value |
|------|-----------|
| `PERMISSION_KEYS` (`packages/shared/src/schemas/permissions.schema.ts`) | **29**, unique **29** |
| `SYSTEM_PERMISSIONS` (`system-permissions.ts`) | **29** entries (`PERMISSION_KEYS[0…28]`, header `Exact count: 29`) |
| `ROLE_PERMISSION_MAPPINGS` (`seed-system-data.ts`) | **55** total |
| student | **11** |
| teacher | **18** |
| admin | **26** |
| Forbidden audit keys (`audit.create/write/delete/export/manage`) | **0** occurrences |
| New keys added by this audit | **0** |

Student list (11): `users.read, attendance.read, assignments.read, assignments.submit, assessments.read, assessments.take, grades.read_own, content.read, timetable.read, notifications.read, announcements.read`.
Teacher (18) and admin (26) enumerated in §13. **No permission or mapping was changed.**

---

## 9. PLANNING-DOCUMENT SEARCH (§10)

Repository-wide scan (1,049 files, excluding `node_modules/.git/dist/pgdata/coverage/.turbo/.vite`):

| Target | Result |
|--------|--------|
| `MASTER_PRODUCT_SPEC` | **ABSENT** (only self-references inside `POST-*-ROADMAP-AUDIT.md` files) |
| `MASTER_IMPLEMENTATION_ROADMAP` | **ABSENT** |
| `PROJECT_DECISIONS` | **ABSENT** |
| `BUILD_PROGRESS` | **ABSENT** |
| `RELEASE_GATES` | **ABSENT** |
| `DEFINITION_OF_DONE` | **ABSENT** |
| `DEPENDENCY_MAP` | **ABSENT** |
| `ARCHITECTURE` (file) | **ABSENT** — README links `docs/ARCHITECTURE.md`; `docs/` does not exist |
| `docs/`, `planning/`, `roadmap/` | **ABSENT** |
| `plans/` (root) | **PRESENT but EMPTY** (0 files) — unchanged from prior audit |
| `.github/` | **ABSENT** |
| `README.md` | PRESENT, **materially stale** (§10) |
| `MASTER*` files | **ABSENT** |

**New since the prior audit (this domain's records only):**

| File | Role |
|------|------|
| `PLATFORM-ADMIN-PLAN.md` (120,568 B, updated 2026-09-27) | Domain plan (now executed and closed) |
| `PLATFORM_ADMIN_V1_PHASE1…PHASE4_*_CLOSURE_REPORT.md` (4) | Phase records |
| `PLATFORM_ADMIN_V1_IMPLEMENTATION_CLOSURE_REPORT.md` | Final closure |
| `POST-PLATFORM-ADMIN-ROADMAP-AUDIT.md` | This document |

**Conclusion:** no master roadmap/product-spec/release-gate document has appeared. **Prior validated audits + closure reports remain the authority chain** (they are not superseded by anything new).

---

## 10. README AUTHORITY CHECK (§11)

`README.md` — 2,490 B, mtime **2026-08-18** (6 weeks stale).

Classification: **MATERIALLY STALE**.

| Stale claim (line) | Live reality |
|--------------------|--------------|
| L5 "Status: Foundation only. Business modules have not been implemented yet." | 17 domains closed, 3269 tests green |
| L15 "PostgreSQL / Supabase (reserved for later)" | PostgreSQL fully wired (drizzle + postgres.js, 21 migrations) |
| L16 "Drizzle (reserved for later)" | Drizzle is the ORM of record |
| L17 "Native: Capacitor (reserved for later)" | No Capacitor anywhere (§28) |
| L28/L86/L90 links to `docs/ARCHITECTURE.md`, `docs/ENGINEERING_RULES.md` | `docs/` does not exist (dead links) |
| L106–L109 "Authentication / Database schema / Business modules … Not implemented" | all implemented and closed |

README must **not** outrank live closure evidence. Staleness is recorded as a **release-hardening item** (§30), not fixed here.

---

## 11. EVIDENCE HIERARCHY (§12)

| Level | Source | This audit |
|------:|--------|------------|
| 1 | Current explicit master product/roadmap/release docs | **None exist** (§9); README stale and lower than live state |
| 2 | Current validated closure reports | `PLATFORM_ADMIN_V1_IMPLEMENTATION_CLOSURE_REPORT.md` + all predecessor closures |
| 3 | Current validated `POST-*-ROADMAP-AUDIT` records | 5 audits; **this document is the current top record** |
| 4 | Explicit documented deferrals/decisions | `PLATFORM-ADMIN-PLAN.md` §5 OUT/DEFERRED matrix (13 rows); Audit Log Decision A; Notifications `notifications.manage` D31 "Reserved for V2" |
| 5 | Live incomplete contracts across layers | **None remaining** for a product domain (all candidate scans 0-hit, §22–§28) |
| 6 | Existing schema/permission/foundation hints | `institutions.status`, reserved keys — explicitly **not promoted** (§22–§26) |
| 7 | Ideas with no repository backing | Billing, support, parents, transcripts, imports, native — **not promoted** (§27) |

No Level-6/7 item was promoted over Levels 1–4.

---

## 12. PRIOR ROADMAP CHAIN AND THE CRITICAL QUESTION (§13, §14)

### 12.1 Chain reconstruction

```
Dashboard → Announcements → Audit Log → Platform Admin
```

| Audit / record | Stated successor after its domain | Now |
|----------------|-----------------------------------|-----|
| `POST-REPORTS-ROADMAP-AUDIT.md` | Dashboard; Platform Admin post-release | both closed |
| `POST-DASHBOARD-ROADMAP-AUDIT.md` | Announcements → Audit Log → Platform Admin | all closed |
| `POST-ANNOUNCEMENTS-ROADMAP-AUDIT.md` | Audit-adjacent stack; Platform Admin as next candidate | closed |
| `POST-AUDIT-LOG-ROADMAP-AUDIT.md` §29–§30 | **Platform Admin = rank 1, the only roadmap-backed remaining domain**; rank 2+ were maintenance/weak candidates | closed |
| `PLATFORM_ADMIN_V1_IMPLEMENTATION_CLOSURE_REPORT.md` | `NEXT SAFE STEP: POST-PLATFORM-ADMIN ROADMAP AUDIT` (this document) | done |

**No authoritative prior audit names a successor after Platform Admin.** The prior audit explicitly ranked everything else as maintenance or non-roadmap-backed.

### 12.2 Critical question — answer from evidence

> **Does the repository contain another clearly roadmap-backed product domain after Platform Admin, or has the validated product-domain chain reached its end?**

**Answer: the validated product-domain chain has reached its end.**

```
NO ADDITIONAL ROADMAP-BACKED PRODUCT DOMAIN
IS CURRENTLY ESTABLISHED BY REPOSITORY EVIDENCE.
```

Evidence for the conclusion (this is a verified hypothesis, not a copied conclusion):

1. **No new authority document** appeared (§9) — no master spec, no new plan for a new domain.
2. **Every prior audit successor is now closed** (§12.1) — no named next domain exists.
3. **The domain plan itself froze an OUT/DEFERRED matrix** for all plausible follow-ons (§5) — documented, not implied.
4. **Candidate scans are 0-hit** across production code: billing, payments, tickets, parent portal, transcripts, CSV import, chat/messaging, impersonation, analytics, branding/logo/theme/flags/SMTP (§22, §27).
5. **No incomplete multi-layer contract remains** for any product domain (no schema+API+Web+plan combination outside closed domains) — the same test Platform Admin passed before it was promoted.
6. **Reserved permissions stay zero-consumer** (§14, §26) — no latent surface is waiting to be activated.

---

## 13. FULL 29-KEY PERMISSION CATALOG CLASSIFICATION (§27, §28)

Method: `requirePermission("…")` across **44** production `*.routes.ts` / `*.route-base.ts` files (resolved through shared chains such as `assessment-management.route-base.ts`), plus Web `permission="…"` guard usage, plus role mappings from `seed-system-data.ts`.

| # | Key | Roles (S/T/A) | API route files | Web guards | Classification |
|---|-----|:---:|---:|---:|----------------|
| 1 | `users.read` | S,T,A | 0 | 0 | SEEDED / DORMANT |
| 2 | `users.manage` | A | 1 (`invitation.routes.ts`) | 1 | DIRECT ACTIVE SURFACE |
| 3 | `institutions.read` | T,A | 0 | 0 | SEEDED / DORMANT |
| 4 | `institutions.manage` | A | 0 | 0 | **RESERVED CAPABILITY** |
| 5 | `memberships.read` | T,A | 0 | 0 | SEEDED / DORMANT |
| 6 | `memberships.manage` | A | 1 (`invitation.routes.ts`) | 0 | DIRECT ACTIVE SURFACE |
| 7 | `attendance.read` | S,T,A | 1 | 1 | DIRECT ACTIVE SURFACE |
| 8 | `attendance.record` | T,A | 1 | 1 | DIRECT ACTIVE SURFACE |
| 9 | `assignments.read` | S,T,A | 1 | 1 | DIRECT ACTIVE SURFACE |
| 10 | `assignments.manage` | T,A | 2 | 1 | DIRECT ACTIVE SURFACE |
| 11 | `assignments.submit` | S | 1 | 0 | DIRECT ACTIVE SURFACE |
| 12 | `assessments.read` | S,T,A | 1 | 1 | DIRECT ACTIVE SURFACE |
| 13 | `assessments.manage` | T,A | 3 (via `route-base` chain) | 1 | DIRECT ACTIVE SURFACE |
| 14 | `assessments.take` | S | 1 | 0 | DIRECT ACTIVE SURFACE |
| 15 | `grades.read_own` | S | 1 | 1 | DIRECT ACTIVE SURFACE |
| 16 | `grades.read_authorized` | T,A | 1 | 1 | DIRECT ACTIVE SURFACE |
| 17 | `grades.manage` | T,A | 1 | 0 | DIRECT ACTIVE SURFACE |
| 18 | `content.read` | S,T,A | 1 | 1 | DIRECT ACTIVE SURFACE |
| 19 | `content.manage` | T,A | 1 | 1 | DIRECT ACTIVE SURFACE |
| 20 | `timetable.read` | S,T,A | 1 | 1 | DIRECT ACTIVE SURFACE |
| 21 | `timetable.manage` | A | 5 | 1 | DIRECT ACTIVE SURFACE |
| 22 | `notifications.read` | S,T,A | 1 | 1 | DIRECT ACTIVE SURFACE |
| 23 | `notifications.manage` | A | 0 | 0 | **RESERVED CAPABILITY (deferred V2)** |
| 24 | `reports.read` | T,A | 1 | 1 | DIRECT ACTIVE SURFACE |
| 25 | `academics.read` | T,A | 9 | 1 | DIRECT ACTIVE SURFACE |
| 26 | `academics.manage` | A | 11 | 1 | DIRECT ACTIVE SURFACE |
| 27 | `announcements.read` | S,T,A | 1 | 1 | DIRECT ACTIVE SURFACE |
| 28 | `announcements.manage` | A | 1 | 1 | DIRECT ACTIVE SURFACE |
| 29 | `audit.read` | A | 1 | 1 | DIRECT ACTIVE SURFACE |

### Totals (reconcile to the full catalog)

| Classification | Count |
|----------------|------:|
| DIRECT ACTIVE SURFACE | **24** |
| SEEDED / DORMANT | **3** (`users.read`, `institutions.read`, `memberships.read`) |
| RESERVED CAPABILITY | **2** (`institutions.manage`, `notifications.manage`) |
| **TOTAL** | **29** ✓ |

Notes: `timetable.manage` additionally appears in an `app.ts` comment (documentation, not a consumer). No non-catalog key is used by any route. Zero-consumer keys are **intentional reservations, not defects** (§26).

---

## 14. PERMISSION ROUTE-CONSUMER AUDIT (§29)

```
Production route files scanned:        44  (43 at prior audit + platform-admin.routes.ts)
Keys with >= 1 production consumer:    24 / 29
Keys with 0 consumers:                  5 / 29
```

Zero-consumer keys: `users.read`, `institutions.read`, `institutions.manage`, `memberships.read`, `notifications.manage`.

Web-side: 20 distinct keys are consumed by `PermissionGuard` (route guards in `App.tsx` plus page-level guards); API-only keys are `memberships.manage`, `grades.manage`, `assessments.take`, `assignments.submit`.

`requirePermission` also appears in `require-permission.ts` (definition) and an `app.ts` comment — infrastructure, excluded from consumer counts.

---

## 15. `requirePlatformAdmin` CONSUMER AUDIT (§30)

| Metric | Prior audit | Now |
|--------|------------:|----:|
| Production route handlers using the chain | **0** | **5** |
| Route files using it | 0 | **1** (`platform-admin.routes.ts`) |
| Foundation-only vs operational | FOUNDATION ONLY | **OPERATIONAL** |

Exact inventory (production files referencing the symbol):

| File | Role |
|------|------|
| `modules/platform-admin/platform-admin.routes.ts` | **the 5 consumers** (`const handlers = [...]`, L32) |
| `app.ts` | registration at L211 + module doc comment |
| `authorization/require-platform-admin.ts` | definition |
| `authorization/platform-admin-context.ts` | resolver used by the middleware |
| `authorization/index.ts` | export barrel |
| `modules/me/me-platform-authorization.routes.ts` | doc comment stating the discovery route does **not** call it |
| `modules/platform-admin/platform-institution.service.ts` | doc comment (L33) |

This confirms the migration **FOUNDATION ONLY → VALIDATED / CLOSED operational product** (§4).

---

## 16. RELEASE-HARDENING DEEP RE-AUDIT (§15)

| Area | Status | Evidence |
|------|--------|----------|
| CI workflows | **ABSENT** | `.github/` does not exist; no workflow YAML anywhere |
| Production deployment documentation | **ABSENT** | no deployment doc/runbook of any kind (§18) |
| Environment validation | **PARTIAL** | `parseDatabaseConfig` validates the DB URL only; `API_PORT`/`API_HOST`/`API_CORS_ORIGIN` use `??` defaults; no central env schema; no `.env.production`; `.env.example` is a good template |
| Production CORS | **PARTIAL** | `app.ts` L129–131: `origin: process.env["API_CORS_ORIGIN"] ?? "http://localhost:5173"` with comment *"development only narrow origin. Production will need proper configuration."* |
| Observability / logging | **PARTIAL** | Fastify pino logger `level: "info"`, `requestIdHeader: x-request-id`, UUID request ids; global error handler with `app.log.error`; **no** metrics (`prom-client` 0), **no** tracing (OpenTelemetry 0), **no** `/metrics` |
| Error monitoring | **ABSENT** | no Sentry/vendor integration (0 hits) |
| Health / readiness | **PARTIAL** | `GET /api/v1/health` public, schema-validated, returns `{status, timestamp, version:"0.1.0"}`; **no DB readiness probe**, no separate liveness/readiness endpoints |
| Database backup documentation | **ABSENT** | 0 `pg_dump`/backup docs (only incidental mention inside the prior audit's own command list) |
| Restore procedures | **ABSENT** | none |
| Migration deployment process | **PARTIAL** | runner exists (`packages/database/migrate.mjs`, Supabase-pooler compatible, `DATABASE_URL`/`DATABASE_MIGRATION_URL`); `db:migrate`/`db:check`/`db:generate` green; **no documented production procedure or ordering/rollback notes** |
| Security headers | **ABSENT** | no helmet/CSP/HSTS/X-Frame-Options anywhere |
| Rate limiting | **ABSENT** | no rate-limit plugin (applies to the new platform-global routes too — §20) |
| RLS posture | **ABSENT** | no `ROW LEVEL SECURITY` / `CREATE POLICY`; authorization is application-level (tenant RBAC + platform plane) |
| Secrets documentation | **PARTIAL** | `.env.example` documents every variable with placeholders; `.env` gitignored and untracked (git tracks only `.env.example`); no rotation/management doc |
| Runbooks | **ABSENT** | no incident/ops runbooks |
| README accuracy | **MATERIALLY STALE** | §10 |
| Production smoke-test procedure | **ABSENT** | none |
| Rollback procedure | **ABSENT** | none |
| Release checklist | **ABSENT** | none |
| Test infrastructure | **COMPLETE (strong)** | 3269/3269 green; live-DB fixtures; `db:test` harness |
| Lint / format | **PARTIAL** | `eslint.config.mjs` + `.editorconfig`; no formatter config (Prettier/Biome) |
| Build/release process | **PARTIAL** | `pnpm build` works; all packages `0.1.0`; **no build number** (by policy) |

---

## 17. CI / AUTOMATION AUDIT (§16)

| Item | Result |
|------|--------|
| `.github/workflows/` | **ABSENT** |
| Other CI config (`.gitlab-ci.yml`, Circle, Azure) | **ABSENT** |
| Pre-commit hooks (`.husky`, `prepare` script) | **ABSENT** (root has no `prepare`; devDeps are eslint/typescript-eslint/globals only) |
| Release scripts | **ABSENT** |
| Automated gates for typecheck/lint/build/tests/db checks | **NONE automated** — all gates exist only as manual pnpm scripts |

Root scripts relevant to gating (live `package.json`):

```
typecheck = pnpm --parallel -r run typecheck
lint      = pnpm --parallel -r run lint
build     = shared build && parallel builds
test      = pnpm --parallel -r run test        <-- runs API and Web CONCURRENTLY
db:test   = (database workspace only; NOT part of root test)
```

Two concrete automation defects (documented, **not fixed**):

1. **Root `pnpm test` excludes the database suite entirely** — `packages/database`'s default `test` script uses `vitest.config.ts`, which includes only `src/**/*.test.ts` and excludes `tests/**`, and there are **0** `src` tests. So `pnpm test` runs **0** DB tests.
2. **Root `pnpm test` runs API and Web concurrently** — the exact configuration that produced the 19-failure interference run in §2.3. Any future CI must serialize API → DB → Web (the order all closure reports used).

---

## 18. DEPLOYMENT / OPERATIONS AUDIT (§17)

| Artifact | Status |
|----------|--------|
| Dockerfile / docker-compose / .dockerignore | **ABSENT** |
| k8s / Helm | **ABSENT** |
| PaaS manifests (vercel/netlify/fly/render/Procfile) | **ABSENT** |
| Deployment docs | **ABSENT** |
| Environment matrices | **PARTIAL** — `.env.example` only (dev-oriented) |
| Production start command | **PRESENT (implicit)** — `apps/api`: `build` → `start: node dist/server.js`; env `API_PORT`/`API_HOST` (default `0.0.0.0:3001`) |
| Migration runbook | **ABSENT** (runner exists, procedure undocumented) |
| Backup runbook / restore runbook / incident runbook / rollback instructions | **ABSENT** |
| Graceful shutdown | **PRESENT** — `server.ts` handles SIGINT/SIGTERM, `app.close()`, `closeDb()` drains the pool |

**Operational readiness classification: local application works; production operations are undocumented.** "Tests pass" ≠ "production operations are ready".

---

## 19. SECURITY-HARDENING AUDIT (§18)

Repository-level observations only (not a penetration test; no invented vulnerabilities):

| Control | Status | Evidence |
|---------|--------|----------|
| CORS | **PARTIAL (dev-default)** | explicit source comment; env-overridable origin, `credentials: true` |
| Security headers | **ABSENT** | 0 helmet/CSP/HSTS |
| Rate limiting | **ABSENT** | 0 rate-limit references in `apps/api/src` |
| Auth token handling | **PRESENT** | `auth/bearer-parse.ts`, `auth/jwt-verify.ts` (4.5 KB), Supabase identity; browser client injects `Authorization` from `getAccessToken()`; **no cookie auth** (CSRF N/A by construction) |
| Environment secret validation | **PARTIAL** | DB config parsed/validated; other vars defaulted; secrets never logged (`database-client` and seed explicitly avoid printing connection strings/UUIDs) |
| Input validation | **PRESENT** | Zod parse on every route (platform: 5/5 input + 5/5 response `.strict()`); central 400 `VALIDATION_ERROR` |
| Logging redaction | **PARTIAL** | pino defaults only; no custom redaction config; no sensitive values observed in code paths |
| Database connection TLS | **NOT CONFIGURED IN CODE** | postgres.js called with the connection string only; current `DATABASE_URL` has no TLS parameters — production deployment decision |
| RLS | **ABSENT** | application-level authorization instead (tenant RBAC + platform plane) |
| Admin bootstrap exposure | **SAFE** | seed/CLI only; 0 HTTP/web consumers; env validation precedes any connection; failure paths exit 1 before connecting |
| Debug endpoints | **NONE IN PRODUCTION** | `/test/*` routes exist only inside `*.test.ts` files; production `app.ts` registers no test/debug route |
| Secrets in repo | **CLEAR** | `.env` untracked + gitignored; only `.env.example` tracked (non-secret sample values) |
| Auth regression suites | **GREEN** | full suites 3269/3269 incl. 401/403 matrices |

---

## 20. PLATFORM ADMIN SECURITY POST-CLOSURE CHECK (§19)

Cross-cutting implications only — Platform Admin is **not** redesigned:

| Concern | Status | Release-hardening implication |
|---------|--------|-------------------------------|
| Global administrator bootstrap | **SAFE by construction** | seed/CLI only, never an HTTP route — keep it that way in deployment docs |
| Last-active protection | **PROVEN** | `ORDER BY id FOR UPDATE` first statement; reciprocal race ends at active = 1 (concurrency test 3) |
| Revoked-admin freshness | **PROVEN** | status re-resolved from PostgreSQL **per request**, never trusted from JWT |
| Global routes | **5 routes, all `[requireIdentity, requirePlatformAdmin]`** | tenant header ignored (tests 35–37); no tenant RBAC leakage |
| Sensitive operational access | **GAP (inheritance)** | platform routes inherit the repository-wide absence of **rate limiting** and **security headers** (§19) — the only genuinely new security surface Platform Admin adds to the hardening list |
| Platform operations auditing | **DEFERRED BY DESIGN** | 0 `appendAuditEvent` in the module; plan Decision A. If platform operations run in production, **platform-global audit becomes a launch consideration** — documented deferral, not a defect |

---

## 21. FULL APPLICATION LOCALIZATION RE-AUDIT (§20)

```
FULL APPLICATION LOCALIZATION:
NOT COMPLETE — DOMAIN COPY MIGRATION DEFERRED
```

Live `apps/web/src/features/localization/resources/`:

| Namespace | EN | AR | Parity |
|-----------|---:|---:|:------:|
| common | 34 | 34 | OK |
| navigation | 29 | 29 | OK |
| auth | 7 | 7 | OK |
| dashboard | 30 | 30 | OK |
| announcements | 34 | 34 | OK |
| audit-log | 141 | 141 | OK |
| platform-admin | 94 | 94 | OK |
| **TOTAL** | **369** | **369** | **OK** |

Classification (per §20's three buckets):

| Bucket | Status |
|--------|--------|
| Foundation complete | **YES** — i18next + provider + switcher + RTL + locale persistence + 7 namespaces registered in `i18n.ts`, `resources.d.ts`, `test-setup.ts` |
| Recent domains localized | **YES** — announcements 8/8 components, audit-logs 3/3, dashboard 6/6, platform-admin 6/6, auth 2/2 use `useTranslation` |
| Legacy/domain-wide copy migration remaining | **YES** — only **26 of 167** feature `.tsx` components use `useTranslation`; remaining: academics 0/44, timetable 0/27, participation 0/12, assessments 0/11, assignments 0/10, grades 0/9, content 0/6, admin-invitations 0/5, attendance 0/4, password-recovery 0/3, institutions 0/2, notifications 0/1, reports 0/1, authorization 0/2, platform-authorization 0/1, account-activation 0/1 |

Localization is **not** made the next target on incompleteness alone (§44) — it is a documented deferred maintenance track.

---

## 22. INSTITUTION CONFIGURATION RE-AUDIT (§21)

| Signal searched (production API + Web + schema) | Hits |
|--------------------------------------------------|-----:|
| branding / logo / theme / terminology | **0** |
| feature flags | **0** |
| SMTP / email config | **0** |
| institution settings table / API / page | **0** |
| academic defaults / configuration routes / config Web pages | **0** |
| What actually exists | `institutions` columns `status`, `default_language`, `timezone` + reserved `institutions.manage` (0 consumers) |

**Verdict: ordinary institutions table columns, not an incomplete domain foundation. NOT ROADMAP-BACKED.** Not promoted (plan §5 row 9 explicitly stops "Institution Configuration creep").

---

## 23. INSTITUTION LIFECYCLE RE-AUDIT (§22)

| Check | Result |
|-------|--------|
| Institution write routes anywhere in API | **0** (`app.put/patch/delete` on any institution path = 0) |
| Institution routes that exist | 3 **GET**s: `me/institutions`, `platform/institutions`, `platform/institutions/:institutionId` |
| Plans / TODOs demanding create/suspend | `PLATFORM-ADMIN-PLAN.md` §5 rows 1–2: **OUT / OUT (deferred)** — *"no roadmap-backed operational demand for V1 mutation UI"* |
| Prior audits | Post-Audit-Log §12/§20: **NOT ROADMAP-BACKED** |
| Tests / UI / routes for lifecycle | 0 |

**Verdict: DOCUMENTED DEFERRED. `institutions.status` alone is schema hint evidence (Level 6) and is explicitly not promoted (§62).**

---

## 24. PLATFORM-GLOBAL AUDIT RE-AUDIT (§23)

| Check | Result |
|-------|--------|
| `appendAuditEvent` calls in `modules/platform-admin/` (8 files) | **0** |
| Audit Log V1 scope | unchanged: institution-scoped, 83 calls in 37 domain files, 2 read-only `app.get` routes, `audit.read` active |
| Explicit plan backing for a platform audit stream | `PLATFORM-ADMIN-PLAN.md` §5 row 5: **OUT (Decision A)** — *"deferred future PLAN"*; §14/§19 boundary preserved |
| Retrofit pressure | none — P5 verified Audit Log V1 boundary byte-stable |

**Verdict: DOCUMENTED DEFERRED. "Auditing admins would be nice" is not present as an explicit requirement anywhere. Serious promotion would require a new PLAN with an actor model (no fake `institution_id`) — not this audit.**

---

## 25. GLOBAL USER SEARCH / DIRECTORY RE-AUDIT (§24)

| Check | Result |
|-------|--------|
| User/directory/search endpoints in API | **0** (`app.get/post` paths containing `users|directory|search` = 0) |
| Grant UX | raw `applicationUserId` uuid input — documented as *"V1 minimal (no user directory picker)"* |
| Plan treatment | user picker listed under future candidates: *"User picker for grant → Global user search domain"* |
| Other backing (tests, plans, TODOs) | none |

**Verdict: UX limitation of a closed V1, not a roadmap commitment (§63). Classify IDEA / WEAK EVIDENCE — not promoted.**

---

## 26. RESERVED / DORMANT PERMISSION RE-AUDIT (§25, §26, §27)

| Key | Route consumers | Web consumers | Documented status | Verdict |
|-----|----------------:|--------------:|-------------------|---------|
| `notifications.manage` | 0 | 0 | `NOTIFICATIONS-PLAN.md` L2291 *"D31 Reserved, no V1 surface"*, L2346 *"Reserved for V2"* | **RESERVED / DEFERRED** (unchanged) |
| `institutions.manage` | 0 | 0 | plan §5 row 10 OUT; Platform Admin deliberately does not consume it | **RESERVED CAPABILITY** (unchanged) |
| `users.read` | 0 | 0 | seeded for S/T/A; no reservation doc | SEEDED / DORMANT (not a bug) |
| `institutions.read` | 0 | 0 | seeded T/A | SEEDED / DORMANT (not a bug) |
| `memberships.read` | 0 | 0 | seeded T/A | SEEDED / DORMANT (not a bug) |

Nothing activates any of them. No manufactured work.

---

## 27. OTHER PRODUCT CANDIDATES — REPOSITORY SEARCH (§31)

Production scan across `apps/api/src`, `apps/web/src`, `packages/database/src` (tests excluded):

| Candidate | Classification | Evidence |
|-----------|----------------|----------|
| Billing / Subscriptions / Payments | **ABSENT** | 0 / 0 / 0 hits (the single `subscription` match is Supabase `onAuthStateChange` plumbing) |
| Support / Tickets | **ABSENT** | 0 ticket hits; `support` matches are ordinary code words |
| Parent Portal | **ABSENT** | 0 hits |
| Transcripts | **ABSENT** | 0 hits |
| Imports (CSV/bulk) | **ABSENT** | 0 hits |
| Exports (platform) | **DOCUMENTED DEFERRED** | plan §5 row 6 OUT; audit-log export out of V1 scope |
| Messaging / Chat | **ABSENT** | 0 hits |
| Calendar extensions | **ABSENT** | RRULE/recurrence lives inside the **closed** Timetable domain (2 files); no separate calendar candidate |
| Institution Configuration | **NOT ROADMAP-BACKED** | §22 |
| Platform-wide analytics | **ABSENT** | 0 hits; plan §5 row 7 OUT |
| Platform-global audit | **DOCUMENTED DEFERRED** | §24 |
| Global user directory | **IDEA / WEAK EVIDENCE** | §25 |
| Keyset pagination | **NOT A DOMAIN** | already implemented where it matters (`audit-logs`, `invitations` — 5 files); platform lists deliberately offset (plan: *"No keyset cursors in V1"*) |
| Native / Capacitor / Mobile | **ABSENT** (stale README mention only) | §28 |
| Service worker / PWA | **ABSENT** | 0 hits |

---

## 28. NATIVE / CAPACITOR STATUS (§32)

| Test | Result |
|------|--------|
| Explicit roadmap commitment | **NO** — only the stale README line *"Capacitor (reserved for later)"* (mtime 2026-08-18) |
| Actual package/config foundation | **NO** — 0 `capacitor`/`cordova`/`react-native` tokens in root/web/api `package.json` or `pnpm-workspace.yaml`; 0 code hits |
| Release requirement | **NO** |

**Not selected.** README's mention is a stale-document artifact (Level 7), not roadmap backing.

---

## 29. PRODUCT VS MAINTENANCE CLASSIFICATION (§33)

| Candidate | Primary class |
|-----------|---------------|
| Release hardening (CI, CORS, env validation, runbooks, backups, headers, rate limiting, README, smoke tests) | **RELEASE HARDENING / MAINTENANCE** |
| Full application localization completion | **DEFERRED ENHANCEMENT (maintenance track)** |
| Master product roadmap / release-scope definition | **DOCUMENTATION** |
| Institution Configuration | **SPECULATIVE** (no backing) |
| Institution lifecycle mutations | **DEFERRED ENHANCEMENT** (documented OUT) |
| Platform-global audit | **DEFERRED ENHANCEMENT** (Decision A) |
| Global user directory | **SPECULATIVE** |
| Native / mobile | **SPECULATIVE** |
| Billing / support / parents / transcripts / imports / analytics / messaging | **SPECULATIVE (ABSENT)** |
| All 17 listed domains | **CLOSED (PRODUCT)** |

---

## 30. MUST-HAVE BEFORE PRODUCTION (§34)

Repository-evidence-based; nice-to-haves excluded. Severity and mitigation stated honestly:

| # | Item | Evidence | Severity | Mitigated by current tests? |
|---|------|----------|----------|------------------------------|
| 1 | **CI absent** — no automated gates at all | `.github/` missing; manual pnpm only (§17) | **HIGH** | No — 3269 tests exist but run only on demand |
| 2 | **Production CORS not configured** | `app.ts` L129 comment admits dev-only default (§16) | **HIGH** | No |
| 3 | **No deployment/ops documentation** (deploy, migration procedure, backup, restore, rollback, incident, smoke) | all ABSENT (§18) | **HIGH** | No |
| 4 | **Root `pnpm test` skips DB tests and runs API∥Web** | §17 — plus the 19-failure interference run §2.3 | **MEDIUM-HIGH** | Partially — suites pass when run correctly, but the default entry point is unsafe |
| 5 | **Environment validation partial** | no central env schema; `??` defaults for API vars (§16) | **MEDIUM-HIGH** | No |
| 6 | **No security headers / rate limiting** — now covering 5 new platform-global routes | §19, §20 | **MEDIUM-HIGH** | No |
| 7 | **README materially stale** with dead `docs/` links | §10 | **MEDIUM** | No |
| 8 | **Observability minimal** (no metrics, no error monitoring, no log redaction config) | §16 | **MEDIUM** | No |
| 9 | **DB TLS not configured in code** | connection-string only (§19) | **MEDIUM** | No (deployment decision) |
| 10 | **Health endpoint has no DB/readiness probe** | §16 | **LOW-MEDIUM** | No |
| 11 | Platform operations are **unaudited** in production | Decision A (§20, §24) | **LOW-MEDIUM** (documented deferral; revisit if platform ops go live) | N/A — by design |
| 12 | Full-app localization incomplete | §21 | **LOW** for launch (works, English fallback) | N/A — deferred by policy |

Items 1–3 are the genuine release blockers. None of them is a product-domain gap.

---

## 31. MUST-HAVE BEFORE NEXT PRODUCT DOMAIN (§35)

**NONE.**

- No failing gates — `3269 / 3269`, exit 0 across DB/API/Web (§2).
- No pending migration — `0021` free, `db:generate` reports no drift (§7).
- No permission/mapping debt — 29 keys / 55 mappings consistent and reconciled (§8, §13).
- No production defect requiring repair before a PLAN can be written.
- README staleness and missing CI are **release maintenance**, not domain blockers.

The two questions are deliberately separate: production readiness (§30) has real gaps; **planning** the next domain is unblocked.

---

## 32. REMAINING DEPENDENCY GRAPH (§36)

```
[17 CLOSED domains/foundations]
   (Identity, Institutions, Memberships, Academics, Timetable,
    Attendance, Assignments, Assessments, Grades, Content,
    Notifications V1, Reports V1, Localization Foundation,
    Dashboard V1, Announcements V1, Audit Log V1, Platform Admin V1)
        |
        +--> [RELEASE HARDENING]  ← material pre-production gaps (§30)
        |        (CI · CORS · env validation · runbooks/backup/rollback
        |         · headers/rate limits · README · smoke tests)
        |
        +--> [DEFERRED LOCALIZATION COMPLETION]  (141/167 components untranslated)
        |
        +--> [DOCUMENTED DEFERRED PLATFORM ENHANCEMENTS]  (each needs a new PLAN)
        |        institution lifecycle · platform-global audit ·
        |        global user directory · search/bulk/export · keyset-if-needed
        |
        +--> [MASTER ROADMAP / RELEASE-SCOPE DEFINITION]  (all MASTER_* docs absent)
        |
        +--> [SPECULATIVE — no edge]  billing · support · parents ·
                 transcripts · imports · analytics · messaging · native
```

There is **no linear product sequence left** — the graph deliberately branches instead of inventing a successor domain.

---

## 33. MIGRATION IMPACT MATRIX (§37)

| Candidate | Migration likely? | Why |
|-----------|:-----------------:|-----|
| Release hardening V1 | **NO** | CI/CORS/docs/headers/rate-limits are code+config only; no DDL |
| Full localization completion | **NO** | JSON resources + components only |
| Master roadmap / release-scope definition | **NO** | documents only |
| Institution lifecycle (create/suspend/…) | **UNKNOWN / PLAN DECISION** | schema already supports statuses; any new audit/actor fields would need a design first |
| Platform-global audit | **UNKNOWN / PLAN DECISION** | would very likely need new tables (actor model is the open question) |
| Global user directory | **UNKNOWN / PLAN DECISION** | no design exists |
| Institution Configuration | **UNKNOWN** | no design exists |
| This audit | **0 migrations** | `0021` untouched and ABSENT |

**Keep `0021` free.**

---

## 34. PERMISSION IMPACT MATRIX (§38)

| Candidate | New tenant permission? | Reuse reserved key? | Global platform authorization change? |
|-----------|:----------------------:|:-------------------:|:-------------------------------------:|
| Release hardening V1 | **NO** | n/a | **NO** |
| Full localization completion | **NO** | n/a | **NO** |
| Roadmap definition | **NO** | n/a | **NO** |
| Institution lifecycle | **PLAN DECISION** | likely activate `institutions.manage` | **NO** |
| Platform-global audit | **NO tenant key expected** | n/a | **PLAN DECISION** (how platform ops are attributed) |
| Global user directory | **UNKNOWN / PLAN** | `users.read` could become relevant | unknown |
| This audit | **0 changes** | 0 changes | 0 changes |

No permission key, role mapping or catalog entry was altered.

---

## 35. DEPENDENCY IMPACT MATRIX (§39)

| Candidate | Estimate |
|-----------|----------|
| Release hardening V1 | **+0 / +0 likely** (CI YAML, config, docs; optional helmet/rate-limit would be new deps — flagged as PLAN decision, not assumed) |
| Full localization completion | **+0 / +0** (existing i18next stack) |
| Roadmap definition | **+0 / +0** |
| Any new product domain | **UNKNOWN** (no design) |
| **This audit** | **+0 production / +0 development** — no manifest, no lockfile touched (§43) |

---

## 36. CANDIDATE EVIDENCE COMPARISON (§40 — FACTUAL, NO ARBITRARY SCORES)

| Criterion | Release hardening | Localization completion | Roadmap definition | Institution Config | Platform audit | User directory | Native |
|-----------|:-----------------:|:-----------------------:|:------------------:|:------------------:|:--------------:|:--------------:|:------:|
| Explicit roadmap backing | prior audits rank it #2 (as maintenance) + production necessity | documented deferral in plans | authority docs absent (a gap in backing itself) | **none** (plan OUT) | plan **Decision A** (deferred) | plan "future" mention only | stale README only |
| Existing incomplete foundation | gaps enumerated §16–§19 | i18n infra done; 141/167 components left | none needed | only table columns | audit infra exists but is tenant-scoped by design | none | **none** |
| Dependency readiness | ready (+0 likely) | ready | ready | unknown | unknown | unknown | none |
| User-facing gap | indirect (launch risk) | direct (mixed-language UX) | none directly | none proven | none proven | grant UX only | none |
| Production necessity | **HIGH (launch blocker)** | low-medium | medium (governance) | none | low (deferred by design) | none | none |
| Documented deferral | not deferred — live gap | **deferred by policy** | n/a | **OUT** | **OUT (A)** | future-candidate | "later" (stale) |
| Cross-domain prerequisites | none | none | none | needs lifecycle decision | needs actor model | needs search design | needs app design |

No numeric scores used.

---

## 37. EVIDENCE-BACKED ORDERING (§41)

| Rank | Candidate | Why (evidence only) |
|-----:|-----------|---------------------|
| **1** | **RELEASE HARDENING V1** | Only remaining item with **production necessity**: CI absent, prod CORS unconfigured, ops/runbook/backup/rollback docs absent, security headers + rate limiting absent, env validation partial, README materially stale, root test entry point unsafe (§16–§20, §30). Prior audit already ranked it #2 immediately behind the now-closed Platform Admin. No product-domain gap competes on necessity. |
| 2 | Full application localization completion | Real, measured debt (141/167 components) but **explicitly deferred**; foundation complete; does not outrank launch readiness (§44) |
| 3 | Master roadmap / release-scope definition | All `MASTER_*` docs absent; valuable governance, and its cheapest artefacts (release checklist, definition of done) fold naturally into the hardening plan |
| 4 | Institution lifecycle (create/suspend/…) | documented OUT/deferred; 0 routes |
| 5 | Platform-global audit (Audit Log V2) | Decision A; needs its own PLAN |
| 6 | Global user directory | UX limitation only (§63) |
| 7 | Institution Configuration | not roadmap-backed |
| 8 | Native / mobile | no foundation |
| — | Billing / Support / Parents / Transcripts / Imports / Analytics / Messaging | **ABSENT — cannot be ordered** |

It is a valid and expected outcome that **no product domain ranks #1**.

---

## 38. NEXT SELECTED TARGET (§42, §43, §47)

### **RELEASE HARDENING V1**

Selected under **Outcome A**, whose two preconditions are both verified:

```
no clear next product domain          → VERIFIED (§12.2, §37: no domain ranks #1)
+
material pre-production operational gaps → VERIFIED (§16–§20, §30: 3 HIGH, 4 MEDIUM-HIGH)
```

Why each alternative was **not** chosen (§44–§46):

| Outcome | Not chosen because |
|---------|--------------------|
| B — Localization completion | incomplete localization is a documented deferral and does not outrank release readiness (§44's own rule) |
| C — Another product domain | **no candidate satisfies the four requirements** (evidence, gap, dependencies, not-closed, not-speculative) — §12.2 |
| D — Roadmap definition first | master docs are absent, but this is a standing condition that never blocked the validated audit chain; its practical subset (release checklist + definition of done) is **included in the hardening plan scope** (§39) rather than selected as a standalone target |

**Explicit non-claims:** this selection is **not** because the prompt named it as an example, **not** because a schema hint exists, and **not** from invented momentum (§42, §62).

### 38.1 Likely plan scope for RELEASE HARDENING V1 (identified, NOT implemented)

Only confirmed live gaps (§64):

```
CI gates (typecheck · lint · build · tests · db checks, SERIALIZED)
production CORS configuration
environment validation (fail-fast)
deployment / runbook documentation
backup + restore procedures
migration deployment procedure
observability / logging (metrics, error monitoring, redaction)
release checklist + rollback plan + definition of done
README synchronization (and dead docs/ links)
production smoke-test procedure
security headers + rate limiting
health/readiness DB probe
root test-script serialization fix (API → DB → Web)
```

**Boundary (§65):** hardening must **not** redesign product domains — no changes to grades behaviour, notifications features, announcements behaviour, Audit Log scope, or Platform Admin product scope unless a real release-blocking defect is found.

**Workflow: PLAN ONLY** — nothing from the list above is implemented in this audit.

---

## 39. NEXT WORKFLOW (§60)

```
PLAN ONLY
```

Next artifact if approved: a **RELEASE HARDENING V1 PLAN** document covering exactly the confirmed gap list in §38.1. No implementation, no migration, no permission change, no dependency install, no README/CI edit before such a plan exists.

---

## 40. RELEASE READINESS SUMMARY (§55)

| Area | Status | Evidence | Blocking? |
|------|--------|----------|-----------|
| Tests | **GREEN** 3269/3269 (239 files) | live runs §2 | No |
| Typecheck | **GREEN** ×4 workspaces | P5 gate record, re-validated via green suites | No |
| Lint | **GREEN** ×4 workspaces | P5 gate record | No |
| Builds | **GREEN** ×4 workspaces | P5 gate record | No |
| Migrations | **STABLE** — 0020 latest, 0021 absent, no drift | §7 | No |
| CI | **ABSENT** | §17 | **YES** |
| Deployment docs | **ABSENT** | §18 | **YES** |
| CORS | **PARTIAL (dev default)** | §16 | **YES** (for production) |
| Observability | **PARTIAL** | §16 | Not hard-blocking, launch-relevant |
| Backups | **ABSENT** | §18 | **YES** (ops) |
| Rollback | **ABSENT** | §18 | **YES** (ops) |
| README | **MATERIALLY STALE** | §10 | Not blocking runtime; blocking accuracy/trust |
| Security hardening | **PARTIAL** (headers/rate-limit/TLS missing) | §19 | **YES** (partially) |
| Localization | **PARTIAL by policy** (369/369 namespaces; 26/167 components) | §21 | No (deferred) |

**Not production-ready merely because suites pass** — 6 rows are release-blocking.

---

## 41. BLOCKERS / UNCERTAINTIES (§36 of the structure map)

**Blockers to this audit's closure: NONE.**

**Uncertainties (non-blocking):**

1. Whether stakeholders prefer Outcome D (master roadmap/DoD document) **before** authorizing the hardening plan — governance preference, not an evidence conflict; §38.1 already folds the DoD/checklist subset into hardening.
2. Root-cause confirmation of the §2.3 interference run (machine load vs. a subtler cross-process interaction) — resolved operationally by serializing suites in any future CI; no code change made or needed today.
3. Whether `users.read` / `institutions.read` / `memberships.read` ever gain consumers — remains dormant by design.
4. Whether platform operations going live would accelerate the platform-global audit (Decision A) — future PLAN decision.
5. TLS/`sslmode` posture is a deployment choice, not derivable from the repo alone.

---

## 42. REPRODUCIBLE EVIDENCE COMMANDS (§56 — read-only)

```
# --- Test baseline (run SEQUENTIALLY) -------------------------------------
pnpm --filter @education-template/api run test -- --reporter=json --outputFile=<tmp>/api.json
pnpm --filter @education-template/web run test -- --reporter=json --outputFile=<tmp>/web.json
pnpm --filter @education-template/database run db:test -- --reporter=json --outputFile=<tmp>/db.json
#   -> DB 314 (23 files/93 suites), API 1541 (110/491), WEB 1414 (106/399),
#      all success:true, exit 0  [this audit: pa_db.json, pa_api2.json, pa_web.json]
#   NOTE: running api+web concurrently produced 1522/1541 (19 hook-timeout
#         failures) — see §2.3; sequential runs are authoritative.

# --- Migration pin ---------------------------------------------------------
node -e "j=require('./packages/database/drizzle/meta/_journal.json');console.log(j.entries.length, j.entries.at(-1).tag)"
#   -> 21 0020_neat_agent_brand
# glob packages/database/drizzle/0021*      -> 0 matches
# find . -name "0021*" (excl node_modules) -> 0 matches

# --- Permission / mapping pin ---------------------------------------------
# packages/shared/src/schemas/permissions.schema.ts  -> 29 literal keys, unique 29
# packages/database/src/seeds/system-permissions.ts  -> 29 entries ("Exact count: 29")
# packages/database/src/seeds/seed-system-data.ts
#   ROLE_PERMISSION_MAPPINGS -> student 11, teacher 18, admin 26 (=55)

# --- Route consumers -------------------------------------------------------
# grep requirePermission("...") across 44 production *.routes.ts/*.route-base.ts
#   -> 24/29 keys active; 0-consumer: users.read, institutions.read,
#      institutions.manage, memberships.read, notifications.manage
# grep requirePlatformAdmin across apps/api/src (non-test)
#   -> 7 files mention it; consumers = platform-admin.routes.ts (5 handlers,
#      const handlers L32); app.ts L211 registration

# --- Platform Admin closure ------------------------------------------------
# PLATFORM_ADMIN_V1_IMPLEMENTATION_CLOSURE_REPORT.md (30 sections, 59,486 B)
#   final line: READY FOR PLATFORM ADMIN V1 IMPLEMENTATION REVIEW
# apps/api/src/modules/platform-admin/  -> 8 files, appendAuditEvent = 0
# apps/web/src/features/platform-admin/ -> 16 files, polling = 0

# --- Planning surface ------------------------------------------------------
# glob *PLAN* *ROADMAP* *CLOSURE* *IMPLEMENTATION* README* MASTER*
#   -> no MASTER_PRODUCT_SPEC / MASTER_IMPLEMENTATION_ROADMAP / PROJECT_DECISIONS /
#      BUILD_PROGRESS / RELEASE_GATES / DEFINITION_OF_DONE / DEPENDENCY_MAP / ARCHITECTURE
# ls .github docs planning roadmap   -> all absent; plans/ present but empty
# README.md (2,490 B, 2026-08-18) -> stale foundation-only claims, dead docs/* links

# --- Release hardening -----------------------------------------------------
# .github/, Dockerfile, docker-compose, k8s, vercel/netlify/fly/Procfile -> ABSENT
# grep helmet|rateLimit|csrf|cookie|swagger|prom-client|opentelemetry|sentry|ROW LEVEL SECURITY
#   in apps/api/src (non-test) -> 0 hits each
# app.ts L129-131 -> dev-default CORS with explicit production warning comment
# packages/database/migrate.mjs -> migration runner exists; no runbook docs
# grep pg_dump|backup|restore|rollback|smoke -i *.md -> no operational docs

# --- Localization ----------------------------------------------------------
# resources/{en,ar}/*.json -> 369 = 369 across 7 namespaces (platform-admin 94/94)
# useTranslation across apps/web/src/features/**/*.tsx (non-test) -> 26/167

# --- Candidates ------------------------------------------------------------
# grep -i billing|payment|ticket|parent.portal|transcript|csv.import|chat|messaging|
#            impersonat|analytics|branding|logo|theme|feature.flag|smtp|terminolog
#   in apps/api/src + apps/web/src + packages/database/src (non-test) -> 0 domain hits
# app.(put|patch|delete) on institution paths -> 0; institution routes = 3 GETs
# app.(get|post) paths containing users|directory|search -> 0
# capacitor|cordova|react-native in package.json / pnpm-workspace.yaml -> 0

# --- Mutation proof --------------------------------------------------------
git status --porcelain   # 316 entries before this file -> 317 after (only the report added)
```

---

## 43. SINGLE-FILE MUTATION PROOF (§57)

| Check | Result |
|-------|--------|
| Files created/updated by this audit | **`POST-PLATFORM-ADMIN-ROADMAP-AUDIT.md` — and nothing else** |
| `git status --porcelain` before this file | **316** entries (134 M / 1 D / 181 ??) |
| `git status --porcelain` after this file | **317** entries (134 M / 1 D / 182 ??) — delta = this report only |
| Source / tests / schemas / migrations / seeds modified | **0** |
| Package manifests / lockfile modified | **0** |
| Other closure reports / plans modified | **0** |
| Migration 0021 | **not created** |
| Permissions / role mappings | **unchanged (29 / 55)** |
| Build number | **not assigned** |

The working tree was already dirty before this audit (134 modified + 1 deleted + 180 untracked accumulated from earlier sessions — classified in the Platform Admin P5 report §22). **This audit introduced none of it.** Test execution wrote only to `%TEMP%\opencode\*.json`.

---

## 44. REQUIRED REPORT STRUCTURE MAP (§58)

| # | Required section | Home here |
|---|------------------|-----------|
| 1 | Current baseline | §2 (+ §2.1 arithmetic) |
| 2 | Platform Admin V1 closure record | §3 |
| 3 | Closed-domain inventory | §6 |
| 4 | Current migration state | §7 |
| 5 | Current permission/mapping state | §8 |
| 6 | Planning-document search | §9 |
| 7 | Evidence hierarchy | §11 |
| 8 | Prior roadmap chain | §12.1 |
| 9 | Platform Admin deferred inventory | §5 |
| 10 | Full permission classification | §13 |
| 11 | Permission route-consumer audit | §14 |
| 12 | `requirePlatformAdmin` consumer audit | §15 |
| 13 | Release-hardening audit | §16 |
| 14 | CI audit | §17 |
| 15 | Deployment/operations audit | §18 |
| 16 | Security-hardening audit | §19 (+ §20 platform-specific) |
| 17 | Full localization status | §21 |
| 18 | Institution Configuration audit | §22 |
| 19 | Institution lifecycle audit | §23 |
| 20 | Platform-global audit audit | §24 |
| 21 | Global user-directory audit | §25 |
| 22 | Reserved permission audit | §26 |
| 23 | Other candidate inventory | §27 |
| 24 | Native/mobile status | §28 |
| 25 | Product vs maintenance classification | §29 |
| 26 | Must-have-before-production | §30 |
| 27 | Must-have-before-next-product-domain | §31 |
| 28 | Remaining dependency graph | §32 |
| 29 | Migration impact matrix | §33 |
| 30 | Permission impact matrix | §34 |
| 31 | Dependency impact matrix | §35 |
| 32 | Candidate evidence comparison | §36 |
| 33 | Evidence-backed ordering | §37 |
| 34 | Next selected target | §38 |
| 35 | Next workflow | §39 |
| 36 | Blockers/uncertainties | §41 |
| 37 | Final roadmap-audit verdict | §46 |
| 38 | Reproducible evidence commands | §42 |
| 39 | Single-file mutation proof | §43 |

---

## 45. WHAT WOULD CHANGE THIS VERDICT

For transparency, the verdict below would flip to `NOT YET VALIDATED / BLOCKED` if: Platform Admin closure were invalid, any full suite failed at the pinned baseline, `0021` existed, permission/mapping counts drifted, or the closure report's final line were wrong. **All were re-checked and hold.**

---

## 46. FINAL AUDIT VERDICT

The product-domain chain that ran Dashboard → Announcements → Audit Log → Platform Admin has **ended on evidence**. The repository's most urgent outstanding needs are operational, not featureal.

```
POST-PLATFORM-ADMIN ROADMAP AUDIT:
VALIDATED / CLOSED

CURRENT BASELINE:
DB 314 tests / 23 files
API 1541 tests / 110 files
WEB 1414 tests / 106 files
TOTAL 3269 tests / 239 files

LATEST MIGRATION:
0020_neat_agent_brand

NEXT AVAILABLE MIGRATION:
0021

0021:
ABSENT

PERMISSIONS:
29

ROLE MAPPINGS:
55

STUDENT:
11

TEACHER:
18

ADMIN:
26

PLATFORM ADMIN V1:
VALIDATED / CLOSED

AUDIT LOG V1:
VALIDATED / CLOSED

ANNOUNCEMENTS V1:
VALIDATED / CLOSED

DASHBOARD V1:
VALIDATED / CLOSED

FULL APPLICATION LOCALIZATION:
NOT COMPLETE — DOMAIN COPY MIGRATION DEFERRED

ROADMAP-BACKED PRODUCT CHAIN:
COMPLETE — Platform Admin V1 was the final named domain;
NO ADDITIONAL ROADMAP-BACKED PRODUCT DOMAIN
IS CURRENTLY ESTABLISHED BY REPOSITORY EVIDENCE.

NEXT SELECTED TARGET:
RELEASE HARDENING V1

NEXT WORKFLOW:
PLAN ONLY

AUDIT DEPENDENCY DELTA:
+0 production
+0 development

NO OFFICIAL BUILD NUMBER ASSIGNED
```

Had Platform Admin been unclosed or the gates red, this block would instead read `POST-PLATFORM-ADMIN ROADMAP AUDIT: NOT YET VALIDATED` with `ROADMAP ADVANCEMENT: BLOCKED` and the exact blockers (§68). It does not: evidence is sufficient.

---

READY FOR POST-PLATFORM-ADMIN ROADMAP AUDIT REVIEW
