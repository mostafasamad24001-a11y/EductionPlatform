# Release Checklist

Ordered release gates per plan §33/§51. Work top to bottom; every gate must
pass (or carry a recorded disposition where explicitly allowed) before a
release candidate can be considered. No gate may be skipped or reordered for
convenience.

Record for each run:

```
Date:
Operator:
Artifact / revision (commit):
CI evidence (run ids):            <- required, see gate 12
Release candidate verdict:        <- see docs/release-process.md
```

## Gates

### 1. Toolchain pinned and install reproducible

- [ ] `node -v` matches [`.nvmrc`](../.nvmrc).
- [ ] `pnpm -v` matches root `packageManager` (Corepack; `corepack enable`).
- [ ] `pnpm install --frozen-lockfile` exits `0` (lockfile unchanged).

### 2. Static gates green

- [ ] `pnpm run typecheck` exits `0`.
- [ ] `pnpm run lint` exits `0`.
- [ ] `pnpm run build` exits `0`.

### 3. Frozen test suites green (canonical order)

- [ ] `pnpm test` exits `0` — API suite, then database suite, then web suite, run in that order, never concurrently.

Pass counts must not fall below the recorded baseline in the latest closure report. Counts are not embedded here; read the baseline from the plan / most recent closure report and record the numbers you observed in this run's entry.

### 4. Schema gates clean

- [ ] `pnpm run db:check` exits `0`.
- [ ] `pnpm run db:generate` reports no schema changes and produces **no** new file under `packages/database/drizzle`.

### 5. Migration journal check

- [ ] At the current repository baseline, `packages/database/drizzle/meta/_journal.json` has **47** entries, latest tag `0047_assignment_attachments_rls`. Re-derive this inventory for each release candidate.
- [ ] No unexpected migration file, snapshot, or journal entry exists. A new migration may only exist if a reviewed schema change intentionally produced it.
- [ ] Against the target database, a no-op `db:migrate` must report `0 applied` and a skipped count matching the exact release journal (47 at this baseline), and the verification queries in `docs/deployment.md` section 4.3 must pass.

### 6. Permission sentinels

- [ ] `permissions` = **31**.
- [ ] `role_permissions` = **58** (student 12 / teacher 19 / admin 27).
- [ ] At the current restored development baseline, public tables = **62**.
- [ ] At that baseline, RLS-enabled public tables = **59**; verify actual table ownership/policy state and do not infer counts for a different release.

(Enforced live by the database suite; re-derive after any future permission or migration change — never hardcode these numbers forward.)

### 7. Dependency-audit disposition recorded (plan §31/§58)

- [ ] Latest CI `pnpm audit` step output reviewed (reporting step, non-blocking).
- [ ] **0 critical** — hard gate; any critical finding blocks the release.
- [ ] Each high/moderate finding has an explicit disposition note: `upgrade-now` / `accepted-with-rationale` / `not-on-runtime-path`.
- [ ] Dispositions recorded in this run's entry below.

```
Audit dispositions — local validation on 2026-11-03; remote CI output not reviewed:
- 3 moderate findings; 0 critical, high, or low findings.
- `glob@13.0.6` (GHSA-3g3m-2fjr-6pw4): transitive through Fastify Swagger UI/static and Capacitor CLI. The fix requires `glob` 14.0.2, a major update. The static-file pattern is fixed by the application and is not request-controlled; the Capacitor CLI path is development tooling. Accepted with rationale; no compatible patch-level upgrade was available.
- `minimatch` (GHSA-g3hv-75wg-m249): transitive versions include the glob and ESLint chains. The fix requires 11.0.1, a major update; the ESLint path is development-only. Accepted with rationale; no compatible patch-level upgrade was available.
- Recheck the latest actual CI audit and dependency compatibility before release.
```

### 8. Environment contract reviewed for the target deployment (plan §38)

- [ ] Key table in `docs/deployment.md` section 2 reviewed against the target environment.
- [ ] `NODE_ENV=production` set for the API host.
- [ ] Production-required keys present: `API_CORS_ORIGIN` (valid http(s) origin, matching the deployed web origin exactly), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`.
- [ ] `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` set for the web build.
- [ ] Test-only guards (`TEST_DATABASE_URL`, `DB_TEST_CONFIRMATION`) **unset** in production.

### 9. Backup requirement satisfied (plan §26/§48)

- [ ] A backup taken before the first migration run of this release exists — see `docs/database-backup-restore.md` section 2.
- [ ] Restore drill completed and recorded (date, operator, sentinel results) in that document.

### 10. Post-deployment smoke exit 0 (plan §50)

- [ ] `SMOKE_API_BASE_URL` (required) and optionally `SMOKE_WEB_URL` set; `node scripts/smoke.mjs` exits `0`.
- [ ] Read-only contract respected (no writes, no credentials, no database access).

### 11. Documentation link check

- [ ] Every relative link in `README.md` and `docs/*.md` resolves to an existing file.
- [ ] No volatile metrics (test totals) embedded in living documentation.
- [ ] Worktree free of secrets: `.env` untracked and git-ignored; no credential values in any document.

### 12. Remote CI evidence — TWO consecutive green runs (plan §67)

- [ ] Run 1 of `.github/workflows/ci.yml` green (both jobs: static + tests).
- [ ] Run 2 of `.github/workflows/ci.yml` green (flake check, same branch).

**CURRENT STATE: OUTSTANDING — no remote run exists. Local CI-equivalent gates pass, but they are not a substitute. This gate is mandatory and unchecked.**

### 13. Closure record present

- [ ] Closure report for the current phase exists at the repository root and its verification block passes.
- [ ] Any blocker listed there is reconciled in the release entry.

## Version / build-number policy (plan §62)

- All workspace packages remain `0.1.0`; the health endpoint's `version:"0.1.0"` must stay truthful (its test is a gate).
- Phase 13 Prompt 3 uses `0.1.0` as the repository release-candidate version, sourced from the root package and API metadata. iOS `MARKETING_VERSION` and Android `versionName` must match it.
- The repository build-number candidates are iOS `CURRENT_PROJECT_VERSION=1` and Android `versionCode=1`. They are positive and internally valid, but the prior App Store / Play build history is unknown; verify the actual store records and choose a higher unused number before upload. These values are not a claim of store acceptance.
- The previously released public/store version is unknown. Using the existing source version `0.1.0` does not assert that this is the first release or that either store has never seen it.
- No version tag is created here. The exact release artifact remains the validated HEAD plus its worktree delta and version/build metadata.

## Release-candidate definition

A release candidate exists only when **every** gate above is checked, including
gate 12. See [`release-process.md`](release-process.md) for the flow, failure
handling, and the current status.

## Phase 13 Prompt 3 repository handoff

The product version source is the root workspace package (`0.1.0`). The public
display name remains `Education Template`; the Capacitor app ID, iOS bundle ID,
Android namespace/application ID, and native URL scheme remain
`com.educationtemplate.mobile`. Native product versions are aligned to `0.1.0`.
The app build numbers are repository candidates only (`1` on each platform);
external store history must be checked before an actual upload.

The production environment contract is frozen at the repository level, not
provisioned: production API/Supabase/database origins and credentials are not
assigned here, and required production configuration must continue to fail
closed rather than fall back to development. Signing credentials, provider
console configuration, domains, DNS/TLS, store records, and publication remain
deferred external work.

The successful workspace build is a development-configured build, not a
release artifact: its generated web bundle contains a loopback host literal.
No production web bundle is certified by Prompt 3. Prompt 4 must build with the
actual authorized HTTPS API and hosted-auth values, then verify that the
resulting web/native assets contain no loopback or preview origins. Do not
substitute example URLs or reuse the workspace preview host.

The technical privacy inventory is limited to source-backed processing:
account/profile and institution membership; enrollment and academic records;
grades, attendance, assignments/submissions, and assessment attempts/answers;
private files, support messages, in-app notifications, and operational/security
logs. No push device token is present. The checked dependency/source inventory
has no ads, cross-app tracking, analytics, or crash-reporting SDK. These are
technical facts only, not store-policy or legal answers.

Permission matrix: the Android source manifest declares `INTERNET` only; no
camera, photo-library, microphone, location, notification, or broad-storage
permission appears in the app manifest. Verify the merged release manifest
with Android tooling before signing. The iOS source has no corresponding
usage-description strings or push entitlement. Its privacy manifest declares
`NSPrivacyAccessedAPICategoryFileTimestamp` with reason `C617.1`; validate it
with final macOS tooling before submission. File selection uses the OS
document picker and does not justify broad media/storage access.

The iOS 1024×1024 icon, Android launcher/adaptive icons, and native splash
resources exist. Store screenshots, store-listing media, privacy/support URLs,
age/content declarations, actual store records, provider-console callbacks, and
store build-number history are not supplied and remain manual/external gates.
There is no PWA manifest or service worker, so PWA install/offline checks are
not applicable. AASA/assetlinks are not configured: only the app's custom
scheme is source-backed, and no production domain or release signing identity
has been selected.

The executable manual test matrix is in
[`manual-qa-plan.md`](manual-qa-plan.md). Web/device manual QA, store screenshots,
production-bundle verification, remote CI evidence, release signing, native
platform builds, and deployment smoke remain pending for the later authorized
execution stage. Master Architecture/Articulator comparison is intentionally
skipped at the user's direction.
