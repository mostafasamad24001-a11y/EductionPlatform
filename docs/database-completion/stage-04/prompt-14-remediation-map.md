# Prompt 14 Remediation Map (Updated 2026-12-04)

Source of truth for assignments: `isolation-findings-register.md` (plus 2026-12-04 closeout verification).

| Finding | Severity | Evidence (2026-12-04 closeout) | Assigned prompt | Status |
|---|---|---|---|---|
| F-01 anon SELECT on `platform_administrators` | MEDIUM | privilege matrix / prior probes + preserved register | Prompt 15 | OPEN |
| F-02 anon SELECT on `application_users` | MEDIUM | privilege matrix / prior probes + preserved register | Prompt 15 | OPEN |
| F-03 `institutions` RLS-enabled zero policies (intentional) | LOW | catalog: RLS enabled, 0 policies | Prompt 16 | OPEN (confirm intent) |
| F-04 `platform_administrators` RLS-enabled zero policies (intentional) | LOW | catalog: RLS enabled, 0 policies | Prompt 16 | OPEN (confirm intent) |
| F-05 RLS-disabled catalogs depend on privilege denial | MEDIUM | roles/permissions/role_permissions no RLS; owner-only grants | Prompt 17 | OPEN |
| F-06 45 direct-tenant tables lack DB-level PK/unique on institution_id; RLS-only consistency | MEDIUM | prior catalog audit; unchanged schema | Prompt 17 | OPEN |
| F-07 overbroad EXECUTE grants on app_security to request roles | LOW | authenticated/anon EXECUTE 68/68, runtime 0, restricted 68, PUBLIC 0 | Prompt 18 | OPEN (documented exception) |
| F-08 runtime has zero direct table privileges | LOW | runtime table grants 0 | Prompt 18 | OPEN (control) |
| F-09 long-lived request transaction boundary | LOW | code inspection (request-db-lifecycle) | Prompt 19 | OPEN |
| F-10 single-column vs composite FK tenant edges | LOW | prior FK audit | Prompt 17 | OPEN |
| F-11 all 225 policies target PUBLIC | LOW | pg_policies | Prompt 18 | OPEN |
| F-12 GUC-writer impersonation trust boundary (restricted session) | MEDIUM | GUC mismatch/malformed/cross-user probes fail closed; but arbitrary GUCs writable in restricted session | Prompt 19 | OPEN |
| F-13 `due_work_materialize_reminder` accepts unvalidated institution/recipient binding | LOW | source 0055 + focused probe (stale path) | Prompt 20 | OPEN (confirmed) |
| F-14 `due_work_retry_snapshot` claim token in LEFT JOIN / not WHERE predicate | LOW | source 0053 + focused probe; base intent row selectable by id while token only gates joins | Prompt 20 | OPEN (confirmed) |
| F-15 restricted no SELECT on institutions/platform_administrators | LOW | 42501 on institutions select probe; no table grants | Prompt 16 | OPEN (intentional) |
| F-16 roles/permissions/role_permissions RLS-disabled intentional | LOW | catalog + grants | Prompt 16 | OPEN (confirm) |

## Non-assigned but recorded
- 54 overbroad request-role EXECUTE grants: same risk surface as F-07; tracked under Prompt 18.
- FORCE RLS not enabled (0 tables): hardening consideration, not a new defect; evaluate under Prompt 18/17.
