# Stage 03 Exceptions and Production Dependencies

**Classification:** `DOCUMENTED` residuals, `DEFERRED` Stage 04 work, `NOT VERIFIED` provider/production dependencies.
**Production verification ledger:** `0/19 — NOT APPROVED` (unchanged).

## 1. Retained privilege exceptions

| Exception | Boundary | Justification | Classification |
|---|---|---|---|
| Database CONNECT for PUBLIC/request roles | Login/session only; object authorization enforced separately | Required PostgreSQL infrastructure; no data access by itself | `LOCALLY VERIFIED`, retained |
| Database TEMPORARY for PUBLIC/request roles | Session workfiles only; no application table access | Required PostgreSQL infrastructure | `LOCALLY VERIFIED`, retained |
| `public` schema USAGE, no CREATE | Schema visibility in supported PG18 | Required infrastructure; no object creation | `LOCALLY VERIFIED`, retained |
| `public.academic_year_lifecycle_status` enum USAGE | Implicit domain type default | Legitimate domain column type; no data bypass | `LOCALLY VERIFIED`; hosted behavior `NOT VERIFIED` |
| EXECUTE on 68/68 `app_security` functions for request roles | 14 helpers required by RLS/claim paths; 54 additional grants retained | Fail-closed guards reduce but do not eliminate direct-RPC exposure; forward narrowing requires separate authorization | `DOCUMENTED` residual; not remediated in Prompt 13 |
| Owner database/schema CREATE | Derived from designated object ownership | Not available to runtime, migrator login directly, request roles, or PUBLIC | `LOCALLY VERIFIED`, retained |
| Synthetic `auth.users` fixture | Local disposable clusters only | Required for migration FK validation; not hosted evidence | `LOCALLY VERIFIED`, synthetic |

No application-owned PUBLIC privilege on tables, sequences, functions, restricted schemas, or the migration ledger is retained.

## 2. Category B correction applied during Prompt 13

- Initial fresh role-architecture replay failed at `0055_due_work_materialization_access` with SQLSTATE `42704` because seven grants named the cluster-level role `education_platform_restricted` before the approved provisioning contract creates it.
- Classification: `Category B — narrow Stage 03 implementation defect` (migration-lifecycle/privilege-reconciliation behavior), not a new architecture and not a historical migration edit.
- Correction: the seven grants were wrapped in a conditional `DO` block that applies them when the role exists and permits fresh replay when it does not, matching the established 0054 pattern. Final grants remain 68/68 for restricted/authenticated and 0 PUBLIC/0 runtime direct.
- File SHA-256: `851C2F2C…3704` → `A0DFA207…30E4`.
- All affected gates were rerun and passed: role architecture 10/10, fresh migration 55/0, repeat 0/55, focused 14/14, migration 9/9 + 1/1 + 8/8, DB integration 515/515, DB unit 113/113, API 3497/3497, web 2085/2085, OpenAPI 16/16, readiness 9/9, typecheck/lint/build/`db:check`, runtime gate, catalog drift audit.

## 3. Deferred work

- `DEFERRED`: comprehensive Stage 04 RLS and API integration verification, including cross-user/cross-tenant isolation.
- `NEEDS VERIFICATION` carried to Stage 04: `due_work_materialize_reminder` tenant-tie, `due_work_retry_snapshot` claim-token placement in `LEFT JOIN`, `self_application_user_id()` bare GUC branch.
- `DOCUMENTED`: forward-only narrowing of the 54 overbroad request-role EXECUTE grants.
- No Stage 04 implementation, RLS policy redesign, or API authorization redesign was performed in Prompt 13.

## 4. Provider-specific dependencies

| Dependency | Status |
|---|---|
| Hosted Supabase PostgreSQL version and role inventory | `NOT VERIFIED` |
| Provider-managed schemas, roles, default privileges, and ownership restrictions | `NOT VERIFIED`; untouched |
| Extension-owned objects and extension privilege behavior | `NOT VERIFIED`; untouched |
| Connection pooling / transaction-mode behavior | `NOT VERIFIED`; direct session-mode required by migration runner |
| Hosted RLS behavior with provider roles | `NOT VERIFIED` |
| Hosted secrets and connection identity configuration | Owner action required |
| Provider retry/reconciliation identity | `NOT VERIFIED` |
| `infra/supabase/readiness-manifest.json` stale wording and local-only step | `DOCUMENTED`; not a production runbook |

## 5. Production verification dependencies

All 19 Stage 02 production checks remain incomplete. Classification required before any future authorization:

| Category | Classification |
|---|---|
| Hosted PostgreSQL version, roles, schemas, extensions, ownership, default ACLs | `PRODUCTION VERIFICATION REQUIRED` |
| Runtime/migration/worker identity configuration and secret handling | `OWNER ACTION REQUIRED` |
| Production object ownership, memberships, ACLs, functions, RLS behavior | `PRODUCTION VERIFICATION REQUIRED` |
| Controlled deployment/rollback and connection-pool compatibility | `BLOCKED` until owner authorizes hosted verification |
| Local placeholder configuration | `NOT APPLICABLE` to production |
| Historical fingerprint exception | `BLOCKED` / `NOT APPROVED` for affected database upgrade |

No real Supabase URL, production credential, hosted configuration change, or production database access was requested or used.

## 6. Historical migration exception

- Fingerprint `5c39213f6e4d9cf4993836eb97088ae717df5ca1d4b1dca846583ebb562dcd8b` remains provenance-unresolved.
- Final local ledger: 55 rows, 0 unknown fingerprint rows.
- Preserved Prompt 08 historical databases, snapshots, migration files, fingerprints, ledger rows, and prior reports were not modified.
- The affected historical database remains `NOT APPROVED FOR UPGRADE`.

## 7. Known warnings

- `db:check` passed with three pre-existing timestamp-order warnings for `0030`, `0043`, and `0045`.
- pnpm emitted an ignored `pnpm.overrides` warning and `No projects matched the filters` noise while still executing workspace scripts.
- Vite emitted a chunk-size warning during production build.
- No secret or connection credential was logged.

## 8. Remaining blockers and owner actions

- Stage 03 blockers after the Category B correction: **none within the verified local scope**.
- Production readiness blockers: all 19 checks remain `NOT VERIFIED`; owner must authorize and perform hosted verification before any deployment claim.
- Owner must decide whether to authorize a separate forward-only narrowing of the 54 retained request-role EXECUTE grants.
- Owner must keep the affected historical database upgrade unapproved until fingerprint provenance is established.
- No manual action is required to start Stage 04 documentation/handoff; Stage 04 implementation itself is not authorized by this document.
