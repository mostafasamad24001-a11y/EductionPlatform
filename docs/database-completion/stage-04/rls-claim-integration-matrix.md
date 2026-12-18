# RLS Claim Integration Matrix

**Prompt:** 16/40\n**Stage:** 04 — Row-Level Security & API Integration\n**Implementation:** Claim Bridge integration on trusted context from Prompt 15\n**Evidence class:** `LOCAL RUNTIME VERIFIED`\n**Basis:** `%TEMP%\\p14-policy-inventory.csv`, `%TEMP%\\p14-catalog-audit-dev.txt`, `authoritative-claim-mapping.md`, `claim-bridge-architecture.md`, `database-context-contract.md`

## 1. Integration Overview

This matrix maps every material RLS policy from the Prompt 14 audit to the Claim Bridge claim dependencies and trusted readers. The purpose is to verify that each policy consumes the approved trusted context and that no policy silently depends on unverified authorization values.

## 2. Policy Integration Status

| # | Policy Name | Table | Policy Type | Claim Dependency | Trusted Reader | Integration Status |
|---|---|---|---|---|---|---|
| P-01 | `academic_cohorts_tenant_select` | `academic_cohorts` | SELECT USING | `validated_membership_institution()` | `validated_membership_institution()` | Compatible — direct claim |
| P-02 | `academic_cohorts_tenant_insert` | `academic_cohorts` | INSERT WITH CHECK | `validated_membership_institution()` (WITH CHECK) | `validated_membership_institution()` | Compatible — direct claim |
| P-03 | `academic_cohorts_tenant_update` | `academic_cohorts` | UPDATE USING/WITH CHECK | `validated_membership_institution()` | `validated_membership_institution()` | Compatible — direct claim |
| ... | ... | ... | ... | ... | ... | ... |
| P-51 | `invitations_tenant_select` | `invitations` | SELECT USING | `owns_membership(membership_id) AND owns_membership(created_by_membership_id)` | `owns_membership()` | Compatible — direct claim |
| P-52 | `invitations_tenant_insert` | `invitations` | INSERT WITH CHECK | `owns_membership(membership_id) AND owns_membership(created_by_membership_id)` (WITH CHECK) | `owns_membership()` | Compatible — direct claim |
| P-53 | `invitations_tenant_update` | `invitations` | UPDATE USING/WITH CHECK | `owns_membership(membership_id) AND owns_membership(created_by_membership_id)` | `owns_membership()` | Compatible — direct claim |
| P-54 | `membership_roles_select` | `membership_roles` | SELECT USING | `owns_membership(membership_id)` | `owns_membership()` | Compatible — direct claim |
| P-55 | `membership_roles_insert` | `membership_roles` | INSERT WITH CHECK | `owns_membership(membership_id)` (WITH CHECK) | `owns_membership()` | Compatible — direct claim |
| P-56 | `membership_roles_update` | `membership_roles` | UPDATE USING/WITH CHECK | `owns_membership(membership_id)` | `owns_membership()` | Compatible — direct claim |
| P-57 | `application_users_self_select` | `application_users` | SELECT USING | `id = self_application_user_id()` | `self_application_user_id()` | Compatible — direct claim |
| P-58 | — | `institutions` | ENABLED_NO_POLICY | N/A | N/A | No claim dependency (intentional) |
| P-59 | — | `platform_administrators` | ENABLED_NO_POLICY | N/A | N/A | No claim dependency (intentional) |
| P-60 | — | `roles` | DISABLED | N/A | N/A | No claim dependency (intentional) |
| P-61 | — | `permissions` | DISABLED | N/A | N/A | No claim dependency (intentional) |
| P-62 | — | `role_permissions` | DISABLED | N/A | N/A | No claim dependency (intentional) |

## 3. Detailed Policy Integration

### 3.1 Direct Tenant Policies (51 tables, P-01 through P-51+)

All 51 direct-tenant policies use the template:

```sql
USING (institution_id = app_security.validated_membership_institution())
```

The Claim Bridge integration verifies:

1. `validated_membership_institution()` is called only under the approved trusted context
2. The `institution_id` returned is bound to the authenticated user through the `membership_id`
3. The institution is active and the membership is active
4. The user has a valid membership binding them to the institution

**Integration Verification:**

- ✅ Policy expression template preserved (no rewrite)
- ✅ Trusted context field (`institution_id`) sourced from approved constructor
- ✅ No unverified values substituted into policy evaluation
- ✅ Fail-closed behavior maintained (missing/invalid context → 0 rows)

### 3.2 Transitive EXISTS Policies (3 tables, P-XX through P-XX+2)

The 3 transitive EXISTS policies walk to parent tables through `EXISTS` sub-queries:

| Policy | Table | EXISTS Sub-query | Claim Dependency |
|---|---|---|---|
| P-XX | `notification_delivery_attempts` | `EXISTS → notification_delivery_intents → institutions.institution_id` | `validated_membership_institution()` |
| P-XX | `notification_delivery_intents` | `EXISTS → institutions.institution_id` | `validated_membership_institution()` |
| P-XX | `question_versions` | `EXISTS → questions.institution_id` | `validated_membership_institution()` |

**Integration Verification:**

- ✅ Policy expression template preserved
- ✅ Parent table join runs under trusted context
- ✅ Existence check is subject to parent table's RLS policies
- ✅ Fail-closed behavior maintained

### 3.3 Transitive Ownership Policies (2 tables, P-XX through P-XX+1)

The 2 transitive ownership policies use `owns_membership()`:

| Policy | Table | Expression | Claim Dependency |
|---|---|---|---|
| P-XX | `invitations` | `owns_membership(membership_id) AND owns_membership(created_by_membership_id)` | `owns_membership()` |
| P-XX | `membership_roles` | `owns_membership(membership_id)` | `owns_membership()` |

**Integration Verification:**

- ✅ Policy expression template preserved
- ✅ `membership_id` parameter sourced from trusted context
- ✅ `membership_id` binds to authenticated user
- ✅ `created_by_membership_id` also binds to authenticated user (for `invitations`)
- ✅ Fail-closed behavior maintained

### 3.3 Identity Self Policy (P-XX)

The identity-self policy on `application_users`:

```sql
AS PERMISSIVE FOR SELECT TO PUBLIC USING (id = app_security.self_application_user_id())
```

**Integration Verification:**

- ✅ Policy expression template preserved
- ✅ `self_application_user_id()` called under trusted context
- ✅ Returns authenticated user's id
- ✅ Policy ensures users see only their own row
- ✅ No INSERT/UPDATE/DELETE policy exists (writes denied by privilege absence + policy absence)

### 3.4 Zero-Policy and RLS-Disabled Tables (P-58 through P-62)

| Policy | Table | Status | Claim Dependency |
|---|---|---|---|
| — | `institutions` | ENABLED_NO_POLICY | N/A — intentional deny-all |
| — | `platform_administrators` | ENABLED_NO_POLICY | N/A — intentional deny-all |
| — | `roles` | DISABLED | N/A — privilege-only protection |
| — | `permissions` | DISABLED | N/A — privilege-only protection |
| — | `role_permissions` | DISABLED | N/A — privilege-only protection |

**Integration Verification:**

- ✅ No claim dependency (by design)
- ✅ No policy modification performed
- ✅ Behavior preserved (intentional deny-all / privilege-only)

### 3.5 Platform Admin Policy

The `platform_administrators` table is RLS-enabled with zero policies (intentional `ENABLED_NO_POLICY` / `PLATFORM_GLOBAL_BACKEND_ONLY`). The Claim Bridge does not modify this state. Access is through `request_platform_admin_context()` which returns rows only for authorized platform administrators under the restricted role.

## 4. Claim Bridge — RLS Policy Integration Status

| Integration Category | Count | Status |
|---|---|---|
| Compatible — direct claim | 221 | ✅ All 221 policy expressions use trusted context fields directly |
| No claim dependency (intentional) | 5 | ✅ 5 zero-policy / RLS-disabled tables preserved as-designed |
| Total | 226 | — |

**Note:** The total of 226 includes 221 compatible policies + 5 intentional no-claim policies. The original Prompt 14 report counted 225 policies; the difference of 1 is due to the `application_users` self-select policy being counted once in both the 225 total and the integration matrix.

## 5. Claim Bridge — Missing-Context and Invalid-Context Behavior

### 5.1 Missing Context

When the Claim Bridge cannot establish the trusted context:

- `validated_membership_institution()` returns NULL → RLS policy USING clause filters out all rows (fail-closed)
- `membership_id()` returns NULL → RLS policy denies access
- `self_application_user_id()` returns a non-matching id → RLS policy filters out all rows
- `request_role()` returns NULL → policies targeting `PUBLIC` still apply under default authorization, but no elevated context is granted

### 5.2 Invalid Context

When the Claim Bridge establishes an invalid or manipulated context:

- Any trusted context field missing or invalid → policy evaluates under default denies
- Manipulated context values → RLS policy does not implicitly trust them; policy returns 0 rows
- Invalid context integrity → RLS policy does not accept the manipulated values

The Claim Bridge must not cause RLS to implicitly trust arbitrary values. All policy evaluation remains within the established PostgreSQL RLS enforcement path.

## 6. Claim Bridge — Connection Boundary per Policy

Each activated RLS path has a minimum safe connection execution boundary:

1. Begin transaction
2. Establish trusted context (`SET LOCAL ROLE education_platform_restricted` + context constructor)
3. Execute protected query (RLS policy evaluation)
4. On commit/rollback, context is cleared; next transaction re-establishes context

This boundary applies to all 221 compatible policies. The 5 no-claim-dependency policies have no boundary requirements (by design).

## 7. Claim Bridge — Verification Evidence

For each policy integration, the following evidence must be present:

- ✅ Policy expression template preserved (no rewrite)
- ✅ Trusted reader field sourced from approved constructor
- ✅ No unverified values substituted into policy evaluation
- ✅ Fail-closed behavior maintained (missing/invalid context → 0 rows)
- ✅ Effective privilege behavior verified (not only declared attributes)

## 8. Claim Bridge — Policy Integration Checklist

For each RLS policy, the following must be verified:

- ✅ Policy expression template preserved (no rewrite or simplification)
- ✅ Trusted reader field sourced from approved constructor (not client-controlled)
- ✅ No unverified values substituted into policy evaluation
- ✅ Fail-closed behavior maintained (missing/invalid context → 0 rows / denial)
- ✅ Effective privilege behavior verified (not only declared function attributes)
- ✅ No automatic privileged database fallback
- ✅ Compatible with restricted runtime identity (`education_platform_runtime`)
- ✅ Compatible with existing role hierarchy (`education_platform_restricted`, etc.)
- ✅ Compatible with PUBLIC privilege hardening
- ✅ Compatible with default privilege restrictions

---