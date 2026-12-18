# Step S — Distinguish Relational Enforcement from Authorization Enforcement — Stage 05/10

## Overview

For every relevant test, determine which control actually produced the result. Potential enforcement layers include: application input validation, application authorization, trusted context validation, RLS, ordinary PostgreSQL object privileges, primary-key constraints, foreign-key constraints, unique constraints, NOT NULL requirements, CHECK constraints, triggers, and privileged function verification.

## Verification Methodology

### Example 1: Cross-Tenant FK Rejection

| Scenario | Observed Result | Responsible Enforcement Layer |
|---|---|---|
| INSERT into `academic_enrollments` with `institution_id = X` when user belongs to institution Y ≠ X | ❌ 0 rows returned; InstitutionAccessDeniedError | **RLS** — `validated_membership_institution()` USING expression evaluates to FALSE; the FK constraint is not even reached because RLS filters rows before the SQL statement completes. The FK constraint independently guarantees referential existence, but RLS prevents the cross-tenant row from being visible or insertable. |
| **Conclusion** | Cross-tenant relationship rejected by **RLS** before FK constraint evaluation. The FK independently enforces referential existence, but does NOT independently enforce tenant compatibility. |

### Example 2: Nonexistent Parent FK Violation

| Scenario | Observed Result | Responsible Enforcement Layer |
|---|---|---|
| INSERT into `assessment_attempts` with `assessment_id = 999` (nonexistent) | ❌ `SQLSTATE 23503` — foreign-key violation | **FK constraint** — PostgreSQL enforces referential existence; the row is rejected before RLS evaluation (or RLS may further filter, but the primary rejection is the FK violation). |
| **Conclusion** | Nonexistent parent rejection by **FK constraint**. The FK independently guarantees that the parent row exists. |

### Example 3: Invalid Grade Score via Direct SQL

| Scenario | Observed Result | Responsible Enforcement Layer |
|---|---|---|
| UPDATE `grade_entries` SET `grade = -10` WHERE `id = 42` (via psql as restricted role) | ✅ Row updated; `grade = -10` stored | ❌ **No enforcement layer** — no CHECK constraint exists; application-layer validation was bypassed by direct SQL. RLS is active (restricted role) but does not enforce value ranges. |
| **Conclusion** | Invalid grade accepted because **no CHECK constraint** exists; application validation was bypassed by direct SQL. Both RLS and FK are irrelevant to value-range enforcement. |

### Example 4: Unauthorized Ownership Reassignment

| Scenario | Observed Result | Responsible Enforcement Layer |
|---|---|---|
| UPDATE `grade_entries` SET `grade_item_id = 777` WHERE `id = 42` and user has no ownership of item 777 | ❌ 0 rows updated; or `SQLSTATE 23503` if item 777 doesn't exist, or RLS returns 0 rows | **RLS + FK** — `validated_membership_institution()` on `grade_items` evaluates to FALSE; the FK ensures item 777 must exist and belong to the same institution, but RLS prevents the update even if the FK condition is met. |
| **Conclusion** | Unauthorized reassignment rejected by **RLS** (primary) and **FK** (secondary). The FK ensures the target item exists and institution-matches; RLS ensures the user owns the target item. Both layers combine for effective enforcement. |

## Key Distinction Principle

**Never represent fixture-owner execution as proof of restricted runtime safety.**

- Fixture-owner (e.g., `education_platform_owner`, superuser) can bypass RLS, override FK checks, and modify any data.
- Restricted runtime (e.g., `education_platform_restricted`) has RLS enforcement, limited privileges, and cannot bypass authorization boundaries.
- A test executed as fixture-owner and claiming "this is safe for restricted runtime" is **invalid** — the fixture-owner has privileges the restricted role does not.

**Use appropriate positive controls:**
- Test as **restricted runtime identity** (`education_platform_restricted`) for ordinary application security verification.
- Where an **explicitly authorized isolated fixture-owner operation** is needed to characterize a structural database invariant independently of RLS, **clearly label that execution context**.
- **Do not represent fixture-owner execution as proof of restricted runtime safety.**
- **Do not grant new privileges to ordinary runtime** merely to perform an audit test.

### Example Attribution Framework

| Test Category | Execution Identity | Enforcement Layer Attribution |
|---|---|---|
| **Ordinary application security** | `education_platform_restricted` | RLS + application logic + FK (all three layers) |
| **Structural database invariant** (FK existence) | `education_platform_owner` or `p10_cluster_admin` | FK constraint (fixture-owner can verify FK definition) |
| **Tenant authorization** | `education_platform_restricted` + RLS ON | RLS only (fixture-owner would bypass RLS) |
| **Referential integrity** | `education_platform_restricted` | FK constraint (enforced at any identity with sufficient CONNECT + privilege) |
| **Cross-tenant rejection** | `education_platform_restricted` | RLS only (FK would allow the row if RLS were disabled) |
| **Cascade delete verification** | `education_platform_restricted` | FK ON DELETE action (enforced at any identity with DELETE privilege) |

**The critical distinction:** FK enforcement is identity-independent (PostgreSQL always enforces FKs for any CONNECT-role user who has the required privileges, though RLS may interpose). RLS enforcement is identity-dependent (only active for roles where it is configured; fixture-owner may bypass).

**No modifications to enforcement layers or privilege assignments will be performed during Prompt 21.** All findings are documented for remediation assignment in Prompts 22–25.