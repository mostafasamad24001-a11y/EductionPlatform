# Repository cleanup and transfer report

Date: 2026-12-18

## Scope and non-destructive source preservation

The eight supplied archive volumes were joined in numerical order. Python's ZIP CRC test passed for all 151,022 entries. The original upload was not altered. The cleaned deliverable is a new source snapshot, not a modification or rewrite of the original Git history. No remote was contacted, no production or Supabase database was contacted, no file was committed or pushed, and no PostgreSQL cluster was started.

Original archive size: 3,120,556,522 bytes. The original was stored with little/no compression. Most of its size came from dependencies, a local PostgreSQL cluster, and screenshots. 

| Classification | File count | Original uncompressed MiB |
| --- | ---: | ---: |
| reinstallable dependencies | 114,716 | 1,789.80 |
| generated visual review outputs | 1,505 | 481.99 |
| local postgres cluster | 17,724 | 462.48 |
| keep | 2,587 | 108.06 |
| git metadata and historical objects | 40 | 63.16 |
| rebuildable compilation output | 1,993 | 10.10 |
| root debug/test output | 33 | 8.83 |
| local file inventory with machine paths | 1 | 3.87 |
| regenerable native web bundles | 115 | 3.41 |
| relocated branding input | 9 | 0.50 |
| obsolete one-off debugging scratch | 12 | 0.01 |
| local environment and possible secrets | 1 | 0.00 |
| local runtime/cache | 1 | 0.00 |

## What was preserved

- 2,475 retained original files byte-for-byte unchanged; 6 original files intentionally edited as listed below.
- All original source code within API, Web, Shared, and Database source directories; all source test files and database integration test files.
- The package manifests, pinned pnpm lockfile, TypeScript settings, and native Android/iOS project sources.
- All 64 canonical SQL migrations, all migration metadata and snapshots, and the journal. The actual migration source validator loaded 64 migrations successfully; latest: `0064_prompt28_attachment_integrity`.
- All 340 existing files under `docs/database-completion/`, including historical reports, the known unresolved findings and Prompt 29 workload artifacts.
- All original master-plan documents in `attached_assets/`, design references, and text instructions. Only a local-machine file inventory CSV was excluded from that directory.
- Work-in-progress `_tmp_p29*.mjs` scripts in workspace packages were deliberately retained because the current execution is incomplete. These are not certified or production-ready scripts; review their endpoint guards before running them.
- Nine original branding inputs copied byte-for-byte to `assets/branding-source/`; branding preparation script now uses this stable source directory. Runtime branding assets in `apps/web/public/` were unchanged.
- The source test assertions, runtime security controls, application source, and migration files were not modified in this cleanup.

## Intentionally edited original files
- `.github/workflows/ci.yml`
- `.gitignore`
- `package.json`
- `README.md`
- `scripts/local-bootstrap.mjs`
- `scripts/prepare-campus-brand.mjs`

The root build now builds shared and database packages in sequence before API/Web. Typecheck and root test commands prepare the required internal builds. The CI tests job explicitly builds internal packages before provisioning/test commands, so a fresh checkout no longer depends on preexisting local dist output. The bootstrap script uses the same build command. Gitignore was expanded for local credentials, archives, machine data and debug output.

No declared dependency was removed: a dependency can be used through configuration, dynamic imports, native integrations or build tooling, and the fresh registry installation was unavailable. Avoid speculative dependency deletion.

## Exclusions
- Local installed dependencies and package cache; regenerate using the pinned package manager and lockfile.
- Local PostgreSQL binary data, local object storage and credentials; do not copy or commit these. No data was deleted from the supplied archive or user's computer.
- Historical UI visual-review outputs in generated-artifacts (except nine branding source files); the original archive is the backup of these screenshots.
- Regenerable dist and ignored Capacitor web bundles. Preserve native source, regenerate web assets using the validated native configuration and cap sync after a successful web build.
- Old root debug outputs and obsolete one-off scripts (no code/config references identified). Historical reports and database completion evidence retained.
- Git metadata / history (a source snapshot for a fresh, private repository). Original history remains in the uploaded backup. Do not force-push this snapshot over a repository with history.
- Local-machine path CSV and .env. The non-secret example environment template is retained.
- Pattern-based scan found only local/test/example database URL matches in retained text; this is not a guarantee that all sensitive information has been detected. Review before external upload.

## Verification performed

| Verification | Result |
| --- | --- |
| Source ZIP CRC | PASS, all 151,022 entries |
| Canonical migration source validation | PASS, 64 |
| Retained files SHA-256 comparison | PASS (except the six intentional edits) |
| Shared TypeScript build | PASS, exit 0 |
| Database TypeScript build | PASS, exit 0 |
| API TypeScript build | PASS, exit 0 |
| Shared, database, API, web TypeScript checks | PASS, all four exit 0 |
| Fresh offline dependency installation | BLOCKED, exit 1: missing package registry metadata (available pnpm 11.25.0; project pins 9.15.4) |
| Vite production bundling attempt | BLOCKED, exit 1: Windows dependency snapshot lacks @rollup/rollup-linux-x64-gnu |
| Database unit-test startup attempt | BLOCKED, exit 1: same missing Linux native package |
| Full PostgreSQL integration / API regression tests | NOT RUN (no newly verified PostgreSQL instance and fresh install unavailable) |
| Git dry-run with empty local index | PASS, no retained file ignored, no commit/staging/push |

TypeScript builds and checks were executed in a separate temporary validation copy using JavaScript dependencies recovered from the original Windows installation, with internal workspace links pointed at the current cleaned sources. Those temporary dependencies and compiled outputs are NOT included in the deliverable. These checks do not substitute for a clean pinned-manager install, full build or integration runs in the intended environment.

## Roadmap handoff
- Current active work remains Prompt 29/40, Stage 07, last reported 78%; this cleanup does not change its acceptance status.
- Continue remaining workload measurement and analysis using the original plan after importing.
- Prior unresolved trusted database context (Prompt 15), permissions/worker controls, concurrent recovery and earlier verification gaps remain unresolved.
- Prompt 28 accepted within its reported local scope, not a production guarantee.
- The historical final audit is not new implementation evidence.
