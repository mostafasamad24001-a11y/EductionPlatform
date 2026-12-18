# Prompt 17 — formal Stage 05 transfer of F-06 and F-10

**Decision:** `TRANSFERRED — NOT REMEDIATED IN PROMPT 17`. No security control is weakened. No historical migration is modified.

## F-06
- Finding: direct-tenant tables rely on RLS tenant matching without database-level composite PK/UNIQUE tenant key guarantee for `institution_id`.
- Transferred to **Stage 05 — Relational & Historical Integrity**, original Prompts **21–25** (`Prompt 21 Relational Integrity & Constraint Matrix`, `Prompt 22 Cross-Tenant Composite Foreign Keys`, `Prompt 23 Grade History & Audit Immutability`, `Prompt 24 Constraints, Cascades & Lifecycle Safety`, `Prompt 25 Academic Historical Integrity Verification`).
- Required later: verify actual invariants, add safe forward-only composite keys/unique constraints where data permits, prove existing-data compatibility before strengthening.

## F-10
- Finding: single-column FKs vs composite FKs for tenant edges; no complete composite-key guarantee.
- Transferred to **Stage 05 — Relational & Historical Integrity**, original Prompts **21–25**, especially Prompt 21/22.
- Required later: FK order/selectivity review and cross-tenant composite FKs where data permits; no silent deletion/repair of inconsistent records without approved strategy.

## F-05
- Prompt 17 preserves current protection: `roles`, `permissions`, `role_permissions` have no request-role grants; no privileged fallback introduced. Any residual catalog hardening remains tracked, not resolved here.

## Unresolved Prompt 15
- `P15-UNRESOLVED`: DB-level independently enforced trusted context is not claimed resolved. Mutable GUC/forged-claim restricted-SQL finding remains separate and is not closed by Prompt 17.
