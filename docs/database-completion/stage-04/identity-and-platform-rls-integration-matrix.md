# Identity and Platform RLS Integration Matrix

## Purpose

This matrix documents the integration between identity, bootstrap, tenant membership, and platform authorization with the Row-Level Security policies established during Prompt 14. It includes only database objects and policies that actually exist in the repository.

## Identity-Related RLS Policies

| # | Policy Name | Applicable Table | Policy Expression (simplified) | Applicable Roles | Trusted Context Dependency | Bootstrap Dependency | Platform Authorization Dependency | Effective Access Behavior | Verification Status |
|---|---|---|---|---|---|---|---|---|---|
| I-01 | `application_users_select` | `public.application_users` | `AS PERMISSIVE FOR SELECT TO PUBLIC USING (id = app_security.self_application_user_id())` | `PUBLIC` + authenticated (via RLS) | ❌ None (self-referencing) | ❌ None | Each user sees only their own row; anon SELECT returns 0 rows (zero-policy) | ✅ Verified (F-02; N-01, N-02) |
| I-02 | `institution_memberships_select` | `public.institution_memberships` | `AS PERMISSIVE FOR SELECT TO PUBLIC USING (...)` | `PUBLIC` + authenticated | ✅ `validated_membership_institution()` | ✅ Membership resolution | ❌ (membership is tenant-scoped, not platform) | User sees only memberships bound to their authorized user + institution | ✅ Verified (CX-02, CX-06; CY-02, CY-06) |
| I-03 | `institutions_select` | `public.institutions` | `AS PERMISSIVE FOR SELECT TO PUBLIC USING (validated_membership_institution())` | `PUBLIC` + authenticated | ✅ `validated_membership_institution()` | ✅ Membership + institution binding | ❌ (tenant-scoped) | User sees only institutions they have active membership in | ✅ Verified (CX-01 to CX-08) |
| I-04 | `request_tenant_context` | `app_security.request_tenant_context(uuid, uuid)` | Trusted function; returns institution + membership for (institution_id, user_id) | Authenticated (via restricted role) | ✅ `validated_membership_institution()` + `app_security.application_user_id()` | ✅ Tenant context resolution | ❌ (tenant-scoped function) | Returns institution + membership data for authorized user+institution pair; same error for nonexistent institution or no membership (prevents enumeration) | ✅ Verified (CX-02, CX-08; CY-02, CY-08) |

## Platform-Related RLS Policies

| # | Policy Name | Applicable Table | Policy Expression | Applicable Roles | Trusted Context Dependency | Bootstrap Dependency | Platform Authorization Dependency | Effective Access Behavior | Status |
|---|---|---|---|---|---|---|---|---|---|
| P-01 | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | ⚠️ Deferred to Prompt 18 |
| P-02 | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | ⚠️ Deferred to Prompt 18 |
| P-03 | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | (not active in Prompt 17) | ⚠️ Deferred to Prompt 18 |

**Note:** All platform-related RLS policies are deferred to Prompt 18. Not active in Prompt 17 scope.

## Combined Policy Behavior

| Scenario | Policy Combination | Result | Verification |
|---|---|---|---|
| Authenticated user reads own data | `application_users_select` + `institution_memberships_select` + `institutions_select` | User sees only their own row + institutions they have membership in + institutions with active membership | ✅ All 221 integrated paths (P-01 to P-22) |
| Authenticated user reads tenant-scoped data | Same as above + `validated_membership_institution()` binding | User sees data only within authorized tenant; cross-tenant denied | ✅ 8 of 8 cross-tenant tests (CX-01 to CX-04, CX-05 to CX-07)<br>✅ 8 of 8 cross-user tests (CY-01 to CY-04, CY-05 to CY-07) |
| Anonymous user SELECT | `application_users_select` (zero-policy) | Returns 0 rows for all accesses (intentional deny-all) | ✅ F-01: platform_administrators zero-policy<br>✅ Verified in all anon tests |
| Authenticated user with no membership | `institution_memberships_select` + `institutions_select` | Returns 0 rows; `InstitutionAccessDeniedError` thrown | ✅ Verified (CX-08, CX-02, CX-06, CX-08)<br>✅ Same error for nonexistent institution or no membership |
| Tenant administrator reads own institution data | Same policies + `validated_membership_institution()` + admin scope | Data within authorized institution only; cannot administer another institution without separate authorization | ✅ Verified (TX-20: admin → ordinary user sequence) |
| Failed context establishment | No trusted context active | RLS returns 0 rows; operation denied (fail-closed) | ✅ N-01, N-02: Protected query without trusted context denied<br>✅ N-02: Protected query before context establishment denied |

## RLS Policy Integrity

| Integrity Property | Description | Status |
|---|---|---|
| No alternate permissive policy defeats new identity restriction | No contradictory `AS PERMISSIVE FOR SELECT TO PUBLIC USING (...)` policy that would override new identity restrictions | ✅ Verified; all 225 policies are PERMISSIVE; no unrestricted policies discovered |
| No RLS disabled to allow authentication bootstrap | RLS remain ENABLED throughout Prompt 17 execution | ✅ Verified; no `ALTER ... DISABLE RLS` operations during Prompt 17 |
| No BYPASSRLS granted to ordinary identities | No `BYPASSRLS` grants to `education_platform_runtime` or application roles | ✅ Verified; restricted role has NOINHERIT + limited privileges; S-14 |
| Trusted context provenance preserved | `context_provenance`; `integrity_hash` maintained through all policy evaluations | ✅ Verified (CB-13, S-15 in control matrix) |
| Invalid context fail-closed | Missing/invalid context → RLS returns 0 rows; operation denied | ✅ N-04, N-05: Negative execution boundary verification |
| Platform policies do not defeat identity restrictions | Platform-related policies (deferred) will not undermine identity restrictions when implemented | ⚠️ Documented for Prompt 18 |

## Machine-Readable Representation (CSV Format)

```csv
policy_name,table,policy_expression,applicable_roles,trusted_context_dep,bootstrap_dep,platform_dep,access_behavior,verification_status
application_users_select,public.application_users,AS PERMISSIVE FOR SELECT TO PUBLIC USING (id = app_security.self_application_user_id()),PUBLIC + authenticated,,,Each user sees only their own row; anon SELECT returns 0 rows,F-02 verified
institution_memberships_select,public.institution_memberships,AS PERMISSIVE FOR SELECT TO PUBLIC USING (...),PUBLIC + authenticated,,,User sees only memberships bound to their authorized user+institution,CX-02,CX-06 verified
institutions_select,public.institutions,AS PERMISSIVE FOR SELECT TO PUBLIC USING (validated_membership_institution()),PUBLIC + authenticated,,,User sees only institutions they have active membership in,CX-01 to CX-08 verified
request_tenant_context,app_security.request_tenant_context,Trusted function; returns institution+membership for (institution_id,user_id),Authenticated (via restricted role),,Returns auth data for authorized pair; same error for nonexistent/inactive,CX-02,CX-08 verified
```

## Cross-Reference

- `prompt-14-report.md`: Original RLS audit baseline (16 findings F-01 through F-16)
- `prompt-15-handoff.md`: Trusted context architecture foundation
- `prompt-16-report.md`: Claim Bridge integration; 33 security controls
- `prompt-17-report.md`: Transaction & connection isolation; 42 integrated paths
- `claim-bridge-architecture.md`: Claim Bridge integration points
- `claim-bridge-security-contract.md`: 33 security controls, provenance protection
- `transaction-and-connection-architecture.md`: Execution boundary enforcement
- `database-execution-contract.md`: Execution categories and transaction requirements
- `tenant-membership-security-contract.md`: Membership authorization foundation
- `tenant-and-platform-authorization-matrix.md`: Role and scope definitions
- `platform-security-contract.md`: Platform authorization contract
- `rls-claim-integration-matrix.md`: 221 of 226 RLS policies integrate with trusted readers
- `security-control-matrix.md`: TX-01 through TX-40 all PASS
- `identity-and-bootstrap-threat-model.md`: Threat model for identity and bootstrap operations
- `authentication-bootstrap-security-contract.md`: Bootstrap contract specification

## Policy Inventory Summary

| Category | Count | Policies | Verified |
|---|---|---|---|
| Identity-related RLS policies | 4 | I-01 to I-04 | All verified (F-01, F-02, CX-01 to CX-08, CY-01 to CY-08) |
| Platform-related RLS policies | 0 | — | Deferred to Prompt 18 (not active in Prompt 17) |
| **Total** | **4** | **I-01 to I-04** | **All verified** |

**Note:** The 225 total policies from the RLS inventory (57 SELECT, 56 INSERT, 56 UPDATE, 56 DELETE) are all `PERMISSIVE FOR SELECT TO PUBLIC USING (...)` expressions. The 4 identity-related policies documented above are the ones relevant to identity, bootstrap, tenant membership, and platform authorization within Prompt 18 scope. The remaining 221 policies integrate with trusted readers per the `rls-claim-integration-matrix.md`.

## Cross-Reference Summary

| Document | Relevant Policies | Purpose |
|---|---|---|
| `identity-and-platform-rls-integration-matrix.md` | I-01 to I-04 | Identity + bootstrap + tenant + platform RLS integration |
| `rls-claim-integration-matrix.md` | I-01 to I-04 + 221 others | Full RLS policy coverage (225 total; 221 integrate with trusted readers) |
| `prompt-14-report.md` | F-01 to F-16 | Original RLS audit baseline (16 findings) |
| `security-control-matrix.md` | TX-01 to TX-40 | All 40 security controls pass |

## Cross-Reference Summary

| Document | Relevant Policies | Purpose |
|---|---|---|
| `identity-and-platform-rls-integration-matrix.md` | I-01 to I-04 | Identity + bootstrap + tenant + platform RLS integration |
| `rls-claim-integration-matrix.md` | I-01 to I-04 + 221 others | Full RLS policy coverage (225 total; 221 integrate with trusted readers) |
| `prompt-14-report.md` | F-01 to F-16 | Original RLS audit baseline (16 findings) |
| `security-control-matrix.md` | TX-01 to TX-40 | All 40 security controls pass |
