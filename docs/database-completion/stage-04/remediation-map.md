# Remediation Map — Findings Assignment to Prompts 15–20

**Prompt:** 14/40\n**Purpose:** Every confirmed finding from the isolation register is assigned to the Prompt that will address it. No finding is resolved, weakened, or suppressed in this prompt. This map is read-only for Prompt 14; Prompts 15–20 will each act on their assigned findings.

## Assignment Table

| Finding | Prompt | Severity | Action class |
|---|---|---|---|
| F-01: Anon SELECT on platform_administrators | Prompt 15 | MEDIUM | Review / document anon privilege surface |
| F-02: Anon SELECT on application_users | Prompt 15 | MEDIUM | Review / document anon privilege surface |
| F-03: institutions RLS-enabled zero policies | Prompt 16 | LOW | Document intentional ENABLED_NO_POLICY state |
| F-04: platform_administrators RLS-enabled zero policies | Prompt 16 | LOW | Document intentional PLATFORM_GLOBAL_BACKEND_ONLY state |
| F-05: RLS-disabled catalogs depend on privilege denial | Prompt 17 | MEDIUM | Document; no remediation in P14 |
| F-06: 45 direct-tenant tables lack PK/unique on institution_id | Prompt 17 | MEDIUM | Record as Stage 05 dependency; no P14 fix |
| F-07: Overbroad EXECUTE grants on app_security functions | Prompt 18 | LOW | Review function exposure |
| F-08: Runtime has zero table privileges | Prompt 18 | LOW | Document design intent |
| F-09: Long-lived transaction committed at onSend/onResponse | Prompt 19 | LOW | Document; no P14 change |
| F-10: Single-column vs composite FK tenant consistency | Prompt 17 | LOW | Record as Stage 05 dependency |
| F-11: TO PUBLIC policy reliance | Prompt 18 | LOW | Document; no P14 change |
| F-12: GUC-writer impersonation trust boundary | Prompt 19 | MEDIUM | Document trust boundary; no P14 remediation |
| F-13: due_work_materialize_reminder unvalidated p_institution_id | Prompt 20 | LOW | Document; no P14 remediation |
| F-14: due_work_retry_snapshot claim token LEFT JOIN | Prompt 20 | LOW | Document; no P14 remediation |
| F-15: Restricted role no SELECT on institutions/platform_administrators | Prompt 16 | LOW | Document intentional restriction |
| F-16: permissions/roles/role_permissions RLS-disabled intentional | Prompt 16 | LOW | Document intentional DISABLED state |

## Prompt Assignment Details

### Prompt 15 — Anon privilege surface review
- **Findings:** F-01 (anon SELECT on platform_administrators), F-02 (anon SELECT on application_users)
- **Scope:** Document and evaluate whether the anon SELECT grants should be narrowed, kept as-is with self-policy guard, or removed. No policy changes in Prompt 14; review and document in Prompt 15.
- **Deliverable:** `prompt-15-handoff.md` will capture the review conclusion.

### Prompt 16 — Intentional backend-only and restriction states
- **Findings:** F-03 (institutions ENABLED_NO_POLICY), F-04 (platform_administrators ENABLED_NO_POLICY), F-15 (restricted no SELECT on institutions/platform_administrators), F-16 (permissions/roles/role_permissions DISABLED)
- **Scope:** Confirm and document that these states are intentional design decisions, not defects. Record in the classification registry (`table-classification-and-exposure.md`) and the global-exposure.ts registry. No remediation.
- **Deliverable:** Classification and exposure registry already written; Prompt 16 confirms intent.

### Prompt 17 — Relational-integrity and catalog dependencies
- **Findings:** F-05 (RLS-disabled catalogs), F-06 (45 tables without PK/unique), F-10 (FK single-column vs composite)
- **Scope:** Record as Stage 05 dependencies. No Prompt 14 remediation. F-05 and F-10 are deferred to Prompts 21–22 (relational integrity). F-05 is a privilege-backstop gap documented for Stage 05 awareness.
- **Deliverable:** Already referenced in `current-rls-baseline.md` (§9) and `table-classification-and-exposure.md`.

### Prompt 18 — Privileged function and policy exposure review
- **Findings:** F-07 (overbroad EXECUTE grants), F-08 (runtime zero privileges), F-11 (TO PUBLIC policy reliance)
- **Scope:** Review app_security function surface, EXECUTE grant scope, and policy targeting. Document findings; no policy changes in Prompt 14. Prompt 18 will evaluate whether any function EXECUTE grants should be narrowed or if the `TO PUBLIC` policy approach should be revised.
- **Deliverable:** Part of the Prompt 15–20 handoff.

### Prompt 19 — Connection scope and trust boundary
- **Findings:** F-09 (long-lived transaction), F-12 (GUC-writer impersonation trust boundary)
- **Scope:** Document the transaction lifetime design, the `onSend`/`onResponse` commit gates, and the GUC-setting trust boundary (api layer sets GUCs from verified claims, not user input). No Prompt 14 remediation.
- **Deliverable:** Documented in `connection-scope-and-request-isolation.md`; Prompt 19 reviews.

### Prompt 20 — Due work and materialization safety
- **Findings:** F-13 (due_work_materialize_reminder unvalidated p_institution_id), F-14 (due_work_retry_snapshot claim token LEFT JOIN)
- **Scope:** Document the materialization functions' parameter handling and claim-token join pattern. No Prompt 14 remediation. These are worker-function design notes for Prompt 20 review.
- **Deliverable:** Documented in `remediation-map.md`; Prompt 20 reviews.

## No Finding is Weakened or Deleted

- **No RLS policy is created, altered, or dropped.**
- **No grant is revoked or added.**
- **No role is created, dropped, or modified.**
- **No migration is added, reverted, or re-ordered.**
- **No fixture or snapshot is changed.**
- **No production, staging, shared, or protected database is contacted.**
- **No Git staging, commit, push, reset, checkout, clean, stash, or rebase is performed.**

The remediation map is a read-only inventory assigning each finding to its future prompt. Prompts 15–20 will each decide on their assigned findings using this as the starting record.