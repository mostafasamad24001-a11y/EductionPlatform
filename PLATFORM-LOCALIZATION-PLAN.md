# PLATFORM LOCALIZATION / RTL FOUNDATION — HISTORICAL IMPLEMENTATION PLAN

> **Status**: HISTORICAL — FOUNDATION IMPLEMENTED; APPLICATION-WIDE COPY MIGRATION REMAINS
> **Type**: Archived planning baseline, not a current code-state report
> **Original date**: 2026-09-15
> **Current architecture**: `docs/web-query-architecture.md` → “Localization architecture and inventory baseline”
> **Note**: The “CURRENT LOCALIZATION STATE” and final verdict below describe the repository when this plan was written. Verify current behavior in code and the linked architecture section before making changes.

---

## 1. CURRENT LOCALIZATION STATE

| Aspect | Current State |
|--------|---------------|
| i18n library | NONE |
| Translation files | NONE |
| Locale context/provider | NONE |
| Runtime language switching | NOT IMPLEMENTED |
| Runtime direction switching | NOT IMPLEMENTED |
| HTML entry | `<html lang="en" dir="ltr">` — hardcoded, never changed |
| DB: `application_users.preferred_language` | `text().notNull().default("en")`, CHECK `IN ('ar','en')` — exists but unused by frontend |
| DB: `institutions.default_language` | `text("default_language", { enum: ["en","ar"] }).notNull().default("en")` — exists but not returned in API DTO |
| UI strings | Hardcoded English in all components |
| Fonts | System font stack only — no Arabic-specific font loaded |
| CSS direction | 34 physical direction classes (`ml-*`, `text-left`) need migration; 51 logical classes already present |

---

## 2. REPOSITORY EVIDENCE INSPECTED

| Area | Files Inspected |
|------|-----------------|
| Tech stack | `package.json` (root), `apps/web/package.json`, `apps/web/vite.config.ts` |
| Entry/bootstrap | `apps/web/index.html`, `apps/web/src/main.tsx` |
| Provider tree | `main.tsx`, `App.tsx`, `AuthenticatedLayout.tsx`, `InstitutionProvider.tsx` |
| Auth | `auth-adapter.tsx`, `AuthGuard.tsx`, `LoginPage.tsx`, `useMeBootstrap.ts` |
| API client | `api-client.ts`, `supabase.ts` |
| Identity resolution | `resolve-user.ts` |
| User schema | `packages/database/src/schema/application-users.ts` |
| Institution schema | `packages/database/src/schema/institutions.ts` |
| Me API | `me.routes.ts`, `me-institutions.service.ts` |
| localStorage | `institution-storage.ts` |
| CSS | `apps/web/src/styles/global.css`, Tailwind v4.1.7 CSS-first |
| CSS audit | 34 physical direction occurrences (~20 files), 51 logical occurrences (~11 files) |
| Fonts | No `@font-face`, no Google Fonts, no font files |
| Icons | 2 inline SVGs, 1 hardcoded `←` arrow |

---

## 3. PRODUCT LOCALIZATION CONTRACT

The platform requires:

- **English** + **Arabic**
- **LTR** + **RTL**

The foundation must be reusable by the **entire** Web application. It must NOT be:
- Dashboard-only localization
- Page-specific RTL hacks
- Manual per-component direction flags
- Duplicated English/Arabic JSX trees

---

## 4. SUPPORTED LOCALES

| Code | Language | Direction | Script |
|------|----------|-----------|--------|
| `en` | English | LTR | Latin |
| `ar` | Arabic | RTL | Arabic |

**Hard fallback**: `en` (always).

---

## 5. EXACT SCHEMA SEMANTICS

### 5.1 `application_users.preferred_language`

| Property | Value |
|----------|-------|
| Drizzle type | `text("preferred_language")` (plain text, no Drizzle enum option) |
| Nullability | **NOT NULL** |
| Default | `"en"` |
| CHECK constraint | `CHECK (preferred_language IN ('ar', 'en'))` |
| Runtime validation | `isPreferredLanguage()` in `resolve-user.ts` — validates against `["ar", "en"]` |

**Critical implication**: Every user always has a value (`"en"` or `"ar"`). The system CANNOT distinguish "user explicitly selected English" from "user never selected a language and received the DB default."

### 5.2 `institutions.default_language`

| Property | Value |
|----------|-------|
| Drizzle type | `text("default_language", { enum: ["en", "ar"] })` |
| Nullability | **NOT NULL** |
| Default | `"en"` |
| CHECK constraint | NONE (Drizzle enum only) |
| Returned in API DTO | **NO** — not selected in `discoverInstitutions` query |

---

## 6. EXPLICIT-PREFERENCE MODEL

**The current schema cannot represent "no explicit user preference."** `preferred_language` is NOT NULL with DEFAULT `'en'`. Every user has a value. There is no nullable field, no explicitness flag, and no separate preference record.

Therefore the plan does NOT use phrases like "if user has no explicit preference." The model is:

**User preference is always authoritative.** Every authenticated user has a `preferredLanguage` value. The system uses it directly.

---

## 7. FINAL EFFECTIVE-LANGUAGE PRECEDENCE

### Precedence Chain

| Priority | Source | When Available | Notes |
|----------|--------|---------------|-------|
| 1 | localStorage mirror `education-template:locale` | Immediately on boot | Device bootstrap mirror — applied synchronously before React mount |
| 2 | `application_users.preferred_language` | After `/me` bootstrap resolves | Canonical source of truth for authenticated users |
| 3 | Hard fallback `"en"` | Always | Default when localStorage is empty/invalid |

### What `institutions.default_language` Is Used For

**NOT used for runtime localization.** It is provisioning/default-only metadata. It is not returned in the `GET /me/institutions` DTO. It does NOT participate in the effective-language precedence chain for authenticated users.

**Rationale**: Since every user always has `preferredLanguage`, institution default is unreachable for authenticated users. It may be useful for future institution configuration UI but is NOT needed for the localization foundation.

### Precedence After Login

localStorage mirror is already set from pre-auth. After `/me` resolves, `preferredLanguage` from the server is the canonical value. If it differs from the localStorage mirror, the server value wins and localStorage is updated.

---

## 8. MIGRATION 0019 DECISION

**PLATFORM LOCALIZATION REQUIRES MIGRATION 0019: NO**

Existing DB columns already hold language settings. No schema changes needed. No new columns, no nullable conversions.

0019 remains ABSENT.

---

## 9. ROOT LOCALIZATION RUNTIME ARCHITECTURE

### Component: `LocalizationProvider`

**Responsibilities**:
- Initialize i18next with boot locale (from localStorage or `"en"`)
- Expose translation hooks (`useTranslation`, `useLocalization`)
- Own `document.documentElement.lang` and `dir` updates
- Provide `changeLanguage()` function

**Does NOT**:
- Read authenticated user context
- Read institution context
- Perform server calls

### Component: `AuthenticatedLocaleBoundary`

**This IS a separate rendered component.** It owns the authenticated locale reconciliation lifecycle.

**Responsibilities**:
- Receives `applicationUser` (with `preferredLanguage`) as a prop from `AuthenticatedLayout`
- Reconciles i18next runtime locale to the canonical server value
- Uses `useLayoutEffect` to apply locale changes after React commit but before browser paint
- While reconciliation is pending, renders the existing loading shell (NOT blocked/ready UI)
- After reconciliation completes, renders children (blocked/unavailable or InstitutionProvider subtree)

**Does NOT**:
- Create a second provider
- Own translation resources
- Perform pre-auth localization
- Depend on `InstitutionProvider` or institution context
- Perform PATCH calls (only reads canonical server preference)

### File

`apps/web/src/features/localization/authenticated-locale-boundary.tsx`

---

## 9.5. AUTHENTICATED LOCALE RECONCILIATION — `AuthenticatedLocaleBoundary`

### React Render Purity

Locale reconciliation MUST NOT occur during React render. The component body must remain free of side effects. All mutations (`i18n.changeLanguage()`, `document.documentElement.lang`, `localStorage.setItem()`) occur inside `useLayoutEffect`.

### Why useLayoutEffect (not useEffect)

`useLayoutEffect` runs after React commits the render to the fiber tree but **before** the browser paints. This ensures:
- The reconciled locale is applied before any pixel is drawn
- No blocked/ready UI frame is painted in the stale device locale
- React StrictMode double-executes the effect safely (idempotent)

`useEffect` would allow one frame to paint in the stale locale before the effect fires.

### Reconciliation Lifecycle

```tsx
function AuthenticatedLocaleBoundary({
  applicationUser,
  children,
}: {
  applicationUser: ApplicationUser;
  children: React.ReactNode;
}): React.JSX.Element {
  const desiredLocale = applicationUser.preferredLanguage as "en" | "ar";
  const currentLocale = (i18n.resolvedLanguage ?? i18n.language) as "en" | "ar";
  const [isReconciled, setIsReconciled] = useState(currentLocale === desiredLocale);

  useLayoutEffect(() => {
    // Already matching — verify html attributes and mirror, then mark ready
    if (i18n.language === desiredLocale) {
      document.documentElement.lang = desiredLocale;
      document.documentElement.dir = desiredLocale === "ar" ? "rtl" : "ltr";
      try { localStorage.setItem(STORAGE_KEY, desiredLocale); } catch {}
      setIsReconciled(true);
      return;
    }

    // Mismatch — reconcile before paint
    setIsReconciled(false);
    i18n.changeLanguage(desiredLocale).then(() => {
      document.documentElement.lang = desiredLocale;
      document.documentElement.dir = desiredLocale === "ar" ? "rtl" : "ltr";
      try { localStorage.setItem(STORAGE_KEY, desiredLocale); } catch {}
      setIsReconciled(true);
    });
  }, [desiredLocale]);

  // While not reconciled, render the existing loading shell
  // This is NOT a new blank-screen gate — it reuses AuthenticatedLayout's loading presentation
  if (!isReconciled) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-gray-50">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
          <p className="mt-4 text-sm text-gray-600">Loading application…</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
```

### State Contract

| State | Meaning | UI |
|-------|---------|-----|
| `isReconciled === false` | `useLayoutEffect` has not yet completed `changeLanguage` | Existing loading shell (spinner) |
| `isReconciled === true` | Locale matches server `preferredLanguage`; html attributes verified | Children render (blocked/unavailable/ready) |

### StrictMode Safety

- `useLayoutEffect` may fire twice in StrictMode dev
- The effect is idempotent: if `i18n.language` already equals `desiredLocale`, it verifies attributes and marks reconciled — no loop, no duplicate writes
- `changeLanguage()` called twice with the same locale is safe (no-op on second call)
- No API calls, no PATCH — only reads canonical server preference

---

## 10. EXACT PROVIDER / RENDER TREE

```
<StrictMode>
  <QueryClientProvider client={queryClient}>
    <LocalizationProvider>
      <BrowserRouter>
        <AuthProvider>
          <App>
            <AuthGuard>
              <AuthenticatedLayout>
                │
                ├── useMeBootstrap(isAuthenticated)
                │
                ├── IF isLoading:
                │     return <LoadingUI />
                │     [device bootstrap locale active — server preference unknown]
                │
                ├── IF !isLoading AND applicationUser exists:
                │     return (
                │       <AuthenticatedLocaleBoundary applicationUser={applicationUser}>
                │         IF isBlocked:
                │           return <BlockedUI />            ← SERVER locale
                │         ELSE:
                │           <InstitutionProvider>
                │             <InstitutionGate>
                │               <AppShell>
                │                 <Outlet />               ← SERVER locale
                │               </AppShell>
                │             </InstitutionGate>
                │           </InstitutionProvider>
                │       </AuthenticatedLocaleBoundary>
                │     )
                │
                └── AuthenticatedLocaleBoundary:
                      ├── useLayoutEffect: reconcile i18n to desiredLocale
                      ├── IF !isReconciled: render loading shell (spinner)
                      └── IF isReconciled: render children (blocked/ready in SERVER locale)
              </AuthenticatedLayout>
            </AuthGuard>
          </App>
        </AuthProvider>
      </BrowserRouter>
    </LocalizationProvider>
  </QueryClientProvider>
</StrictMode>
```

### Reconciliation Timing Invariant

**SERVER LOCALE SYNC OCCURS AFTER /ME RESOLUTION AND BEFORE AUTHENTICATED BLOCKED/READY BRANCHES.**

| Stage | Locale Source | UI State |
|-------|--------------|----------|
| `/me` loading | Device bootstrap (localStorage or `"en"`) | Loading spinner |
| `/me` resolved, reconciliation pending | Transitioning to server locale | Existing loading shell (spinner) |
| `/me` resolved, blocked | Server `preferredLanguage` | Blocked screen in server locale |
| `/me` resolved, ready | Server `preferredLanguage` | AppShell in server locale |

### Where Each New Component Lives

| Component | Location | Provider Level |
|-----------|----------|---------------|
| `LocalizationProvider` | `main.tsx` | Before BrowserRouter — available everywhere |
| `AuthenticatedLocaleBoundary` | `apps/web/src/features/localization/authenticated-locale-boundary.tsx` | Inside AuthenticatedLayout — gates blocked/ready on locale reconciliation |
| `LanguageSwitcher` | `AppShell.tsx` | Inside AppShell — sidebar/mobile drawer |

---

## 11. PRE-AUTH LANGUAGE SWITCHING

**Decision: C — English-only first visit is an accepted product constraint.**

**Rationale**:
- `preferred_language` is NOT NULL DEFAULT `'en'` — new users always get English
- No browser language detection is planned
- The login page has ~9 translatable strings — limited value for pre-auth switching
- Adding a language switcher to the auth surface increases scope without proportional benefit
- After first login, the user can immediately switch via AppShell

**Behavior**: Pre-auth locale is always `"en"` (or whatever is in localStorage from a previous session). The login page renders in the user's last-used language (from localStorage). A first-time visitor sees English.

---

## 11.5. LOADING / BLOCKED / READY STATE LANGUAGE SEMANTICS

### Reconciliation Mechanism

Locale reconciliation is handled by `AuthenticatedLocaleBoundary`, a separate component using `useLayoutEffect`. It renders between `/me` resolution and the blocked/ready branch.

### State-by-State Behavior

| State | Locale Source | Reconciliation | UI |
|-------|--------------|----------------|-----|
| `useMeBootstrap` loading | Device bootstrap (localStorage or `"en"`) | Not yet — server preference unknown | Existing loading spinner (device locale) |
| `/me` resolved, locale mismatch | Server `preferredLanguage` | `useLayoutEffect` fires `changeLanguage()` | Existing loading shell (spinner) until `isReconciled` |
| `/me` resolved, locale match | Server `preferredLanguage` | `useLayoutEffect` verifies attributes, marks reconciled immediately | Blocked/ready UI in server locale |
| Blocked/unavailable | Server `preferredLanguage` | Already reconciled | Blocked screen in server locale |
| InstitutionGate loading | Server `preferredLanguage` | Already reconciled | Institution loading in server locale |
| AppShell ready | Server `preferredLanguage` | Already reconciled | Full app in server locale |

### No New Blank-Screen Gate

While locale reconciliation is pending, `AuthenticatedLocaleBoundary` renders the **existing** authenticated loading shell (spinner). This is the same visual as the `/me` loading state. No new blank screen, no new loading animation, no new UX pattern. The user sees the familiar spinner for the brief reconciliation interval (typically <100ms for same-locale, ~200ms for cross-locale).

### No First-Frame Wrong-Language Paint

`useLayoutEffect` runs after React commit but before browser paint. The blocked/ready UI is only rendered AFTER `isReconciled` becomes true. No frame is painted in the stale device locale.

---

## 12. AUTHENTICATED SWITCH BEHAVIOR

### Persistence Contract: OPTIMISTIC WITH ROLLBACK

When an authenticated user changes language:

1. **Save** `previousLocale` and disable switcher (`isSaving = true`)
2. **Immediately** change runtime locale + html lang/dir (optimistic UI)
3. **PATCH** `/me/preferences` to server
4. **On success**: persist localStorage mirror, synchronize `/me` cache via `setQueryData`, set `isSaving = false`
5. **On failure**: restore `previousLocale`, restore html lang/dir, do NOT alter localStorage mirror, show localized error feedback, set `isSaving = false`

### Exact Sequence

| Step | Action | State |
|------|--------|-------|
| 1 | User clicks language toggle | — |
| 2 | Save `previousLocale = current locale`; set `isSaving = true` | Switcher disabled |
| 3 | `i18n.changeLanguage(newLocale)` + update `html.lang`/`html.dir` | UI switches immediately |
| 4 | `PATCH /me/preferences { preferredLanguage: newLocale }` | Request in flight |
| 5a | Success: `localStorage.setItem(education-template:locale, newLocale)`, `queryClient.setQueryData(["me"], ...)`, `isSaving = false` | Persisted, cache synced |
| 5b | Failure: `i18n.changeLanguage(previousLocale)` + restore html attributes, `isSaving = false`, show error toast | Reverted |

### localStorage Write Timing

| Source | When Written |
|--------|-------------|
| localStorage mirror `education-template:locale` | **ONLY after successful PATCH** — never before |
| i18next runtime | Immediately on toggle (optimistic) |
| Server `preferred_language` | Via PATCH request |

**Critical**: During an in-flight PATCH, a page refresh could boot into the PREVIOUS locale (from localStorage), not the new one. This is the correct behavior — the new locale is not persisted until the server confirms it.

### Saving State

The `LanguageSwitcher` component tracks an `isSaving` boolean. While saving, the toggle is disabled to prevent rapid switching.

---

## 13. PRE-AUTH SWITCH PERSISTENCE

Pre-auth cannot PATCH `application_users`. The sequence:

1. User selects language on login page (future enhancement — not in V1)
2. `localStorage` mirror updated
3. `i18n.changeLanguage(newLocale)` called
4. `html.lang` and `html.dir` updated

After login, server `preferredLanguage` wins. If the user had previously set a server preference, it overrides the localStorage mirror during locale reconciliation.

---

## 14. CANONICAL /ME QUERY CACHE SYNCHRONIZATION

**ME QUERY KEY OWNER:** `useMeBootstrap.ts`

**EXACT KEY:** `["me"]` (line 52 of `useMeBootstrap.ts`)

### Cache Synchronization Strategy: SET_QUERY_DATA (not invalidation)

After successful PATCH, immediately synchronize the `/me` cache using `setQueryData`:

```typescript
queryClient.setQueryData(["me"], (old: MeResponse | undefined) => {
  if (!old) return old;
  return {
    ...old,
    user: {
      ...old.user,
      preferredLanguage: returnedPreferredLanguage,
    },
  };
});
```

Then optionally invalidate if other queries depend on the user object:

```typescript
queryClient.invalidateQueries({ queryKey: ["me"] });
```

### Why setQueryData (not invalidate-only)

With optimistic runtime switching, the sequence is:
1. Runtime locale changed to Arabic immediately
2. PATCH succeeds — server now says Arabic
3. Cache must reflect Arabic BEFORE locale reconciliation runs

If we only `invalidateQueries`, the stale English cache persists until refetch completes. During that window, locale reconciliation could see stale English and revert the UI back to English.

`setQueryData` synchronously updates the cache to the canonical server value, preventing the reversion race.

### Stale-Cache Reversion Prevention

| Race Window | Risk | Mitigation |
|-------------|------|-----------|
| PATCH succeeds, cache still says English, locale reconciliation reads English | Language reverts to English | `setQueryData` with returned `preferredLanguage` synchronously updates cache |
| Page refresh during in-flight PATCH | Boots into previous locale from localStorage | Correct behavior — new locale not persisted until server confirms |
| Different user logs in, device mirror still shows previous user's locale | Wrong language for new user | Locale reconciliation overwrites mirror with new user's server `preferredLanguage` |

---

## 15. API ROUTE OWNERSHIP / LINE BUDGET

### Current me.routes.ts

| Property | Value |
|----------|-------|
| Current lines | 31 |
| Estimated lines after PATCH | ~75 |
| Direct DB write in route | YES — inline Drizzle `.update()` |
| Oversized/god route risk | NO — 75 lines is well under 300-line threshold |

### Existing Module Structure

The `me` module has:
- `me.routes.ts` — `GET /me` (31 lines)
- `me-authorization.routes.ts` — `GET /me/authorization`
- `me-institutions.routes.ts` — `GET /me/institutions`
- `me-platform-authorization.routes.ts` — `GET /me/platform-authorization`

### Decision: Add PATCH route to existing `me.routes.ts`

**Rationale**: The `preferredLanguage` field is part of the user identity (returned by `GET /me`). Adding the update route to the same file is the simplest, most conventional approach. At ~75 lines total, `me.routes.ts` remains well under the 300-line maintenance threshold.

The DB write is a single-field update on a single row. Creating a separate service file for a one-line `.set({ preferredLanguage })` would be over-engineering. The existing `invitation.repository.ts` convention shows inline Drizzle writes in route-adjacent code.

**Route registration**: Add `app.patch("/api/v1/me/preferences", ...)` to `me.routes.ts`.

### Preference Update DB Semantics

| Property | Value |
|----------|-------|
| Target row | `application_users` WHERE `id = request.auth.user.applicationUserId` |
| Fields updated | `preferred_language` only |
| `updated_at` | **Manually set** to `new Date()` — the PostgreSQL trigger (`set_updated_at`) documented in `schema.helpers.ts` does NOT exist in any migration. Convention is manual `updated_at` (see `invitation.repository.ts:593`). |
| Tenant-controlled user ID | NO — uses `request.auth.user.applicationUserId` from JWT |
| Caller-supplied target user ID | NO |
| New RBAC permission | NO — users can always update their own preference |
| Return value | Canonical persisted `preferredLanguage` from DB response |

---

## 16. REQUEST / RESPONSE SCHEMA OWNERSHIP

### Schemas Location

The `me` module uses inline route schemas (no shared schema file for user preferences). The `preferredLanguage` validation uses the existing `isPreferredLanguage()` function from `resolve-user.ts`.

### PATCH /me/preferences

**Request schema** (inline in route):
```typescript
z.object({
  preferredLanguage: z.enum(["en", "ar"]),
})
```

**Response schema** (inline in route):
```typescript
z.object({
  success: z.literal(true),
  data: z.object({
    preferredLanguage: z.enum(["en", "ar"]),
  }),
})
```

**Error contract**: Standard API error envelope `{ success: false, error: { code, message } }`. Validation error returns 400. Auth error returns 401.

### GET /me/institutions — NO CHANGE

Since `institutions.default_language` is NOT used for runtime localization, no DTO change is needed. Remove the planned `defaultLanguage` addition from the inventory.

---

## 17. FIRST-PAINT DIRECTION BOOTSTRAP

### Decision: OPTION A — Inline boot script in `index.html`

A small synchronous `<script>` in `index.html` reads `localStorage("education-template:locale")` and sets `html.dir`/`html.lang` BEFORE any stylesheet or app paint.

**Placed**: Inside `<head>`, before any stylesheet or app script references. This ensures the direction is set before any CSS or JavaScript paints UI.

```html
<head>
  <meta charset="UTF-8" />
  <script>
    (function() {
      try {
        var locale = localStorage.getItem("education-template:locale");
        if (locale === "ar") {
          document.documentElement.dir = "rtl";
          document.documentElement.lang = "ar";
        }
      } catch (e) {}
    })();
  </script>
  <link rel="icon" type="image/svg+xml" href="/vite.svg" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Education Template</title>
</head>
```

### Behavior for Both Locales

| localStorage value | `html.lang` | `html.dir` |
|-------------------|-------------|------------|
| `"ar"` | `ar` | `rtl` |
| `"en"` | `en` (unchanged) | `ltr` (unchanged) |
| invalid/missing | `en` (unchanged) | `ltr` (unchanged) |

The `<html>` tag itself remains `<html lang="en" dir="ltr">`. The script only modifies attributes when `locale === "ar"`. For English or invalid/missing values, the default attributes are correct and no modification occurs.

**Why inside `<head>`**: `main.tsx` module execution may paint after the initial HTML parse. The inline script inside `<head>` guarantees direction is set before any stylesheet or app paint.

---

## 18. LOCALSTORAGE KEY SEMANTICS

| Property | Value |
|----------|-------|
| Key | `education-template:locale` |
| Allowed values | `"en"` or `"ar"` |
| Classification | **DEVICE BOOTSTRAP MIRROR** — not canonical source of truth |
| User-namespaced | NO — shared across users on same device |

### Behavior for Edge Cases

| Scenario | Behavior |
|----------|----------|
| Invalid value | Ignored. i18next uses `"en"` fallback. |
| Missing value | Ignored. i18next uses `"en"` fallback. |
| Different user logs in | localStorage mirror is overwritten by new user's server `preferredLanguage` during locale reconciliation. |
| Logout | Mirror preserved. Next login uses same preference. |
| Incognito / localStorage unavailable | Silent degradation. i18next uses `"en"`. |

---

## 19. PARTIAL VS FULL WEB MIGRATION

### Decision

**FOUNDATION PHASE IS AN INTERMEDIATE DEVELOPMENT STATE, NOT A CLAIM THAT THE ENTIRE PRODUCT IS BILINGUAL/RELEASE-READY.**

Phase 1 includes enough proof surfaces to unblock Dashboard:
- Runtime localization infrastructure
- Language selection
- AppShell/common navigation
- Auth surface (login, blocked states)
- Root/shared loading/error shell
- RTL direction
- Representative directional UI
- Dashboard resource namespace

**Closed domain pages not migrated in Phase 1 remain explicitly: NOT YET BILINGUAL.**

The product as a whole must NOT be called localization-complete after Phase 1.

---

## 20. FOUNDATION "DONE" DEFINITION

The localization foundation is COMPLETE when:

- [ ] `i18next` + `react-i18next` installed and configured
- [ ] Translation resource files exist for `en` and `ar` (namespaces: `common`, `navigation`, `auth`, `dashboard`)
- [ ] `LocalizationProvider` wraps the app (root level)
- [ ] `AuthenticatedLocaleBoundary` component exists with `useLayoutEffect` reconciliation
- [ ] Locale reconciliation renders loading shell until `isReconciled` (no wrong-language frame)
- [ ] Inline locale reconciliation in AuthenticatedLayout replaced by boundary component
- [ ] `useLocalization()` hook available
- [ ] `LanguageSwitcher` component functional in AppShell
- [ ] Inline boot script in `index.html` sets initial lang/dir
- [ ] `document.documentElement.lang` and `dir` update on language change
- [ ] localStorage mirror `education-template:locale` persists preference
- [ ] `GET /me` `preferredLanguage` drives language on authenticated boot
- [ ] `PATCH /me/preferences` endpoint exists and persists `preferredLanguage`
- [ ] Optimistic switch: runtime changes immediately, localStorage only after successful PATCH
- [ ] Rollback: failed PATCH restores previous locale, html attributes, and leaves localStorage unchanged
- [ ] Locale reconciliation synchronizes `/me` cache via `setQueryData` (not invalidate-only)
- [ ] Fallback chain works: localStorage → server → `"en"`
- [ ] AppShell/navigation fully translated in both languages
- [ ] Auth pages (login, blocked states) translated
- [ ] RTL layout renders correctly for AppShell and navigation
- [ ] Physical direction classes migrated in proving-slice files
- [ ] 45+ tests pass covering locale, direction, fallback, persistence, optimistic switch, rollback, reconciliation boundary, StrictMode safety
- [ ] Dashboard can consume localization without inventing infrastructure

---

## 21. FULL APPLICATION LOCALIZATION STATUS

**FULL APPLICATION LOCALIZATION: NOT COMPLETE — DOMAIN COPY MIGRATION DEFERRED**

Phase 1 delivers the foundation and proving slice. Domain pages (assignments, assessments, grades, timetable, etc.) are migrated in Phase 2+.

---

## 22. EXACT RTL MIGRATION SCOPE (PHASE 1)

### Files Migrated in Foundation Phase

| # | File | Physical Classes | Logical Replacement |
|---|------|-----------------|-------------------|
| 1 | `apps/web/src/app/AppShell.tsx` | 0 (already logical) | N/A |
| 2 | `apps/web/src/features/auth/LoginPage.tsx` | 0 | N/A |
| 3 | `apps/web/src/features/auth/AuthGuard.tsx` | 0 | N/A |
| 4 | `apps/web/src/app/AuthenticatedLayout.tsx` | 0 | N/A |
| 5 | `apps/web/src/features/home/HomePage.tsx` | 0 | N/A |

**Note**: The proving-slice files (AppShell, auth, home) already use logical classes or have no directional classes. The 34 physical direction occurrences are in domain-specific files (timetable, grades, reports, content, academics, admin) that are NOT migrated in Phase 1.

### Deferred Physical Direction Classes

The 34 physical direction occurrences across ~20 domain files are classified as **DOMAIN MIGRATION** and remain in DEFERRED. They are NOT migrated in the foundation phase.

---

## 23. DIRECTIONAL ICON STRATEGY

### Current State

1 hardcoded `←` arrow in `StudentAssignmentDetailPage.tsx` (a domain page, not in Phase 1 scope).

### V1 Approach

No new reusable component needed for Phase 1. The `←` character is in a domain page not migrated in Phase 1. When that page is migrated in Phase 2, replace with a direction-aware component or CSS mirror.

**No new file added to inventory for directional icons.**

---

## 24. EXACT AUTH/COMMON PROVING SLICE

| # | File | Strings to Translate |
|---|------|---------------------|
| 1 | `apps/web/src/features/auth/LoginPage.tsx` | "Sign In", "Education Template", "Email", "Password", "Signing in…", "Forgot password?", success/error messages |
| 2 | `apps/web/src/features/auth/AuthGuard.tsx` | "Loading…" |
| 3 | `apps/web/src/app/AuthenticatedLayout.tsx` | "Loading application…", "Account Unavailable", blocked-state messages, "Sign Out", "Loading institution access…" |
| 5 | `apps/web/src/features/home/HomePage.tsx` | "Welcome", navigation hint |
| 5 | `apps/web/src/app/AppShell.tsx` | Nav labels, "Sign Out", brand label |

---

## 25. EXACT APPSHELL/NAV MIGRATION SCOPE

### AppShell Strings to Translate

| String | Location |
|--------|----------|
| "Education Template" | Brand label |
| "Home" | Nav item (NOT renamed to Dashboard during localization phase) |
| "Academic" | Nav group |
| "Timetable" | Nav item |
| "My Attendance" | Nav item |
| "Assignments" | Nav item |
| "Assessments" | Nav item |
| "Grades" | Nav item |
| "Notifications" | Nav item |
| "Reports" | Nav item |
| "Users" | Nav item |
| "Sign Out" | Button |
| "Loading…" | Auth guards |

### Institution Selector Labels

The `InstitutionSelector` component in AppShell shows institution names (data, not translatable strings). No translation needed for institution names.

---

## 26. EXACT V1 NAMESPACE LIST

**FOUNDATION V1 NAMESPACES:**
1. `common` — buttons, loading, errors, empty states
2. `navigation` — AppShell nav labels
3. `auth` — login, blocked states
4. `dashboard` — **PREPARATION ONLY** — translation resources exist but no Dashboard component, route, nav rename, data fetching, or feature implementation occurs during localization

**FUTURE DOMAIN NAMESPACES (DEFERRED):**
- `assignments`, `assessments`, `grades`, `timetable`, `notifications`, `reports`, `content`, `academics`, `admin`

---

## 27. TYPE-SAFETY MODEL

`resources.d.ts` types only the 4 V1 namespaces:

```typescript
import common from "./resources/en/common.json";
import navigation from "./resources/en/navigation.json";
import auth from "./resources/en/auth.json";
import dashboard from "./resources/en/dashboard.json";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "common";
    resources: {
      common: typeof common;
      navigation: typeof navigation;
      auth: typeof auth;
      dashboard: typeof dashboard;
    };
  }
}
```

**`defaultNS`:** `"common"`
**`fallbackNS`:** `"common"` (missing keys in other namespaces fall back to common)

Future namespaces are added when domain pages are migrated.

---

## 28. ARABIC GLOSSARY OWNERSHIP

**No separate glossary file is created.** Terminology ownership resides in the translation resource files. Consistency is maintained through code review and the glossary table in this plan document (§16 of previous version).

---

## 29. DATE / TIME / NUMBER FORMATTING

**V1 Policy**: Use `Intl.DateTimeFormat` and `Intl.NumberFormat` with the active locale. This may produce Arabic-Indic digits when locale is `"ar"` — that is acceptable for V1.

If Latin digits are required in a future phase: use locale string `"ar-u-nu-latn"` (Arabic with Latin numbering system).

Wire formats (ISO dates, numeric API values) remain unchanged.

---

## 30. FONT STRATEGY

**V1 Approach**: System font stack. Arabic glyphs are provided by OS-level fonts. The system font stack falls back to OS-provided Arabic-capable fonts (e.g., `Segoe UI` on Windows, `SF Pro` on macOS).

**Implementation-time check**: Verify Arabic readability on Windows, macOS/iOS, and common browser environments. No Web font added in V1.

---

## 31. ERROR / ARIA TRANSLATION OWNERSHIP (PHASE 1)

| Surface | Translated in Phase 1? |
|---------|----------------------|
| Client validation messages | NO — deferred to domain migration |
| Auth errors (login failures) | YES — generic "Sign in" error messages |
| Generic API error display | YES — "Unable to load…" patterns |
| `aria-label` in AppShell | YES — navigation labels |
| `aria-label` in auth pages | YES — form labels |
| API error codes | NO — remain language-neutral |

---

## 32. BUSINESS CACHE CONTRACT

**Business query keys do NOT include locale.** Language switching does not create a second business-data cache identity.

**Test**: Changing locale does NOT invalidate or duplicate business query keys (assignments, grades, sessions, etc.). One representative test verifies that `assignmentKeys.studentList(gate, query)` is unchanged after `i18n.changeLanguage("ar")`.

---

## 33. EVENT MATRIX: LOGIN / LOGOUT / SWITCH / INSTITUTION SWITCH

| Event | Resulting Locale | Notes |
|-------|-----------------|-------|
| **First visit (no localStorage)** | `"en"` (hard default) | New user sees English |
| **Return visit (localStorage set)** | localStorage value | Device mirror applied |
| **Login** | Server `preferredLanguage` wins | Locale reconciliation after /me resolves |
| **Logout** | localStorage preserved | Same locale on next login |
| **Language switch** | New locale → runtime immediately; server + localStorage after success | Optimistic with rollback on failure |
| **Institution switch** | No change | Language is user-level, not institution-level |
| **Different user login** | New user's server `preferredLanguage` | Locale reconciliation overwrites mirror |

---

## 34. EXACT TEST INVENTORY

### DB Tests

**0** — No schema changes.

### API Tests

**File: `apps/web/src/modules/me/me.test.ts`** — EXISTS (164 lines) — MODIFIED

| # | Test | File |
|---|------|------|
| 1 | PATCH /me/preferences persists preferredLanguage | `apps/api/src/modules/me/me.test.ts` (existing) |
| 2 | PATCH /me/preferences validates enum (rejects "fr") | same |
| 3 | PATCH /me/preferences requires authentication | same |

### Web Tests — Localization Foundation

**File: `apps/web/src/features/localization/localization.test.tsx`** — NEW

| # | Test |
|---|------|
| 1 | no localization mutation occurs during render (component body is pure) |
| 2 | default locale is English |
| 3 | Arabic selection updates i18next language |
| 4 | lang attribute set to "en" for English |
| 5 | lang attribute set to "ar" for Arabic |
| 6 | dir attribute set to "ltr" for English |
| 7 | dir attribute set to "rtl" for Arabic |
| 8 | hard English fallback when localStorage missing |
| 9 | invalid localStorage value ignored, falls back to "en" |
| 10 | missing translation key falls back to English |
| 11 | runtime language switch updates html attributes |
| 12 | localStorage mirror persists on successful PATCH only |
| 13 | localStorage mirror read on boot |
| 14 | logout preserves localStorage language |
| 15 | institution switch does not change language |
| 16 | business query keys unchanged on locale switch |
| 17 | LanguageSwitcher renders current language |
| 18 | LanguageSwitcher toggles on click |
| 19 | optimistic language change occurs before PATCH resolves |
| 20 | successful PATCH keeps new locale and updates /me cache |
| 21 | failed PATCH restores previous locale and html attributes |
| 22 | failed PATCH leaves localStorage mirror unchanged |
| 23 | LanguageSwitcher disabled while saving |
| 24 | first-time device boots English |
| 25 | returning device boots mirror language |
| 26 | html boot script sets dir="rtl" for Arabic localStorage |
| 27 | html boot script leaves defaults for en/invalid/missing |
| 28 | no duplicate business cache on locale switch |
| 29 | fallback namespace resolves missing keys to common |
| 30 | Home remains Home during foundation (not renamed to Dashboard) |
| 31 | authenticated reconciliation performs no PATCH |

### Reconciliation Boundary Tests (Critical)

**File: `apps/web/src/features/localization/localization.test.tsx`** — same file, additional block

| # | Test |
|---|------|
| 32 | /me loading uses device bootstrap locale (boundary not yet mounted) |
| 33 | /me resolved + same locale proceeds without visible reconciliation delay |
| 34 | device en + server ar keeps downstream ready UI gated until reconciliation completes |
| 35 | device en + server ar blocked account renders blocked UI only after ar/rtl is active |
| 36 | StrictMode does not create reconciliation loops |
| 37 | authenticated reconciliation updates device mirror from canonical server value |

### Web Tests — AppShell Regression

**File: `apps/web/src/app/AppShell.test.tsx`** — EXISTS (323 lines) — MODIFIED

| # | Test |
|---|------|
| 38 | navigation labels translated in Arabic |
| 39 | AppShell renders with RTL layout in Arabic |

### Web Tests — Auth Regression

**File: `apps/web/src/features/auth/auth.test.tsx`** — NEW (does not exist)

| # | Test |
|---|------|
| 40 | auth page strings translated in Arabic |
| 41 | AuthGuard loading string translated |
| 42 | AuthenticatedLayout blocked-state strings translated |

### Test File Ownership Audit

| Test File | Exists? | Tests Added | Inventory Category |
|-----------|---------|-------------|-------------------|
| `apps/api/src/modules/me/me.test.ts` | YES (164 lines) | 3 | MODIFIED |
| `apps/web/src/features/localization/localization.test.tsx` | NO | 37 | NEW |
| `apps/web/src/app/AppShell.test.tsx` | YES (323 lines) | 2 | MODIFIED |
| `apps/web/src/features/auth/auth.test.tsx` | NO | 3 | NEW |

### TOTAL TESTS: 45 (0 DB + 3 API + 42 Web)

---

## 35. EXACT NEW FILE INVENTORY

| # | File | Purpose | Est. Lines |
|---|------|---------|------------|
| 1 | `apps/web/src/features/localization/i18n.ts` | i18next initialization | ~40 |
| 2 | `apps/web/src/features/localization/localization-provider.tsx` | React context provider | ~35 |
| 3 | `apps/web/src/features/localization/authenticated-locale-boundary.tsx` | useLayoutEffect reconciliation boundary | ~65 |
| 4 | `apps/web/src/features/localization/use-localization.ts` | Hook: useLocalization() | ~20 |
| 5 | `apps/web/src/features/localization/language-switcher.tsx` | Language toggle component | ~60 |
| 6 | `apps/web/src/features/localization/resources.d.ts` | TypeScript type declarations | ~25 |
| 7 | `apps/web/src/features/localization/resources/en/common.json` | English: shared strings | ~40 |
| 8 | `apps/web/src/features/localization/resources/en/navigation.json` | English: nav labels | ~20 |
| 9 | `apps/web/src/features/localization/resources/en/auth.json` | English: auth pages | ~30 |
| 10 | `apps/web/src/features/localization/resources/en/dashboard.json` | English: dashboard (preparation only) | ~25 |
| 11 | `apps/web/src/features/localization/resources/ar/common.json` | Arabic: shared strings | ~40 |
| 12 | `apps/web/src/features/localization/resources/ar/navigation.json` | Arabic: nav labels | ~20 |
| 13 | `apps/web/src/features/localization/resources/ar/auth.json` | Arabic: auth pages | ~30 |
| 14 | `apps/web/src/features/localization/resources/ar/dashboard.json` | Arabic: dashboard (preparation only) | ~25 |
| 15 | `apps/web/src/features/localization/localization.test.tsx` | Foundation tests (31 tests) | ~320 |
| 16 | `apps/web/src/features/auth/auth.test.tsx` | Auth regression tests (3 tests) | ~50 |

**Total new files: 16** (6 infrastructure + 8 translation resources + 2 test)

---

## 36. EXACT MODIFIED FILE INVENTORY

| # | File | Change |
|---|------|--------|
| 1 | `apps/web/index.html` | Add inline boot script inside `<head>` for localStorage lang/dir bootstrap |
| 2 | `apps/web/package.json` | Add `i18next` and `react-i18next` dependencies |
| 3 | `pnpm-lock.yaml` | Lockfile updated by `pnpm install` |
| 4 | `apps/web/src/main.tsx` | Add LocalizationProvider to provider tree; import i18n side-effect |
| 5 | `apps/web/src/app/AuthenticatedLayout.tsx` | Import AuthenticatedLocaleBoundary; wrap blocked/ready branch; translate strings |
| 6 | `apps/web/src/app/AppShell.tsx` | Add LanguageSwitcher; translate nav labels |
| 7 | `apps/web/src/features/auth/LoginPage.tsx` | Replace hardcoded strings with t() calls |
| 8 | `apps/web/src/features/auth/AuthGuard.tsx` | Translate "Loading…" |
| 9 | `apps/web/src/features/home/HomePage.tsx` | Translate greeting strings |
| 10 | `apps/api/src/modules/me/me.routes.ts` | Add PATCH /me/preferences route |
| 11 | `apps/api/src/modules/me/me.test.ts` | Add 3 PATCH endpoint tests |
| 12 | `apps/web/src/app/AppShell.test.tsx` | Add 2 RTL/translation regression tests |

**Total modified files: 12**

---

## 37. EXACT DELETED FILE INVENTORY

**None.** 0 files deleted.

---

## 38. DEPENDENCY VERSION CONTRACT

**DEPENDENCY OWNER:** `apps/web/package.json`

| Package | Version | Notes |
|---------|---------|-------|
| `i18next` | `^24.0.0` | Core i18n framework |
| `react-i18next` | `^15.0.0` | React bindings (React 19 compatible) |

**PLANNED ENTRIES:**
- `i18next: ^24.0.0` (production dependency in `apps/web/package.json`)
- `react-i18next: ^15.0.0` (production dependency in `apps/web/package.json`)

**LOCKFILE:** `pnpm-lock.yaml` modified — listed in MODIFIED inventory.

**Dependency delta**:
- Production: +2
- Development: +0

No other workspace `package.json` is modified. Root `package.json` is NOT modified.

---

## 39. PERMISSION DELTA

**+0**

---

## 40. ROLE-MAPPING DELTA

**+0**

---

## 41. REGRESSION GATES

Implementation closure MUST include:

- FULL DB (`pnpm db:test`)
- FULL API (`pnpm test --workspace apps/api`)
- FULL WEB (`pnpm test --workspace apps/web`)
- `pnpm typecheck`
- `pnpm lint`
- `pnpm build --filter api --filter web`
- `pnpm db:check`
- `pnpm db:generate`

Plus focused regression:
- Me/account/auth API regression (new PATCH endpoint)
- Auth Web regression (LoginPage, AuthGuard, blocked states)
- AppShell/navigation Web regression

0019 must remain absent.

---

## 42. DASHBOARD UNBLOCKING CRITERIA

After localization foundation implementation closes, Dashboard is unblocked only when:

- Translation runtime (`i18next`) exists and works
- `en`/`ar` switch works
- `lang`/`dir` attributes update
- Common/navigation resources exist
- Dashboard namespace (`dashboard.json`) exists
- Dashboard can call typed `t()` function
- RTL direction is active
- Provisional Dashboard copy can be translated
- No unresolved localization prerequisite blocker remains

Then perform: **DASHBOARD BASELINE REBASE REVIEW** against the new post-localization baseline.

Do NOT redesign frozen Dashboard feature contracts.

---

## 43. IN SCOPE

| # | Item |
|---|------|
| 1 | i18next + react-i18next installation and configuration |
| 2 | Translation resource architecture (en/ar, 4 namespaces) |
| 3 | LocalizationProvider (root runtime) |
| 4 | AuthenticatedLocaleBoundary (useLayoutEffect reconciliation component) |
| 5 | useLocalization() hook |
| 6 | LanguageSwitcher component |
| 7 | localStorage mirror for device bootstrap |
| 8 | Inline boot script in index.html |
| 9 | document.documentElement lang/dir runtime updates |
| 10 | PATCH /me/preferences endpoint |
| 11 | AppShell/navigation translation |
| 12 | Auth pages translation (login, blocked states, loading) |
| 13 | Dashboard namespace preparation (resources only — no Dashboard implementation) |
| 14 | Foundation tests (45 planned) |

---

## 44. OUT OF SCOPE

| # | Item | Reason |
|---|------|--------|
| 1 | Automatic machine translation | Not a product requirement |
| 2 | Server-side content translation | API remains language-neutral |
| 3 | Translating user-generated text | Out of scope |
| 4 | Arabic DB content duplication | Not required |
| 5 | Locale in URLs | SPA standard: no locale routing |
| 6 | Date wire-format changes | ISO formats preserved |
| 7 | Number wire-format changes | Numeric values preserved |
| 8 | New RBAC permission | Not needed for self-language switch |
| 9 | Translation management CMS | Out of scope |
| 10 | Crowdsourced translations | Out of scope |
| 11 | Per-institution custom dictionaries | Out of scope |
| 12 | AI translation runtime | Out of scope |
| 13 | Dashboard implementation | Separate prerequisite |
| 14 | Arabic web font | System fonts sufficient for V1 |
| 15 | Full domain-by-domain translation | Phase 2+ |
| 16 | Institution default_language admin editor | Out of scope |
| 17 | Pre-auth language switcher | English-only first visit accepted |
| 18 | 34 physical direction class migration | Domain migration, not foundation |

---

## 45. DEFERRED

| # | Extension | Depends On |
|---|-----------|------------|
| 1 | Additional languages (beyond en/ar) | Product decision |
| 2 | Translation management tooling | Team process |
| 3 | Domain copy migration (Phase 2) | Foundation complete |
| 4 | Cross-tab instant synchronization | localStorage `storage` event |
| 5 | Localized emails | Email template system |
| 6 | Arabic web font | Readability audit |
| 7 | Institution default_language admin editor | Institution configuration scope |
| 8 | Physical direction class migration (34 occurrences) | Domain page migration |
| 9 | Pre-auth language switcher | Product decision |
| 10 | Client validation message translation | Domain migration |

---

## 46. UNRESOLVED CONTRACT QUESTIONS

**NONE.** All localization foundation contracts are frozen from repository evidence.

---

## 47. REQUIRED FINAL CORRECTION REPORT

1. **Exact reconciliation component name/path:** `AuthenticatedLocaleBoundary` at `apps/web/src/features/localization/authenticated-locale-boundary.tsx`
2. **Exact reconciliation lifecycle:** `/me` loading → loading shell → `/me` resolved → `AuthenticatedLocaleBoundary` mounts → `useLayoutEffect` reconciles locale → `isReconciled` → children render (blocked/ready in server locale)
3. **useLayoutEffect contract:** Runs after React commit, before browser paint. If locale already matches, verifies html attributes and marks reconciled immediately. If mismatch, calls `changeLanguage()`, updates html attributes + mirror, then marks reconciled.
4. **async changeLanguage handling:** `changeLanguage()` returns Promise. Effect sets `isReconciled = false`, awaits `.then()`, sets `isReconciled = true` on completion. Children only render when `isReconciled === true`.
5. **reconciliation-ready state contract:** `isReconciled = false` → loading shell. `isReconciled = true` → children render. No intermediate state.
6. **/me loading behavior:** Device bootstrap locale active. `AuthenticatedLocaleBoundary` not yet mounted.
7. **same-locale behavior:** `useLayoutEffect` verifies html attributes, marks reconciled immediately. No async delay. No loading shell flash.
8. **different-locale behavior:** `useLayoutEffect` calls `changeLanguage()`, renders loading shell until Promise resolves, then renders children in server locale. No wrong-language frame.
9. **blocked-state behavior:** Blocked UI renders only after `isReconciled === true`. Always in server locale.
10. **StrictMode/idempotency:** Effect is idempotent — same-locale path is a no-op verification. `changeLanguage()` called twice with same locale is safe. No API calls, no PATCH, no loops.
11. **boot reconciliation vs user-switch:** Boot reconciliation reads canonical server preference, updates mirror immediately. User switch uses optimistic-with-rollback, updates mirror only after PATCH success. These are distinct flows.
12. **exact provider/render tree:** StrictMode > QueryClientProvider > LocalizationProvider > BrowserRouter > AuthProvider > App > AuthGuard > AuthenticatedLayout > [loading gate] > AuthenticatedLocaleBoundary > [blocked/ready branch] > InstitutionProvider > InstitutionGate > AppShell > Outlet
13. **exact NEW file count/list:** 16 files (6 infrastructure + 8 translation resources + 2 test)
14. **exact MODIFIED file count/list:** 12 files
15. **exact test additions:** 37 foundation tests + 2 AppShell regression + 3 auth regression + 3 API = 45 total
16. **DB/API/Web/total planned test counts:** 0 DB + 3 API + 42 Web = 45 total
17. **unresolved questions:** NONE
18. **blockers:** NONE
19. **final verdict:** VALIDATED / CLOSED

---

## 48. FINAL PLAN VERDICT

**PLATFORM LOCALIZATION FOUNDATION PLAN:**
**VALIDATED / CLOSED**

**CURRENT BASELINE:**
DB 252
API 1307
WEB 1157
TOTAL 2716

**LATEST MIGRATION:**
0018

**0019:**
ABSENT

**PLATFORM LOCALIZATION REQUIRES MIGRATION 0019:**
NO

**SUPPORTED LOCALES:**
en, ar

**DIRECTIONS:**
en = ltr, ar = rtl

**LANGUAGE SWITCH STRATEGY:**
OPTIMISTIC WITH ROLLBACK

**FIRST-TIME DEVICE:**
ENGLISH

**FULL APPLICATION LOCALIZATION:**
NOT COMPLETE — DOMAIN COPY MIGRATION DEFERRED

**PERMISSION DELTA:**
+0

**ROLE-MAPPING DELTA:**
+0

**DEPENDENCY DELTA:**
+2 production (i18next ^24.0.0, react-i18next ^15.0.0)
+0 development

**JSON MODULE IMPORT SUPPORT:**
YES (resolveJsonModule: true in tsconfig.base.json)

**RECONCILIATION MECHANISM:**
`AuthenticatedLocaleBoundary` — separate component using `useLayoutEffect`

**UNRESOLVED CONTRACT QUESTIONS:**
NONE

**DASHBOARD PREREQUISITE SATISFIED BY THIS FOUNDATION:**
YES

**NO OFFICIAL BUILD NUMBER ASSIGNED**

**READY FOR PLATFORM LOCALIZATION FOUNDATION IMPLEMENTATION:**
YES

---

READY FOR PLATFORM LOCALIZATION PLAN REVIEW
