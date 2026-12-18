# Stage 04 Security Closure Register (Prompt 20 consolidation)

Status date: 2026-12-06 (disposable PostgreSQL `127.0.0.1:52551`, DB `education_platform_test`, PG 18.4). No production/Supabase. No historical migrations rewritten.

## Legend
- **Implemented+Verified**: code/migration change exists and was executed/verified by cited tests/probes.
- **Partially implemented**: mitigation exists but requirement not fully closed.
- **Unimplemented/Open**: no closing implementation/evidence.

## Prompt 20 scope (this pass)
| Item | Status | Evidence / note |
|---|---|---|
| F-13 wrong-institution / recipient/actor binding in `app_security.due_work_materialize_reminder` | Implemented+Verified | Forward-only `0057_worker_function_binding_hardening.sql` (applied). Function now fails closed (`stale`) when locked schedule institution != claimed institution; rejects recipient/actor membership outside claimed institution (`42501`). Live probe returned `stale|t` for wrong institution. Regression: `apps/api/src/modules/notification-delivery/due-work-least-privilege.db.test.ts` "F-13..." PASS. |
| F-14 retry snapshot leak on stale/missing claim token | Implemented+Verified | `0057` requires `intent.lease_token = claim_token` in WHERE for `due_work_retry_snapshot`; stale/missing token returns no rows. Live probe as `education_platform_restricted` returned `0`. Regression test "F-14..." PASS. |
| Worker function authz/tenant/operational boundaries (affected functions) | Implemented+Verified (affected scope) | Role gate `due_work_assert_worker_role()` retained (SECURITY DEFINER). Positive restricted-role path and negative no-role/direct-DML denial verified by `due-work-least-privilege.db.test.ts` (4 tests PASS). |
| Request tx lifecycle / mock compatibility preserves mandatory real-app tx enforcement | Implemented+Verified (focused) | `apps/api/src/lib/db/request-db-lifecycle.ts` uses real `rootDatabase.transaction()` when available (mandatory real path); mock-only fallback used only when `transaction` absent (test compatibility), no rollback control-flow injected into mock route logic. Real-PG lifecycle regressions PASS (`request-db-lifecycle.live-db.test.ts`, 5 tests) including commit/rollback/cancel/error cleanup, physical connection reuse, concurrent isolation. |
| Migration verification | Implemented+Verified | `db:migrate` apply PASS exit 0 (`1 applied, 56 skipped`); rerun PASS exit 0 (`0 applied, 57 skipped`). |
| Focused DB security/RLS/identity/privilege regressions | Verified (focused) | `database` vitest DB config focused pack PASS: 6 files / 101 tests exit 0 (`migrate-runner`, `migration-upgrade-recheck`, `postgrest-claim-compatibility`, `database-security-context`, `direct-tenant-rls`, `global-identity-security`). |
| Full DB integration suite after 0057/count updates | Partially verified / not rerun to completion | A full `db:test` run was started but interrupted after early count-expectation failures caused by 0057 addition; those expectations were fixed and focused DB pack passed. Full `db:test` was **not** rerun to completion after fixes. |
| Full API suite regression after recent corrections | Unresolved | Prior collected baseline (before this pass's focused fix verification): exit 1, 40 failed files / 648 failed / 2854 passed / 3502 tests. One confirmed root cause (`rootDatabase.transaction is not a function`) fixed; representative affected tests now PASS (`local-auth.routes.test.ts` 19/19, `subject.routes.http.integration.test.ts` 17/17). Full API suite not rerun. |

## Unresolved Stage 04 requirements (must remain explicit)
| Requirement / Finding | Status | Required closure action |
|---|---|---|
| Prompt 15: independently enforced trusted database context (mutable GUC / forged `request.jwt.claims` can establish trusted tenant access) | **Open / Critical** | Implement DB-enforced trusted context not forgeable by raw restricted SQL/session GUCs; add real forgery/coherent-substitution regression tests; prove fail-closed behavior. |
| Prompt 16: remaining trusted-context dependency | **Open (depends on Prompt 15)** | Re-verify claim bridge / tenant isolation once Prompt 15 trust boundary is independently enforced; remove/contain GUC-forgeable trust assumptions. |
| Prompt 18 F-07 excessive EXECUTE grants (overbroad request-role surface) | **Open** | Least-privilege EXECUTE surface audit + forward-only REVOKE/GRANT migration; regressions proving denied unauthorized calls. |
| Prompt 18 F-11 policy role targeting (`PUBLIC` policies) | **Open** | Forward-only migration to explicit role-targeted policies where required; preserve RLS semantics; regressions. |
| Prompt 18 FORCE RLS decision | **Open** | Table-by-table FORCE RLS decision with ownership/privilege evidence; forward-only migration only where safe/required; tests. |
| Prompt 18 identity/bootstrap/membership/platform-admin separation | **Open** | Complete secure identity init, membership validation, institution switching, platform-admin vs institution-admin authorization boundaries; real API+DB integration tests. |
| Prompt 19 F-09 long-lived request transaction boundary | **Open** | Redesign/limit request transaction scope per architecture; prove no long-lived tx hazard while preserving cleanup/atomicity. |
| Prompt 19 F-12 GUC-writer impersonation trust boundary | **Partially mitigated / Open** | Worker path cleanup added; DB-level mechanism preventing arbitrary in-session GUC/claim forgery still missing (ties to Prompt 15). |
| Prompt 19 remaining worker authorization/provenance/retry authorization end-to-end | **Partially implemented** | Add end-to-end worker integration tests for job authorization/provenance/retry authorization and full lifecycle. |
| Full API regression verification after recent corrections | **Open** | Run scoped failing groups then full `pnpm --filter @education-template/api test` on disposable env; fix confirmed regressions only. |
| F-06 / F-10 (service-role privilege posture / overbroad grants) | **Transferred** | Formally transferred to Stage 05 Prompts 21–25 (`prompt-17-f06-f10-stage-05-transfer.md`); not remediated in Stage 04. |

## Stage 04 acceptance
Stage 04 **NOT complete**. Critical/unresolved security items remain (Prompt 15 trust boundary, F-07/F-09/F-11/F-12, Prompt 18 identity/admin scope, full API regression confirmation). Prompt 20 applicable fixes for F-13/F-14 are implemented and verified on disposable PostgreSQL.
