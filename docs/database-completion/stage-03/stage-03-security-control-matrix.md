# Stage 03 Security Control Matrix — Final Integrated Verification

**Result classification:** `PASS — LOCALLY VERIFIED` for every applicable mandatory Stage 03 control after the Category B migration-lifecycle correction.
**Non-mandatory boundaries:** provider/hosted behavior is `NOT VERIFIED`; comprehensive RLS/API isolation is `DEFERRED` to Stage 04. Neither is reported as a passing Stage 03 guarantee.
**Evidence prefix:** `C:\Users\Lenovo\AppData\Local\Temp\p13-*`; final catalog file `p13-catalog-audit-dev-postremediation.txt`.

| ID | Expected security behavior | Verification method | Actual result | Evidence / test | Implementation path | Remaining limitation | Blocks closure? |
|---|---|---|---|---|---|---|---|
| S03-01 | Approved role architecture implemented | Catalog `P13-A/B`, provisioning suite | PASS — LOCALLY VERIFIED | 10/10 role architecture; `p13-provision-dev-remediated.txt` | `src/roles/*`, `scripts/prepare-rls-role.ts` | Hosted roles `NOT VERIFIED` | No |
| S03-02 | Role attributes match matrix | `pg_roles` inspection | PASS — LOCALLY VERIFIED | `P13-A`; 2 LOGIN, 5 NOLOGIN app roles | `role-provisioning.ts` | Provider-managed roles untouched | No |
| S03-03 | Membership/escalation boundaries | `pg_auth_members` + real SET ROLE probes | PASS — LOCALLY VERIFIED | `P13-B`, P13-P5/P6/P7; 2 SET-only edges | `runtime-role-membership.ts` | None in local scope | No |
| S03-04 | Database ownership correct | `pg_database` ownership review | PASS — LOCALLY VERIFIED | Fresh DBs owned by designated owner | `local-db-prepare.ts` | Hosted ownership `NOT VERIFIED` | No |
| S03-05 | Application object ownership correct | `pg_class`/`pg_proc` owner counts | PASS — LOCALLY VERIFIED | `P13-E/H`; 62 tables + 69 functions owner-owned | migrations 0000–0055 | Hosted object ownership `NOT VERIFIED` | No |
| S03-06 | Runtime direct privileges absent | Table/function privilege functions + probes | PASS — LOCALLY VERIFIED | `P13-F/G`, P2/P3/P4 | grants/revokes in migrations | None | No |
| S03-07 | Runtime effective least privilege | Restricted SET context catalog + probes | PASS — LOCALLY VERIFIED | `P13-F/G`, P7–P12 | `claim-bridge.ts`, restricted role helpers | 54 overbroad request-role EXECUTE residual documented | No |
| S03-08 | Runtime/migration identity separation | Separate URLs and session identity | PASS — LOCALLY VERIFIED | runtime gate, migration repeat, P13-P1 | `runtime-connection-identity-runbook.md` | Production identities `NOT VERIFIED` | No |
| S03-09 | Restricted runtime authentication verified | Runtime gate identity + P7 | PASS — LOCALLY VERIFIED | identity `education_platform_runtime|postgres.js` | `db/restricted-worker-context.ts` | None locally | No |
| S03-10 | No privileged runtime fallback | Negative config/SET probes | PASS — LOCALLY VERIFIED | P5/P6/P14; fail-closed guards | env/config guards | Hosted pooling behavior `NOT VERIFIED` | No |
| S03-11 | Worker privilege boundaries | Worker guard positive/negative | PASS — LOCALLY VERIFIED | P11 success, P14 SQLSTATE 42501 | 0053/0055 functions | Three retained nuances `NEEDS VERIFICATION` in Stage04 | No |
| S03-12 | Migration ledger protected | Ledger access probes + migration tests | PASS — LOCALLY VERIFIED | P9 SQLSTATE 42501; 9/9 runner; 8/8 validation | `migrate.mjs`, `migration-validation.mjs` | Historical fingerprint unresolved | No |
| S03-13 | Unauthorized schema modification prevented | Runtime/restricted DDL probes | PASS — LOCALLY VERIFIED | P4/P10 SQLSTATE 42501; 14/14 focused | 0054 hardening | Provider schema behavior `NOT VERIFIED` | No |
| S03-14 | Unauthorized role modification prevented | Role membership/creation negative tests | PASS — LOCALLY VERIFIED | role architecture suite 10/10; sentinel preserved | `role-provisioning.ts` | Hosted role restrictions `NOT VERIFIED` | No |
| S03-15 | Application-owned PUBLIC privileges hardened | PUBLIC ACL inventory | PASS — LOCALLY VERIFIED | `P13-G/H/N`; 0 PUBLIC EXECUTE | 0054, `public-privilege-audit.md` | Provider defaults `NOT VERIFIED` | No |
| S03-16 | Default privilege security | `pg_default_acl` + 0055 replay | PASS — LOCALLY VERIFIED | `P13-J`; 4 rows, 0 PUBLIC entries | 0054 default policy | Hosted default ACLs `NOT VERIFIED` | No |
| S03-17 | Future object security | Post-0054 function creation with 0 PUBLIC EXECUTE | PASS — LOCALLY VERIFIED | Fresh 55-migration replay; `P13-H` | 0054 before 0055 | Future provider objects `NOT VERIFIED` | No |
| S03-18 | Privileged function inventory complete | Full 69-function catalog | PASS — LOCALLY VERIFIED | `P13-H/I`; 68 + 1 | `privileged-function-inventory.md` | None locally | No |
| S03-19 | SECURITY DEFINER ownership correct | Owner and mode catalog | PASS — LOCALLY VERIFIED | 57 definer, 0 wrong owner | 0000–0055 | Hosted ownership `NOT VERIFIED` | No |
| S03-20 | Function execution permissions correct | EXECUTE ACL per function | PASS — LOCALLY VERIFIED | `P13-I`; 0 PUBLIC/0 runtime direct; 68 restricted | 0053/0054/0055 | 54 overbroad request grants documented | No |
| S03-21 | Trusted function `search_path` | `proconfig` inspection | PASS — LOCALLY VERIFIED | `P13-H/I`; 69/69 pinned | function definitions | None | No |
| S03-22 | Privileged dynamic SQL safety | Stored-body review | PASS — LOCALLY VERIFIED | 0 dynamic SQL / unsafe identifiers | all function bodies | None | No |
| S03-23 | Indirect privilege boundaries | Integrated path review + probes | PASS — LOCALLY VERIFIED | `integrated-database-security-verification.md` J | multiple | Comprehensive RLS Stage04 | No |
| S03-24 | Existing authorization preserved | Full API/DB integration gates | PASS — LOCALLY VERIFIED | API 3497/3497; DB 515/515 | unchanged app authorization | Stage04 still required for full isolation | No |
| S03-25 | Existing RLS preserved | RLS structure/trigger comparison | PASS — LOCALLY VERIFIED | `P13-K/L`; 59 RLS, 0 FORCE, policies unchanged | migrations 0022–0055 | Provider RLS `NOT VERIFIED`; Stage04 comprehensive work | No |
| S03-26 | Provisioning repeatability | First/second/third provisioning | PASS — LOCALLY VERIFIED | first 3 roles/1 membership; repeat 0/0; final catalog stable | `role-provisioning.ts` | Hosted provisioning `NOT VERIFIED` | No |
| S03-27 | Privilege drift handling | Repeat reconciliation + catalog snapshot | PASS — LOCALLY VERIFIED | `p13-provision-*-remediated.txt`; no drift after gates | `prepare-rls-role.ts` | Unauthorized drift rejection tests in role suite | No |
| S03-28 | Migration compatibility | Fresh replay, repeat, upgrade, validation | PASS — LOCALLY VERIFIED | 55/0 then 0/55; 9/9, 1/1, 8/8; Category B fix rerun | 0055 conditional grant fix | Historical fingerprint unresolved | No |
| S03-29 | Full regression and quality gates | All repository-standard gates | PASS — LOCALLY VERIFIED | 14, 10, 9, 1, 8, 515, 113, 3497, 2085, 16, 9; typecheck/lint/build/db:check; `git diff --check` exit 0 | repository scripts | No formatter script configured; three known `db:check` warnings retained | No |
| S03-30 | Protected environment isolation | Marked disposable cluster verification | PASS — LOCALLY VERIFIED | `P13-O`; 180004, `p10_role_arch_p13_final`; no protected DB access | temp cluster markers | Production remains separate | No |

## Mandatory-control decision

All 30 applicable mandatory Stage 03 controls pass within the verified local scope. Provider/managed-object behavior and comprehensive Stage 04 RLS/API isolation are explicitly outside this stage's local guarantee and are recorded in `stage-03-exceptions-and-production-dependencies.md`; they are not silently marked as passing.
