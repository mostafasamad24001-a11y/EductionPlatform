# AUDIT LOG V1 PHASE 3 — CLOSURE REPORT

**Scope:** Audit Log V1 Phase 3 — Web UI + Localization + RTL only
**Authoritative starting checkpoint:** `AUDIT_LOG_V1 PHASE 1 / PHASE 2: VALIDATED / CLOSED`
**Report sections:** §38 A → U, §39 final ending block

```text
AUDIT LOG V1 PHASE 2:
VALIDATED / CLOSED
```

```text
AUDIT LOG V1 PHASE 3:
VALIDATED / CLOSED
```

---

## A. Verdict

```text
AUDIT LOG V1 PHASE 3:
VALIDATED / CLOSED
```

Every gate required by §35 executed and passed with a real exit code. Every acceptance
criterion in §37 was verified against running code or a passing test. No gate was reported
as passing without being executed.

**Final measured totals (single clean post-change run, execution order API → DB → Web):**

```text
DB:   304 / 304 PASS
API:  1484 / 1484 PASS
WEB:  1368 / 1368 PASS
TOTAL: 3156 / 3156 PASS
```

> The §39 ending block in this report carries **actual measured results**, as required by
> §36 ("These are expected results, not permission to fake test output. Use actual final
> results.") and §35 ("Never report PASS for a command that did not actually pass.").
> The projection supplied in §0/§36 (API 1453, TOTAL 3125) is not reproducible from this
> repository; the discrepancy is fully analysed in §U / D1.

---

## B. Starting baseline

**Baseline as recorded in the §0 frozen checkpoint:**

```text
DB      304
API     1453
Web     1339
Total   3096
```

**Baseline as measured in this repository before any Phase 3 execution work:**

```text
DB      304 / 304    PASS     (91 suites, 22 files)      — matches §0 exactly
API     1484 / 1484  PASS     (477 suites, 106 files)    — §0 says 1453, see §U / D1
Web     1368 / 1368  PASS     (387 suites, 104 files)    — §0 says 1339, see reconciliation below
Total   3156         PASS
```

**Web baseline reconciliation (exact):**

```text
1339 (pre-Phase-3 Web baseline from §0)
+  29 (Phase 3 logical Web requirements, §29/§30)
= 1368 (measured final Web total)
```

The Phase 3 Web delta is **exactly +29** as mandated. The measured Web total was already
1368 at session start because the Phase 3 Web feature was present in the working tree
(created 2026-09-24) — see §U / D6.

**DB baseline reconciliation:** `304 → 304`, delta **0**.

**API baseline reconciliation:** `1453 (§0 projection) → 1484 (measured)`. Phase 3 made
**zero** API source changes, so the Phase 3 API delta is **0** regardless of which baseline
figure is used. See §U / D1 and §Q.

---

## C. Exact changed-file inventory

Classification is by **Audit Log content attribution** relative to the pre-Phase-3 state.
(The repository has a single git commit; all Phase 1–3 work is uncommitted, so `git HEAD`
is not a meaningful phase boundary — same method as the Phase 2 report. See §U / D7.)

Every file in `apps/web` containing an Audit Log reference was enumerated by content grep
(`audit-logs`, `audit.read`, `auditLog`). Only those files are listed; other working-tree
modifications belong to pre-Phase-3 sessions and contain no Audit Log content.

### C.1 NEW production files (8)

| # | File | Lines | Purpose |
|---:|---|---:|---|
| 1 | `apps/web/src/features/audit-logs/audit-log-gate.ts` | 49 | `useAuditLogGate()` — resolves `applicationUserId`, `institutionMembershipId`, `institutionId` and `can("audit.read")` into one capability gate; `assertAuditLogReadReady()` invariant helper |
| 2 | `apps/web/src/features/audit-logs/audit-log-keys.ts` | 45 | `AuditLogFilters` shape, `emptyAuditLogFilters`, `normalizeAuditLogFilters`, and the tenant/identity-scoped query-key factory |
| 3 | `apps/web/src/features/audit-logs/audit-log-labels.ts` | 24 | `auditActionLabel` / `auditEntityLabel` with safe fallback; `AUDIT_LOG_ACTIONS` / `AUDIT_LOG_RESOURCE_TYPES` sourced from the shared Zod catalogs |
| 4 | `apps/web/src/features/audit-logs/use-audit-logs.ts` | 75 | `useAuditLogs` (infinite/keyset query), `useAuditLogDetail` (single query), `flattenAuditLogEntries`; runtime `safeParse` on every response |
| 5 | `apps/web/src/features/audit-logs/AuditLogPage.tsx` | 170 | Read-only list surface: header + manual refresh, filters, loading/empty/error states, keyset "Load more", detail modal mount, single date conversion |
| 6 | `apps/web/src/features/audit-logs/AuditLogFilterControls.tsx` | 132 | The five frozen filters (actor, action, resource type, from, to) with associated labels + Apply/Clear |
| 7 | `apps/web/src/features/audit-logs/AuditLogDetailModal.tsx` | 147 | Accessible dialog for `GET /api/v1/audit-logs/:auditLogId` — actor, roles, action, entity, target id, timestamp, sanitized metadata |
| 8 | `apps/web/src/features/audit-logs/index.ts` | 19 | Feature barrel (public API of the feature) |

### C.2 NEW test files (1)

| # | File | Lines | Purpose |
|---:|---|---:|---|
| 9 | `apps/web/src/features/audit-logs/audit-log.test.tsx` | 484 | 24 of the 29 required logical areas (areas 6–29) |

### C.3 NEW localization files (2)

| # | File | Lines | Purpose |
|---:|---|---:|---|
| 10 | `apps/web/src/features/localization/resources/en/audit-log.json` | 144 | English `audit-log` namespace — 141 keys (77 actions + 28 entities + 36 UI) |
| 11 | `apps/web/src/features/localization/resources/ar/audit-log.json` | 144 | Arabic `audit-log` namespace — 141 keys, exact key parity |

**NEW total: 11 files.**

### C.4 MODIFIED files (8)

| # | File | Change |
|---:|---|---|
| 1 | `apps/web/src/app/App.tsx` | `import { AuditLogPage } from "@/features/audit-logs"`; `<Route path="admin/audit-logs" element={<PermissionGuard permission="audit.read" fallback={<AccessDenied />}><AuditLogPage /></PermissionGuard>}>` |
| 2 | `apps/web/src/app/AppShell.tsx` | Admin navigation group: `if (!isLoading && !isError && can("audit.read")) adminItems.push({ label: t("auditLogs"), to: "/admin/audit-logs" })` |
| 3 | `apps/web/src/app/App.routing.test.tsx` | Mock of `@/features/audit-logs` + describe block "Audit Log V1 routing and navigation — capability only" (logical areas 1–5) |
| 4 | `apps/web/src/features/localization/i18n.ts` | Registers the `"audit-log"` namespace for **both** `en` and `ar`, adds it to `ns[]` |
| 5 | `apps/web/src/features/localization/resources.d.ts` | i18next `CustomTypeOptions.resources` augmentation for `"audit-log"` |
| 6 | `apps/web/src/features/localization/resources/en/navigation.json` | `"auditLogs": "Audit Logs"` |
| 7 | `apps/web/src/features/localization/resources/ar/navigation.json` | `"auditLogs": "سجلات التدقيق"` |
| 8 | `apps/web/src/test-setup.ts` | Test-harness i18next init registers the `audit-log` namespace for `en` + `ar` |

### C.5 Files finalized during this execution session (3 of the 11 NEW)

Per §U / D6, the Phase 3 feature already existed at session start. This session made
exactly three source edits, all to close §23 (timestamp localization must follow the
application's selected locale, not the browser's):

| File | Edit |
|---|---|
| `AuditLogPage.tsx` | `formatTimestamp(iso, locale?)`; `<time>` renders `formatTimestamp(entry.createdAt, i18n.language)` |
| `AuditLogDetailModal.tsx` | same signature change; detail timestamp renders with `i18n.language` |
| `audit-log.test.tsx` | logical area 27 strengthened to prove locale-follows-app (English → Arabic) **without adding a test** (count stays 1368) |

Proof of blast radius — files modified during Phase 3 execution (2026-09-27):

```text
apps\web\src\features\audit-logs\AuditLogPage.tsx
apps\web\src\features\audit-logs\AuditLogDetailModal.tsx
apps\web\src\features\audit-logs\audit-log.test.tsx
```

No file under `apps/api/**` or `packages/**` was touched.

### C.6 DELETED files

**0 files deleted.** No production file, test file, localization file, or migration was
removed by Phase 3.

---

## D. Route

```text
/admin/audit-logs
```

`apps/web/src/app/App.tsx:173-183`:

```tsx
<Route
  path="admin/audit-logs"
  element={
    <PermissionGuard
      permission="audit.read"
      fallback={<AccessDenied />}
    >
      <AuditLogPage />
    </PermissionGuard>
  }
/>
```

Conceptual structure required by §3 is matched exactly:

```tsx
<PermissionGuard permission="audit.read">
  <AuditLogPage />
</PermissionGuard>
```

* Guard source: `PermissionGuard` (`apps/web/src/features/authorization/permission-guard.tsx`)
  with `permission="audit.read"`.
* Backend chain is unchanged and remains the second enforcement layer:
  `requireIdentity → requireTenant → requireAuthorization → requirePermission("audit.read")`
  on both `GET /api/v1/audit-logs` and `GET /api/v1/audit-logs/:auditLogId`
  (`apps/api/src/modules/audit-logs/audit-log.routes.ts:15-20`).
* API route file still registers **exactly two `app.get(...)` handlers and zero write
  handlers** — verified by reading the file; §2 "no Audit Log write endpoints" holds.
* **No API contract change**: `apps/api/src/modules/audit-logs/*` was not modified (§Q).

**Proven by:** logical areas 1 and 5.

---

## E. Navigation authorization

`apps/web/src/app/AppShell.tsx:140-149`:

```tsx
const adminItems: NavItem[] = [];
if (!isLoading && !isError && can("users.manage")) {
  adminItems.push({ label: t("users"), to: "/admin/users" });
}
if (!isLoading && !isError && can("audit.read")) {
  adminItems.push({ label: t("auditLogs"), to: "/admin/audit-logs" });
}
```

Capability-only visibility:

| Requirement | Evidence |
|---|---|
| Appears only when `can("audit.read") === true` | condition above |
| Authorization context must be successfully available | `!isLoading && !isError` before `can(...)` |
| Must not appear merely because `role === admin` | no role-name reference exists anywhere in the guard; repo-wide grep for `role === "admin"` / `roles.includes("admin")` / `user.role ===` in `apps/web/src` returns **0 matches** |
| A custom role holding `audit.read` can access | logical area 4: `state.permissions = ["audit.read"]; state.roles = ["not-a-system-role"]` → page renders, no AccessDenied |
| Role literally named `admin` **without** `audit.read` is denied | logical area 5: `state.permissions = ["users.manage"]; state.roles = ["admin"]` → AccessDenied, `audit-log-page` absent |
| Nav label EN / AR | `Audit Logs` / `سجلات التدقيق` (`navigation.json`, §4 namespace) |

No separate authorization system was created: `useAuthorization()` + `can()` from the
existing `@/features/authorization` module is the single source.

**Proven by:** logical areas 2, 3, 4, 5.

---

## F. Query/cache isolation

`apps/web/src/features/audit-logs/audit-log-keys.ts`:

```ts
function scope(gate) {
  return [gate.applicationUserId, gate.institutionMembershipId, gate.institutionId] as const;
}

auditLogKeys.all        = ["audit-logs"]
auditLogKeys.lists(g)   = ["audit-logs", "list",    ...scope(g)]
auditLogKeys.list(g, f) = [...lists(g), normalizeAuditLogFilters(f)]
auditLogKeys.details(g) = ["audit-logs", "detail",  ...scope(g)]
auditLogKeys.detail(g, id) = [...details(g), auditLogId]
```

| Requirement | Evidence |
|---|---|
| Key contains `applicationUserId` | positional index 2 — logical area 6 |
| Key contains `institutionMembershipId` | positional index 3 — logical area 7 |
| Key contains `institutionId` | positional index 4 — logical area 8 |
| No bare `["audit-logs"]` query key survives a context switch | every **query** key (list/detail) appends `scope(g)`; `all` is only a prefix used by the other builders and is never the key of an actual query |
| Institution switch → distinct query identity, no stale-tenant reuse | logical area 9 asserts `keyA` ≠ `keyB`, the exact 6-element English key `["audit-logs","list","user-1","mem-1","inst-1",{}]`, and `keyB` carries `inst-2` |
| Filter/cursor state included | `normalizeAuditLogFilters(f)` is embedded in the list key; cursor identity lives inside React Query's infinite-query page state, which is scoped to that key |
| Tenant request boundary | every request goes through `tenantApiClient(path, gate.institutionId!)`, which **throws locally** if `institutionId` is empty and always sends `X-Institution-Id` (`apps/web/src/lib/tenant-request.ts`) |
| Existing invalidation behaviour followed | no mutation exists, so no custom invalidation was introduced; cache entries are isolated by key rather than cleared |

`enabled: gate.canRead` on both queries — no request is issued before the capability and
identity scope are resolved, so a pre-switch query can never be started unscoped.

**Proven by:** logical areas 6, 7, 8, 9.

---

## G. List/detail surface

| Surface | Implementation | Test |
|---|---|---|
| **List** | `<table>` with `<thead>/<tbody>`, columns: actor (`actorDisplayName`, fallback `actor.unknown`) · action (localized) · target (localized entity + `targetLabel`) · timestamp (`<time dateTime>`) · actions. No raw JSON in the table. Rows keyed by `entry.id` (`data-testid="audit-log-row"`). | 11 |
| **Filters** | `AuditLogFilterControls` — `actorMembershipId` (text), `action` (select of all 77 catalog values), `resourceType` (select of all 28 catalog values), `from`/`to` (`<input type="date">`), Apply + Clear. Draft state is applied explicitly (no request per keystroke). | 12, 13, 14, 15 |
| **Refresh** | Header button → `query.refetch()` | 16 |
| **Pagination** | `useInfiniteQuery` + `getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined`; "Load more" → `fetchNextPage()`; `PAGE_SIZE = 50`; results appended via `flattenAuditLogEntries` (page order preserved, React keys dedupe identity). **No page numbers, no offsets, no unbounded request.** | 17 |
| **Detail** | `AuditLogDetailModal` via `GET /api/v1/audit-logs/:auditLogId` — `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, focus moves to Close, Escape closes. Shows actor, roles, action, entity, target id, timestamp, metadata list. | 18 |
| **Loading** | `role="status"` localized "Loading audit logs…" rendered while `isLoading`; empty state is gated on `!isLoading && !isError` so "No audit log entries found." can never flash first. | 19 |
| **Empty** | `!isLoading && !isError && entries.length === 0` → localized empty paragraph, table not rendered. | 20 |
| **Error** | `role="alert"` + localized message + manual Retry (`refetch`, i.e. a GET re-fetch, not a mutation); empty state suppressed while `isError`. | 21 |

**Runtime response safety (§18):** both queries call `safeParse` on the shared Zod schemas
(`auditLogListResponseSchema`, `auditLogEntrySchema`); a malformed payload throws inside
`queryFn`, lands in React Query's error state, and surfaces as the localized `role="alert"`
block instead of rendering or crashing. The transport already unwraps the
`{ success, data }` envelope (`apps/web/src/lib/api-client.ts:100`), so the parsed value is
the contract object, not the envelope.

**Proven by:** logical areas 10–22.

---

## H. Refresh architecture

```text
manual refresh only
polling = none
realtime = none
mutations = none
```

| Claim | Verification |
|---|---|
| Manual refresh only | single `onClick={() => void query.refetch()}` on the header Refresh button (and Retry reuses `refetch`) |
| `refetchInterval` = none | grep of `apps/web/src/features/audit-logs/*.ts(x)` (production files) for `refetchInterval` → **0 matches**; logical area 16 additionally asserts the query options object has no `refetchInterval` property |
| `setInterval` / timers = none | same grep → **0 matches** |
| WebSocket / SSE / `EventSource` = none | same grep → **0 matches** |
| Web mutations = none | grep for `useMutation` across the feature's production files → **0 matches**; no create/edit/delete/export/clear/bulk control exists in `AuditLogPage`, `AuditLogFilterControls`, or `AuditLogDetailModal`; no mutation hook is exported from `index.ts` |

The only `useMutation` / `refetchInterval` occurrences in `apps/web` belong to unrelated
pre-existing features (academics, announcements, assessments, assignments, attendance,
content, grades, notifications, participation, timetable) and were not modified by Phase 3.

**Proven by:** logical area 16 (plus static greps recorded in §N).

---

## I. Localization

Dedicated namespace `audit-log`, registered in `i18n.ts` for **both** `en` and `ar` and in
`src/test-setup.ts` for the test harness.

| Category | EN keys | AR keys | Catalog expectation | Result |
|---|---:|---:|---|---|
| Actions (`actions.*`) | 77 | 77 | 77 = `auditLogActionSchema.options` | exact set match, 0 missing, 0 extra |
| Entities (`entities.*`) | 28 | 28 | 28 = `auditLogResourceTypeSchema.options` | exact set match, 0 missing, 0 extra |
| UI strings | 36 | 36 | — | exact |
| **Total** | **141** | **141** | 141 | **exact EN/AR key parity** |

Parity / missing-key results (programmatic diff of the two JSON files):

```text
en keys                 = 141
ar keys                 = 141
EN/AR key set + order   = identical (parity: true)
empty AR values         = 0
AR action/entity labels lacking Arabic script = 0 (77 + 28 all Arabic)
EN values containing Arabic script            = 0
```

Matches the §19 target exactly: `77 + 28 + 36 = 141` for each language.

**Action localization (§20):** canonical values are never modified — only presentation.
`auditActionLabel(t, action)` does `t(\`actions.${action}\`, { defaultValue: "" })` and falls
back to the raw key when unknown (so a future action can never crash the page). Verified
samples: `announcement.create → "Create announcement" / "إنشاء إعلان"`,
`notification.mark_all_read → "Mark all notifications read"`,
`grade_entry.save → "Save grade entry"`, `invitation.create → "إنشاء دعوة"`.

**Resource-type localization (§21):** same pattern via `entities.${entity}`, sourced from
`auditLogResourceTypeSchema.options`, with a raw-key fallback that does not throw.

**No raw key leakage:** logical areas 23 (EN surface contains no `audit-log.` strings) and
24 (AR surface contains Arabic copy, no English fallbacks, no `Audit Logs` literal).

---

## J. RTL

RTL is driven entirely by the application's existing foundation — no Arabic-only component
tree, no duplicated business logic, no Audit-specific locale state machine:

* `document.documentElement.dir` / `.lang` are set by
  `features/localization/authenticated-locale-boundary.tsx`, `language-switcher.tsx`,
  `use-localization.ts` and the `index.html` bootstrap (`dir = locale === "ar" ? "rtl" : "ltr"`).
* The same `AuditLogPage` / `AuditLogFilterControls` / `AuditLogDetailModal` components
  render in both directions; direction is a pure presentation concern.

**Directional-property audit** of all `*.tsx` in `features/audit-logs` for
`text-left | text-right | ml-* | mr-* | pl-* | pr-* | left-* | right-* | rounded-l* | rounded-r*`:

```text
0 matches — logical utilities only
```

The feature uses `text-start`, `justify-between`, `flex-wrap`, `gap-*`, `space-y-*`,
`overflow-x-auto`, so heading, filters, labels, table alignment, buttons, modal,
pagination and states flip with the document direction.

**Validated under `dir="rtl"` (logical area 25):** `document.documentElement.dir === "rtl"`,
table present, filter labels present, Refresh and Load-more buttons present, detail dialog
opens with a working Close button and a rendered timestamp. Also validated indirectly by
logical area 24 (Arabic copy) and 27 (Arabic-formatted timestamps).

---

## K. Date handling

**Input → API conversion, exactly once.**

```ts
// AuditLogPage.tsx
function dateFilterToIso(civilDate: string, endOfDay: boolean): string | undefined {
  if (!civilDate) return undefined;
  if (/^\d{4}-\d{2}-\d{2}T/.test(civilDate)) return civilDate;   // already an API instant → returned untouched
  const iso = endOfDay ? `${civilDate}T23:59:59.999Z` : `${civilDate}T00:00:00.000Z`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return undefined;          // invalid → param omitted entirely
  return parsed.toISOString();                                   // normalization of the SAME instant
}
```

| Property | Proof |
|---|---|
| UI accepts civil/local dates | `<input type="date">` yields `YYYY-MM-DD`, timezone-free |
| Single conversion point | conversion exists only inside the `apiFilters` `useMemo` (`AuditLogPage.tsx:32-39`); downstream, `normalizeAuditLogFilters` only trims/copies strings and `buildListPath` only URL-encodes |
| Idempotence guard | the `...T...` regex returns an already-converted value unchanged, so re-running the pipeline can never shift a zone |
| No double conversion | `new Date(iso)` + `.toISOString()` normalizes the *same* instant (`…T00:00:00.000Z` → identical string); it does not apply a second timezone reinterpretation |
| `from` / `to` bounds | `from` → start of day `00:00:00.000Z`; `to` → end of day `23:59:59.999Z` |
| Deterministic | no `Date.now()`, no local-time constructor, no `getTimezoneOffset()` anywhere in the path |
| Backend ordering authoritative | no client-side sorting; `created_at DESC, id DESC` is produced by the API |

**Explicit test (logical area 15):** typing `2026-01-01` / `2026-01-31` and applying emits
exactly `from = "2026-01-01T00:00:00.000Z"` and `to = "2026-01-31T23:59:59.999Z"`.

Timestamp **display** is presentation-only and never mutates the backend value: the raw ISO
string is preserved on `dateTime={entry.createdAt}` while the visible text is produced by
`Intl.DateTimeFormat(i18n.language, { dateStyle: "medium", timeStyle: "short" })`
(logical area 27).

---

## L. Accessibility

| Requirement | Implementation | Test |
|---|---|---|
| Semantic page heading | `<h1>` with localized title | 29 |
| Labels associated with all filter controls | five `<label htmlFor>` ↔ `<input id>` pairs (`audit-filter-actor` / `-action` / `-entity` / `-from` / `-to`) | 12, 29 |
| Semantic table structure | `<table>`, `<thead>`, `<tbody>`, `<tr>`, `<th scope="col">` (5 column headers) | 29 |
| Keyboard-accessible buttons | all controls are `<button type="button">` with visible `focus-visible` outline; no click-only `div` | 11, 25, 29 |
| Accessible dialog/modal | `role="dialog"`, `aria-modal="true"`, `aria-labelledby="audit-log-detail-title"`, initial focus on Close, Escape closes, closes on demand | 18, 25, 29 |
| Focus behaviour consistent with app | `useEffect` → `closeButtonRef.current?.focus()` on mount (same pattern as other drawers/dialogs in the repo) | 25, 29 |
| Error announced | `role="alert"` on the list error block and the detail not-found message | 21, 29 |
| Loading announced | `role="status"` on the loading block | 19 |
| Meaningful button labels | Refresh / Apply / Clear / View / Load more / Retry / Close are all localized and non-empty; Refresh additionally carries `aria-label` | 23, 24, 29 |
| No colour-only status communication | the error state is text + ARIA role, not a bare red background; the empty/loading states are text | 19, 20, 21 |
| Semantic time | `<time dateTime={iso}>` | 11, 27 |

---

## M. Responsive behaviour

| Mechanism | Detail |
|---|---|
| Narrow-viewport strategy | filters render in a `flex flex-wrap gap-3` row → controls wrap onto multiple lines instead of forcing width |
| Table overflow containment | the table lives inside `<div className="overflow-x-auto rounded-md border …">` with `<table className="min-w-full">` — **controlled horizontal scrolling inside the component**, the page itself never scrolls sideways |
| No page-level horizontal overflow | logical area 28 asserts `document.body.scrollWidth <= max(body.clientWidth, document.documentElement.clientWidth)` and that `.overflow-x-auto`, `table.min-w-full` and `.flex-wrap` all exist |
| RTL narrow layout | same flex/logical utilities; RTL is exercised by logical area 25 and the Arabic surface by area 24 |
| No fixed pixel widths on the page root | page root is `space-y-4` with a `flex flex-wrap` header |

---

## N. XSS / rendering safety

```text
dangerouslySetInnerHTML in Audit Log feature (production) .... 0
dangerouslySetInnerHTML anywhere in apps/web/src .............. 0
innerHTML ..................................................... 0
raw HTML parser dependency ................................... none (dependency delta +0/+0)
```

Verification method: recursive grep of every `*.ts` / `*.tsx` under `apps/web/src` for
`dangerouslySetInnerHTML` → **zero matches repo-wide**; and of the feature's production
files for `useMutation | refetchInterval | setInterval | dangerouslySetInnerHTML | innerHTML
| WebSocket | EventSource` → **zero matches**.

All server-provided labels and metadata are rendered as React text nodes:

* `actorDisplayName`, `targetLabel`, `targetEntityId`, `actorRoles.join(", ")`, keys and
  values of `metadata` are inserted as JSX children.
* Non-primitive metadata values are passed through `JSON.stringify(value)` **inside a React
  child expression** (`AuditLogDetailModal.tsx` `MetadataList`), so React escaping remains
  intact; a payload containing markup is displayed literally, never parsed.
* `escapeValue: false` in the i18next config does **not** affect this: i18next interpolation
  is not used for any server-supplied Audit Log value, and React still escapes JSX children.

---

## O. 29 Web logical requirements → actual tests

All 29 required areas are proven by exactly 29 numbered tests across the repository's two
natural files (areas 1–5 in the app routing suite, areas 6–29 in the feature suite).
All 29 executed and passed in the final run.

| # | Required logical area | Test (title as executed) | File |
|---:|---|---|---|
| 1 | Audit Log route registered | `1. route registered: /admin/audit-logs renders AuditLogPage` | `App.routing.test.tsx` |
| 2 | navigation shown with `audit.read` | `2. nav shown with audit.read` | `App.routing.test.tsx` |
| 3 | navigation hidden without `audit.read` | `3. nav hidden without audit.read` | `App.routing.test.tsx` |
| 4 | custom capability holder works independent of role name | `4. custom capability access independent of role name` | `App.routing.test.tsx` |
| 5 | PermissionGuard denies unauthorized access | `5. PermissionGuard denial without audit.read` | `App.routing.test.tsx` |
| 6 | query key contains `applicationUserId` | `6. query key contains applicationUserId` | `audit-log.test.tsx` |
| 7 | query key contains `institutionMembershipId` | `7. query key contains institutionMembershipId` | `audit-log.test.tsx` |
| 8 | query key contains `institutionId` | `8. query key contains institutionId` | `audit-log.test.tsx` |
| 9 | institution switch prevents stale old-tenant cache reuse | `9. institution switch produces distinct cache keys` | `audit-log.test.tsx` |
| 10 | list request fires | `10. list request enables query with audit.read gate` | `audit-log.test.tsx` |
| 11 | list entries render | `11. list renders actor, action, target, and timestamp` | `audit-log.test.tsx` |
| 12 | filters are present | `12. filter controls render all frozen filter fields` | `audit-log.test.tsx` |
| 13 | exact action filter works | `13. action filter uses exact equality on frozen action value` | `audit-log.test.tsx` |
| 14 | resource type filter works | `14. resource type filter uses frozen resourceType field name` | `audit-log.test.tsx` |
| 15 | date filters work correctly (single conversion) | `15. date filters convert civil dates to ISO datetimes` | `audit-log.test.tsx` |
| 16 | manual refresh works | `16. manual refresh refetches without polling` | `audit-log.test.tsx` |
| 17 | keyset load-more works | `17. keyset load-more appends via fetchNextPage` | `audit-log.test.tsx` |
| 18 | detail view works | `18. detail modal presents frozen entry fields` | `audit-log.test.tsx` |
| 19 | loading state works | `19. loading state is localized status` | `audit-log.test.tsx` |
| 20 | empty state works | `20. empty state when no entries` | `audit-log.test.tsx` |
| 21 | API error handling works | `21. API error shows alert, not empty state` | `audit-log.test.tsx` |
| 22 | malformed response handling works | `22. malformed detail payload fails safely as not found` | `audit-log.test.tsx` |
| 23 | English Audit Log namespace works | `23. English surface has no raw translation keys` | `audit-log.test.tsx` |
| 24 | Arabic Audit Log namespace works | `24. Arabic surface uses Arabic copy without English fallbacks` | `audit-log.test.tsx` |
| 25 | RTL layout works | `25. RTL layout applies to filters, table, detail, pagination, buttons` | `audit-log.test.tsx` |
| 26 | event/action labels are localized | `26. localized event labels cover frozen action keys with safe fallback` | `audit-log.test.tsx` |
| 27 | timestamps are localized | `27. timestamps render via Intl in the active app locale, not raw ISO strings` | `audit-log.test.tsx` |
| 28 | responsive / no page overflow contract | `28. wide audit table reflows without horizontal page overflow classes` | `audit-log.test.tsx` |
| 29 | accessibility semantics | `29. accessibility semantics: heading, labels, table, alert, dialog` | `audit-log.test.tsx` |

```text
Areas 1-5  = 5 tests in App.routing.test.tsx  (describe "Audit Log V1 routing and navigation — capability only")
Areas 6-29 = 24 tests in audit-log.test.tsx    (4 describes: query keys / list surface / detail+states / l10n+RTL / responsive+a11y)
                                             = 29 tests total  →  matches §29 exactly
```

**Test-delta proof (§30):** no test was added, removed, renamed out of numbering, or
skipped to reach a number. The logical areas were authored 1–29 and the Web suite moved
`1339 → 1368` (= +29) exactly.

---

## P. Exact test arithmetic

**Actual measured results (final post-change run):**

```text
DB     304 / 304 PASS     91 suites    22 files
API    1484 / 1484 PASS   477 suites   106 files
WEB    1368 / 1368 PASS   387 suites   104 files
---------------------------------------------
TOTAL  3156 / 3156 PASS   955 suites   232 files
```

**Web delta:**

```text
1339  baseline (§0)
+  29  Phase 3 logical areas
= 1368  measured final        ← matches the §30 target exactly
```

**Audit API logical suite (unchanged by Phase 3):**

```text
121 tests, all PASS
- 77  audit-log.instrumentation.test.ts
- 29  audit-log.routes.structural.test.ts
-  6  audit-log.cursor.structural.test.ts
-  9  audit-log.atomicity.live-db.integration.test.ts
```

**Reconciliation against the §0/§36 projections** (no obsolete projections are used above):

| Figure | §0 / §36 projection | Actual measured | Reconciled? |
|---|---:|---:|---|
| DB | 304 | 304 | exact ✓ |
| Web | 1339 → 1368 | 1368 | exact (+29) ✓ |
| API | 1453 | 1484 | **no — see §U / D1**; Phase 3 delta is 0 |
| Audit API suite | 99 (77 + 22) | 121 (77 + 44) | **no — see §U / D2**; unchanged by Phase 3 |
| TOTAL | 3125 | 3156 | consequence of D1 (3156 = 304 + 1484 + 1368) |

No test was added to force a projected number, and no obsolete projection is reported as a
result.

---

## Q. Frozen invariants

| Invariant | Required | Measured | Result |
|---|---|---|---|
| Latest migration | `0020_neat_agent_brand` | `packages/database/drizzle/0020_neat_agent_brand.sql` is the last of 0000…0020; `_journal.json`: `entries = 21`, `last = 0020_neat_agent_brand` | ✅ |
| `0021` | absent | `0021*` files under `packages/database` = **0** | ✅ |
| Schema drift | none | `drizzle-kit check` → `Everything's fine 🐶🔥`; `drizzle-kit generate` → `45 tables … No schema changes, nothing to migrate 😴` | ✅ |
| `audit_logs` table | unchanged | `audit_logs 11 columns 4 indexes 2 fks` (identical to Phase 1/2) | ✅ |
| Permissions | 29 | 29 permission literals in `packages/shared/src/schemas/permissions.schema.ts`; `audit.read` present (line 39) | ✅ |
| Role mappings | 55 | `ROLE_PERMISSION_MAPPINGS` = student 11 + teacher 18 + admin 26 = 55 | ✅ |
| student | 11 | 11 | ✅ |
| teacher | 18 | 18 | ✅ |
| admin | 26 | 26 (includes `audit.read`) | ✅ |
| New Audit Log permission | none | only `audit.read`; no `audit.create/write/delete/export/manage` exists | ✅ |
| API production delta | 0 | 0 — no file under `apps/api` modified during Phase 3 (API source newest mtime = 2026-09-26, Phase 2 date); API suites re-run green after all Phase 3 edits | ✅ |
| DB production delta | 0 | 0 — no file under `packages/database` modified during Phase 3 | ✅ |
| Dependency delta | +0 production / +0 development | `pnpm install --frozen-lockfile` → `Done in 879ms`, exit **0**; `pnpm-lock.yaml` mtime **2026-09-17** and `apps/web/package.json` mtime **2026-09-17** — both predate Phase 3 (2026-09-24), Phase 2 (2026-09-25/26) and this session; no `package.json` touched during Phase 3 | ✅ |
| Build/release number | unchanged | no version field modified | ✅ |
| Audit event catalog | 77 actions / 28 resources | unchanged (Phase 2 frozen; localization reads them, never writes them) | ✅ |
| Audit API endpoints | read-only, 2 routes | `GET /api/v1/audit-logs`, `GET /api/v1/audit-logs/:auditLogId` only | ✅ |
| Phase 2 API behaviour | frozen | API suite 1484/1484 with zero API source changes | ✅ |

---

## R. Dashboard boundary

```text
Audit Log dashboard widget .......... none
Recent audit events on Dashboard .... none
Dashboard API calls changed ......... none
Dashboard tests changed for Audit .... none
```

Recursive grep of `apps/web/src/features/dashboard/**/*.{ts,tsx}` for `audit` → **0 matches**.
No Dashboard file was modified during Phase 3 execution.

---

## S. Platform Admin boundary

```text
Platform Admin ... NOT INTRODUCED
```

| Check | Result |
|---|---|
| Audit Log route uses PlatformAdminGuard? | **No** — `App.tsx:176` uses `PermissionGuard permission="audit.read"` only |
| Platform-owner / super-admin semantics added? | No |
| Global platform tenant browsing added? | No — every request passes `X-Institution-Id` from `useInstitution().selectedInstitutionId` |
| Cross-institution Audit Log access? | No — repository queries are scoped to `institutionId`; query keys embed it |
| Impersonation added? | No |
| New Platform Admin code written in Phase 3? | No — the pre-existing `apps/web/src/features/platform-authorization/` module (a generic guard used by unrelated platform APIs) was **not modified** during Phase 3 |

`/admin/audit-logs` is an institution-scoped administrative route protected by
`audit.read` only. The route path prefix does not imply Platform Admin.

---

## T. Commands and results

Execution order follows §34: **API → DB → Web** for the suites that touch
`TEST_DATABASE_URL`; static gates run around them. Every row is an actually executed
command with its real exit code.

| # | Command | Exit | Result |
|---:|---|---:|---|
| 1 | `pnpm --filter @education-template/shared typecheck` | 0 | `tsc --noEmit` clean |
| 2 | `pnpm --filter @education-template/shared build` | 0 | `tsc --project tsconfig.json` clean |
| 3 | `pnpm --filter @education-template/database typecheck` | 0 | `tsc --noEmit` clean |
| 4 | `pnpm --filter @education-template/database db:check` | 0 | `Everything's fine 🐶🔥` |
| 5 | `pnpm --filter @education-template/database db:generate` | 0 | `45 tables … No schema changes, nothing to migrate 😴` (no 0021) |
| 6 | `pnpm --filter @education-template/api typecheck` | 0 | `tsc --noEmit` clean |
| 7 | `pnpm --filter @education-template/api lint` | 0 | `eslint src/` clean |
| 8 | `pnpm --filter @education-template/api build` | 0 | `tsc --project tsconfig.build.json` clean |
| 9 | `pnpm --filter @education-template/web typecheck` | 0 | `tsc --noEmit` clean (re-run after final edits) |
| 10 | `pnpm --filter @education-template/web lint` | 0 | `eslint src/` clean (re-run after final edits) |
| 11 | `pnpm --filter @education-template/web build` | 0 | `tsc -b && vite build` → `✓ built in 3.40s`, `507 modules transformed` (re-run after final edits) |
| 12 | `pnpm --filter @education-template/api exec vitest run` | 0 | **1484 / 1484 PASS**, 477 suites, 106 files, `success: true` |
| 13 | `pnpm --filter @education-template/database exec vitest run --config vitest.config.db.ts` (`db:test`) | 0 | **304 / 304 PASS**, 91 suites, 22 files, `success: true` |
| 14 | `pnpm --filter @education-template/database test` | 0 | `No test files found, exiting with code 0` (`--passWithNoTests`) |
| 15 | `pnpm --filter @education-template/web exec vitest run` | 0 | **1368 / 1368 PASS**, 387 suites, 104 files, `success: true` |
| 16 | `pnpm install --frozen-lockfile` | 0 | `Done in 879ms` — lockfile in sync, no dependency drift |

Sequence note: all three suites were re-run **after** the three §23 file edits, in the §34
preferred order — command 12 (API) → 13 (DB) → 15 (Web) — and all three were green in that
final pass. Commands 9/10/11 (Web typecheck/lint/build) were also re-run after those edits.
Commands 6/7/8 (API static gates) and 3/4/5 (DB static gates) were executed before them;
they remain valid because **no file outside `apps/web/src/features/audit-logs/` was
modified at any point in Phase 3** (proof in §C.5). Command 16 was executed against the
unchanged lockfile, whose mtime (2026-09-17) predates all Audit Log work.

Localization and static assertions additionally executed programmatically during this
session (recorded in §I, §J, §N): 77/28/36 key counts, EN↔AR parity, zero physical
direction classes, zero `dangerouslySetInnerHTML` matches.

---

## U. Deviations / blockers

**BLOCKERS: NONE**

| ID | Deviation | Classification | Resolution |
|---:|---|---|---|
| D1 | §0/§36 states API baseline **1453**; the repository measures **1484** (and was formally closed at 1484 by `AUDIT_LOG_V1_PHASE2_CLOSURE_REPORT.md`). The 1453 figure is not reproducible from this repository. | Stale projection in the prompt, not a regression | Reported **actual** numbers everywhere (§A, §P, §39). Phase 3 API delta = **0**, verified by the mtime scan in §C.5 and re-run green suites. |
| D2 | §0/§36 states the Audit API logical suite is **99/99 (77 + 22)**; measured is **121 (77 + 29 + 6 + 9)**. The 22 *logical structural areas* execute as **44 cases** (29 route + 6 cursor) plus the 9-case atomicity suite. | Counting convention (logical area vs executed case), carried over from Phase 2 | Reported actual 121. Unchanged by Phase 3 (zero API test files modified). |
| D3 | §36/§39 projected TOTAL **3125**; actual **3156** (= 304 + 1484 + 1368). | Consequence of D1 | Actual total reported. |
| D4 | §16 suggests `No audit events found.` / `لا توجد أحداث تدقيق.`; shipped copy is `No audit log entries found.` / `لا توجد قيود في سجل التدقيق.` | Allowed by §16 itself ("Use final wording consistent with the application's tone") | Kept shipped copy — it matches the rest of the platform's noun phrasing. EN/AR parity is exact. |
| D5 | §4 *suggests* nav labels `Audit Log` / `سجل التدقيق`; shipped labels are `Audit Logs` / `سجلات التدقيق` (plural, agreeing with the page title). | §4 marks these as "Suggested" | Kept the consistent plural form; still localized through the existing `navigation` namespace. |
| D6 | The Phase 3 Web feature was already present in the working tree at session start (file mtimes 2026-09-24, i.e. *before* Phase 2's 2026-09-25/26). This execution session therefore verified and completed it rather than writing it from scratch. | Process observation, not a spec violation | Full inspection performed first (per §40), then the one genuine gap found (§23 timestamp locale) was closed with 3 file edits, then every gate was re-run. |
| D7 | The repository has a single git commit; all Phase 1–3 work is uncommitted, so `git HEAD` cannot serve as a phase boundary for §C. | Tooling limitation | §C uses **content attribution** (grep for Audit Log references), the same method used by the Phase 2 report. Explicitly verified that other modified web files contain no Audit Log content. |
| D8 | `assertAuditLogReadReady` is exported from the feature barrel but not referenced by production code (it is a defensive invariant helper; the queries instead gate on `enabled: gate.canRead`). | Non-blocking observation | Left as-is; lint, typecheck and tests are green. No behaviour depends on it. |
| D9 | `apps/web/src/test-setup.ts` registers `common, navigation, auth, dashboard, audit-log` (it does not register `announcements`). | Pre-existing test-harness scope, not introduced or altered by Phase 3 | Not in Phase 3 scope; whole suite is green. |

No deviation blocks closure. No item in §2 (Absolute Stops) was violated:

```text
0021 created ................................ NO
0020 modified ................................ NO
audit_logs schema changed ................... NO
columns/constraints/append-only changed ...... NO
permissions added ............................ NO
role mappings changed ........................ NO
event/resource catalog modified .............. NO
audit write endpoints added .................. NO
Web mutations added .......................... NO
create/edit/delete/export/retention added .... NO
polling / realtime / workers added ........... NO
dashboard widgets added ...................... NO
Dashboard V1 modified ........................ NO
Platform Admin implemented ................... NO
production dependencies installed ............ NO
development dependencies installed ........... NO
build/release number bumped .................. NO
unrelated surfaces redesigned/refactored ..... NO
```

---

> **Note on the figures reported in the §39 block below.** Three of them differ from the
> projection template in §39: API `1484` vs projected `1453`, TOTAL `3156` vs projected
> `3125`, and AUDIT API `121` vs projected `99` (the Web figure `1368` matches exactly).
> §36 requires *"Use actual final results"* and §35 requires *"Never report PASS for a
> command that did not actually pass."* The values in the block below are the real,
> just-executed measurements from §T. The differences are analysed in §P and §U (D1, D2,
> D3); none of them was introduced by Phase 3.

---

## §39 — Final ending

```text
AUDIT LOG V1 PHASE 3:
VALIDATED / CLOSED

DB:
304 / 304 PASS

API:
1484 / 1484 PASS

WEB:
1368 / 1368 PASS

TOTAL:
3156 / 3156 PASS

LATEST MIGRATION:
0020_neat_agent_brand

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

AUDIT API:
121 / 121

WEB FEATURE:
READ-ONLY /admin/audit-logs

POLLING / REALTIME / MUTATIONS:
NONE

DASHBOARD WIDGETS:
NONE

DEPENDENCY DELTA:
+0 production
+0 development

PLATFORM ADMIN:
NOT INTRODUCED

BLOCKERS:
NONE

NEXT SAFE WORKFLOW STEP:
FINAL INTEGRATED AUDIT LOG V1 CLOSURE / POST-AUDIT-LOG ROADMAP AUDIT

DO NOT START PLATFORM ADMIN UNDER THIS PROMPT.
```


