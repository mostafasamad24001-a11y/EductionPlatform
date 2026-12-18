# Release Manual QA Plan

This is the executable manual test plan for the Phase 13 release-candidate
execution. It complements, but does not replace, automated tests. Do not use
real student, staff, or production data. Use designated non-production test
accounts and record the build, device/browser, result, and a sanitized issue
reference for every run.

## Run record

```text
Candidate version/build:
Commit and worktree state:
Environment:
Tester and date:
Test account set (non-production):
```

For each case, record `PASS`, `FAIL`, `BLOCKED`, or `N/A`, plus a short note.
Never paste passwords, tokens, private student data, or signed file URLs into
the record.

## Web browser and viewport matrix

Run at least one current supported release of Chrome, Firefox, and Edge on
desktop, and Safari on macOS/iOS when available. Check each role-specific case
at a desktop width (1440 px), tablet widths (768 and 1024 px), and phone widths
(320 and 402 px). Use current browser versions at execution time and record
their exact versions.

For each representative viewport, verify:

- Home, nested route refresh, back/forward navigation, and no horizontal
  overflow.
- Login, logout, refresh, session expiry, password reset, and account
  activation with designated test identities.
- Student, Teacher, Tenant Admin, and Platform Admin only see their permitted
  navigation and data; repeat one representative denied route for each role.
- Arabic/RTL navigation, forms, tables, dialogs, calendar, reports, and
  authentication; switch to English and verify layout direction changes.
- Keyboard-only operation, visible focus, browser zoom, large text, and one
  screen-reader spot check where available.

## Core application workflows

Use a non-production dataset and check the expected role boundary at every
step:

- Student: dashboard, enrolled offering, assignment details/submission,
  available assessment and prior attempt, released grades only, own
  attendance, calendar, in-app notifications, support request, and any
  permitted reports.
- Teacher: managed offering, assignment workflow, assessment workflow,
  attendance entry/edit, grade edit/release, and any permitted reports.
- Tenant Admin: institution settings and tenant-scoped management; confirm a
  second tenant's records remain inaccessible.
- Platform Admin: platform operations view and the role-specific authorization
  boundary; verify a denied route only where the current permission contract
  defines one.
- Files: upload one allowed PDF and another supported file, reject an invalid
  type and over-limit file, try a duplicate and Arabic filename, cancel an
  upload, and download/open/share an authorized private file.
- Assessment: start, answer, background/resume, timer, submit, uncertain
  network response, and final state. Confirm answers/keys are not exposed
  before their permitted release.
- Grades and attendance: verify unpublished grades stay hidden, zero differs
  from missing, edits persist, and missing attendance follows the product's
  existing semantics.
- Reports: filters, historical academic year, export, Arabic/RTL output, and a
  representative large supported dataset.
- Notifications and support: read/unread and destination routing, stale
  destination behavior, requester/staff separation, attachments, and internal
  notes visibility.

## Native device matrix

Execute only on devices/simulators actually available; record OS version and
form factor. Aim for a small/standard iPhone, a large iPhone, iPad portrait and
landscape/split view, one Android phone, and an Android tablet if supported.
Also record at least one Android API level below the current target when
practical.

On each available device verify cold start, login/logout, session refresh,
safe areas, keyboard, rotation/resizing, background/resume, network loss and
recovery, system Back/navigation, file picker, download/share sheet, and
large-text layout. Test VoiceOver and TalkBack on real devices where available.
Test deep-link parsing and external-browser return with non-production
callbacks. Do not claim physical-device or assistive-technology coverage from
static checks.

Push is `N/A`: the repository's frozen scope is in-app notifications only.
Universal Links/App Links are not configured with a production domain and
remain deferred until the domain and signing identities exist.

## Release-specific and external checks

- Install the unsigned/signed candidate as applicable on supported test
  devices; verify app identifier, display name, version, build number, icon,
  and launch screen. Update from an earlier release only if an actual prior
  release artifact is supplied; otherwise record `N/A — no prior artifact
  supplied`.
- Run the production web/API smoke checklist only against a deliberately
  configured non-production release-candidate environment. Do not point it at
  the development database or a live production service.
- Verify OAuth provider success, cancel, denial, callback, logout, and relogin
  only after the real provider consoles and test accounts are configured.
- Verify AASA/assetlinks and push only if these capabilities are later enabled
  from a source-backed requirement. Do not create placeholder domains or
  fingerprints.
- Capture store screenshots and complete store listings only after the
  product's final store-facing brand and real store records are supplied.
- Check TLS, CORS, cookies, CSP, health/readiness, file access, and rollback
  handoff on the selected deployment target before any live cutover.

## Current limitations

The project has no PWA manifest or service worker; PWA install/offline checks
are `N/A`. Physical iOS/macOS signing, Xcode archive, Android SDK/Gradle
release packaging, store consoles, real OAuth providers, production hosting,
DNS/TLS, and physical devices require external setup and are not asserted as
passed by this plan.
