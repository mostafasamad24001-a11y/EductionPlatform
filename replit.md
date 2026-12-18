# Running the imported education platform

The existing pnpm monorepo is preserved: React/Vite web, Fastify API, and
PostgreSQL/Drizzle. This Replit setup is a **development demo**, not a production
deployment.

## Run

- Click **Run** (workflow `Start application`), or run `node scripts/replit-dev.mjs`.
- Install dependencies after importing or changing the lockfile:
  `corepack pnpm install --frozen-lockfile`.
- Node 24 and PostgreSQL 16 are configured in `.replit`.
- Use `corepack pnpm` for the repository's pinned pnpm 9.15.4. `.npmrc` disables
  the environment's pnpm self-download loop.

The launcher builds the shared and database packages, starts loopback PostgreSQL
on port 55432, and provisions/migrates/seeds the demo database on first run.
Later starts preserve the data. The frontend listens on `0.0.0.0:5000`; `/api`
is proxied to the API, which listens only on `127.0.0.1:3001`.

## Development sign-in and data

Select an existing demo persona on the login page. The app's local-development
password is `local-dev`. No hosted Supabase credentials are required.
The launcher supplies local-auth configuration only to its child processes,
using the existing Replit `SESSION_SECRET` for local JWT signing without printing
or persisting its value.

The local cluster is stored in ignored `pgdata-replit/`, with private uploaded
files in ignored `.local-storage/`. These are workspace demo data, not managed
production storage or backups. No existing managed database is migrated or
changed. Local PostgreSQL trusts workspace loopback connections only; this demo
must not be used for sensitive or production data.

Production authentication safeguards and security headers remain unchanged.
The Vite development server permits embedding by Replit only when running in
the Replit environment. Production still denies framing.

## Verification

- Runtime smoke: `node --import ./scripts/replit-env.mjs scripts/local-smoke.mjs`
  passes all 25 checks, including demo sign-in, representative data reads,
  permission denials, refresh, and logout.
- Type checking: `corepack pnpm run typecheck` passes for all four workspace
  packages.
- Production build: `corepack pnpm run build` succeeds. Vite reports one
  advisory chunk-size warning (>500 kB); it does not fail the build.
- Web tests: 144 files, 1,765 tests passed.
- API tests: 172 files, 3,278 tests passed.
- Database unit tests: 4 files, 79 tests passed.
- Database integration tests: 32 files, 486 tests passed.
- Focused RLS and migration tests: 6 files, 126 tests passed.
- `pnpm db:check` passes.

The login page was visually checked at a 402 × 874 mobile viewport. Signed-in
screens were not visually checked; authentication and protected data reads
were verified through the local API smoke checks. Additive migrations were
applied to the local development database and the separate disposable test
database; restricted-role grants were prepared on the local development
database. No production database was migrated.

## Phase 11 native baseline (Prompt 1)

The product remains one React/Vite application backed by the existing Fastify
API and shared domain. The source describes future Capacitor packaging; it does
not authorize a second app, a native database, or a new authentication model.

- Capacitor core, CLI, iOS, and Android packages are all aligned at `8.5.3`.
  Native projects are `apps/web/ios` and `apps/web/android`. At this Prompt 1
  baseline, `@capacitor/browser` was the only feature plugin installed.
- The generated targets are iOS 15.0 and Android min/compile/target SDK
  24/36/36, with Gradle 8.14.3 and Android Gradle Plugin 8.13.0. Node 24 meets
  Capacitor 8's Node 22+ requirement; Capacitor's documented Xcode 26 minimum
  cannot be met in this environment.
- The web display name is `Education Template`. At the user's request, the
  initial ID is `com.educationtemplate.mobile`; it is an agent-selected value,
  not an ID found in source or registered with either app store. Verify
  availability/ownership before publishing; changing it after store release
  would create a different app identity.
- `apps/web/capacitor.config.ts` points to the built web output `dist` and uses
  bundled assets only. The local origins are `capacitor://localhost` on iOS and
  `https://localhost` on Android; cleartext traffic is disabled, and no remote
  live-reload URL or navigation allowlist is configured.
- Capacitor generated default icon/splash assets are scaffolding, not approved
  product branding. The app's web favicon is still the Vite starter icon.
  No PWA manifest or service worker is present.
- The generated Android project has only the `INTERNET` permission, disables
  Android data backup, and does not include a Firebase/Google Services plugin.
  iOS has no camera, photo, microphone, location, or push permission strings.
- `corepack pnpm --filter @education-template/web run build` followed by
  `cd apps/web && corepack pnpm exec cap sync` is the verified asset flow.
  Capacitor sync succeeds; no database migration is part of this baseline.
- API calls use the shared `fetch` client and `VITE_API_BASE_URL`; the
  development-only fallback is `http://localhost:3001/api/v1`, while production
  requires an explicit value. API CORS allows the configured web origin and the
  exact Capacitor origins `capacitor://localhost` and `https://localhost` with
  credentials; unknown origins receive no allow-origin header, and wildcard
  credentials are not used.
- The existing auth boundary remains canonical: access tokens are memory-only,
  and hosted Supabase auth uses module-memory storage. In the local Fastify auth
  flow, browser refresh uses an HttpOnly `SameSite=Lax` cookie; native origins
  use `Secure; SameSite=None` cookies. Cookie mutations retain the CSRF
  double-submit check, with native CSRF bootstrap held in memory. Physical
  iOS/Android cookie persistence has not been tested in this environment.

| Capability | Existing web/source behavior | Native baseline / planned prompt |
| --- | --- | --- |
| Auth, API, CORS | Shared API client; memory-only access token; explicit API origin and CSRF | Prompt 3 implements exact native CORS origins and native cookie/CSRF handling; device behavior remains unverified |
| OAuth and links | Browser recovery callback detection; no OAuth provider flow is configured in source | OAuth callbacks are N/A for the current source; resource links follow Prompt 4 |
| Shell and safe area | Responsive React shell; English/Arabic direction and zoom remain web-owned | Prompt 2 configures Capacitor safe areas, native bars/launch surfaces, viewport sizing, keyboard resize, and modal scroll behavior; device checks remain unavailable here |
| Navigation and lifecycle | React Router `BrowserRouter`; one lifecycle adapter maps native active/background state to Query focus; browser visibility remains web-owned | Prompt 4 and Prompt 6; native lifecycle device checks remain unavailable |
| External links | Content/support URLs are HTTPS-validated; new-window links use `noopener`; attachment access comes from the authorized API | No in-WebView navigation allowlist; review system-browser and auth callback routing in Prompt 3 and Prompt 4 |
| Files and exports | Standard HTML file input; authenticated uploads/downloads; report CSV export | Prompt 5 uses app-private cache and the OS share sheet for source-backed files; no broad storage/media permissions |
| Camera and permissions | No camera capture flow or native permission use found | Camera, photos, microphone, location, and broad storage permissions are not justified |
| Notifications | In-app notification domain and provider-neutral delivery | Real APNs/FCM push is deferred by the architecture; no native push plugin or device-token store |
| Accessibility and locale | Web localization, RTL, responsive layout, and scalable viewport remain authoritative | Recheck WebView system surfaces when native projects exist; do not add a second translation system |
| Data and privacy | API/domain owns authorization and private file access | No native database or broad device permission; only short-lived app-owned share files are cached |

## Phase 11 native auth and session (Prompt 3)

- The existing auth system remains canonical. No OAuth provider or OAuth
  callback flow is configured in the repository, so provider-specific callback,
  PKCE, and nonce work is not applicable to the current source.
- Native API origins are explicitly allowlisted. Native refresh cookies remain
  HttpOnly and use `Secure; SameSite=None`; native CSRF bootstrapping returns
  only the double-submit value, which the client keeps in memory. Refresh
  rotation and logout remain server-controlled.
- API tests cover native cookie policy, CSRF bootstrap, refresh rotation,
  replay rejection, and unknown-origin denial. Native device persistence and
  the original Master Architecture comparison are not claimed: device checks
  are unavailable here, and the Master comparison was skipped at the user's
  direction.
- Prompt 3 is complete for source-backed development work; no production
  provider configuration or device build was performed.

## Phase 11 native navigation (Prompt 4)

- React Router remains the only route authority. One Android-only coordinator
  records observed Router location metadata, dismisses the newest existing
  `useModalFocus` overlay first, then navigates back through Router history.
  It does not pop unrelated WebView history, create a native route stack, or
  force-exit at the ordinary root. iOS keeps its native edge-swipe behavior;
  no synthetic iOS back gesture was added.
- Source review found one authenticated index route, `/`, shared by every
  persona; dashboard cards are permission-gated and platform tools live under
  `/platform`. The current Android App plugin has no explicit root-exit
  behavior, so Back at the ordinary root remains a no-op—no `exitApp` or
  double-back policy was invented.
- Cold resource links replace the launch route and carry an authenticated
  deep-link fallback marker; warm links push a route. `appUrlOpen` events are
  buffered while `getLaunchUrl` resolves and duplicate delivery is ignored.
  The existing strict custom-scheme parser remains the only resource-link
  parser; callback URLs are not treated as resource routes, and existing auth,
  tenant, and permission checks remain in place.
- Content/support HTTPS links use `@capacitor/browser` on native and safe
  `noopener noreferrer` anchors on web. Same-origin content links go through
  React Router with query/fragment values removed; plain support email uses
  the OS mail handler. Unsupported schemes, credentials, malformed URLs,
  control characters, and nonstandard ports are blocked. Authorized support
  attachment downloads use the authorized API and are connected to the native
  file bridge in Prompt 5.
- Starting an assessment attempt now transitions through React Router rather
  than reloading the entire web app. Attempt creation, autosave, submission,
  API/domain behavior, and database schemas are unchanged.
- Android Back coverage includes overlay priority, router history, authenticated
  cold-link fallback, ordinary-root behavior, single listener lifecycle, and
  web/iOS non-registration. Native device behavior remains unverified without
  the Android SDK/Java/Gradle or Xcode; no AASA/assetlinks association or
  production-domain hosting was added.
- Verification: the web build, typecheck, lint, Capacitor development sync, and
  1,917 web tests passed; the final deep-link/history regression set also passed
  (15 targeted tests). The development workflow restarted, `/login` rendered
  at a 402×874 viewport, and browser logs showed no errors. The native build,
  signed-in UI, and physical-device flows were not verified in this workspace.

## Phase 11 native shell (Prompt 2)

- The native shell uses one safe-area contract: `viewport-fit=cover`, Capacitor's
  built-in Android `SystemBars` native inset handling, and iOS
  `contentInset: never`. CSS reads the four `safe-area-inset-*` environment
  values through canonical variables and maps inline sides from `dir`; it does
  not consume Capacitor's separate injected CSS variables or add user-agent
  detection.
- Web, iOS, and Android startup surfaces use `#f1f5f2`. The web shell paints
  before React starts; the iOS launch screen is color-only; Android uses a
  color-matched system splash and light shell theme. No app logo was invented.
- The viewport remains zoomable. App/auth surfaces use `100dvh` with a `100vh`
  fallback and allow vertical scrolling. Android uses `adjustResize`; dialog
  panels and fixed navigation/toasts account for safe areas. The shared modal
  focus hook locks document scroll across nested dialogs and restores the
  previous scroll styles and focus.
- Orientation policy is unchanged: iOS portrait and landscape remain enabled;
  Android preserves its Activity across size/orientation changes. Routes,
  authentication, API behavior, and domain functions were not changed.
- Native compilation/device rendering cannot be validated in this workspace:
  Xcode, Java, Gradle, adb, and Android SDK tools are unavailable. Capacitor
  sync and static shell checks are not native compile or device-visual passes.

Capacitor `8.5.3` sync and its config tests pass. `cap doctor` reports Android
looking good but cannot validate iOS because Xcode is absent. Neither native
platform can be compiled or device-tested here: Xcode/xcrun, Java, Gradle, adb,
and the Android SDK tools are unavailable. Do not treat sync/static validation
as a native compile pass.

Final verification for this baseline: all 5,682 workspace tests passed across
362 test files (API 3,280; database unit 79; database integration 486; web
1,837). Root typecheck, lint, and build pass; the Capacitor config also passes
standalone TypeScript/ESLint checks and all four config tests. `cap sync` and
`git diff --check` pass. Vite retains a non-fatal 966.14 kB minified chunk
warning (261.20 kB gzip).

## Phase 11 Prompt 2 verification

- Workspace tests pass: 363 files, 5,688 tests (API 3,280; database unit 79;
  database integration 486; web 1,843). Workspace typecheck, lint, and build
  pass; the localization candidate audit completed.
- Capacitor sync generated matching Android/iOS shell settings. Android XML
  resources and manifest, the iOS launch storyboard, and `Info.plist` parse
  successfully.
- The Replit web preview was checked at 320×700, 402×874, and 1440×900 on the
  login route. No browser errors appeared. The signed-in view was not opened in
  the preview, and native safe-area/keyboard rendering still requires an iOS or
  Android simulator/device.
- Native compile is environment-limited: this workspace has no Xcode, Java,
  Gradle, adb, or Android SDK. Do not label static checks or Capacitor sync as a
  native compile or device-visual pass.

## Phase 11 native file handling (Prompt 5)

- Existing HTML file inputs remain the picker for content attachments, support
  uploads, and institution logos. They use the iOS/Android system document
  provider without camera, photo-library, or broad storage permissions.
- Content attachment creation now carries the selected file through the
  existing reservation, signed upload, and confirmation endpoints. Student and
  manager download responses include the stored filename, MIME type, and size
  alongside the existing short-lived signed URL; authorization and storage
  ownership remain server-side.
- A draft without a completed attachment keeps a file-picker path, so the
  manager can choose the file again after returning to the draft or reopening
  the app before upload starts. An upload already in progress is not persisted
  or automatically replayed after app closure; no signed upload URL is stored.
- Capacitor File Transfer, Filesystem, and Share connect authorized downloads
  and CSV exports to the OS share sheet. Signed URLs are never shared; files
  are downloaded to an app-owned cache folder, removed on account/tenant
  changes, scheduled for cleanup after sharing, and pruned to at most ten
  temporary files. Dismissing the share sheet is treated as a normal cancel.
- CSV export remains the existing bounded format (5 MiB maximum). No new
  database, storage provider, migration, or production setup was added.
  iOS `PrivacyInfo.xcprivacy` declares only the file-timestamp API reason
  required by the Filesystem plugin; Android retains only `INTERNET`.
- Verification: native development sync and workspace build pass; all 1,935
  web tests across 164 files pass, including content upload/download, support upload, report
  export, and native file helper checks. API content integration tests pass
  (21/21); workspace typecheck and lint pass. The full root test command
  exceeded its five-minute limit. The API suite was also allowed to finish:
  123 test files passed, 50 failed, 38 tests failed, and 622 were skipped;
  setup failures included a missing dedicated `TEST_DATABASE_URL`, a missing
  test-database relation, and local-auth loopback configuration. These failures
  are outside the content feature; do not point integration tests at the
  development database to bypass the dedicated-test-database guard.
- Database checks: `db:check` passes and `db:generate` reports no schema
  changes, so this prompt adds no migration.
- Xcode, Java, Gradle, adb, and Android SDK are unavailable, so native
  compilation, OS picker/share-sheet behavior on physical devices, and the
  signed-in UI were not verified here. Publishing and store preparation remain
  deferred.

## Phase 11 app lifecycle and network hints (Prompt 6)

- One application lifecycle adapter uses the existing Capacitor App plugin on
  native and `document.visibilitychange` on web. It deduplicates repeated
  active/background signals and keeps background duration and resume generation
  in memory only. Auth no longer registers a second app-state/visibility pair;
  it observes the shared resume signal and retains the existing single-flight
  session refresh.
- TanStack `focusManager` receives active/background state. Web focus behavior
  remains normal. A native return shorter than 30 seconds avoids broad query
  refetch; route-critical reads (notably assessment detail/history and the
  current Attempt) reconcile explicitly. Long returns permit one stale-query
  refetch. Background polling is disabled.
- The existing browser `online`/`offline` signal feeds TanStack
  `onlineManager`, with offline immediate and online stabilized for 750 ms.
  No Capacitor Network plugin was added: no current source-backed feature
  requires a native-only signal, and no WebView signal reliability defect was
  found. Network status is a UX hint, never proof that the API server is reachable. The offline banner,
  local realtime transport, and chunk-load recovery all use the same manager.
- Assessment start and submit outcomes that cannot be confirmed are reconciled
  with safe GETs before another user action. Resume continues the same server
  Attempt; the timer uses its canonical expiry timestamp; dirty local answers
  survive a resume read; the timer and autosave stop while backgrounded. No
  background mutation queue, auto-submit, or automatic write replay was added.
- If a route is restored after process recreation, it reads the same server
  Attempt by ID. No private answer draft is persisted and no new Attempt is
  started automatically.
- Attendance, Gradebook, and Support drafts remain in their existing in-memory
  form state and are not saved just because the app resumes. Prompt-5 file
  behavior is unchanged.
- No native device, simulator, Android SDK/Gradle/Java, or Xcode lifecycle test
  is available in this workspace. Capacitor App plugin use and web behavior are
  verified separately; static/sync checks are not described as physical-device
  validation.
- Verification: all 1,949 web tests across 167 files pass; workspace
  typecheck/lint, the web build, and `native:sync:dev` pass. Capacitor sync finds
  the five already-installed plugins; no Network plugin or database migration
  was added. The `/login` preview renders at 402×874, and the fresh screenshot
  has no browser errors. The signed-in UI and physical native lifecycle flows
  were not verified.
- Local Verify and API/database suites were skipped at the user's request;
  no database test was redirected to the shared development database. Native
  compilation remains unavailable because Xcode, xcrun, Java, Gradle, adb, and
  the Android SDK are absent.

## Phase 11 native push scope audit (Prompt 7)

- Decision: `PUSH_REQUIRED = NO` — native push is not source-backed. There is
  no standalone Master Architecture document in this repository; the frozen
  Notifications V1 scope in `NOTIFICATIONS-PLAN.md` §4 explicitly says
  “IN-APP NOTIFICATIONS ONLY” and excludes mobile APNs/FCM. The implementation
  report independently records push as out of scope. The existence of the
  in-app Notifications domain is not evidence for adding a second delivery
  channel.
- Repository inventory confirms no Capacitor Push Notifications plugin,
  Firebase/OneSignal/APNs/FCM configuration or provider, device-token model/API,
  notification permission/channel setup, or push-specific background worker.
  Android retains only `INTERNET`; no iOS push entitlement exists. Existing
  delivery contracts are limited to email/SMS and local fake providers; in-app
  Notifications remain canonical.
- Existing notification links continue through React Router and the normal
  authenticated/permission-guarded routes. The Prompt-4 native link bridge
  remains auth-gated and rejects unsupported routes; no push payload or second
  notification store was introduced.
- Verification: all 1,949 web tests across 167 files pass; the 12-file
  auth/navigation/lifecycle/notification regression set passed twice
  (121 tests per run), and the native link parser/bridge set passed twice
  (28 tests per run). The notification registry API unit tests pass (9/9).
  Workspace typecheck, lint, and build pass; `db:check` passes and
  `db:generate` reports no schema changes.
- Database-backed API integration tests and Local Verify remain skipped at the
  user's request. The fresh `/login` preview rendered at 402×874 with no current
  browser errors. No production push provider, cloud setup, permission, schema,
  migration, commit, or push was added.

## Phase 11 accessible native-like web shell (Prompt 8)

- The existing phone/tablet breakpoint, route behavior, and Phase 10 business
  semantics remain unchanged. Browser zoom, landscape orientation, RTL layout,
  and native safe-area handling are not disabled or replaced with a second UI
  tree.
- Mobile navigation labels now use readable text, wrap instead of truncating,
  and reserve the measured bottom-bar height in the scrollable page. Accessible
  icon actions receive a practical minimum touch area; full-cell calendar hit
  targets retain their existing sizing.
- Calendar event title, type, timing, all-day dates, and timed dates/times now
  have explicit label-to-control associations in both form modes. Focus-ring
  styling remains enabled for those controls.
- Verification: all 1,954 web tests across 168 files pass; workspace
  typecheck, lint, build, and `native:sync:dev` pass. The source audit found no
  click-only `div`/`span`, positive `tabIndex`, images without alt text, or
  unnamed input/select/textarea controls. The `/login` preview was checked at
  320×720, 402×874, 1024×768, and 844×390; fresh screenshots had no browser
  errors. Vite still reports a non-blocking large JavaScript chunk advisory.
- Signed-in screens were not visually checked because the preview browser is
  unauthenticated. VoiceOver, TalkBack, physical system text scaling, and
  physical keyboard/safe-area behavior are **NOT EXECUTABLE IN CURRENT
  ENVIRONMENT**; Xcode, Java, Gradle, adb, and Android SDK are unavailable.
  Automated semantics and browser resizing are not described as device tests.
- Local Verify and API/database suites remain skipped at the user's request.
  Prompt 8 changes no application domain logic or database schema; no
  production setup, store signing, or publishing work was performed.

## Phase 11 adversarial hardening (Prompt 9)

- Native Back, deep links, resource links, shell navigation, and the mobile
  drawer now share the same active-attempt leave guard. Leaving an active
  assessment first saves the latest answers, then asks for confirmation; a
  declined leave stays on the attempt, and approval never submits or starts a
  second attempt.
- File-picker selections are bound to the account, membership, institution,
  and target item active when the picker opened. A result returning after a
  context change is discarded; pending support uploads are aborted and stale
  attachment drafts are cleared. Late content and settings responses cannot
  navigate, render an old file, or show feedback in a newly mounted account
  context.
- Fixed a local realtime reconnection race where an offline-aborted request
  could reject after the online signal stabilized and leave the subscription
  stopped. It now retries the safe read after the abort settles.
- Push remains N/A: `NOTIFICATIONS-PLAN.md` §4 limits delivery to in-app
  notifications; no push provider, permission, token storage, or background
  delivery was added.
- Verification: 1,971 web tests pass across 168 files. The 12-file navigation,
  assessment, realtime, file-picker, content, support, and settings regression
  set passed twice (133 tests per run). Workspace typecheck, lint, and build
  pass; `native:sync:dev`, `db:check`, and the localization candidate audit
  pass. Vite reports a non-fatal 1,003 kB minified JavaScript chunk advisory.
  The `/login` preview renders at 402×874 with no browser errors.
- At the time Prompt 9 was first reviewed, the user had deferred API/database
  tests and no isolated test database was configured. Prompt 10 later authorized
  local development validation and configured a distinct loopback test database;
  the earlier skip is historical, not the current validation status.
- The signed-in UI, VoiceOver/TalkBack, physical picker/share flows, and iOS or
  Android native builds/device behavior remain unverified. Xcode, Java, Gradle,
  adb, and Android SDK tools are unavailable in this workspace. Capacitor sync
  is not a native compile or device test. No production setup or publishing
  work was performed.

## Phase 11 final closure audit (Prompt 10)

- The complete workspace test run passes: API 3,292 tests across 173 files,
  database unit tests 79 across 4 files, database integration tests 487 across
  32 files, and web 1,971 across 168 files (5,829 tests in total). The web suite
  was run with its configured test environment rather than inherited local-app
  settings.
- Workspace typecheck, lint, and build pass. Vite still reports a non-fatal
  1,330 kB minified chunk-size advisory and removable annotation warnings from
  Zod; these do not fail the build.
- Generic database UUID fields use Zod's GUID validation so PostgreSQL UUIDs
  without RFC version/variant bits remain accepted. The idempotency key keeps
  strict UUID validation. No database migration was added.
- The local test database is a separate loopback database and was used for the
  API and database suites. No production database was accessed.
- Earlier checks remain recorded: `db:check` passed with three historical
  journal-order warnings; `db:generate` reported no schema change; native
  development sync and the security scans passed.
- Physical iOS/Android builds, device cookie persistence, VoiceOver/TalkBack,
  and signed-in preview routes remain unverified because the required native
  toolchains/device access are unavailable. Production setup and publishing
  were not performed.
- **Master Architecture comparison: SKIPPED AT THE USER'S DIRECTION.**
  Production-only provider, domain, backup, and rollout decisions remain
  deferred; neither item blocks the next development prompt.
- **PHASE 11 — CLOSED FOR DEVELOPMENT SCOPE.** This is not a claim of
  production readiness or physical-device verification.
