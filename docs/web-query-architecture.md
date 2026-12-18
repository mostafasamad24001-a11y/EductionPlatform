# Web Query Architecture

Authority for how `apps/web` reads server state: TanStack Query client policy,
query-key factories, cache isolation (identity and tenant), request
cancellation, retry semantics, freshness/polling, and realtime-driven
invalidation. Complements [`web-form-architecture.md`](web-form-architecture.md)
(writes into forms) and
[`web-routing-resilience.md`](web-routing-resilience.md) (route-level
boundaries).

## Query client (`apps/web/src/lib/query-client.ts`)

One runtime `QueryClient` singleton, provided once in `main.tsx`. Tests
construct their own clients deliberately.

| Default | Value | Why |
|---|---|---|
| `staleTime` | `30_000` (`QUERY_POLICIES.standard`) | revisit without instant refetch |
| `retry` | `shouldRetryQuery` (exported) | bounded, error-class aware (table below) |
| `refetchOnWindowFocus` | `shouldRefetchOnAppFocus` | web behavior stays normal; native broad refetch follows a long-resume threshold |
| `refetchIntervalInBackground` | `false` | pause polling while the app is not active |
| mutations `retry` | `0` (`MUTATION_RETRY`) | non-idempotent writes are never auto-replayed |

Freshness policy classes are exported as `QUERY_POLICIES` (`staticReference`
5 min, `standard` 30 s, `frequentlyChanging` 5 s, `realtimeAssisted` 30 s,
`sessionCritical` 30 s + lifecycle-aware focus refetch). Features that differ
from the global default keep explicit per-hook values (e.g. `useMeBootstrap` 30 s,
`useInstitutions`/`useAuthorization` 60 s, identity-resolution 5 min).

The query cache is **memory-only**: no `persistQueryClient`, no
localStorage/IndexedDB/Cache Storage for private server state.

## Retry policy (`apps/web/src/lib/query-retry.ts`)

`shouldRetryQuery(failureCount, error)`:

| Error class | Retry? |
|---|---|
| Abort/cancellation (`AbortError`, `TimeoutError`) | never (not a failure) |
| 4xx definitive (400/401/403/404/409/422) | never |
| 429 | never — Prompt 3 rate limiting stays authoritative; no automatic storm |
| 5xx | first attempt only (bounded; TanStack exponential backoff) |
| Network failure (`TypeError` from `fetch`) | first attempt only |
| Unknown/parse/logic errors | never |

Auth refresh is not part of this function: the API client already performs the
single-flight refresh + one replay (Prompt 5); a surviving definitive 401 is
correctly non-retryable. Feature hooks must not set `retry: 1` overrides —
the only deliberate overrides are `retry: false` on identity/bootstrap probes
(`/me`, `/me/institutions`, participation identity, platform-admin probes)
where a definitive answer is preferred over a second attempt.

## Query keys — factories only

Every production query key comes from a `*-keys.ts` factory (one per feature).
The enforced canonical shape includes the isolation dimensions:

- identity (`applicationUserId`) where the data is user-specific;
- tenant (`institutionId`, often with `institutionMembershipId`) for anything
  institution-scoped;
- platform family (`platformAdminKeys`) deliberately carries **no** tenant
  dimension — it is a global plane (pinned by `platform-admin-keys.test.ts`).
  The global user directory sub-families (`platformAdminKeys.users`,
  `platformAdminKeys.userDetail`) are cross-institution the same way: their
  detail key carries the *target* application user id as a resource segment
  (identity, never a tenant or membership id).

Family roots: `meKeys` (`["me"]`, self at the root so
`invalidateQueries(meKeys.all)` prefix-matches the family), `invitationKeys`,
`recurrenceKeys`, `notificationKeys`, `timetableKeys`, `academicKeys`,
`authorizationKeys`, `assessmentKeys`, `assignmentKeys`, `announcementKeys`,
`gradeKeys`, `contentKeys`, `participationKeys`, `roomKeys`,
`sessionTypeKeys`, `auditLogKeys`, `reportKeys`, `platformAdminKeys`,
`platformAuthorizationKeys`.

`features/query-key-architecture.test.ts` is a **static scan** that fails when
production code (a) writes a raw `queryKey: [...]` array literal, (b) spells
legacy `["me"]` / `["invitations"]` / `["recurrences"]` literals outside their
factories, (c) has a `queryFn` without a `signal`, or (d) has a `mutationFn`
with one. Fixture/seeding code in tests may still use literal keys.

## Cache isolation

**Identity.** `auth-adapter.tsx` clears the whole query cache when the state
becomes unauthenticated while not initializing (covers logout, SIGNED_OUT,
session loss — tests in `auth-adapter.test.tsx`). Local persona login
performed *while another identity is already active* clears the outgoing
identity's cache **before** the new identity becomes active. `TOKEN_REFRESHED`
(rotation) and authenticated initialization never clear — rotation is not a
sign-out.

**Tenant.** Keys are tenant-scoped, so switching institutions can never reuse
another tenant's entry, and no `placeholderData`/`keepPreviousData` exists
that could bridge one tenant's data into another's render. On switch,
`InstitutionProvider` cancels in-flight reads whose key contains the
*outgoing* institution id (predicate cannot match incoming keys); the same
applies to `clearSelection`. Logout additionally reaches `queryClient.clear()`.

**Bootstrapping.** `/me` is fetched once and deduplicated by TanStack for every
consumer (`useMeBootstrap`, platform-admin hooks, Welcome card — the dashboard
test pins "zero /me requests"). `enabled` gates (auth + identity + tenant +
permission) keep disabled queries from firing at all.

## AbortSignal

Every production `queryFn` destructures `{ signal }` and passes it to
`apiClient`/`tenantApiClient` (both accept `options.signal`), so unmount,
switch, and `cancelQueries` actually abort the HTTP request. Mutations never
receive a signal — writes are not cancellable and must not be auto-aborted.

## Freshness and polling

- Standard `staleTime` 30 s; feature overrides as listed above.
- Polling exists only where realtime may be unavailable (local/legacy
  transports): announcements list `refetchInterval: 30_000`, notifications
  list + unread-count `refetchInterval: 30_000`. Polling is a fallback —
  realtime invalidation (below) is the freshness driver. Background polling is
  paused; web focus keeps its normal behavior, while native broad focus refetch
  is enabled after a background interval of at least 30 seconds.
- `StudentAttemptPage` runs two non-query intervals by design: a 1 s
  countdown UI and the 30 s attempt autosave. Both pause while inactive. On
  resume the same attempt is read from the server; the timer is recomputed from
  its canonical expiry time, dirty local answers are preserved, and ambiguous
  submits are reconciled by GET before any user-initiated retry.

## Lifecycle and network hints

`app-lifecycle.ts` is the single adapter for app activity and the online hint:

- Native `@capacitor/app` `appStateChange` feeds TanStack `focusManager`; the
  browser keeps `document.visibilitychange`. The adapter deduplicates repeated
  active/background states and stores only an in-memory transition timestamp,
  resume duration, and generation.
- A short native return avoids broad focus refetch. Route-specific safe
  reconciliation remains explicit (for example, the active Assessment Attempt
  and the assessment detail/history route); a long return lets stale queries
  refetch once through the ordinary Query client. Authentication still uses
  the Prompt-3 single-flight refresh path when its token is near expiry.
- Browser `online`/`offline` events feed the shared TanStack `onlineManager`.
  Offline is immediate; the online hint is stabilized for 750 ms to reduce
  flapping. No Capacitor Network plugin was added: no current source-backed
  feature requires a native-only signal, and no WebView signal reliability
  defect was found. The signal informs UX and safe-read timing only; it cannot
  prove that the API server is reachable.
- `NetworkStatusBanner` subscribes to that same manager and renders one
  localized, polite status banner. Local realtime uses the shared online
  manager for its transport pause/reconnect; chunk-load recovery consults the
  same hint rather than a second offline flag.
- There is no offline mutation queue, persisted private query cache, global
  invalidate-all-on-resume, or automatic replay of mutations.

## Institution effective settings (`features/institution-settings/`)

`InstitutionSettingsProvider` mounts ONE query for the tenant's operational
configuration and sits above `AuthenticatedLocaleBoundary` in
`AuthenticatedLayout`, so every consumer shares one cache entry per tenant and
no feature fires its own copy.

- key `institutionConfigKeys.effective(institutionId)` →
  `["institution-config", institutionId, "effective"]`, a strict child of the
  `institution-config` family root (so `invalidateQueries(institutionConfigKeys.all)`
  still reaches it);
- reads `GET /institution-config/effective`, the member-safe projection
  (timezone, default/supported locales, week start, default academic year,
  support contact). The admin aggregate `GET /institution-config` stays behind
  `institutions.manage` and is never used for rendering;
- `enabled` = authenticated + institution ready + an institution selected, so
  nothing fires before the tenant plane exists; `retry: false` and
  `staleTime: QUERY_POLICIES.staticReference` (5 min) — settings are
  non-critical, so a failure degrades to the canonical defaults and still
  renders instead of delaying the shell;
- the payload is parsed with `institutionEffectiveSettingsResponseSchema`
  before use: an unparsable or partial body is treated as "not loaded", never
  as a half-configuration;
- `useInstitutionSettings()` returns the canonical fallback defaults outside
  the provider (isolated unit tests, platform pages) instead of throwing;
- a successful `PATCH /institution-config` invalidates the effective key
  (exact) in addition to the authorization family — timezone, week start,
  locale rules, default academic year and support contact are all owned by
  that write.

The provider is the only consumer of that endpoint; feature code reads
`useInstitutionSettings()` / `useInstitutionDateFormatters()` rather than
re-deriving tenant settings from the admin aggregate.

## Mutation ownership and realtime

Mutations invalidate/remove exactly their own families (broadest legitimate
scope: assessments/announcements invalidate their family root; invitations
target the tenant's list key; timetable/recurrence writes go through
`invalidateTimetableAfterWrite`/`invalidateRecurrenceAfterWrite`;
grant/revoke target `platformAdminKeys.administratorsRoot`).

`RealtimeCoordinator` is the single realtime→cache bridge. Its private
subscription is replaced when the authenticated subject, selected membership,
tenant, or authorization persona changes. Events from another tenant are
ignored; event payload identifiers are never written into the cache. Known
event types invalidate only their tenant-scoped canonical query families:
notifications, timetable/recurrences, calendar events, academic years/terms,
and effective institution settings. Unknown event types invalidate nothing.
Reconnect invalidates those same bounded families to recover missed events.

The active app transport is authenticated Fastify SSE backed by an in-process
publisher; Supabase Auth does not automatically select Supabase Realtime.
Supabase Realtime and multi-instance production delivery remain unconfigured
release decisions. The current publisher is not claimed to broadcast between
API instances. API reads remain canonical and realtime delivery remains a
best-effort freshness hint.

## Documented exceptions (deliberate, not drift)

| Site | Why it is not a query hook |
|---|---|
| `StudentAttemptPage.loadAttempt` (direct safe GET) | exam-session state machine: same-attempt reconciliation, local dirty answers, autosave timeline, and explicit status checks — not cacheable server state |
| `QuestionManagementPage` direct `tenantApiClient` calls | form submission flows (Prompt 7 exception), not reads |
| `language-switcher` `setQueryData(["me"] → meKeys.self)` | optimistic canonical locale write into the identity cache after a successful profile PATCH |
| `AttendanceRosterPage` `useEffect` setting `setDirty(false)` | not a fetch (reset flag when roster refetches) |

## Localization architecture and inventory baseline

There is no separate current “Master Architecture” document. This section records
the live localization contract; the original `PLATFORM-LOCALIZATION-PLAN.md`
remains as a historical planning artifact and its pre-implementation state
table is not a description of current code.

### Locale source and authority

- Supported UI locales are exactly `en` and `ar`, defined by the shared
  `institutionLocaleSchema`. English is the platform default and i18next
  fallback.
- Before authentication, `education-template:locale` is a bootstrap mirror;
  absent or invalid values resolve to English. The app does not infer locale
  from `navigator.language`. The synchronous `locale-boot.js` script applies
  Arabic `lang`/`dir` before first paint; the document defaults to `en`/`ltr`.
- The authenticated language switcher is mounted in `AppShell` and persists
  through the member-preference API. Public sign-in/recovery pages use a
  standalone switcher that updates only the runtime and local bootstrap mirror;
  it does not require the authenticated query client or call `/me/preferences`.
  The fixed “Education Template” document title remains the product name.
- After `/me` resolves, `preferredLanguage` is the member’s canonical saved
  preference. `resolveInstitutionLocale` uses it only if the active institution
  supports it; otherwise it uses that institution’s `defaultLocale`, then its
  first supported locale, then platform English. The tenant constraint never
  overwrites the member’s saved preference.
- `LanguageSwitcher` changes the runtime optimistically, persists through
  `PATCH /me/preferences`, updates the canonical `/me` cache, and only then
  writes the local mirror. On failure it restores the previous runtime locale
  and mirror. Locale does not grant permissions, change route/API identifiers,
  alter query-key identity, or translate user-created/institution-owned content.

### Runtime, resources, and formatting

- Reuse the existing `i18next` + `react-i18next` singleton and the current
  feature-oriented JSON resource layout; no new localization dependency or
  database migration is required. Test setup imports this same instance rather
  than initializing a second, partial test configuration.
- Current resource namespaces are `common`, `navigation`, `auth`, `dashboard`,
  `announcements`, `audit-log`, `platform-admin`, `settings`,
  `feature-unavailable`, `support`, `reports`, and `attendance`. Each has an
  `en` and `ar` file; key-parity verification covers all 12 namespaces. Other
  feature areas still contain hardcoded UI and are not considered translated
  merely because their feature works.
- `locale-domain.ts` owns locale validation and `getLocaleDirection`;
  `locale-runtime.ts` serializes changes through the singleton and synchronizes
  the root `lang`/`dir`. The boot script remains a small, synchronous exception
  because it runs before the module app. Profile and local-storage persistence
  stay outside this runtime helper.
- Number, percentage, date, date-time, civil-date, civil-time, relative-time,
  and byte-size helpers use `Intl` with the active locale. Civil dates and times
  are formatted without timezone conversion; callers must preserve the
  distinction between those values and instants. Percent values are percentage
  points (82.5 displays as 82.5%, without multiplying); input values/units are
  not mutated. Institution-plane instants continue to use the institution
  timezone.
- i18next owns CLDR plural selection via `count`; Arabic plural categories are
  covered by an architecture test. Missing Arabic keys fall back to English.
  A key name can still appear if no locale has a value during this migration;
  development and tests warn once per missing namespace/key, and Prompt 2 must
  eliminate user-facing misses rather than treating key-name output as a final
  production translation.

### Current hardcoded UI candidate audit

`pnpm i18n:audit` scans application source (not tests, generated files,
declarations, or test setup) for visible JSX text, common UI attributes,
display-label properties, UI-message arguments, and likely direct status/role
rendering. The latest Prompt 2 audit finds **1,102 candidate locations**: 591
JSX text, 250 UI attributes, 125 display properties, 12 UI-message arguments,
and 124 dynamic enum-review expressions. This is a heuristic inventory, not a
translation-coverage percentage: some candidates need review, and unusual
runtime-built strings must still be found by manual feature review. Use
`pnpm i18n:audit -- --details` for actionable file/line locations.

Largest remaining candidate groups include `ScheduledSessionDetailDrawer.tsx`
(29), `AcademicProgramDetailPage.tsx` (28), `AcademicYearDetailPage.tsx` (27),
`QuestionManagementPage.tsx` (23), and `ContentManageListPage.tsx` (22). This
is an incomplete migration; candidate counts must not be presented as
translation coverage.

The RTL layout scan currently finds 66 physical-direction class occurrences
across 28 files and 95 logical-direction occurrences across 30 files. This is
an inventory only; replacing physical offsets, reviewing mixed-direction
content, and validating responsive layouts belongs to the later RTL/design
prompt. Existing `Intl`/`toLocale*` callsites also remain in calendar, reports,
audit logs, platform administration, and timezone helpers; Prompt 2 must migrate
user-facing formatting without changing institution-timezone or date-only
semantics.

Prompt 2 owns the application-wide copy migration: user-visible page copy,
forms and validation, status/enum labels, API error-code presentation,
accessibility text, and feature-by-feature resource namespaces. It must preserve
canonical API codes, enum values, route paths, authorization, and user content.
The remaining candidate inventory means Prompt 2 is not complete yet.

## Enforcement tests

`lib/query-retry.test.ts` (retry matrix), `lib/query-client-policy.test.ts`
(client defaults), `features/query-key-architecture.test.ts` (isolation +
static scan), `features/admin-invitations/useInvitations.test.tsx` (signal
forwarding + cancel), `features/institutions/InstitutionProvider.tenant-switch.test.tsx`
(switch cancellation ordering), `lib/auth-adapter.test.tsx` (SIGNED_OUT clear,
rotation preservation, identity-replacement login), `app/RealtimeCoordinator.test.tsx`
(invalidation map, tenant filter, unknown events, reconnect), plus the
existing dashboard request-budget/institution-isolation suite (duplicate-fetch
regression).
