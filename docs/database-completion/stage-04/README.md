# Stage 04 — Row-Level Security Policy Audit (Prompt 14/40)

**Status:** `PROMPT 14/40 — COMPLETE WITHIN VERIFIED LOCAL AUDIT SCOPE`
**Scope:** audit only. No policy, role, grant, migration, or application change was made.
**Environment:** disposable local PostgreSQL 18.4 cluster `p10_role_arch_p14_audit` on `127.0.0.1:65101`, database `education_platform_dev`.

## What this stage contains

| File | Purpose |
|---|---|
| `README.md` | Index, scope, and reading order. |
| `current-rls-baseline.md` | Catalog-established table / policy / privilege baseline. |
| `table-classification-and-exposure.md` | Every application table classified by tenant exposure. |
| `policy-inventory-and-coverage.md` | Every policy, command coverage, roles, permissive/restrictive. |
| `context-and-claims-dependencies.md` | Context functions, claim plane, local plane, fail-closed gates. |
| `privileged-function-rls-interaction.md` | SECURITY DEFINER surface, guards, and RLS interaction. |
| `api-and-worker-access-paths.md` | HTTP request path, tenant middleware, repository/worker paths. |
| `connection-scope-and-request-isolation.md` | Transaction lifetime, pooled-connection scope, owner-pool paths. |
| `isolation-findings-register.md` | Confirmed findings with severity and evidence. |
| `probe-evidence.md` | Controlled positive/negative probes and observed results. |
| `remediation-map.md` | Handoff assignment of every finding to Prompts 15–20. |
| `prompt-15-handoff.md` | Exact continuation contract for Prompt 15. |
| `prompt-14-report.md` | Full Prompt 14 report (54 sections, Arabic summary, final status). |
| `rls-policy-inventory.json` | Machine-readable inventory: 62 tables, 225 policies, privileges. |
| `rls-coverage-matrix.csv` | One row per table: classification, RLS state, command coverage, grants. |

## Baseline in one paragraph

PostgreSQL catalogs independently confirm **62** application tables in `public`, **59** with RLS enabled, **3** intentionally disabled (`roles`, `permissions`, `role_permissions`), **0** with `FORCE ROW LEVEL SECURITY`, and **225** policies: `SELECT 57`, `INSERT 56`, `UPDATE 56`, `DELETE 56`. All 225 are `AS PERMISSIVE`, all target `PUBLIC`, and **0** are restrictive. The policy split is **51 direct-tenant** tables (204 policies), **3 transitive `EXISTS`** tables (12), **2 transitive ownership** tables (8), and **1 identity-self** table (1); `institutions` and `platform_administrators` are RLS-enabled with zero policies. Effective privileges: `education_platform_runtime` **0** table privileges, `education_platform_restricted` and `..._authenticated` **57 SELECT + 56 INSERT/UPDATE/DELETE**, `..._anon` **4 SELECT**, PUBLIC **0**.

## Reading order

1. `current-rls-baseline.md` — what exists.
2. `table-classification-and-exposure.md` — how it is classified.
3. `policy-inventory-and-coverage.md` — how each command is covered.
4. `context-and-claims-dependencies.md` — what the policies depend on.
5. `privileged-function-rls-interaction.md` — the definer surface.
6. `api-and-worker-access-paths.md` + `connection-scope-and-request-isolation.md` — how requests reach the database.
7. `probe-evidence.md` — what was actually exercised.
8. `isolation-findings-register.md` + `remediation-map.md` — what remains.
9. `prompt-14-report.md` — full audit record.

## Explicit non-actions

- No RLS enabled/disabled, no policy created/altered/dropped.
- No grant, revoke, role, ownership, or default-ACL change.
- No migration, ledger, snapshot, or fingerprint change.
- No Claim Bridge, tenant-context, pooling, or application change.
- No production, staging, shared, protected, or unidentified database contact.
- No Git staging, commit, push, reset, checkout, clean, stash, or rebase.
