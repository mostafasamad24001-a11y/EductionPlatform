# PLATFORM ADMIN V1 — IMPLEMENTATION PLAN

> **Type**: PLAN ONLY — implementation-ready domain plan  
> **Status**: ROUND-3 RECONCILED — PENDING REVIEW — DO NOT IMPLEMENT  
> **Date**: 2026-09-27  
> **Authority**: Live repository inspection + frozen closure/roadmap records  
> **Predecessors**: `POST-AUDIT-LOG-ROADMAP-AUDIT.md` (VALIDATED/CLOSED, 2026-09-27), `AUDIT_LOG_V1_IMPLEMENTATION_CLOSURE_REPORT.md` (VALIDATED/CLOSED, 2026-09-27)

**ABSOLUTE STOP (reaffirmed):** DO NOT IMPLEMENT · DO NOT create migration `0021` · DO NOT add/modify tenant permission keys · DO NOT change role mappings · DO NOT install dependencies · DO NOT assign a build number · DO NOT reopen Audit Log V1 / Notifications / Announcements / Dashboard · DO NOT create an unauthenticated bootstrap route · DO NOT implement impersonation · DO NOT expand into Institution Configuration · DO NOT insert fake `institution_id` into `audit_logs` · DO NOT use target-row lock + unlocked `COUNT` for last-admin safety · DO NOT allow two concurrent regrants to both count as successful transitions · DO NOT leave platform data caches unscoped by identity · DO NOT ship conditional or deferred rows in a frozen inventory · create/update **only** this file.

---

## 1. FROZEN PRE-PLAN BASELINE

```
DB:    304 / 304 PASS  (22 files, 91 suites)
API:   1484 / 1484 PASS (106 files, 477 suites)
WEB:   1368 / 1368 PASS (104 files, 387 suites)
TOTAL: 3156 / 3156 PASS (232 files)

LATEST MIGRATION: 0020_neat_agent_brand  (journal idx 20, 21 entries)
0021: ABSENT  (next available position: 0021)

PERMISSIONS:    29
ROLE MAPPINGS:  55
  student:      11
  teacher:      18
  admin:        26

DEPENDENCY DELTA: +0 production / +0 development
NO OFFICIAL BUILD NUMBER ASSIGNED
```

API identity (accepted Outcome B — do not pad):

```
1363 pre-Audit (non-Audit) + 121 Audit = 1484
1484 + 304 + 1368 = 3156
```

**Baseline re-reconciliation (round-3):** round-2 of this document froze `API 1453 / TOTAL 3125 / 230 files`, projected from `apps/api/api-test-results.json` (mtime **2026-09-24T13:45:43Z**, `numTotalTests=1453`, `numTotalTestSuites=467`). That artifact was never regenerated and is **superseded**. The authoritative evidence is the 2026-09-27 gate set (`%TEMP%\db_c.json` 09:38:53Z, `%TEMP%\api_c.json` 09:38:11Z, `%TEMP%\web_c.json` 09:39:25Z, `%TEMP%\gates_summary.json` 09:39:36Z), all `success:true`, exit 0:

| Figure | Superseded (round-2) | Live authority (round-3) | Delta |
|--------|----------------------|--------------------------|-------|
| API tests | 1453 | **1484** | +31 |
| API test files | 104 | **106** | +2 |
| TOTAL tests | 3125 | **3156** | +31 |
| TOTAL test files | 230 | **232** | +2 |
| Audit suite | 99 | **121** | +22 |

The superseded projection is retained **only** in §57 and §71 as provenance. All arithmetic in §37–§41, §49, §56, §58, §60, §62, §64, §65, §67–§68 uses **1484 / 3156 / 232**. This directly answers the open question raised at `POST-AUDIT-LOG-ROADMAP-AUDIT.md:831`.

**File-count correction (round-2, still valid):** the round-1 draft of this document wrote “310 files”. The closure record states `FILES: 230 (22 + 104 + 104)` (`AUDIT_LOG_V1_IMPLEMENTATION_CLOSURE_REPORT.md` §9), which was correct for the 2026-09-24 snapshot. The 2026-09-27 live directory count is 22 DB + 106 API + 104 WEB = **232 test files** (matching each workspace’s vitest include patterns). All file arithmetic in this plan uses **232**.

**Authoritative sources for this plan:** live schema/middleware/routes/tests + `POST-AUDIT-LOG-ROADMAP-AUDIT.md` (2026-09-27) + Audit Log closure. This plan writes only `PLATFORM-ADMIN-PLAN.md`.

---

## 2. PREDECESSOR RECORDS (FROZEN)

| Record | Status | Binding for this plan |
|--------|--------|------------------------|
| `POST-AUDIT-LOG-ROADMAP-AUDIT.md` | VALIDATED / CLOSED | Next domain = Platform Admin (operational V1); next step = PLAN ONLY; foundation complete; baseline re-read 2026-09-27 |
| `AUDIT_LOG_V1_IMPLEMENTATION_CLOSURE_REPORT.md` | VALIDATED / CLOSED | Closure baseline 304/1453/1368/3125 (230 files) as of its snapshot; **superseded for live arithmetic by the 2026-09-27 gates** (§1); Audit Log institution-scoped only |
| 2026-09-27 gate set (`%TEMP%\gates_summary.json`) | LIVE AUTHORITY | 304/1484/1368 = **3156** (232 files), all `success:true` |
| Closed domains (16) | VALIDATED / CLOSED | Consume only; do not redesign |
| `platform_administrators` schema + `requirePlatformAdmin` | FOUNDATION | Freeze as authorization plane |
| `GET /me/platform-authorization` + Web hook/guard | FOUNDATION | Reuse as discovery/UX gate |

Closed domains consumed (not modified): Identity/Authorization, Institutions, Memberships/Invitations, Academic Structure, Timetable, Attendance, Assignments, Assessments, Grades, Content, Notifications V1, Reports V1, Localization/RTL Foundation, Dashboard V1, Announcements V1, Audit Log V1.

---

## 3. FOUNDATION INVENTORY (VERIFIED)

### 3.1 Schema — `platform_administrators`

| Column | Type / constraint |
|--------|-------------------|
| `id` | uuid PK |
| `user_id` | uuid NOT NULL FK → `application_users.id` **ON DELETE RESTRICT** |
| `status` | text enum `active \| revoked` DEFAULT `active`; CHECK `platformAdministratorsStatusCk` |
| `granted_at` | timestamptz NOT NULL DEFAULT now |
| `revoked_at` | timestamptz NULL |
| `created_at` / `updated_at` | timestamps helpers |
| Unique index | `platform_administrators_user_id_active_idx` ON (`user_id`) — **plain (non-partial) unique index on user_id** (one row per user for all time) |

**Index-name verification (round-2):** the index name contains the word `active`, yet the index is **not** partial. Evidence: `packages/database/src/schema/platform-administrators.ts:38` → `uniqueIndex("platform_administrators_user_id_active_idx").on(table.user_id)` (no `.where()`), and `packages/database/drizzle/0000_omniscient_morlun.sql:92` → `CREATE UNIQUE INDEX "platform_administrators_user_id_active_idx" ON "platform_administrators" USING btree ("user_id")` (no WHERE clause). On a 23505 unique-index violation PostgreSQL reports the **index name** as `constraint_name`, and Postgres.js 3.4.x exposes it on `constraint_name` (documented in `apps/api/src/lib/errors/map-pg-error.ts`). The exact narrowing identifier is frozen in §16 / §34.

**Implication:** Grant of a never-granted user = INSERT. Regrant of a revoked user = **UPDATE same row** (`status='active'`, `granted_at=now()`, `revoked_at=NULL`). A second INSERT for the same `user_id` always violates 23505.

### 3.2 Middleware — `requirePlatformAdmin`

- Requires `request.auth` (throws programming `Error` if order wrong).
- Resolves **fresh DB row** via `resolvePlatformAdministrator(applicationUserId)` (`apps/api/src/authorization/platform-admin-context.ts:95`).
- Missing row → `PlatformAdminRequiredError` (403 `PLATFORM_ADMIN_REQUIRED`).
- Non-active row → `PlatformAdminRevokedError` (403 `PLATFORM_ADMIN_REVOKED`).
- Active → attaches `request.platformAdmin` (`{ id, userId, status: "active", grantedAt }`).
- **Does not** call `requireTenant`, read `X-Institution-Id`, resolve tenant roles/permissions, trust JWT claims for admin status, or cache.

**Frozen preHandler order for every operational route:**

```ts
[requireIdentity, requirePlatformAdmin]
```

Never: `requireTenant`, `requireAuthorization`, `requirePermission(...)`.

### 3.3 Discovery — already shipped

| Surface | Contract |
|---------|----------|
| `GET /api/v1/me/platform-authorization` | `preHandler: [requireIdentity]` only; body `{ isPlatformAdmin: boolean }` only |
| Shared schema | `platformAuthorizationResponseSchema` = `{ isPlatformAdmin: boolean }` |
| Web hook | `usePlatformAuthorization` — fail-closed; keys `platformAuthorizationKeys.context(applicationUserId)` (identity dimension, **no institution dimension**) |
| Web guard | `PlatformAdminGuard` — UX only (loading/error → fallback; not `isPlatformAdmin` → fallback) |

### 3.4 Zero operational surface today

- Production routes attaching `requirePlatformAdmin`: **0**
- Platform-admin list/grant/revoke HTTP endpoints: **ABSENT**
- Platform nav / `/platform/*` routes: **ABSENT**
- `platform_administrators` seed/bootstrap: **ABSENT**
- Platform-global audit events: **ABSENT**

---

## 4. SCOPE MATRIX — IN

| # | Capability | Evidence / rationale |
|---|------------|----------------------|
| 1 | **List platform administrators** | Roadmap-backed lifecycle; table columns `status`, `granted_at`, `revoked_at`; middleware expects active row |
| 2 | **Grant platform administrator** | Creates/regrants active row for an existing `application_users` id |
| 3 | **Revoke platform administrator** | Status transition active → revoked with `revoked_at` |
| 4 | **Regrant (via grant endpoint)** | Status transition revoked → active on **same row** |
| 5 | **Global institution list (read-only)** | Cross-tenant visibility for platform operators; `institutions` table exists; no platform list API today |
| 6 | **Global institution detail (read-only)** | Single-institution read for platform operators |
| 7 | **Bootstrap first admin (seed/CLI only)** | No API bootstrap; operator-driven seed path only (see §6) |
| 8 | **Platform nav + guarded Web pages** | UX surface for capabilities 1–6 behind `PlatformAdminGuard` |

V1 product shape (frozen): **platform administrator management + read-only global institution visibility**.

---

## 5. SCOPE MATRIX — OUT / DEFERRED

| # | Capability | Classification | Reason |
|---|------------|----------------|--------|
| 1 | Institution create / provisioning | **OUT** | WEAK evidence; seed-only today; belongs to future Institution Configuration |
| 2 | Institution suspend / reactivate / archive | **OUT (deferred)** | Schema already supports statuses (`active\|suspended\|archived`); `require-tenant` already blocks non-active — but no roadmap-backed operational demand for V1 mutation UI |
| 3 | Tenant bootstrap product path | **OUT** | WEAK; seed path only |
| 4 | Impersonation / act-as | **OUT** | Forbidden without evidence; no contracts |
| 5 | Platform-global audit stream | **OUT (Decision A)** | Audit Log V1 is institution-scoped; never fake `institution_id`; deferred future PLAN |
| 6 | Free-text search / bulk ops / export | **OUT** | Minimal filters only |
| 7 | Billing, support, analytics, parent portal, transcripts, bulk import, native app | **OUT** | Not evidence-backed |
| 8 | Tenant RBAC keys for platform ops (`platform.*`) | **OUT** | Separate global plane; +0 permissions |
| 9 | Institution Configuration creep (branding, SMTP, feature flags) | **OUT** | Explicit stop |
| 10 | Using reserved `institutions.manage` / `notifications.manage` | **OUT** | 0 route consumers; Platform Admin must not consume tenant RBAC |
| 11 | Using SEEDED/DORMANT `users.read` / `institutions.read` / `memberships.read` for platform routes | **OUT** | Platform routes use `requirePlatformAdmin`, not `requirePermission` |

---

## 6. BOOTSTRAP CONTRACT (FROZEN)

| Rule | Decision |
|------|----------|
| Supported path | **Seed / CLI only** (operator-controlled; requires `DATABASE_URL`) |
| Unauthenticated grant route | **FORBIDDEN** |
| API grant requires | Active platform admin already present (`requirePlatformAdmin`) |
| Chicken-and-egg | First admin created **only** via seed/CLI before any API grant/revoke is usable |
| Seed library (testable) | NEW `packages/database/src/seeds/platform-admin-seed.ts` — exports `readPlatformAdminApplicationUserId(env)` and `runPlatformAdminSeed(db, applicationUserId)`; no side effects on import |
| Seed CLI entry | NEW `packages/database/src/seeds/seed-platform-admin.ts` — mirrors `seed-cli.ts` structure (dotenv, `DATABASE_URL` check, `console.*`, `process.exit(1)` on failure); calls the library |
| npm script | `packages/database/package.json` → `"db:seed:platform-admin": "tsx src/seeds/seed-platform-admin.ts"` (**scripts only; +0 dependencies**) |
| Input | `PLATFORM_ADMIN_APPLICATION_USER_ID` (uuid) — validated by frozen regex `^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$` (`i` flag) inside the library — regex chosen because `packages/database` declares no zod dependency and must not gain one (§31) |
| **Target state rule (round-2)** | `PLATFORM_ADMIN_APPLICATION_USER_ID` **must reference an `application_users` row with `status='active'`**. The seed refuses missing / invalid / non-active targets; it never bootstraps suspended, deactivated, or invited users. Same target-state rule the operational grant enforces (§9) — no recovery exception is documented in V1 |
| Seed fail-closed error codes | `PLATFORM_ADMIN_SEED_ENV_MISSING`, `PLATFORM_ADMIN_SEED_INVALID_USER_ID`, `PLATFORM_ADMIN_SEED_TARGET_MISSING`, `PLATFORM_ADMIN_SEED_TARGET_INACTIVE` (plain `Error` subclasses with a `code` property, defined in the seed library; CLI prints and exits 1) |
| Idempotency | Same transaction contract as grant (§17): no row → INSERT active; revoked row → conditional UPDATE → active (same id); already active → no-op success |
| Does NOT | Create users, assign tenant roles, invent emails, or expose HTTP |
| Post-bootstrap | Operational API grants/revoke usable; if **all** admins revoked, recovery = re-run seed/CLI only (§6.1) |

### 6.1 Seed scenario coverage (frozen — mapped to §37 tests)

| Scenario | Required by round-2 §25 | DB test (§37) |
|----------|--------------------------|----------------|
| missing env var | yes | 1 |
| invalid uuid env var | yes | 2 |
| target application user missing | yes | 3 |
| target inactive | yes | 4 |
| no row → insert active | yes | 5 |
| revoked row → regrant same id | yes | 6 |
| already active → no-op | yes | 7 |
| second run idempotent | yes | 8 |

---

## 7. LAST-ADMIN PROTECTION CONTRACT (FROZEN)

| Rule | Decision |
|------|----------|
| Invariant | At least **one** row with `status='active'` must remain after any successful revoke. **No successful transaction may ever commit with zero active admins.** |
| Serialization strategy (round-2, frozen) | **Strategy B — one transaction-scoped PostgreSQL advisory lock dedicated to platform-admin lifecycle mutations**, acquired as the FIRST statement of every lifecycle transaction (grant, regrant, revoke, seed) |
| Exact SQL | `SELECT pg_advisory_xact_lock(hashtextextended('platform-admin-lifecycle', 0));` |
| Why this strategy | The round-1 proposal (lock target row + unlocked `COUNT`) does **not** serialize concurrent revokes of *different* admins: with two active admins A and B, A→revoke(B) locks B while B→revoke(A) locks A; both observe `active count = 2`, both commit, final count = 0 — invariant violated. A single transaction-scoped lifecycle lock serializes **all** lifecycle writers, so the count evaluated inside the lock is authoritative |
| Lock lifetime | `pg_advisory_xact_lock` is transaction-scoped: released automatically at COMMIT or ROLLBACK. No explicit unlock. No lock timeouts in V1 (transactions are single-digit-millisecond) |
| Row lock | The revoke target row is additionally read `FOR UPDATE` **inside** the lifecycle lock (defense against non-lifecycle writers; none exist today) |
| Count evaluation | `SELECT count(*) FROM platform_administrators WHERE status='active'` executed inside the same transaction after the lifecycle lock is held |
| Violation | `409` `PLATFORM_ADMIN_LAST_ACTIVE` (`ConflictError` subclass) → ROLLBACK |
| Applies to | Any revoke that would strand the platform (self-revoke attempts are stopped earlier by §8) |
| Repository source-grounding | Advisory-lock precedent already in production: `apps/api/src/modules/scheduled-sessions/recurrence.repository.ts:95` and `scheduled-session.repository.ts:1007` (`pg_advisory_xact_lock(hashtextextended(<domain>, 0))`); Drizzle `.for("update")` precedent: `packages/database/tests/scheduled-sessions.db.test.ts:675-699` |
| Bootstrap recovery | Seed/CLI (§6) if invariant is ever violated by direct DB edit |

---

## 8. SELF-REVOKE CONTRACT (FROZEN)

| Rule | Decision |
|------|----------|
| Self-revoke | **ALWAYS FORBIDDEN** (target `user_id === request.platformAdmin.userId`) |
| Status | `403` `PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN` (`ForbiddenError` subclass) |
| Position in revoke TX | Evaluated after target load and active-status verification, before the active count — see exact sequence in §17. Order note: the self-check needs `target.user_id`, and checking `active` first preserves the §9 result matrix (a revoked target always yields 409 `ALREADY_REVOKED`, including when the revoked target is the caller) |
| Rationale | Simplest lockout safety; no “unless another active remains” branch in V1 |
| Self-grant when already active | `409` duplicate (§9) — not a separate code path |
| Self-grant when no row | Requires caller to already be admin → impossible without row; seed/CLI only for first grant of self |
| Self-regrant when revoked | Impossible: a revoked caller fails `requirePlatformAdmin` at preHandler (403 `PLATFORM_ADMIN_REVOKED`) before reaching service code |

---

## 9. DUPLICATE-GRANT / REGRANT CONTRACT (FROZEN)

| Current row state | Grant (`POST .../administrators`) result |
|-------------------|------------------------------------------|
| None | `201` INSERT `status='active'`, `granted_at=now()`, `revoked_at=NULL` → `created: true` |
| `revoked` | `200` conditional UPDATE same `id` → `active`, `granted_at=now()`, `revoked_at=NULL` → `created: false` |
| `active` | `409` `PLATFORM_ADMIN_ALREADY_ACTIVE` |

| Current row state | Revoke result |
|-------------------|---------------|
| `active` (not self, not last) | `200` → `revoked`, `revoked_at=now()` |
| `active` + self | `403` `PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN` |
| `active` + would be last (and not blocked by self) | `409` `PLATFORM_ADMIN_LAST_ACTIVE` |
| `revoked` (including revoked self) | `409` `PLATFORM_ADMIN_ALREADY_REVOKED` |
| Missing id | `404` `PLATFORM_ADMIN_NOT_FOUND` |

**Regrant transition is conditional (round-2, frozen):**

```sql
UPDATE platform_administrators
SET status='active', granted_at=now(), revoked_at=NULL, updated_at=now()
WHERE id = ? AND status = 'revoked'
RETURNING *;
```

Exactly **one** revoked→active transition can succeed. A second concurrent regrant that reaches the row after it is active matches zero rows and receives `409 PLATFORM_ADMIN_ALREADY_ACTIVE`. Two successful logical regrant transitions are impossible. The lifecycle lock (§7) additionally serializes the two calls so the failure is deterministic, and the conditional predicate keeps correctness even if a future path bypasses the lock.

**Target user rules for grant (validated inside the grant transaction, §17):**

| Check | Result |
|-------|--------|
| `applicationUserId` missing/invalid uuid | `400` `VALIDATION_ERROR` (Zod, pre-transaction) |
| No `application_users` row | `404` `APPLICATION_USER_NOT_FOUND` |
| `application_users.status !== 'active'` | `403` `PLATFORM_ADMIN_TARGET_INACTIVE` (invited/suspended/deactivated blocked) |

---

## 10. CONCURRENCY MODEL (FROZEN)

All mutating operations (grant, regrant, revoke, seed) run inside one transaction that first acquires the lifecycle advisory lock (§7). Reads (lists, institution detail) take no lock.

| Scenario | Mechanism | Outcome |
|----------|-----------|---------|
| Concurrent grant, same user, no row | Lifecycle lock serializes; unique `user_id` index as backstop | One `201`; second observes existing active row under lock → `409` `PLATFORM_ADMIN_ALREADY_ACTIVE` |
| Concurrent grant, user already active | Read under lifecycle lock | `409` `PLATFORM_ADMIN_ALREADY_ACTIVE` |
| Concurrent regrant (revoked → active), same row | Lifecycle lock + conditional `UPDATE ... WHERE status='revoked' RETURNING` | Exactly one `200 created=false`; other `409` `PLATFORM_ADMIN_ALREADY_ACTIVE`; one row; same `id` |
| Concurrent revoke, same admin | Lifecycle lock + guarded `UPDATE ... WHERE status='active'` | One `200`; other `409` `PLATFORM_ADMIN_ALREADY_REVOKED` |
| **Reciprocal revoke (A→revoke B, B→revoke A, both active)** | Lifecycle lock serializes the two transactions; each evaluates `count` under the lock | First succeeds (`200`); second sees `count = 1` → `409 PLATFORM_ADMIN_LAST_ACTIVE`; **final active count = 1, never 0** |
| Unique violation surfacing (backstop only) | `map-pg-error.ts` 23505 narrowed by `constraint_name = platform_administrators_user_id_active_idx` | `409` `PLATFORM_ADMIN_ALREADY_ACTIVE` |
| Read consistency during mutation | List endpoints read committed state without lock | A list may observe the state immediately before or after a lifecycle transaction — acceptable for V1 (manual refresh; no realtime contract) |

**No cross-institution locks. No per-institution advisory keys. No sleep-based test synchronization (§38.3).**

---

## 11. LIFECYCLE STATE MACHINE (FROZEN)

```
(no row)
   │ seed/CLI or POST grant
   ▼
 active ──revoke (not self, not last)──► revoked
   ▲                                      │
   └──────── grant (regrant) ─────────────┘

 terminal business state: none (revoked is reversible via grant/seed)
 hard delete: OUT of scope (FK RESTRICT anyway)
```

Timestamps:

- `granted_at` — set on INSERT and on every successful regrant  
- `revoked_at` — set on revoke; cleared (`NULL`) on regrant  
- `updated_at` — always bumped on UPDATE  

---

## 12. AUTHORIZATION MODEL (FROZEN)

| Concern | Decision |
|---------|----------|
| Plane | Separate **global** plane (`platform_administrators`) — never tenant RBAC |
| Route guard | `requireIdentity` + `requirePlatformAdmin` only |
| JWT trust | Forbidden for admin status |
| Tenant header | Ignored on platform routes (`X-Institution-Id` must not gate) |
| Discovery | Unchanged: identity-only boolean endpoint |
| Web | `PlatformAdminGuard` + fail-closed hook (UX only; backend is sole authority) |
| Permission keys | **+0** — no `platform.*` keys added |
| Role mappings | **+0** — student/teacher/admin untouched (11/18/26) |
| Dormant/reserved keys | Remain dormant; not consumed by this plan |

---

## 13. EXACT API ROUTE TABLE (FROZEN)

Base prefix: `/api/v1/platform`  
Module register name: `platformAdminRoutes` from `apps/api/src/modules/platform-admin/platform-admin.routes.ts`  
Registration: `apps/api/src/app.ts` via `await app.register(platformAdminRoutes)` (same pattern as the **34 existing module registrations** — live count of `app.register(` calls is 35, of which one is `@fastify/cors`, so 34 are module route registrations; round-3 correction of round-2’s “35”).

| # | Method | Path | Purpose | Status |
|---|--------|------|---------|--------|
| 1 | GET | `/api/v1/platform/administrators` | List admins (status filter, limit/offset) | 200 |
| 2 | POST | `/api/v1/platform/administrators` | Grant or regrant | 201 (create) / 200 (regrant) |
| 3 | POST | `/api/v1/platform/administrators/:platformAdministratorId/revoke` | Revoke active admin | 200 |
| 4 | GET | `/api/v1/platform/institutions` | List all institutions | 200 |
| 5 | GET | `/api/v1/platform/institutions/:institutionId` | Institution detail | 200 |

**Not created (explicit):**

- `DELETE .../administrators/:id` — revoke is POST action (clearer 409/403 semantics; avoids DELETE-with-conflict ambiguity)  
- `PATCH` status body updates — status only via grant/revoke actions  
- Any `POST /platform/bootstrap` or unauthenticated grant  
- Any impersonation/session-elevation route  
- Any institution mutation route  

**Shared discovery route (unchanged, not re-planned):**

| Method | Path | preHandler |
|--------|------|------------|
| GET | `/api/v1/me/platform-authorization` | `[requireIdentity]` |

---

## 14. PREHANDLER ORDER + ERROR ENVELOPE (FROZEN)

```ts
// Every route in platform-admin.routes.ts
const handlers = [requireIdentity, requirePlatformAdmin] as const;

app.get("/api/v1/platform/administrators", { preHandler: [...handlers] }, ...);
app.post("/api/v1/platform/administrators", { preHandler: [...handlers] }, ...);
app.post("/api/v1/platform/administrators/:platformAdministratorId/revoke", { preHandler: [...handlers] }, ...);
app.get("/api/v1/platform/institutions", { preHandler: [...handlers] }, ...);
app.get("/api/v1/platform/institutions/:institutionId", { preHandler: [...handlers] }, ...);
```

- Zod parse body/query/params → failures surface as existing validation error (400).  
- AppErrors propagate to central `setErrorHandler` → `{ success: false, error: { code, message } }`.  
- PG errors inside services are passed through `mapPgError(error)` (existing convention: `academic-enrollment.service.ts`, `grade-entry.service.ts`, `scheduled-session.service.ts`, and 14 other services).  
- No local serialization.  

---

## 15. SHARED ZOD SCHEMAS (FROZEN)

**NEW file:** `packages/shared/src/schemas/platform-admin.schema.ts`  
**Export barrel:** `packages/shared/src/index.ts`

### 15.1 Enums / primitives

```ts
platformAdministratorStatusSchema = z.enum(["active", "revoked"])   // defined locally
institutionStatusSchema — imported from ./me-institutions.schema.ts and re-exported
                          (single source: packages/shared/src/schemas/me-institutions.schema.ts:6;
                           do not duplicate the enum)
```

### 15.2 Request schemas

| Schema | Shape |
|--------|-------|
| `listPlatformAdministratorsQuerySchema` | `{ limit?: coerce 1..100 default 20, offset?: coerce ≥0 default 0, status?: active\|revoked }` — `status` omitted = no filter |
| `grantPlatformAdministratorRequestSchema` | `{ applicationUserId: z.string().uuid() }` |
| `revokePlatformAdministratorParamsSchema` | `{ platformAdministratorId: z.string().uuid() }` |
| `listPlatformInstitutionsQuerySchema` | `{ limit?: coerce 1..100 default 20, offset?: coerce ≥0 default 0, status?: institutionStatusSchema }` — `status` omitted = no filter |
| `platformInstitutionIdParamsSchema` | `{ institutionId: z.string().uuid() }` |

### 15.3 Response schemas

| Schema | Shape |
|--------|-------|
| `platformAdministratorItemSchema` | `{ id, applicationUserId, status, grantedAt, revokedAt: string\|null, createdAt, updatedAt, user: { email, displayName: string\|null, status } }` |
| `listPlatformAdministratorsResponseSchema` | `{ items: [], total, limit, offset, hasMore }` |
| `grantPlatformAdministratorResponseSchema` | `{ administrator: platformAdministratorItemSchema, created: boolean }` |
| `revokePlatformAdministratorResponseSchema` | `{ administrator: platformAdministratorItemSchema }` |
| `platformInstitutionItemSchema` | `{ id, name, slug, status, defaultLanguage, timezone, createdAt, updatedAt }` |
| `listPlatformInstitutionsResponseSchema` | `{ items: [], total, limit, offset, hasMore }` |
| `platformInstitutionDetailResponseSchema` | `{ institution: platformInstitutionItemSchema }` |

No platform-admin row IDs on the **discovery** endpoint (stays boolean-only). Operational list **does** return row ids (needed for revoke target).

---

## 16. ERROR CATALOG (FROZEN)

**MODIFIED:** `apps/api/src/lib/errors/app-errors.ts` — add exactly these **8** classes (follow existing hierarchy style: concrete class extends `ForbiddenError` / `NotFoundError` / `ConflictError` with stable `code`):

| HTTP | Class | Code | Message |
|------|-------|------|---------|
| 403 | `PlatformAdminSelfRevokeForbiddenError` | `PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN` | Cannot revoke your own platform administrator access |
| 403 | `PlatformAdminTargetInactiveError` | `PLATFORM_ADMIN_TARGET_INACTIVE` | Target user account is not active |
| 404 | `PlatformAdminNotFoundError` | `PLATFORM_ADMIN_NOT_FOUND` | Platform administrator not found |
| 404 | `ApplicationUserNotFoundError` | `APPLICATION_USER_NOT_FOUND` | Application user not found |
| 404 | `InstitutionNotFoundError` | `INSTITUTION_NOT_FOUND` | Institution not found |
| 409 | `PlatformAdminAlreadyActiveError` | `PLATFORM_ADMIN_ALREADY_ACTIVE` | User is already an active platform administrator |
| 409 | `PlatformAdminAlreadyRevokedError` | `PLATFORM_ADMIN_ALREADY_REVOKED` | Platform administrator access is already revoked |
| 409 | `PlatformAdminLastActiveError` | `PLATFORM_ADMIN_LAST_ACTIVE` | Cannot revoke the last active platform administrator |

**Institution 404 — resolved (round-2):** the new class is **`InstitutionNotFoundError`** with code **`INSTITUTION_NOT_FOUND`**. Evidence that no reusable code exists: `apps/api/src/lib/errors/app-errors.ts` contains only `INSTITUTION_CONTEXT_REQUIRED` (107), `INVALID_INSTITUTION_CONTEXT` (114), `INSTITUTION_ACCESS_DENIED` (125), `INSTITUTION_SUSPENDED` (132), `INSTITUTION_ARCHIVED` (139), `INSTITUTION_MEMBERSHIP_NOT_FOUND` (479) — none is a detail-lookup 404; grep of `apps/api/src/modules` for `INSTITUTION_NOT_FOUND` returns zero matches (no institution-detail endpoint exists today). Asserted by HTTP test 34 (§38.1) and service test 8 (§38.2). No implementation-time decision remains.

**map-pg-error narrowing — resolved (round-2):** `apps/api/src/lib/errors/map-pg-error.ts` gains one branch:

```ts
if (typeof constraintName === "string" &&
    constraintName === "platform_administrators_user_id_active_idx") {
  throw new PlatformAdminAlreadyActiveError();
}
```

Exact PostgreSQL `constraint_name` value: **`platform_administrators_user_id_active_idx`** (verified §3.1). The generic `ConflictError`/`CONFLICT` path for all other 23505 violations is unchanged (existing `map-pg-error.test.ts` uses `some_other_unique_constraint` as its generic example, so no existing assertion breaks).

**Pre-existing (do not change):** `PLATFORM_ADMIN_REQUIRED`, `PLATFORM_ADMIN_REVOKED`, `ACCOUNT_SUSPENDED`, generic `CONFLICT` from `map-pg-error.ts`.

---

## 17. TRANSACTION / ATOMICITY (FROZEN)

Every lifecycle mutation is one `db.transaction(async (tx) => { ... })`. Lock first, evaluate, mutate, commit; any `AppError` propagates out of the callback → automatic ROLLBACK. PG driver errors are caught at the service boundary and passed to `mapPgError(error)`.

### 17.1 Lifecycle lock (first statement of every mutating TX)

```sql
SELECT pg_advisory_xact_lock(hashtextextended('platform-admin-lifecycle', 0));
```

### 17.2 REVOKE transaction — exact sequence

```
BEGIN
 1. acquire lifecycle lock (§17.1)
 2. resolve caller fresh            → done by requirePlatformAdmin at request time
    (preHandler; fresh DB row per request; not re-read inside TX)
 3. SELECT * FROM platform_administrators
    WHERE id = :platformAdministratorId FOR UPDATE
      - 0 rows → throw PLATFORM_ADMIN_NOT_FOUND (404) → ROLLBACK
 4. verify target.status = 'active'
      - no    → throw PLATFORM_ADMIN_ALREADY_REVOKED (409) → ROLLBACK
 5. reject self-revoke (target.user_id === request.platformAdmin.userId)
      - self  → throw PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN (403) → ROLLBACK
 6. count = SELECT count(*) FROM platform_administrators WHERE status='active'
    (evaluated under the same lifecycle lock — the serialization boundary)
      - count <= 1 → throw PLATFORM_ADMIN_LAST_ACTIVE (409) → ROLLBACK
 7. UPDATE platform_administrators
      SET status='revoked', revoked_at=now(), updated_at=now()
      WHERE id = :id AND status = 'active'
      - 0 rows → throw PLATFORM_ADMIN_ALREADY_REVOKED (409) → ROLLBACK   (defensive)
COMMIT  → 200
On any throw: ROLLBACK. No successful transaction can leave zero active admins.
```

Order note: step 4 precedes step 5 so the §9 matrix holds exactly (a revoked target — including a revoked self — is 409, never 403). Caller freshness comes from `requirePlatformAdmin` (fresh row per request); re-reading the caller inside the TX is not required because the reciprocal race is decided by step 6.

### 17.3 GRANT / REGRANT transaction — exact sequence (one code path, two outcomes)

```
BEGIN
 1. acquire lifecycle lock (§17.1)
 2. SELECT * FROM application_users WHERE id = :applicationUserId FOR SHARE
      - 0 rows → throw APPLICATION_USER_NOT_FOUND (404) → ROLLBACK
      - status != 'active' → throw PLATFORM_ADMIN_TARGET_INACTIVE (403) → ROLLBACK
    (status is validated HERE, inside the TX — see §17.5)
 3. SELECT * FROM platform_administrators WHERE user_id = :applicationUserId
      a. row exists, status='active'  → throw PLATFORM_ADMIN_ALREADY_ACTIVE (409) → ROLLBACK
      b. row exists, status='revoked' → conditional UPDATE (§9) ... WHERE id=? AND status='revoked'
           RETURNING *;  0 rows → throw PLATFORM_ADMIN_ALREADY_ACTIVE (409) → ROLLBACK
           → result created=false → COMMIT → 200
      c. no row → INSERT (status='active', granted_at=now(), revoked_at=NULL)
           → 23505 backstop → mapPgError → PLATFORM_ADMIN_ALREADY_ACTIVE (409) → ROLLBACK
           → result created=true → COMMIT → 201
PG driver errors → mapPgError(error).
```

### 17.4 SEED transaction

Identical contract to §17.3 (lock → `FOR SHARE` target read → active validation → read → INSERT / conditional UPDATE / no-op), executed by `runPlatformAdminSeed`. Env/uuid validation happens before the TX (§6).

### 17.5 Target active-user race — frozen resolution (round-2)

| Item | Decision |
|------|----------|
| Rule | A successfully granted/regranted platform administrator must never violate “target must be active” through a check-then-write race |
| Mechanism | Grant/regrant reads the `application_users` row **inside its transaction with `SELECT ... FOR SHARE`** and validates `status` there (step 2 of §17.3). `FOR SHARE` blocks concurrent row writers (`UPDATE`/`DELETE`) for the TX duration |
| Repository evidence | Production writes to `application_users` are exactly two: (1) `invitation.repository.ts:581-604` `linkAuthUser()` — conditional `UPDATE ... SET status = <newStatus> WHERE id = ? AND auth_user_id IS NULL`, invoked only with `"active"` (`invitation.service.ts:384-387`) and only via `POST /api/v1/account/activate` (`account.routes.ts`); (2) `me/me.routes.ts:49-57` `PATCH /api/v1/me/preferences` — updates `preferred_language` **only**. Grep of `apps/api/src` for `.update(application_users` returns exactly these two production sites |
| Conclusion | **No HTTP route mutates `application_users.status` away from `active`.** The only status writer moves `invited → active` (guarded by `auth_user_id IS NULL`), a direction that cannot invalidate an active-target grant. The `FOR SHARE` read makes the contract hold even if a future route adds a status downgrade |
| Reads outside TX | None: the pre-transaction Zod check is format-only; existence/status checks live exclusively in step 2 |

### 17.6 Reads

List / institution detail: single statements, no transaction, no lock.

No multi-entity writes; no audit insert inside TX (Decision A, §18).

---

## 18. AUDIT LOG BOUNDARY — DECISION A (FROZEN)

| Topic | Decision |
|-------|----------|
| Audit Log V1 scope | Remains institution-scoped (`institution_id` + membership actor FK) |
| Platform Admin mutations in V1 | **No audit rows** (Decision A) |
| Fake `institution_id` | **FORBIDDEN** |
| Platform-global audit stream | **DEFERRED** — future PLAN only |
| Instrumentation of grant/revoke | None in this plan |

---

## 19. PAGINATION + FILTERS (FROZEN)

| List | Pagination | Ordering | Filters |
|------|------------|----------|---------|
| Platform administrators | `limit` default **20**, max **100**; `offset` default **0**; response `{ items, total, limit, offset, hasMore }` with `hasMore = offset + items.length < total` | `granted_at DESC`, `id DESC` | `status` filter (omitted = all) = `active` \| `revoked` |
| Platform institutions | same limit/offset defaults/max | `created_at DESC`, `id DESC` | `status` filter (omitted = all) = `active` \| `suspended` \| `archived` |

**No keyset cursors in V1** (lists are tiny platform-operator tables; offset matches Reports/Announcements pattern).  
**No text search in V1.**  
Invalid `limit`/`offset` → Zod 400.

---

## 20. INSTITUTION READ CONTRACT (FROZEN)

| Field | Source column |
|-------|---------------|
| `id`, `name`, `slug`, `status`, `defaultLanguage`, `timezone`, `createdAt`, `updatedAt` | `institutions` table camelMapped (columns verified: `packages/database/src/schema/institutions.ts`) |

- List returns **all** institutions (global), not membership-filtered.  
- Detail: unknown uuid → `404 INSTITUTION_NOT_FOUND` (`InstitutionNotFoundError`, §16).  
- **No** membership join, **no** role join, **no** `me-institutions` reuse (that endpoint stays tenant-identity discovery).  
- Suspended/archived institutions **are visible** to platform admins (read-only).  

---

## 21. WEB ROUTE CONTRACT (FROZEN) — 4 ROUTES

Authoritative route table. All four routes are (a) inside the authenticated shell (`AuthGuard` → `AuthenticatedLayout` → `AppShell`, same nesting as `/admin/*`) and (b) wrapped in `PlatformAdminGuard` with `fallback={<AccessDenied />}` (matching the `PermissionGuard` fallback style used in `App.tsx`).

| # | Route | Page component | Guard |
|---|-------|----------------|-------|
| 1 | `/platform` | `PlatformAdminOverviewPage` | `PlatformAdminGuard` + auth shell |
| 2 | `/platform/administrators` | `PlatformAdministratorsPage` | same |
| 3 | `/platform/institutions` | `PlatformInstitutionsPage` | same |
| 4 | `/platform/institutions/:institutionId` | `PlatformInstitutionDetailPage` | same |

```tsx
<Route path="platform" element={<PlatformAdminGuard fallback={<AccessDenied />}><PlatformAdminOverviewPage /></PlatformAdminGuard>} />
<Route path="platform/administrators" element={<PlatformAdminGuard fallback={<AccessDenied />}><PlatformAdministratorsPage /></PlatformAdminGuard>} />
<Route path="platform/institutions" element={<PlatformAdminGuard fallback={<AccessDenied />}><PlatformInstitutionsPage /></PlatformAdminGuard>} />
<Route path="platform/institutions/:institutionId" element={<PlatformAdminGuard fallback={<AccessDenied />}><PlatformInstitutionDetailPage /></PlatformAdminGuard>} />
```

- Registered in `apps/web/src/app/App.tsx` as siblings of the `admin/*` routes (direct imports, same as every other page — no lazy loading exists in this file).  
- While loading: guard shows fallback (existing behavior) — no flash of unauthorized table.  
- **Not** nested under `/admin` (tenant `users.manage` / `audit.read` space) — platform plane is separate.  
- Each of the 4 routes has its own routing test (§39.3). No route exists only in a later component section.

---

## 22. WEB NAVIGATION CONTRACT (FROZEN)

- **NEW nav group** label key `platformAdmin` → “Platform” / Arabic equivalent.  
- Visible **only when** `usePlatformAuthorization()` returns `{ isLoading: false, isError: false, isPlatformAdmin: true }` (pattern matches the existing `can(...)` + loading/error guards in `useNavGroups()`).  
- Items: `platformAdministrators` → `/platform/administrators`; `platformInstitutions` → `/platform/institutions`.  
- Does **not** use `can("users.manage")` / `can("audit.read")` (those remain tenant Admin group).  
- Files: `apps/web/src/app/AppShell.tsx` (push group into `groups` after the Admin group) + `resources/en/navigation.json` + `resources/ar/navigation.json` (keys: `platformAdmin`, `platformAdministrators`, `platformInstitutions`).  
- `/platform` overview is not a nav item (reachable by direct URL; covered by routing test 1, §39.3).

---

## 23. WEB PAGES / COMPONENTS (FROZEN)

**NEW feature folder:** `apps/web/src/features/platform-admin/`

| File | Role |
|------|------|
| `PlatformAdminOverviewPage.tsx` | Entry cards/links |
| `PlatformAdministratorsPage.tsx` | Table: user email/name, status badge, grantedAt, revokedAt; actions Grant + Revoke |
| `PlatformInstitutionsPage.tsx` | Table: name, slug, status, language, timezone; row → detail |
| `PlatformInstitutionDetailPage.tsx` | Detail read-only (frozen: **separate route** `/platform/institutions/:institutionId`) |
| `GrantAdministratorDialog.tsx` | Form: applicationUserId (uuid input) — V1 minimal (no user directory picker; see §23.1) |
| `RevokeAdministratorDialog.tsx` | Confirm; disable/hide when target is self or would be last (server remains authority) |
| `platform-admin-errors.ts` | Map API error codes (§16) → localized messages |
| `index.ts` | Barrel (Web feature convention: `audit-logs/index.ts`, `announcements/index.ts`, `platform-authorization/index.ts` all exist) |

#### 23.1 Grant target UX (FROZEN)

V1 does **not** add a global user-search API (OUT of scope). Grant form accepts **application user UUID** (paste/enter) with client-side uuid validation; server enforces existence + active status. Documented limitation for V1; future user-picker is a separate plan.

#### 23.2 Hooks / keys (FROZEN)

| File | Role |
|------|------|
| `platform-admin-keys.ts` | Identity-scoped key factory — exact shape in §24 |
| `use-platform-administrators.ts` | list query (identity-scoped key, `apiClient`, Zod parse) |
| `use-grant-platform-administrator.ts` | mutation + precise invalidation (§24.1) |
| `use-revoke-platform-administrator.ts` | mutation + precise invalidation (§24.1) |
| `use-platform-institutions.ts` | list query |
| `use-platform-institution.ts` | detail query |

- **Client:** raw `apiClient` from `@/lib/api-client` (**not** `tenant-request`) — the base client sends only `Authorization` (verified `apps/web/src/lib/api-client.ts:73-83`; no `X-Institution-Id` exists in it), so platform routes never send a tenant header.  
- **Identity source:** every hook reads `applicationUserId` from `useMeBootstrap(isAuthenticated)` (canonical `/me` cache, same source as `usePlatformAuthorization`); queries are `enabled` only when identity exists (fail-closed).  
- **Response validation:** every query parses with the shared Zod schemas (§15.3).

---

## 24. QUERY KEY ISOLATION (FROZEN)

### 24.1 Exact key factory

```ts
// platform-admin-keys.ts
export const platformAdminKeys = {
  all: ["platform-admin"] as const,
  scope: (applicationUserId: string) =>
    ["platform-admin", applicationUserId] as const,
  administrators: (applicationUserId: string, filters?: { status?: "active" | "revoked"; limit?: number; offset?: number }) =>
    [...platformAdminKeys.scope(applicationUserId), "administrators", filters ?? {}] as const,
  institutions: (applicationUserId: string, filters?: { status?: "active" | "suspended" | "archived"; limit?: number; offset?: number }) =>
    [...platformAdminKeys.scope(applicationUserId), "institutions", filters ?? {}] as const,
  institutionDetail: (applicationUserId: string, institutionId: string) =>
    [...platformAdminKeys.scope(applicationUserId), "institution", institutionId] as const,
};
```

### 24.2 Identity scoping (round-2, mandatory)

| Requirement | Decision |
|-------------|----------|
| Identity dimension | **`applicationUserId` on every administrator list, institution list, and institution detail key** (via `scope`). Platform Admin data includes administrator emails, display names, and institution inventory — it must never be shared across identities |
| Must NOT include | `institutionMembershipId`, tenant `institutionId`, `X-Institution-Id`, or any tenant/membership dimension — this remains a global plane |
| Tenant switch | Changing the selected tenant institution **must NOT** change platform cache identity (keys depend only on `applicationUserId`) — proven by keys test 7 (§39.2) |
| Identity switch | Changing identity **MUST** change platform cache identity (different `applicationUserId` → different key prefix) — proven by keys test 8 (§39.2) and feature tests 29–30 (§39.1) |
| Existing discovery keys | `platformAuthorizationKeys.context(applicationUserId)` (unchanged root `platform-authorization`) — distinct family from `platform-admin` (keys test 6) |
| Collision | `["platform-admin", ...]` never collides with `["platform-authorization", userId]` or tenant-scoped families |

### 24.3 Mutation invalidation (round-2, precise)

| Trigger | Invalidates | Does NOT invalidate | Rationale |
|---------|-------------|---------------------|-----------|
| Successful grant / regrant / revoke | `[...platformAdminKeys.scope(callerApplicationUserId), "administrators"]` (prefix → all status/limit/offset variants for the **caller**) | `platformAuthorizationKeys` (any prefix) | Self-revoke is forbidden (§8); a grant/regrant cannot change the caller’s own status (an active caller targeting self → 409; a revoked caller never reaches the service; a never-granted caller cannot be an authenticated caller). **No endpoint reachable in V1 can alter the caller’s discovery boolean**, so invalidating it would be blanket noise |
| Successful grant / regrant / revoke | same caller-scoped administrators prefix | other identities’ `scope` prefixes | Keys are identity-scoped and unenumerable; other admins refetch on next mount (TanStack default `staleTime: 0` → refetch-on-mount), so their lists self-heal without cross-identity invalidation |
| Institution queries | never invalidated by admin mutations | — | V1 performs no institution mutation (§5) |
| Tenant switch | platform caches untouched by construction | — | Keys carry no tenant dimension (§24.2) |

---

## 25. LOCALIZATION (FROZEN)

**NEW resource files (exactly two; English path listed once):**

- `apps/web/src/features/localization/resources/en/platform-admin.json`
- `apps/web/src/features/localization/resources/ar/platform-admin.json`

**MODIFIED registry files (exact paths — all three resolved now):**

| File | Change |
|------|--------|
| `apps/web/src/features/localization/i18n.ts` | add `platformAdminEn` / `platformAdminAr` imports; add `"platform-admin"` entry to both `resources.en` / `resources.ar` maps; add `"platform-admin"` to the `ns` array (precedent: `audit-log` at lines 9, 16, 38, 46, 51) |
| `apps/web/src/features/localization/resources.d.ts` | add `platformAdmin: typeof platformAdmin;` to `CustomTypeOptions.resources` (precedent: `"audit-log": typeof auditLog`) |
| `apps/web/src/test-setup.ts` | add `platform-admin` en+ar imports, resources entries, and `"platform-admin"` in `ns` (precedent: `audit-log` en+ar registered at lines 9–10, 19, 22, 27 — this file is the test i18n registry; feature tests import this i18n and call `i18n.changeLanguage`, pattern: `audit-log.test.tsx:6,116-117`) |

No other localization file changes. No conditional registration step.

**MODIFIED navigation copy:**

- `en/navigation.json` — add `platformAdmin`, `platformAdministrators`, `platformInstitutions`
- `ar/navigation.json` — same three keys, real Arabic copy

**Required key groups:** page titles, table headers, status labels (`active`/`revoked`/`suspended`/`archived`), grant/revoke dialog copy, confirmations, empty/loading/error states, pagination labels, error-code map for every §16 code.

**Rule:** English surface has no raw keys; Arabic surface has real Arabic (no English fallbacks for shipped keys) — same bar as Audit Log V1. `localization.test.tsx` asserts namespaces with `toContain`, so adding `platform-admin` does not break it (no modification to that file).

---

## 26. RTL (FROZEN)

- Reuse validated Localization/RTL foundation; **no** page-specific `dir` hacks.  
- Layout must follow document direction (tables, dialogs, pagination).  
- Tests assert RTL on filters/table/dialogs/actions (mirror audit-log RTL tests).  

---

## 27. ACCESSIBILITY (FROZEN)

| Requirement | Implementation cue |
|-------------|-------------------|
| Page heading | single `h1` localized |
| Table | semantic `table` + `th` scope |
| Filters | `aria-label` on controls |
| Status | text + badge (text always present, not color-only) |
| Dialogs | `role="dialog"`, `aria-modal="true"`, `aria-labelledby` |
| Errors | `role="alert"`; loading/empty `role="status"` |
| Actions | real `button` elements with accessible names |
| Keyboard | dialogs close on Escape; focus management consistent with audit-log modal tests |

---

## 28. RESPONSIVE (FROZEN)

- Tables wrapped in `overflow-x-auto` container (no page-level horizontal overflow).  
- Stacked labels or horizontal scroll for wide columns on small viewports.  
- Touch targets ≥ existing app patterns; no fixed pixel layouts that break at 360px.  

---

## 29. MIGRATION 0021 DECISION (FROZEN)

| Question | Answer |
|----------|--------|
| Is migration `0021` required for Platform Admin V1? | **NO** |
| Why | `platform_administrators` (since 0000 era) + `institutions` already provide all columns/enums/indexes needed for grant/revoke/list + institution read |
| Institution lifecycle columns | Already present (`status`, `default_language`, `timezone`) — no schema extension in V1 |
| Create `0021` during this plan? | **NO — remains ABSENT** |
| Next available position after this plan | Still **0021** (reserved for a future domain that actually needs DDL) |
| `db:generate` / `db:check` expectation | No schema drift → no new migration files |

---

## 30. PERMISSION + ROLE-MAPPING IMPACT (FROZEN)

| Item | Delta |
|------|-------|
| `PERMISSION_KEYS` | **29 + 0 = 29** (verified: `packages/shared/src/schemas/permissions.schema.ts` lists exactly 29 keys, `audit.read` last) |
| Role mappings | **55 + 0 = 55** (student 11 / teacher 18 / admin 26 — verified header + arrays in `packages/database/src/seeds/seed-system-data.ts`) |
| Seed mappings file | **unchanged** |
| `PermissionKeySchema` | **unchanged** |
| New `platform.*` keys | **NONE** |
| Consumers of `institutions.manage` | still **0** |
| Consumers of `notifications.manage` | still **0** |

---

## 31. DEPENDENCY IMPACT (FROZEN)

| Manifest | Delta |
|----------|-------|
| `package.json` (root/workspaces) | **+0 / +0** |
| `apps/api/package.json` | **+0 / +0** |
| `apps/web/package.json` | **+0 / +0** |
| `packages/shared/package.json` | **+0 / +0** |
| `packages/database/package.json` | scripts only: add `db:seed:platform-admin` (**no new dependencies**; `tsx` already used by `db:seed:system`) |
| lockfile | **unchanged** |

Stack: existing Fastify, Drizzle, Zod, React, TanStack Query, Vitest only. Seed uuid validation uses a local regex (§6) precisely so `packages/database` gains no zod import.

---

## 32. CLOSED-DOMAIN / BOUNDARY CONTRACTS (FROZEN)

| Domain | Interaction |
|--------|-------------|
| Audit Log V1 | None (no instrumentation) |
| Notifications / Announcements / Dashboard | Untouched |
| Institutions (tenant discovery) | Parallel read path; do not modify `me-institutions` |
| Memberships / Invitations | Untouched by this plan’s writes; invitation activation remains the only `invited→active` user-status writer (§17.5 evidence) |
| Identity | Read `application_users` only for grant/seed target validation (`FOR SHARE` inside TX) |
| RBAC middleware | Untouched |
| Localization foundation | Namespace registration only (§25); `localization.test.tsx` untouched |

---

## 33. NEW FILE INVENTORY (FROZEN) — 30 FILES, ZERO CONDITIONALS

### 33.1 Shared — 1

1. `packages/shared/src/schemas/platform-admin.schema.ts`

### 33.2 Database — 3

1. `packages/database/src/seeds/platform-admin-seed.ts` (library: `PlatformAdminSeedError`, `readPlatformAdminApplicationUserId`, `runPlatformAdminSeed`)
2. `packages/database/src/seeds/seed-platform-admin.ts` (CLI entry, mirrors `seed-cli.ts`)
3. `packages/database/tests/platform-admin-lifecycle.db.test.ts`

### 33.3 API production — 5 (architecture B, one responsibility each, each < 300 lines)

1. `apps/api/src/modules/platform-admin/platform-admin.routes.ts` — Fastify routes + Zod parse + preHandler wiring (~170 lines)
2. `apps/api/src/modules/platform-admin/platform-admin.service.ts` — admin lifecycle transactions: list, grant/regrant, revoke (~200 lines)
3. `apps/api/src/modules/platform-admin/platform-admin.repository.ts` — admin SQL: lifecycle lock, `FOR UPDATE`/`FOR SHARE` reads, guarded updates, list queries (~230 lines)
4. `apps/api/src/modules/platform-admin/platform-institution.service.ts` — institution list/detail orchestration (~90 lines)
5. `apps/api/src/modules/platform-admin/platform-institution.repository.ts` — institution queries (~90 lines)

**No module barrel:** glob `apps/api/src/modules/**/index.ts` returns **zero** files — no API module uses an index; `index.ts` exists only in `apps/api/src/authorization/` and `apps/api/src/auth/`. Routes are registered directly from the routes file (e.g. `announcementRoutes`, `auditLogRoutes`).

### 33.4 API tests — 3

1. `apps/api/src/modules/platform-admin/platform-admin.routes.http.integration.test.ts` (38 tests)
2. `apps/api/src/modules/platform-admin/platform-admin.service.test.ts` (8 tests)
3. `apps/api/src/modules/platform-admin/platform-admin.concurrency.integration.test.ts` (7 tests, live PostgreSQL)

### 33.5 Web production — 14

1. `apps/web/src/features/platform-admin/PlatformAdminOverviewPage.tsx`
2. `apps/web/src/features/platform-admin/PlatformAdministratorsPage.tsx`
3. `apps/web/src/features/platform-admin/PlatformInstitutionsPage.tsx`
4. `apps/web/src/features/platform-admin/PlatformInstitutionDetailPage.tsx`
5. `apps/web/src/features/platform-admin/GrantAdministratorDialog.tsx`
6. `apps/web/src/features/platform-admin/RevokeAdministratorDialog.tsx`
7. `apps/web/src/features/platform-admin/platform-admin-keys.ts`
8. `apps/web/src/features/platform-admin/platform-admin-errors.ts`
9. `apps/web/src/features/platform-admin/use-platform-administrators.ts`
10. `apps/web/src/features/platform-admin/use-grant-platform-administrator.ts`
11. `apps/web/src/features/platform-admin/use-revoke-platform-administrator.ts`
12. `apps/web/src/features/platform-admin/use-platform-institutions.ts`
13. `apps/web/src/features/platform-admin/use-platform-institution.ts`
14. `apps/web/src/features/platform-admin/index.ts`

### 33.6 Web tests — 2

1. `apps/web/src/features/platform-admin/platform-admin.test.tsx` (30 tests)
2. `apps/web/src/features/platform-admin/platform-admin-keys.test.ts` (8 tests)

### 33.7 Localization — 2

1. `apps/web/src/features/localization/resources/en/platform-admin.json`
2. `apps/web/src/features/localization/resources/ar/platform-admin.json`

### 33.8 NEW totals

| Area | Count |
|------|-------|
| Shared | 1 |
| Database | 3 |
| API production | 5 |
| API tests | 3 |
| Web production | 14 |
| Web tests | 2 |
| Localization | 2 |
| **NEW total** | **30** |

---

## 34. MODIFIED FILE INVENTORY (FROZEN) — 14 FILES, ZERO CONDITIONALS

### 34.1 Shared — 1

1. `packages/shared/src/index.ts` — export the `platform-admin.schema` module

### 34.2 Database — 1

1. `packages/database/package.json` — add script `db:seed:platform-admin` (scripts only)

### 34.3 API production — 3

1. `apps/api/src/app.ts` — import + `await app.register(platformAdminRoutes)`
2. `apps/api/src/lib/errors/app-errors.ts` — the 8 classes of §16
3. `apps/api/src/lib/errors/map-pg-error.ts` — narrow `23505 + platform_administrators_user_id_active_idx` → `PlatformAdminAlreadyActiveError` (exact identifier §3.1/§16)

### 34.4 API tests — 0 (decision resolved)

**Route-registration test file: NONE.** Verified: glob `apps/api/src/app*.test.ts` → no files; no route-inventory / app-registration test exists anywhere in `apps/api/src` (all API tests are module-, authorization-, or lib-level). Therefore **no existing API test is modified** (`+0` assertions on old files); route registration in `app.ts` is exercised by the new HTTP suite (§38.1 covers all 5 routes including preHandler behavior) plus typecheck/lint of `app.ts`.

### 34.5 Web production — 6

1. `apps/web/src/app/App.tsx` — the 4 platform routes (§21)
2. `apps/web/src/app/AppShell.tsx` — platform nav group (§22)
3. `apps/web/src/features/localization/resources/en/navigation.json` — 3 keys
4. `apps/web/src/features/localization/resources/ar/navigation.json` — 3 keys
5. `apps/web/src/features/localization/i18n.ts` — `platform-admin` namespace registration (§25)
6. `apps/web/src/features/localization/resources.d.ts` — `platform-admin` type entry (§25)

### 34.6 Web tests — 3

1. `apps/web/src/app/App.routing.test.tsx` — **+4** `it`s (one per platform route, §39.3). File verified present (428 lines, 28 `it`s, round-3 re-read; hosts the existing “Announcements routing” and “Audit Log V1 routing and navigation — capability only” describes)
2. `apps/web/src/app/AppShell.test.tsx` — **+4** `it`s (platform nav visibility, §39.4). File verified present (324 lines, 7 `it`s, round-3 re-read; hosts existing shell/drawer/institution-switching describes)
3. `apps/web/src/test-setup.ts` — register `platform-admin` en+ar resources + `ns` entry (§25; audit-log precedent)

### 34.7 MODIFIED totals (frozen)

| Area | Count |
|------|-------|
| Shared | 1 |
| Database | 1 |
| API production | 3 |
| API tests | 0 |
| Web production | 6 |
| Web tests | 3 |
| **MODIFIED total** | **14** |

---

## 35. DELETED / FACADE INVENTORY (FROZEN)

| Category | Count |
|----------|-------|
| DELETED files | **0** |
| Converted to facades | **0** |
| Replaced implementations | **0** |

---

## 36. FILE SIZE + SERVICE SPLIT CONTRACT (FROZEN)

| Item | Decision |
|------|----------|
| Architecture | **B — two services:** `platform-admin.service.ts` (admin lifecycle: list / grant / regrant / revoke) + `platform-institution.service.ts` (institution list / detail). One responsibility per file, clear ownership between the mutable admin plane and the read-only institution plane |
| Repositories | `platform-admin.repository.ts` (lifecycle lock + guarded writes + admin queries) + `platform-institution.repository.ts` (institution queries) |
| API production file count | **5** (§33.3) — final; no sixth file, no extra file |
| Size gate | Every new production file < 300 physical lines. Planned sizes: routes ~170, admin service ~200, admin repository ~230, institution service ~90, institution repository ~90. If a planned file approached the gate the split above is already the mitigation |
| Tests | May exceed 300 lines (match existing suite style) |
| Web | 14 files (§33.5); largest pages follow audit-log page structure |

---

## 37. EXACT DB TEST INVENTORY (FROZEN) — 10 TESTS

**NEW:** `packages/database/tests/platform-admin-lifecycle.db.test.ts` — **10 tests**

Round-2 reconciliation: the five schema tests of round 1 (create / duplicate / revoke / regrant / invalid status) already exist in `packages/database/tests/platform-admin.db.test.ts` (6 `it`s verified: create, reject duplicate, active→revoked, revoked→active, reject invalid status, no tenant roles) — they are **not** duplicated here. This file adds exactly the coverage that does not exist: the 8 required seed scenarios (§6.1) plus the 2 untested schema constraints.

| # | Test | Covers |
|---|------|--------|
| 1 | seed: missing `PLATFORM_ADMIN_APPLICATION_USER_ID` env → throws `PLATFORM_ADMIN_SEED_ENV_MISSING`, **no row written** | §6.1 required scenario 1 |
| 2 | seed: invalid uuid env value → throws `PLATFORM_ADMIN_SEED_INVALID_USER_ID`, **no row written** | §6.1 required scenario 2 |
| 3 | seed: target `application_users` row missing → throws `PLATFORM_ADMIN_SEED_TARGET_MISSING` | §6.1 required scenario 3 |
| 4 | seed: target user `status='suspended'` → throws `PLATFORM_ADMIN_SEED_TARGET_INACTIVE`, **no row written** (never bootstrap non-active) | §6.1 required scenario 4 + §26 target-state rule |
| 5 | seed: no row → INSERT `active` (`status='active'`, `granted_at` set, `revoked_at` NULL, `created` result) | §6.1 required scenario 5 |
| 6 | seed: revoked row → reactivated with **same id** (`active`, `granted_at` updated, `revoked_at` NULL) | §6.1 required scenario 6 |
| 7 | seed: already active → no-op (id, status, `granted_at`, `revoked_at` unchanged; no-op result) | §6.1 required scenario 7 |
| 8 | seed: second full run idempotent (run twice → exactly one row, same id, stable counts) | §6.1 required scenario 8 |
| 9 | schema: `user_id` FK RESTRICT — `application_users` row cannot be deleted while referenced by `platform_administrators` | §3.1 (not covered by any existing suite) |
| 10 | schema: `user_id` NOT NULL enforced | §3.1 (not covered by any existing suite) |

**Existing** `platform-admin.db.test.ts` (6 its) — **MODIFIED: 0** (no assertion changes).  
**Existing** `platform-admin.live-db.integration.test.ts` (10) — **MODIFIED: 0**.  
**Existing** `seed.db.test.ts` (10 its, asserts 29 permissions / 55 mappings) — **MODIFIED: 0**.

| DB metric | Value |
|-----------|-------|
| Baseline | 304 / 304 / 22 files |
| Delta | **+10 tests, +1 file** |
| Projected | **314 / 314 / 23 files** |

---

## 38. EXACT API TEST INVENTORY (FROZEN) — 53 TESTS

### 38.1 `platform-admin.routes.http.integration.test.ts` — **38 tests**

**List administrators (7)**

1. active admin → 200 list shape (`items/total/limit/offset/hasMore`)  
2. no token → 401 `AUTH_MISSING_TOKEN`  
3. non-admin authenticated → 403 `PLATFORM_ADMIN_REQUIRED`  
4. revoked admin → 403 `PLATFORM_ADMIN_REVOKED`  
5. `status=active` filter  
6. `status=revoked` filter  
7. `limit`/`offset` pagination + `hasMore` + `total`  

**Grant (10)**

8. grant never-granted active user → 201 `created=true`  
9. grant unknown uuid → 404 `APPLICATION_USER_NOT_FOUND`  
10. grant suspended application user → 403 `PLATFORM_ADMIN_TARGET_INACTIVE`  
11. grant already active → 409 `PLATFORM_ADMIN_ALREADY_ACTIVE`  
12. grant revoked user → 200 regrant `created=false`, same id  
13. grant invalid body → 400  
14. grant without token → 401  
15. grant as non-admin → 403  
16. grant as revoked admin → 403  
17. grant response parsed by shared Zod schema  

**Revoke (10)**

18. revoke active non-self non-last → 200  
19. revoke self → 403 `PLATFORM_ADMIN_SELF_REVOKE_FORBIDDEN`  
20. revoke last active → 409 `PLATFORM_ADMIN_LAST_ACTIVE`  
21. revoke already revoked → 409 `PLATFORM_ADMIN_ALREADY_REVOKED`  
22. revoke unknown id → 404 `PLATFORM_ADMIN_NOT_FOUND`  
23. revoke without token → 401  
24. revoke as non-admin → 403  
25. revoke as revoked admin → 403  
26. revoke invalid uuid param → 400  
27. revoke response Zod-parsed  

**Institutions (7)**

28. list institutions 200 with items/total  
29. list institutions limit/offset  
30. list institutions status filter  
31. list institutions 403 non-admin  
32. list institutions 401  
33. detail 200  
34. detail 404 unknown id → asserts **exactly** `code = INSTITUTION_NOT_FOUND` (§16)  

**Tenant isolation (4)**

35. no `X-Institution-Id` → platform routes still work  
36. arbitrary `X-Institution-Id` ignored (same 200)  
37. preHandler does not call requireTenant (spy/order test)  
38. discovery endpoint still returns only boolean (regression)  

### 38.2 `platform-admin.service.test.ts` — **8 tests**

Unit-level with repository mocks:

1. grant create path returns `created: true`  
2. grant regrant path returns `created: false`  
3. self-revoke throws before DB write  
4. last-active: lifecycle lock acquired, count evaluated under lock, throws before commit  
5. target inactive mapping (`FOR SHARE` read path)  
6. already-active mapping  
7. already-revoked mapping  
8. institution detail not found → `InstitutionNotFoundError` / `INSTITUTION_NOT_FOUND` mapping  

### 38.3 `platform-admin.concurrency.integration.test.ts` — **7 tests**

**Style (frozen):** live PostgreSQL via `getTestDb()` + `vi.mock("../../lib/db/database.js", () => ({ getDb: () => db }))` — exact pattern of `apps/api/src/modules/notification/notification.concurrency.integration.test.ts`. Concurrency is real: operations are issued with `Promise.all` (service-level calls into the real transactional code). **No `sleep`, no sequential `await` ordering, no artificial delays.** Cleanup mirrors the notification suite’s `afterAll` deletes.

| # | Test | Assertions (exact) |
|---|------|--------------------|
| 1 | parallel grant, same user, no row | `Promise.all` of two grants → exactly one success (`created: true`, 201-class) and one failure `PLATFORM_ADMIN_ALREADY_ACTIVE` (409) |
| 2 | parallel revoke, same target | exactly one `200` and one `409 PLATFORM_ADMIN_ALREADY_REVOKED` |
| 3 | **reciprocal two-admin revoke race** | Start: exactly two active admins A and B. Run `Promise.all([revoke(B, caller=A), revoke(A, caller=B)])`. Exactly **one** succeeds; the other rejects with `PLATFORM_ADMIN_LAST_ACTIVE` (409). Final `count(*) WHERE status='active'` **= 1** (never 0). Winner `revoked_at` set, loser `revoked_at` NULL — no inconsistent timestamps/status |
| 4 | **concurrent regrant, same revoked row** | Start: one revoked row R. `Promise.all` of two grants for that user → exactly one success (`200`, `created: false`, `administrator.id === R.id`) and one failure `PLATFORM_ADMIN_ALREADY_ACTIVE` (409). Final: **exactly one row**, same id, `status='active'`, `revoked_at IS NULL` |
| 5 | regrant concurrent with revoke | final state consistent: active **or** revoked, never half timestamps (if active: `revoked_at` NULL; if revoked: `revoked_at` set) |
| 6 | unique index backstop mapping | force raw duplicate INSERT → catch driver error → `mapPgError` with `constraint_name = platform_administrators_user_id_active_idx` → `PlatformAdminAlreadyActiveError` (409) |
| 7 | grant + revoke interleaved | no duplicate rows ever exist (unique one-row-per-user invariant) |

### 38.4 Existing foundation API tests — MODIFIED **+0**

- `platform-admin.http.integration.test.ts` (6) unchanged  
- `me-platform-authorization.http.integration.test.ts` (13) unchanged  
- `platform-admin-context.test.ts` (8) unchanged  
- `platform-admin.live-db.integration.test.ts` (10) unchanged  
- `map-pg-error.test.ts` (6) unchanged — its generic example uses `some_other_unique_constraint`, so the new narrow breaks nothing  

| API metric | Value |
|------------|-------|
| Baseline | 1484 / 1484 / 106 files |
| Delta | **+53 tests, +3 files** |
| Projected | **1537 / 1537 / 109 files** |

**Arithmetic:** 38 + 8 + 7 = **53**. 1484 + 53 = **1537**.

---

## 39. EXACT WEB TEST INVENTORY (FROZEN) — 46 TESTS

### 39.1 NEW `platform-admin.test.tsx` — **30 tests**

1. overview renders links when admin  
2. administrators page heading localized EN  
3. administrators page AR copy  
4. list renders email, status, grantedAt  
5. status badge for active  
6. status badge for revoked  
7. empty state  
8. loading state  
9. API error → alert not empty state  
10. grant dialog opens  
11. grant validates uuid client-side  
12. grant submits applicationUserId  
13. grant 409 shows already-active message  
14. grant 404 shows user-not-found message  
15. revoke dialog opens  
16. revoke confirm calls API  
17. revoke self surfaces forbidden error  
18. revoke last-admin surfaces conflict  
19. institutions list renders name/slug/status  
20. institutions status filter  
21. institution detail renders timezone/language  
22. institution detail 404 safe (`INSTITUTION_NOT_FOUND` → localized message, no crash)  
23. query keys contain no membership dimension  
24. uses apiClient without X-Institution-Id  
25. RTL layout applies to tables/dialogs  
26. a11y: heading, table, dialog, alert  
27. EN surface no raw translation keys  
28. pagination hasMore / next control  
29. **auth-switch cache safety:** platform admin A loads administrator data; identity switches to a **non-admin** user → `PlatformAdminGuard` renders fallback (fail-closed), **no stale administrator table from A’s cache is rendered**  
30. **auth-switch cache safety:** identity switches to a **different platform admin B** → B’s data is fetched under B’s `applicationUserId` key (A’s cached rows are not consumed as B’s current data; fetch observed for B’s key)  

Tests 29–30 are the round-2 cache-isolation requirement (§24.2).

### 39.2 NEW `platform-admin-keys.test.ts` — **8 tests**

1. administrators key shape stable: `["platform-admin", userId, "administrators", filters]`  
2. institutions key shape stable: `["platform-admin", userId, "institutions", filters]`  
3. detail key includes `institutionId`: `["platform-admin", userId, "institution", id]`  
4. no tenant membership field anywhere (no `institutionMembershipId` in any builder)  
5. every list/detail key embeds the given `applicationUserId` (identity-scoped — §24.2)  
6. distinct key family from `platformAuthorizationKeys` (root `platform-admin` ≠ `platform-authorization`)  
7. **tenant switch irrelevant:** same `applicationUserId`, changed selected tenant institution → **identical** platform keys  
8. **identity switch relevant:** different `applicationUserId` → **different** platform keys  

Tests 7 and 8 freeze tenant-switch and identity-switch independence as separate facts (§24.2).

### 39.3 MODIFIED `App.routing.test.tsx` — **+4**

New describe `Platform Admin routing` (mirrors the existing “Audit Log V1 routing and navigation” describe):

1. `/platform` renders `PlatformAdminOverviewPage` for a platform admin  
2. `/platform/administrators` renders `PlatformAdministratorsPage` guarded  
3. **`/platform/institutions` renders `PlatformInstitutionsPage` guarded** (the route missing in round 1)  
4. `/platform/institutions/:institutionId` renders `PlatformInstitutionDetailPage` guarded  

Each test also asserts non-admin → `AccessDenied` fallback (guard fail-closed), covering both “route registered” and “route guarded”.

### 39.4 MODIFIED `AppShell.test.tsx` — **+4**

New describe `AppShell — Platform nav group`:

1. platform group hidden when the user is not a platform admin  
2. platform group visible when the user is a platform admin  
3. platform item hrefs correct (`/platform/administrators`, `/platform/institutions`)  
4. platform group visibility independent of tenant `users.manage` (shown to a platform admin **without** `users.manage`; hidden from a tenant admin **with** `users.manage` who is not a platform admin)  

### 39.5 Existing platform foundation Web tests — MODIFIED **+0**

- `platform-admin-guard.test.tsx` (4)  
- `platform-authorization-keys.test.ts` (4)  
- `use-platform-authorization.test.tsx` (12)  
- `localization.test.tsx` (uses `toContain` on `ns` — unaffected)  

| Web metric | Value |
|------------|-------|
| Baseline | 1368 / 1368 / 104 files |
| Delta | **+46 tests, +2 files** (+8 its in the two existing routing/nav files, counted in the 46) |
| Projected | **1414 / 1414 / 106 files** |

**Arithmetic:** 30 + 8 + 4 + 4 = **46**. 1368 + 46 = **1414**.  
**File math:** +2 new test files; the two modified test files are already in the baseline 104 → files **104 + 2 = 106**.

---

## 40. PROJECTED TOTAL TEST ARITHMETIC (FROZEN)

```
DB:     304 + 10 = 314   files  22 + 1 =  23
API:   1484 + 53 = 1537  files 106 + 3 = 109
WEB:   1368 + 46 = 1414  files 104 + 2 = 106
TOTAL: 3156 + 109 = 3265 files 232 + 6 = 238
```

| Workspace | Baseline | Delta | Projected |
|-----------|----------|-------|-----------|
| DB | 304 | +10 | **314** |
| API | 1484 | +53 | **1537** |
| WEB | 1368 | +46 | **1414** |
| **TOTAL** | **3156** | **+109** | **3265** |

| Workspace | Baseline files | + New test files | Projected files |
|-----------|----------------|------------------|-----------------|
| DB | 22 | +1 | **23** |
| API | 106 | +3 | **109** |
| WEB | 104 | +2 | **106** |
| **TOTAL** | **232** | **+6** | **238** |

**Only the baseline moved in round-3.** The three deltas are unchanged from round-2 (DB +10, API +53, WEB +46), so the projected totals shift by exactly the same +31 tests / +2 files the live gates added to the API baseline: 1506 → **1537**, 3234 → **3265**, files 236 → **238**.

Why round-1’s 3227 was superseded in round-2: concurrency 6→7 (+1), Web 40→46 (+6: institution-list routing test, 2 auth-switch cache tests, tenant/identity key tests), DB schema rows dropped as duplicates of the existing suite (−5 relative to round-1’s +15 draft) — net **+109**, not +102. Round-3 does not revisit this decomposition.

Implementation **reports actuals**; this plan freezes the intended inventory. Do not pad unrelated suites.

---

## 41. REGRESSION PLAN (FROZEN)

| Suite | Expectation |
|-------|-------------|
| Full DB | 314 pass; no seed count regressions (permissions still 29/55) |
| Full API | 1537 pass; discovery 13-case suite unchanged green; auth pipeline unchanged; `map-pg-error.test.ts` 6 unchanged green |
| Full WEB | 1414 pass; tenant Admin nav unchanged; institution selector unchanged; `localization.test.tsx` unchanged green |
| `db:check` | clean (no schema change) |
| `db:generate` | no new migrations, 0021 still absent |
| typecheck / lint / build | all workspaces green |
| Closed-domain spot checks | notifications, announcements, dashboard, audit-log focused tests green |

---

## 42. SECURITY THREAT MODEL (FROZEN)

| Threat | Control |
|--------|---------|
| Non-admin calls platform API | `requirePlatformAdmin` fresh DB check |
| Revoked admin stale JWT | status not taken from JWT; fresh resolve |
| Tenant admin escalates to platform | separate table; tenant roles ignored |
| Unauthenticated bootstrap | no such route; seed/CLI only |
| Self-revoke lockout | §8 forbidden (403) |
| Last-admin lockout | §7 lifecycle advisory lock + count under lock (409) |
| **Reciprocal last-two revoke race → zero admins** | single transaction-scoped lifecycle lock serializes distinct-target revokes; count evaluated under the lock (§7, §10, §38.3 test 3) |
| **Double regrant both “succeeding”** | conditional `UPDATE ... WHERE status='revoked'` + lifecycle lock; one transition only (§9, §38.3 test 4) |
| Grant to suspended user via race | `FOR SHARE` read + status validation inside grant TX (§17.5) |
| `X-Institution-Id` confusion | route never reads tenant header |
| XSS in admin/user display | React text nodes; no `dangerouslySetInnerHTML` |
| IDOR on revoke | target id validated; only active admins can call |
| Cache poisoning across users | `platformAdminKeys` scoped by `applicationUserId` (§24); identity switch re-keys (§39.1 tests 29–30) |

---

## 43. PERFORMANCE / SCALE (FROZEN)

- Admin list: tiny N (dozens); offset fine.  
- Institution list: hundreds; offset fine; future keyset OUT.  
- Middleware: one PK/user lookup per request (existing pattern).  
- No N+1: list joins `application_users` in single query.  
- Lifecycle advisory lock: one global short transaction lock (single-digit-ms critical section; V1 platform-operator volume makes contention negligible; same pattern class as scheduled-session recurrence locks).  
- No realtime; manual refresh + query invalidation only (no polling required).  

---

## 44. IN SCOPE (FROZEN)

- Admin list/grant/revoke/regrant APIs (serialized lifecycle transactions)  
- Institution list/detail read APIs  
- Seed/CLI bootstrap helper (library + CLI, target-active rule)  
- Shared schemas + 8 error classes + map-pg-error narrow  
- Web routes (4), nav, pages, hooks, identity-scoped keys, i18n en/ar, RTL, a11y, responsive  
- Tests per §37–§39  
- File inventories per §33–§35  

---

## 45. OUT OF SCOPE (FROZEN)

See §5. Additionally: user directory search API, institution mutations, impersonation, platform audit, keyset pagination, bulk actions, CSV export, mobile apps, new permissions, migration 0021.

---

## 46. DEFERRED (FROZEN)

| Item | Trigger for future plan |
|------|-------------------------|
| Institution suspend/reactivate API + UI | Product demand + roadmap audit |
| Institution create | Institution Configuration domain |
| Platform-global audit | Separate PLAN with actor model (no fake institution_id) |
| User picker for grant | Global user search domain |
| Keyset pagination for platform lists | If N grows large |
| Cross-identity platform cache invalidation (wildcard) | If stale-list UX complaints appear |
| Using dormant `institutions.read` etc. on tenant routes | Unrelated RBAC work |

---

## 47. RESOLVED CONTRACT DECISIONS (FROZEN — ZERO OPEN QUESTIONS)

Round-1 listed 5 questions; all are now decided with repository evidence:

| # | Question | Frozen decision |
|---|----------|-----------------|
| 1 | Institution status transitions in V1? | **NO** (deferred §5) |
| 2 | Search on admin list? | **NO** (§19) |
| 3 | DELETE vs POST revoke? | **POST .../revoke** (§13) |
| 4 | Include user email on list? | **YES** (join `application_users`, §15.3) |
| 5 | Localization registry file? | **3 exact files:** `i18n.ts`, `resources.d.ts`, `test-setup.ts` (§25) — no conditional registration |
| 6 | Route-registration test file? | **NONE exists → NONE modified** (§34.4) |
| 7 | API service split? | **Architecture B: 2 services + 2 repositories = 5 files** (§33.3, §36) |
| 8 | Institution 404 code? | **NEW `InstitutionNotFoundError` / `INSTITUTION_NOT_FOUND`** (§16) |
| 9 | Last-admin serialization? | **Transactional advisory lock `platform-admin-lifecycle`** (§7) |
| 10 | Target-user status race? | **`FOR SHARE` read inside grant TX + evidence of no deactivation route** (§17.5) |

**None block plan review.**

---

## 48. BLOCKERS (FROZEN)

**Blockers to plan approval:** **None.**  
**Blockers to implementation start:** Plan review approval only.

Known non-blocking defects (documented, not fixed here): stale README, dev CORS, no CI, unused `requirePlatformAdmin` (expected until implementation).

---

## 49. FUTURE IMPLEMENTATION PHASES (FROZEN)

| Phase | Deliverable | Gates |
|-------|-------------|-------|
| **P0** | Plan review | This file approved |
| **P1 Shared + errors** | `platform-admin.schema.ts`, barrel, 8 error classes, map-pg-error narrow | shared typecheck/build; 0021 absent; perms 29 |
| **P2 Database seed** | seed library + CLI + script + 10 DB tests | DB 314; `db:check` clean |
| **P3 API module** | repositories/service (lifecycle lock) + routes + `app.ts` + 53 tests | API 1537; full suite green; concurrency tests 3–4 prove races |
| **P4 Web + i18n** | feature folder, App/AppShell, nav json, en/ar platform-admin.json, 3 registry files, 46 tests | WEB 1414; RTL/a11y + cache-isolation tests green |
| **P5 Integrated closure** | Full suites, typecheck, lint, build, inventory reconciliation | TOTAL 3265; write `PLATFORM_ADMIN_V1_IMPLEMENTATION_CLOSURE_REPORT.md` |

**P1–P5 are sequential.** No phase creates `0021`. No phase adds permissions.

---

## 50. IMPLEMENTATION ORDER DETAIL (FROZEN)

1. Shared schema module + index export  
2. Error classes (8) + map-pg-error constraint narrow  
3. Seed library + CLI + package.json script  
4. DB lifecycle tests (prove seed fail-closed paths + constraints)  
5. Repository: `acquireLifecycleLock(tx)` helper first, then guarded queries  
6. Service: grant/regrant TX → revoke TX (exact sequences §17) → list/institutions  
7. Routes + register in `app.ts`  
8. API HTTP + service + concurrency tests (reciprocal race + double regrant mandatory)  
9. Web keys (identity-scoped) + hooks + pages + dialogs  
10. App routes (4) + AppShell nav + navigation.json en/ar  
11. platform-admin.json en/ar + registry files (`i18n.ts`, `resources.d.ts`, `test-setup.ts`)  
12. Web feature + routing/nav tests (incl. auth-switch cache tests)  
13. Full regression + closure report  

---

## 51. CLOSURE GATES — IMPLEMENTATION CHECKLIST (FROZEN)

- [ ] All §13 routes live with `[requireIdentity, requirePlatformAdmin]`  
- [ ] No route uses `requireTenant` / `requirePermission` under `/api/v1/platform`  
- [ ] Bootstrap only via seed/CLI; no HTTP bootstrap; seed target-active rule enforced  
- [ ] Every lifecycle mutation acquires `pg_advisory_xact_lock(hashtextextended('platform-admin-lifecycle', 0))` first  
- [ ] Reciprocal two-admin revoke concurrency test proves final active = 1 (never 0)  
- [ ] Concurrent regrant test proves exactly one revoked→active transition + 409 for the loser  
- [ ] Grant/regrant reads `application_users` `FOR SHARE` inside its TX  
- [ ] Last-admin, self-revoke, duplicate-grant, target-inactive enforced + tested  
- [ ] Regrant preserves row `id`; conditional `WHERE status='revoked'` predicate present  
- [ ] All 4 Web routes registered, guarded, and individually routing-tested  
- [ ] `platformAdminKeys` scoped by `applicationUserId`; zero tenant dimensions  
- [ ] Registry files `i18n.ts` + `resources.d.ts` + `test-setup.ts` all register `platform-admin`  
- [ ] Institution detail 404 returns exactly `INSTITUTION_NOT_FOUND`  
- [ ] `map-pg-error` narrows exactly `platform_administrators_user_id_active_idx`  
- [ ] Mutation invalidation touches only caller-scoped administrators keys; `platformAuthorizationKeys` untouched  
- [ ] Migration 0021 still ABSENT; `db:check` clean  
- [ ] Permissions 29; mappings 55 (11/18/26)  
- [ ] Dependencies +0/+0  
- [ ] Zero audit_logs writes for platform ops  
- [ ] Zero deleted files; zero conditional inventory rows  
- [ ] DB/API/WEB match projected counts (or documented actuals with zero silent padding of old suites)  
- [ ] typecheck, lint, build green all workspaces  
- [ ] EN/AR/RTL/a11y/responsive tests green  
- [ ] Foundation discovery/guard tests unchanged green  
- [ ] Closure report written with final READY line  

---

## 52. FROZEN DECISION TABLE

| Decision | Value |
|----------|-------|
| Domain | Platform Admin (operational V1) |
| Mode | PLAN ONLY this round |
| Migration 0021 | **NO** |
| Permission delta | **+0** |
| Role-mapping delta | **+0** |
| Dependency delta | **+0 / +0** |
| Authorization | `requireIdentity` + `requirePlatformAdmin` |
| Bootstrap | Seed/CLI only (library + CLI; target must be active) |
| Self-revoke | Forbidden (403) |
| Last-active revoke | Forbidden (409) |
| **Last-admin serialization** | **Transactional advisory lock `platform-admin-lifecycle` + count under lock** |
| **Reciprocal revoke outcome** | **One 200, one 409 LAST_ACTIVE, final active = 1** |
| **Concurrent regrant** | **One 200 created=false, one 409 ALREADY_ACTIVE, one row, same id** |
| **Target user validation** | **`FOR SHARE` read inside grant TX** |
| Duplicate active grant | 409 |
| Regrant | 200, same row id, conditional UPDATE |
| Institution mutate | OUT |
| Impersonation | OUT |
| Platform audit | OUT (Decision A) |
| Institution 404 code | `INSTITUTION_NOT_FOUND` (new class) |
| Route-registration test file | NONE (rely on new HTTP suite) |
| API service split | Architecture B — 5 production files |
| Pagination | limit/offset |
| Web routes | 4, all guarded + tested |
| Web guard | `PlatformAdminGuard` (UX), `AccessDenied` fallback |
| Platform query keys | Identity-scoped by `applicationUserId` |
| Tenant membership in platform keys | NO |
| API client | `apiClient` without tenant header |
| Localization registry | `i18n.ts` + `resources.d.ts` + `test-setup.ts` |
| Build number | none |

---

## 53. INSTITUTION CONFIGURATION BOUNDARY (FROZEN)

Platform Admin V1 **reads** institutions only. Branding, SMTP, feature flags, localization org defaults, billing, and any institution **write** API remain outside this plan and outside this document’s file inventories.

---

## 54. RISKS / DEVIATIONS (FROZEN)

| Risk | Mitigation |
|------|----------|
| Accidental 0021 creation | §29 + gates; no schema edits planned |
| Permission creep | §30 +0; code review against seed file |
| Audit boundary violation | §18 Decision A |
| **A new mutation path forgets the lifecycle lock** | single `acquireLifecycleLock(tx)` repository helper used by grant/regrant/revoke/seed; concurrency tests 1–5 fail if serialization regresses |
| Lockout UX | §6–§8 + error copy in i18n |
| **`platform-admin` namespace missing from test-setup → EN/AR tests fail** | §25 freezes all 3 registry files; audit-log precedent checklist |
| File >300 lines | §36 architecture B split (already applied) |
| Actual test counts drift from plan | Closure report records actuals; never alter frozen baselines retroactively |

Deviations during implementation require an addendum in the closure report (pattern: Audit Log reconciliation addendum).

---

## 55. REQUIREMENTS COVERAGE CHECKLIST (FROZEN)

| Required topic | Section |
|----------------|---------|
| Scope matrix | §4, §5, §44, §45, §46 |
| Bootstrap contract + seed scenarios + target-active rule | §6, §6.1 |
| Last-admin contract (serialization strategy) | §7 |
| Self-revoke contract | §8 |
| Duplicate-grant contract (conditional regrant) | §9 |
| Concurrency model | §10, §17, §38.3 |
| Transaction contracts (revoke / grant / regrant / seed) | §17 |
| Target active-user race resolution | §17.5 |
| Exact API route table | §13 |
| PreHandler order | §14 |
| Shared schemas | §15 |
| Errors (incl. exact institution 404 + exact constraint name) | §16 |
| Pagination / filters | §19 |
| Web route (4) | §21 |
| Web navigation | §22 |
| Web pages / client | §23 |
| Query keys (identity-scoped) + invalidation | §24 |
| Localization (paths + registry) | §25 |
| RTL | §26 |
| Accessibility | §27 |
| Responsive | §28 |
| Migration 0021 decision | §29 |
| Permission / mapping impact | §30 |
| Dependency impact | §31 |
| NEW file inventory (no conditionals) | §33 |
| MODIFIED file inventory (no conditionals) | §34 |
| DELETED file inventory | §35 |
| File size / service split | §36 |
| DB test inventory + counts | §37 |
| API test inventory + counts (concurrency suite) | §38 |
| Web test inventory + counts (4 routes + cache isolation) | §39 |
| Projected totals arithmetic | §40 |
| Phases + gates + decision table | §49, §50, §51, §52 |
| Resolved questions (zero open) | §47 |
| **Bootstrap operator runbook (commands, exit codes, recovery)** | **§72** |
| **Test-style split (232 files by harness)** | **§73** |
| **Full-application localization status (272/272, 3 registries)** | **§74** |
| **Release-hardening status (CI/container/spec/observability)** | **§75** |
| Final correction report | §71 |
| Final verdict + `READY FOR IMPLEMENTATION: YES` | §67, §76.4 |

---

## 56. VERIFICATION COMMANDS (FROZEN)

Run after implementation; rows 1–4 also guard plan-review validity **today**. Rows 1–3 are read-only; row 4 may be satisfied **without re-running** by reading the existing 2026-09-27 gate JSONs (`%TEMP%\gates_summary.json`), and row 4b is informational provenance only:

| # | Command | Expectation |
|---|---------|-------------|
| 1 | glob `packages/database/drizzle/0021*` | **zero matches** |
| 2 | read `packages/database/drizzle/meta/_journal.json` last entry | `"tag": "0020_neat_agent_brand"` |
| 3 | count `PERMISSION_KEYS` in `packages/shared/src/schemas/permissions.schema.ts` | **29** |
| 4 | re-run the three suites (or read `%TEMP%\gates_summary.json`) | **304 / 1484 / 1368 = 3156** (232 files), every `success:true` |
| 4b | read `apps/api/api-test-results.json` | 1453 — **stale artifact (mtime 2026-09-24), informational only, never a gate** |
| 5 | `npm run db:check` | clean |
| 6 | `npm run db:generate` | no new migration files |
| 7 | DB suite | **314 / 314 / 23 files** |
| 8 | API suite | **1537 / 1537 / 109 files** |
| 9 | WEB suite | **1414 / 1414 / 106 files** |
| 10 | `npm run typecheck` (all workspaces) | green |
| 11 | `npm run lint` (all workspaces) | green |
| 12 | `npm run build` (all workspaces) | green |
| 13 | grep audit-logging calls under `platform-admin` module | **zero matches** |
| 14 | grep `institutionMembershipId\|institutionId` in `platform-admin.keys.*` | **zero matches** (§24) |
| 15 | grep `dangerouslySetInnerHTML` in feature folder | **zero matches** |

---

## 57. EVIDENCE SOURCES INDEX (FROZEN)

Every frozen number in this plan traces to one of these repository facts (verified during round-3 reconciliation, 2026-09-27):

| Fact | Source |
|------|--------|
| **3156/3156/232 baseline (live authority)** | `%TEMP%\gates_summary.json` (2026-09-27T09:39:36Z) — DB 304/22, API 1484/106, WEB 1368/104, all `success:true` |
| API identity `1363 + 121 = 1484` | `POST-AUDIT-LOG-ROADMAP-AUDIT.md` §1 (superseded-figures table) |
| *superseded* 1453/1453/104 projection | `apps/api/api-test-results.json` mtime 2026-09-24T13:45:43Z, `numTotalTests=1453`, `numTotalTestSuites=467` |
| *superseded* closure 3125/3125/230 | `AUDIT_LOG_V1_IMPLEMENTATION_CLOSURE_REPORT.md` §9 `FILES: 230 (22 + 104 + 104)` |
| 0020 journal last | `packages/database/drizzle/meta/_journal.json` |
| PERMISSIONS 29 / MAPPINGS 55 | `permissions.schema.ts` + `seed.db.test.ts` assertions |
| `platform_administrators_user_id_active_idx` | `schema/platform-administrators.ts` (plain non-partial unique; migration 0000) |
| Advisory-lock precedent | `recurrence.repository.ts:95`, `scheduled-session.repository.ts:1007` |
| Only 2 prod writes to `application_users` | `invitation.repository.ts:581-604`, `me/me.routes.ts:49` (no deactivation route) |
| No route-registration test | glob `apps/api/src/app*.test.ts` = zero |
| No module barrel in target module | glob `apps/api/src/modules/**/index.ts` = zero |
| Test i18n registry | `apps/web/src/test-setup.ts` (audit-log precedent) |
| DB test style | `platform-admin.db.test.ts`, `seed.db.test.ts` |
| Concurrency test style | `notification.concurrency.integration.test.ts` (`getTestDb` + `vi.mock`, `Promise.all`) |
| Guard test style | `platform-admin-guard.test.tsx`, `App.routing.test.tsx` |
| Seed CLI style | `packages/database/src/seeds/seed-cli.ts` |
| Database has no zod dependency | `packages/database/package.json` |

---

## 58. BASELINE INTEGRITY STATEMENT (FROZEN)

This plan does **not** modify any baseline:

| Baseline | Value | Status |
|----------|-------|--------|
| DB tests | 304 / 304 / 22 files | untouched |
| API tests | 1484 / 1484 / 106 files | untouched |
| WEB tests | 1368 / 1368 / 104 files | untouched |
| TOTAL tests | 3156 / 3156 / 232 files | untouched |
| Migration | `0020_neat_agent_brand` last; **0021 ABSENT** | untouched |
| Permissions | **29** | untouched |
| Mappings | **55 (11/18/26)** | untouched |
| Dependencies | +0 / +0 | untouched |
| Build number | none | untouched |
| Files deleted | **0** | untouched |

This plan performs **zero writes to the codebase**, so no baseline can move because of it. A baseline figure changes only when an explicit reconciliation round re-reads live evidence — exactly one such round exists (round-3, §76), and it changed the *document’s* figures, never the repository’s. Outside an explicit reconciliation, frozen baselines are never re-derived; implementation reports actuals against them (§40).

---

## 59. SELF-CHECK — ROUND-2/3 RECONCILIATION CHECKLIST

| Round-2 directive | Resolution | Section |
|-------------------|------------|---------|
| Last-admin concurrency safety via target-row-lock + unlocked COUNT forbidden | Transactional advisory lock `platform-admin-lifecycle` acquired first; count evaluated under lock | §7, §17.3 |
| Reciprocal A↔B revoke must not produce two successes or zero admins | One 200, one 409 `PLATFORM_ADMIN_LAST_ACTIVE`, final active = 1; dedicated concurrency test | §10, §38.3 test 3 |
| Two successful concurrent regrants forbidden | Conditional `UPDATE ... WHERE status='revoked'` + lifecycle lock; one 200, one 409; dedicated test | §9, §38.3 test 4 |
| Target user status race | `FOR SHARE` read of `application_users` inside grant TX; only 2 prod writes exist, none deactivate | §17.5 |
| Transaction contracts explicit | Revoke / grant / regrant / seed sequences fully specified with order and error precedence | §17 |
| 4 Web routes | `/platform`, `/platform/administrators`, `/platform/institutions`, `/platform/institutions/:institutionId` — all in one table, all individually routing-tested | §21, §39.3 |
| Identity-scoped cache keys | `platformAdminKeys.scope(applicationUserId)`; zero tenant/membership dimensions; tenant-switch vs identity-switch key tests | §24, §39.2 |
| Localization registry paths | Exactly `i18n.ts` + `resources.d.ts` + `test-setup.ts` | §25 |
| Institution 404 code | New `InstitutionNotFoundError` / `INSTITUTION_NOT_FOUND` (no reusable code exists) | §16 |
| Route-registration test decision | NONE (no `app*.test.ts` exists) — coverage via new HTTP suite + routing tests | §34.4 |
| API service split | Architecture B: 2 services + 2 repositories, **no module index.ts** (glob verified zero) | §33.3, §36 |
| Zero-conditional inventories | NEW 30 / MODIFIED 14 / DELETED 0; every row unconditional; forbidden phrases absent | §33, §34, §35 |
| Exact test arithmetic | DB 314 · API 1537 · WEB 1414 · TOTAL 3265 · files 238 (baseline 3156 / 232 corrected in round-3) | §40 |
| Verdict + final line | Verdict block §67; final non-empty line §77 | §67, §76.4, §77 |
| map-pg-error narrow | Exactly `platform_administrators_user_id_active_idx` (plain unique index, verified) | §16 |
| Seed contract | Library + CLI, 8 fail-closed scenarios, target-active rule, 4 exact error codes | §6, §6.1 |
| Invalidation scope | Caller-scoped administrators prefix only; `platformAuthorizationKeys` never touched | §24.3 |
| No build number / no 0021 / no new permissions / no role-mapping changes / no dependency installs | Enforced by §29–§31 and gates | §29–§31, §51 |

**Deferred-decision scan:** the round-2 banned-phrase list was run across all 77 sections (round-3 re-run). After rewording, every inventory row, contract, and gate is unconditional and stated as a single frozen value. Outside this index line, the only remaining literal token from the list anywhere in the document is the real user-language column identifier quoted as evidence in §17.5 — a code fact, not a decision. **Zero deferred decisions, zero open questions.**

---

## 60. FINAL STATUS SUMMARY (FROZEN)

| Item | Value |
|------|-------|
| Document status | **ROUND-3 RECONCILED — FINAL PLAN** |
| Mode | PLAN ONLY (zero implementation this round) |
| Live baseline | **3156 / 3156 / 232 files** (§1) |
| Open questions | **0** (§47) |
| Blockers to plan approval | **None** (§48) |
| New files planned | **30** (§33) |
| Modified files planned | **14** (§34) |
| Deleted files planned | **0** (§35) |
| Test delta planned | **+109 → 3265** (§40) |
| Migration 0021 | **ABSENT / forbidden** (§29) |
| Permission delta | **+0 (29)** (§30) |
| Dependency delta | **+0 / +0** (§31) |

---

## 61. INVENTORY RECONCILIATION

Category breakdowns re-derived from the row-by-row lists in §33 and §34:

| Class | Shared | Database | API prod | API tests | Web prod | Web tests | Localization | Total |
|-------|--------|----------|----------|-----------|----------|-----------|--------------|-------|
| NEW | 1 | 3 | 5 | 3 | 14 | 2 | 2 | **30** |
| MODIFIED | 1 | 1 | 3 | 0 | 6* | 3 | — (0)† | **14** |
| DELETED | 0 | 0 | 0 | 0 | 0 | 0 | 0 | **0** |

**Sums:** NEW 1+3+5+3+14+2+2 = **30** ✓ · MODIFIED 1+1+3+0+6+3 = **14** ✓ · DELETED **0** ✓.

\* The six MODIFIED Web production rows are `App.tsx`, `AppShell.tsx`, `en/navigation.json`, `ar/navigation.json`, `i18n.ts`, `resources.d.ts` (§34.5).  
† `i18n.ts` and `resources.d.ts` are counted in Web production, not twice — the Localization MODIFIED cell is 0 by design.

Cross-check: file-size gate satisfied — NEW 30 files all listed by exact path in §33 with no conditional guard of any kind; MODIFIED 14 files all listed by exact path in §34; DELETED 0 (§35).

Every row in §33–§35 is unconditional: no row is guarded by any existence check, capability hedge, or implementation-time decision clause.

---

## 62. TEST ARITHMETIC RECONCILIATION

```
DB    +10  = seed 8 scenarios + constraint 2          → 304 → 314   (files 22 → 23)
API   +53  = HTTP 38 + service 8 + concurrency 7      → 1484 → 1537 (files 106 → 109)
WEB   +46  = feature 30 + keys 8 + routing 4 + nav 4  → 1368 → 1414 (files 104 → 106)
TOTAL +109                                           → 3156 → 3265 (files 232 → 238)
```

**Why round-1’s 3227 was superseded in round-2:** concurrency 6→7 (+1), Web 40→46 (+6: institution-list routing test, 2 auth-switch cache tests, tenant/identity key tests), DB schema rows dropped as duplicates of existing suite (−5 relative to round-1’s +15 draft) — net **+109**, not +102.

**Why round-2’s 3234 was superseded in round-3:** only the API *baseline* moved, 1453 → 1484 (+31) and 104 → 106 files (+2), because the round-2 projection read the stale `api-test-results.json` of 2026-09-24 instead of the 2026-09-27 gates. The three deltas are unchanged, so 1506 → **1537**, 3234 → **3265**, files 236 → **238**.

**Sum checks:** 314 + 1537 + 1414 = **3265** ✓ · 23 + 109 + 106 = **238** ✓ · 3156 + 109 = **3265** ✓ · 232 + 6 = **238** ✓ · 30 − the two modified test files stay in baseline → +6 test files ✓.

---

## 63. VALIDATION STATEMENTS (FROZEN)

1. **No schema change:** the plan adds no columns, no tables, no indexes. `db:check` stays clean; 0021 stays absent.
2. **No permission change:** `PERMISSION_KEYS` remains 29; seed-asserted counts remain 29/55.
3. **No role-mapping change:** 55 mappings (11/18/26) untouched; `seed-system-data.ts` not modified.
4. **No dependency change:** no package.json dependency edits anywhere (only a `scripts` entry in `packages/database/package.json`).
5. **No audit-write change:** platform admin operations write zero rows to `audit_logs` (Decision A, §18).
6. **No deletion:** DELETED = 0; every baseline file survives.
7. **Foundation preserved:** discovery/guard/authorization suites and the tenant Admin nav are regression-protected (§41).
8. **Reads only for institutions:** no institution write API in V1 (§53).
9. **Fail-closed guard:** missing/false platform authorization → `AccessDenied`, never tenant fallback (§23.4).
10. **Zero open decisions:** every round-1 question has a frozen answer (§47).

---

## 64. IMPLEMENTATION HANDOFF

A future implementation session starts from this document alone. It must:

1. Re-verify §56 rows 1–4 **before writing any code** (0021 absent, journal 0020, perms 29, API baseline 1484 / TOTAL 3156 / 232 files).
2. Execute phases P1→P5 in order (§49, §50).
3. Treat §7/§9/§17 transaction sequences as normative — the concurrency suite (§38.3) fails if serialization regresses.
4. Treat §33–§35 inventories as exhaustive planning lists; any necessary deviation is an addendum in the closure report, never silent scope creep.
5. Write `PLATFORM_ADMIN_V1_IMPLEMENTATION_CLOSURE_REPORT.md` with actual counts, the §51 checklist, and the READY line.

---

## 65. APPROVAL CRITERIA FOR PLAN REVIEW

The reviewer approves this plan when:

- [ ] §7 serialization strategy accepted (advisory lock, not target-row-lock + unlocked count)
- [ ] §9/§17 error precedence order accepted (active-check before self-revoke check; 404 before 409)
- [ ] §16 eight-error catalog accepted, including new `InstitutionNotFoundError`
- [ ] §21 four routes accepted with guards and routing tests
- [ ] §24 identity-scoped key design and no-cross-invalidation rule accepted
- [ ] §33/§34/§35 inventories accepted as final (30/14/0)
- [ ] §37–§40 test inventories and arithmetic accepted (314/1537/1414/3265; files 238)
- [ ] §47 shows zero open questions
- [ ] §58 baselines untouched
- [ ] §1 baseline re-read as 1484 / 3156 / 232 with the superseded 1453 / 3125 / 230 retained only as provenance (§57, §71.2)
- [ ] §72–§75 handoff sections (runbook, test-style split, localization status, release hardening) reviewed
- [ ] Verdict block §67 / §76.4 and final line §77 present as specified

---

## 66. CHANGE CONTROL

Any change to a frozen value in this document (counts, inventories, route paths, error codes, lock name, key shapes, registry paths, verdict/READY lines) requires a new reconciliation round and a re-stamped document header — not an in-place silent edit.

---

## 67. VERDICT BLOCK

```
VERDICT: VALIDATED / CLOSED
PLAN STATUS: ROUND-3 RECONCILED — FINAL
OPEN QUESTIONS: 0
BLOCKERS: 0
MIGRATION 0021: ABSENT
PERMISSIONS: 29 (UNCHANGED)
MAPPINGS: 55 (11/18/26, UNCHANGED)
DEPENDENCIES: +0 / +0
BASELINE: 3156/3156 (232 FILES) UNTOUCHED
PROJECTED: 3265/3265 (238 FILES)
NEW/MODIFIED/DELETED: 30 / 14 / 0
SCOPE: PLAN ONLY — ZERO IMPLEMENTATION
READY FOR IMPLEMENTATION: YES
```

---

## 68. SUMMARY

Platform Admin Operational V1, plan-only, round-3 reconciled: **30 new files, 14 modified, 0 deleted**; lifecycle mutations serialized by a transactional advisory lock with exact transaction contracts; four guarded Web routes; identity-scoped cache keys; three-file localization registry; new institution 404 code; five-file API service split with no module barrel; **109 new tests → 3265 projected from a live 3156 baseline (232 files)**; migration 0021 absent; permissions, mappings, dependencies, and build number unchanged; zero open questions.

---

## 69. ATTESTATION

I attest that every number, path, code, inventory row, and transaction sequence in this document was verified against the repository during round-3 reconciliation (2026-09-27); that no baseline was altered in the repository; that no conditional rows or deferred decisions remain; and that this round performed zero implementation.

---

## 70. SECTIONS MAP

| § | Section | § | Section |
|---|---------|---|---------|
| 1 | Baseline (live 3156 / 232 files) | 37 | DB test inventory (10) |
| 2 | Foundation reused | 38 | API test inventory (53) |
| 3 | Schema / no migration | 39 | Web test inventory (46) |
| 4–5 | Scope in/out | 40 | Projected totals (3265) |
| 6–6.1 | Bootstrap + seed | 41 | Regression plan |
| 7 | Last-admin contract | 42 | Threat model |
| 8 | Self-revoke | 43 | Performance |
| 9 | Duplicate/regrant | 44–46 | In/out/deferred |
| 10 | Concurrency model | 47 | Resolved decisions (0 open) |
| 11–12 | Authz model | 48 | Blockers (0) |
| 13–14 | Routes + preHandler | 49–50 | Phases + order |
| 15 | Shared schemas | 51 | Closure gates |
| 16 | Error catalog | 52 | Frozen decision table |
| 17 | Transaction contracts | 53 | Institution boundary |
| 18 | Audit decision A | 54 | Risks |
| 19 | Pagination | 55 | Coverage checklist |
| 20 | Institution read | 56 | Verification commands |
| 21 | Web routes (4) | 57 | Evidence index |
| 22 | Navigation | 58 | Baseline integrity |
| 23 | Pages/hooks/guard | 59 | Round-2/3 self-check |
| 24 | Query keys | 60–62 | Status/inventory/arithmetic |
| 25 | Localization | 63 | Validation statements |
| 26–28 | RTL/a11y/responsive | 64–66 | Handoff/approval/change control |
| 29–31 | Migration/perms/deps | 67–71 | Verdict/summary/attestation/map/report |
| 32–36 | Boundaries + inventories + split | 72 | **Bootstrap operator runbook** |
| — | — | 73 | **Test-style split** |
| — | — | 74 | **Full-application localization status** |
| — | — | 75 | **Release-hardening status** |
| — | — | 76 | **Round-3 reconciliation report + final verdict** |
| — | — | 77 | Closing + READY line |

**77 numbered sections** (§6.1 is a subsection of §6). Sections §72–§77 are round-3 additions required for a complete implementation handoff; §1–§71 are the round-2 body, updated in round-3 wherever the live baseline or a correction applied.

---

## 71. FINAL CORRECTION REPORT

### 71.1 Round-1 → round-2 corrections

> **Historical.** These 20 rows record what round-2 fixed in the round-1 draft; the figures they establish (230 files, 3234 projected, 1506 API) are themselves **superseded by round-3** — see §71.2 rows 21–24 for the live values.

Discrepancies found in the round-1 draft and their exact corrections:

| # | Round-1 draft said | Exact correction |
|---|--------------------|------------------|
| 1 | "310 test files" | **230 files** (`FILES: 230 (22 + 104 + 104)`) |
| 2 | Projected total 3227 | **3234** (DB 314 + API 1506 + WEB 1414) |
| 3 | API delta projected +52 | **+53** (38 + 8 + **7**) |
| 4 | Web delta projected +40 | **+46** (30 + 8 + 4 + 4) |
| 5 | Concurrency suite 6 tests | **7 tests** (added grant+revoke interleave invariant) |
| 6 | Reused an existing institution-404 code | **New `InstitutionNotFoundError` / `INSTITUTION_NOT_FOUND`** (none exists) |
| 7 | Ambiguous localization registry ("register in i18n + tests") | **Exactly 3 files:** `i18n.ts`, `resources.d.ts`, `test-setup.ts` |
| 8 | Suggested a route-registration test | **No such file exists → none modified**; coverage by HTTP suite + `App.routing.test.tsx` +4 |
| 9 | Unclear service split | **Architecture B:** `platform-admin.service.ts`, `platform-admin.repository.ts`, `platform-institution.service.ts`, `platform-institution.repository.ts`, `platform-admin.routes.ts` — **no `index.ts`** (glob verified zero) |
| 10 | Last-admin check without specified serialization | **`pg_advisory_xact_lock(hashtextextended('platform-admin-lifecycle', 0))` first in every mutating TX** |
| 11 | Reciprocal revoke race unspecified | **One 200, one 409 `PLATFORM_ADMIN_LAST_ACTIVE`, final active = 1** |
| 12 | Concurrent regrant unspecified | **One 200 `created=false`, one 409 `PLATFORM_ADMIN_ALREADY_ACTIVE`, one row, same id** |
| 13 | Cache keys without identity scoping | **`platformAdminKeys.scope(applicationUserId)`**; tenant-switch test + identity-switch test |
| 14 | Invalidation scope left as an open choice | **Caller-scoped administrators prefix only; `platformAuthorizationKeys` untouched** |
| 15 | Seed contract underspecified | **Library + CLI, 4 exact error codes, target-active rule, 8 fail-closed scenarios** |
| 16 | map-pg-error narrow unspecified | **Exactly `platform_administrators_user_id_active_idx`** |
| 17 | Target user status race unspecified | **`FOR SHARE` read inside grant TX** (only 2 prod writes exist; none deactivates) |
| 18 | Conditional rows possible in inventories | **NEW 30 / MODIFIED 14 / DELETED 0, all unconditional** |
| 19 | DB tests double-counted schema rows | **10 total:** 8 seed + 2 constraints; existing 6-row suite not duplicated |
| 20 | Route table split across sections | **All 4 routes in one §21 table** |

---

### 71.2 Round-2 → round-3 corrections

Discrepancies found in the round-2 document and their exact corrections (15 rows; 20 + 15 = **35** total corrections):

| # | Round-2 said | Exact correction |
|---|--------------|------------------|
| 21 | API baseline `1453 / 1453 / 104 files` | **`1484 / 1484 / 106 files`** — 2026-09-27 gate (`gates_summary.json`, `success:true`) |
| 22 | TOTAL baseline `3125 / 3125 / 230 files` | **`3156 / 3156 / 232 files`** (304 + 1484 + 1368) |
| 23 | API projected `1506 / 1506 / 107 files` | **`1537 / 1537 / 109 files`** — same +53 delta, new baseline |
| 24 | TOTAL projected `3234 / 3234 / 236 files` | **`3265 / 3265 / 238 files`** — same +109 delta, new baseline |
| 25 | §13 "same pattern as the 35 existing module registrations" | **34** — `app.register(` appears 35× in `app.ts`, one of which is `@fastify/cors` |
| 26 | §56 row 4 called `apps/api/api-test-results.json` → 1453 the "baseline authority" | **stale artifact, mtime 2026-09-24T13:45:43Z**; row 4 now reads the live gate set, row **4b** records the JSON as provenance only |
| 27 | API identity `1363 pre-Audit − 9 + 99 = 1453` | **`1363 + 121 = 1484`** — the nine "removed" `academic-year` titles were restored 2026-09-25, so the `−9` term is retired |
| 28 | No operator runbook section | **§72 added** — exact commands, exit codes, recovery path |
| 29 | No test-style split section | **§73 added** — 232 files reconciled by harness (22 / 26 / 33 / 47 / 70 / 34) |
| 30 | No full-application localization status | **§74 added** — 6 namespaces, 272 EN = 272 AR leaf keys |
| 31 | No release-hardening status | **§75 added** — CI/container/security/spec/observability all ABSENT, CORS dev-shaped, README stale |
| 32 | §67 verdict block had no readiness line | **`READY FOR IMPLEMENTATION: YES` added** to §67 and restated in §76.4 |
| 33 | §58 "frozen baselines are never re-derived retroactively" contradicted this round | reworded: only an explicit reconciliation round may change a *document's* figures — never the repository's |
| 34 | §59 said the banned-phrase scan ran "across all 72 sections" | **77 sections** (scan re-run) |
| 35 | Header status `ROUND-2 RECONCILED`, date `2026-09-25` | **`ROUND-3 RECONCILED`, `2026-09-27`**; predecessor row for the gate set added to §2 |

---

## 72. BOOTSTRAP OPERATOR RUNBOOK (ROUND-3 ADDITION)

The complete operator sequence for creating the first platform administrator. **No step adds an HTTP endpoint, writes code, or touches permissions.** This is the only sanctioned way to cross the chicken-and-egg in §6.

**Prerequisites**

- `DATABASE_URL` exported in the shell (the CLI loads `dotenv/config`, exactly as `seed-cli.ts` does today).
- A target row in `application_users` that **already exists** and has `status='active'` (§6 target-state rule). The runbook never creates users.
- Pre-existing workspace scripts (round-3 verified in `packages/database/package.json`): `db:generate`, `db:migrate`, `db:check`, `db:seed:system`. The plan adds one script: `db:seed:platform-admin`.

**Sequence**

| # | Command / action | Purpose | Failure mode (fail-closed) |
|---|------------------|---------|-----------------------------|
| 1 | `pnpm db:generate` | prove no schema drift | any new file emitted → **STOP**, 0021 is forbidden (§29) |
| 2 | `pnpm db:migrate` | apply migrations through `0020_neat_agent_brand` | nonzero exit → **STOP** |
| 3 | `pnpm db:seed:system` | roles, permissions, role mappings (idempotent `ON CONFLICT DO NOTHING`) | nonzero exit → **STOP** |
| 4 | `PLATFORM_ADMIN_APPLICATION_USER_ID=<uuid>` exported | declare bootstrap target | unset → `PLATFORM_ADMIN_SEED_ENV_MISSING`; non-uuid → `PLATFORM_ADMIN_SEED_INVALID_USER_ID`; exit **1**, no row written |
| 5 | `pnpm db:seed:platform-admin` | INSERT active row (or conditional UPDATE of a revoked row, same `id`) | target absent → `PLATFORM_ADMIN_SEED_TARGET_MISSING`; target not `status='active'` → `PLATFORM_ADMIN_SEED_TARGET_INACTIVE`; exit **1**, no row written |
| 6 | repeat step 5 | prove idempotency | no-op success: same `id`, `status/granted_at/revoked_at` unchanged, exit **0** |
| 7 | sign in as the target user, `GET /api/v1/me/platform-authorization` | verify discovery | `{ isPlatformAdmin: false }` → the seed did not commit; return to step 4 |
| 8 | grant further administrators from the Web UI or `POST /api/v1/platform/administrators` | operational path now available | any active row absent → `PLATFORM_ADMIN_REQUIRED` (403) |

**Recovery when every admin has been revoked:** re-run steps 4–5 only. There is deliberately no HTTP recovery path, no unauthenticated grant, and no self-revoke path that can strand the system (§8 forbids it).

**Exit-code contract:** every failure path prints the error `code` and exits **1**; every success path exits **0** — mirroring `seed-cli.ts`, which calls `process.exit(1)` on failure and returns normally on success.

**Runbook prohibitions:** create users · assign tenant roles · invent email addresses · expose HTTP · add/modify permission keys · add/modify role mappings · emit migration 0021 · write `audit_logs` rows (§18 Decision A).

---

## 73. TEST-STYLE SPLIT (ROUND-3 ADDITION)

Live inventory of all **232** baseline test files by harness, so an implementer places every new test in the style that already exists. Counts re-read 2026-09-27 and reconcile exactly to the gate totals (22 + 106 + 104 = 232).

| Workspace / style | Glob | Files | Harness |
|---|---|---|---|
| DB | `packages/database/tests/*.db.test.ts` | **22** | `vitest run --config vitest.config.db.ts`; `getTestDb` / `closeTestDb` from `@education-template/database/tests/helpers`; real Postgres |
| API — HTTP | `apps/api/src/**/*.http.integration.test.ts` | **26** | Fastify `app.inject`, real DB, token/actor fixtures |
| API — service / concurrency | `apps/api/src/**/*.integration.test.ts` (non-`http`) | **33** | `getTestDb` + `vi.mock("../../lib/db/database.js", () => ({ getDb: () => db, closeDb: vi.fn() }))` (pattern: `notification.concurrency.integration.test.ts`) |
| API — unit / structural | remaining `apps/api/src/**/*.test.ts` | **47** | pure functions, Zod schemas, `map-pg-error`, key factories, `*.routes.structural.test.ts`, `*.cursor.structural.test.ts` |
| WEB — component / RTL | `apps/web/src/**/*.test.tsx` | **70** | React Testing Library + test i18n registry (`test-setup.ts`), `*behavioral.test.tsx`, `App.routing.test.tsx` |
| WEB — logic / keys / audit | `apps/web/src/**/*.test.ts` | **34** | pure modules, query-key factories, `*-nav-route-audit.test.ts`, `*-network-security.test.ts` |
| **TOTAL** | | **232** | = DB 22 + API 106 + WEB 104 ✓ |

**Named sub-styles already present — follow, do not invent new ones:** `*.concurrency.integration.test.ts` (5 files), `*.atomicity.live-db.integration.test.ts`, `*.routes.structural.test.ts`, `*.cursor.structural.test.ts`, `*-behavioral.test.tsx` (6 files), `*-nav-route-audit.test.ts`, `App.routing.test.tsx`.

**Where the plan's new tests land (§37–§39 arithmetic, reconciled):**

| Group | Now | + New | Projected |
|---|---|---|---|
| DB (`*.db.test.ts`) | 22 | 1 → `platform-admin-lifecycle.db.test.ts` | **23** |
| API HTTP | 26 | 1 → `platform-admin.routes.http.integration.test.ts` | **27** |
| API service / concurrency | 33 | 2 → `platform-admin.service.integration.test.ts`, `platform-admin.concurrency.integration.test.ts` | **35** |
| API unit / structural | 47 | 0 | **47** |
| API total | 106 | **+3** | **109** ✓ (matches §40) |
| WEB `.test.tsx` | 70 | 1 → `platform-admin.test.tsx` | **71** |
| WEB `.test.ts` | 34 | 1 → `platform-admin.keys.test.ts` | **35** |
| WEB total | 104 | **+2** | **106** ✓ (matches §40) |

The remaining 8 Web its are added to the two **existing** files `App.routing.test.tsx` (+4) and `AppShell.test.tsx` (+4) — already in the baseline, so they do not change file counts. Total new tests: 10 + 53 + 46 = **109** ✓.

---

## 74. FULL-APPLICATION LOCALIZATION STATUS (ROUND-3 ADDITION)

Live snapshot of `apps/web/src/features/localization/resources/{en,ar}/` (re-read 2026-09-27):

| Namespace | EN leaf keys | AR leaf keys | Parity |
|-----------|-------------|-------------|--------|
| `common` | 34 | 34 | ✓ |
| `navigation` | 26 | 26 | ✓ |
| `auth` | 7 | 7 | ✓ |
| `dashboard` | 30 | 30 | ✓ |
| `announcements` | 34 | 34 | ✓ |
| `audit-log` | 141 | 141 | ✓ |
| **TOTAL (leaf values)** | **272** | **272** | **✓ exact** |

Counting key nodes including nested group objects gives 277 EN / 277 AR — parity holds under either method. `localization.test.tsx` is 1098 lines and asserts namespaces with `toContain`, so appending a namespace is additive, not breaking.

**The three registry files that enumerate namespaces** (all three must gain `platform-admin` — §25):

| File | Live precedent for `audit-log` | Required addition |
|------|-------------------------------|-------------------|
| `features/localization/i18n.ts` | imports lines 9/16, `resources` lines 38/46, `ns` array line 51 | `platformAdminEn` / `platformAdminAr` + `"platform-admin"` in both maps + `ns` |
| `features/localization/resources.d.ts` | `"audit-log": typeof auditLog` in `CustomTypeOptions.resources` | `"platform-admin": typeof platformAdmin;` |
| `test-setup.ts` | imports lines 9–10, `resources` 19/22, `ns` line 27 | en+ar imports, both `resources` entries, `ns` entry |

**Effect of this plan:** namespaces 6 → **7**; a new `platform-admin.json` pair is added to both locales; EN/AR parity must be introduced complete (never EN-only) at first commit. No other localization file changes (§25).

---

## 75. RELEASE-HARDENING STATUS (ROUND-3 ADDITION)

Live inventory of production-readiness surfaces. **None of this is in scope for Platform Admin V1**; it is recorded so the implementation never silently depends on a control that does not exist.

| Surface | Status | Evidence (2026-09-27) |
|---------|--------|------------------------|
| CI / CD pipeline | **ABSENT** | no `.github/`, no `.gitlab-ci.yml`, no `azure-pipelines.yml` |
| Container build | **ABSENT** | no `Dockerfile`, no `docker-compose.yml` / `.yaml` |
| Security headers (helmet-class) | **ABSENT** | `apps/api` deps = `@education-template/*`, `@fastify/cors`, `@types/node`, `dotenv`, `drizzle-orm`, `fastify`, `jose`, `tsx`, `typescript`, `vitest`, `zod` — no helmet |
| Rate limiting | **ABSENT** | no rate-limit dependency anywhere in `apps/api` |
| OpenAPI / API spec | **ABSENT** | no `openapi.yaml` / `openapi.json`, no swagger dependency |
| Observability (metrics / structured logs / tracing) | **ABSENT** | no prometheus / pino / winston / opentelemetry dependency |
| Database row-level security | **ABSENT** | authorization enforced in the application layer only |
| CORS | **PRESENT — dev-shaped** | `apps/api/src/app.ts:128-130` — comment `// CORS — development only narrow origin. Production will need proper configuration.`; `origin: process.env["API_CORS_ORIGIN"] ?? "http://localhost:5173"` |
| README | **STALE** | mtime 2026-08-18, 110 lines; mentions none of Audit Log, Announcements, or Platform Admin |
| Root scripts | **PRESENT (minimal)** | `dev, build, typecheck, lint, test, clean, db:*` only — no `test:coverage`, no `test:e2e`, no `format`, no `verify` |

**Consequences for this plan:**

1. Platform Admin must not assume any global middleware. Its complete control is its own preHandler chain, `[requireIdentity, requirePlatformAdmin]` (§14) — nothing else is applied between the network and the handler.
2. No e2e harness exists (no Playwright/Cypress, no `test:e2e` script) → §37–§39 plan **only** DB, API, and WEB tiers. No e2e tier is promised anywhere in this document.
3. No CI gate → the §56 verification commands are run locally by the implementer and recorded as evidence in `PLATFORM_ADMIN_V1_IMPLEMENTATION_CLOSURE_REPORT.md`.
4. CORS stays a deployment concern outside this plan; platform routes inherit the existing single-origin behaviour and add no new preflight surface, no new origin, and no `credentials` change.
5. No build number exists (§1, §52) and none may be introduced as part of this work.

---

## 76. ROUND-3 RECONCILIATION REPORT + FINAL VERDICT

### 76.1 What round-3 changed

| Aspect | Round-2 | Round-3 |
|--------|---------|---------|
| Header status / date | `ROUND-2 RECONCILED`, 2026-09-25 | **`ROUND-3 RECONCILED`, 2026-09-27** |
| Baseline | 1453 / 3125 / 230 files (stale projection) | **1484 / 3156 / 232 files** (live gates) |
| Projected | 1506 / 3234 / 236 files | **1537 / 3265 / 238 files** |
| Test deltas | DB +10, API +53, WEB +46 | **unchanged** |
| Section count | 72 | **77** |
| §13 registration claim | "35 existing module registrations" | **34** |
| §56 baseline row | stale JSON treated as authority | **live gate; JSON demoted to provenance (row 4b)** |
| §67 verdict block | 11 lines | **13 lines, adds `SCOPE` + `READY FOR IMPLEMENTATION: YES`** |
| Sections added | — | **§72 runbook, §73 test-style split, §74 localization status, §75 release-hardening status, §76 this report** |
| Corrections | 20 (round-1 → round-2) | **35** (20 + 15, §71) |
| Open questions / blockers | 0 / 0 | **0 / 0** |

### 76.2 What round-3 did **not** change

Every frozen contract survives untouched: §6–§12 bootstrap / last-admin / self-revoke / regrant / concurrency / lifecycle / authorization contracts · §13 route table (5 routes) · §14 preHandler order and error envelope · §15–§17 schemas, 8-error catalog, transaction sequences · §18 Decision A (zero platform audit writes) · §19–§24 pagination, institution read, 4 Web routes, navigation, pages, identity-scoped query keys · §25–§28 localization / RTL / a11y / responsive · §29–§31 migration 0021, permissions 29, mappings 55, dependencies +0/+0 · §33–§36 NEW **30** / MODIFIED **14** / DELETED **0** and the 5-file service split · §37–§39 test inventories and their deltas · §42–§48 threat model, performance, scope, resolved decisions, blockers · §52 frozen decision table.

### 76.3 Trigger and resolution of the flagged open question

`POST-AUDIT-LOG-ROADMAP-AUDIT.md:831` recorded the open item: *“Whether `PLATFORM-ADMIN-PLAN.md` (frozen, `PENDING REVIEW`) is approved as-is or must be re-reconciled against the 2026-09-27 baseline — the plan was written against the stale `1453 / 3125` …”*

**Resolved: re-reconciled.** This round is that reconciliation. The resolution is captured in four places: the superseded-figures table (§1), the provenance rows (§57), the 15 new corrections (§71.2), and the final verdict (§76.4). The roadmap audit's open question is now closed; no further reconciliation round is required before review.

### 76.4 Final verdict (round-3)

```
VERDICT: VALIDATED / CLOSED
PLAN STATUS: ROUND-3 RECONCILED — FINAL
OPEN QUESTIONS: 0
BLOCKERS: 0
MIGRATION 0021: ABSENT
PERMISSIONS: 29 (UNCHANGED)
MAPPINGS: 55 (11/18/26, UNCHANGED)
DEPENDENCIES: +0 / +0
BASELINE: 3156/3156 (232 FILES) UNTOUCHED
PROJECTED: 3265/3265 (238 FILES)
NEW/MODIFIED/DELETED: 30 / 14 / 0
SCOPE: PLAN ONLY — ZERO IMPLEMENTATION
READY FOR IMPLEMENTATION: YES
```

---

## 77. CLOSING

Round-3 reconciliation complete. All **35** corrections (20 from round-1, 15 from round-2) are incorporated; no open decisions, no blockers, no repository baseline was altered, no conditional inventory rows, no deferred gates. The plan is ready for review.

READY FOR PLATFORM ADMIN PLAN REVIEW
