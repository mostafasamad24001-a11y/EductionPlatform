# Prompt 14 -> Prompt 15 Handoff (Updated 2026-12-04)

## Preconditions satisfied
- Disposable marked cluster verified: `127.0.0.1:52551`, PG 18.4, DB `education_platform_test`, 55/55 migrations applied and re-run skipped 55/55.
- Real integration baseline: 37 files / 515 tests passed / 0 failed / 0 skipped (log `C:\Users\Lenovo\AppData\Local\Temp\p14-dbtest-full-afterfix-20261204.txt`).
- SCRAM auth verified for runtime/migrator correct+wrong credentials; runtime can SET LOCAL ROLE only to `education_platform_restricted` (not owner/migrator). Membership options verified.

## What Prompt 15 must handle
- F-01 (MEDIUM): anon SELECT grant on `platform_administrators` (RLS returns zero under context but grant surface exists).
- F-02 (MEDIUM): anon SELECT grant on `application_users` (same).

## Must preserve
- RLS/privilege hardening, no weakening of production auth, no historical migration edits.
- Guarded migration/role provisioning flow.
- Existing passing 515/515 baseline.

## Evidence
- `docs/database-completion/stage-04/prompt-14-closeout-2026-12-04.md`
- `docs/database-completion/stage-04/isolation-findings-register.md` (2026-12-04 addendum)
- `docs/database-completion/stage-04/prompt-14-remediation-map.md`
