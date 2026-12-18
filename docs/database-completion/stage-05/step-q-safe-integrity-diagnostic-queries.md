# Step Q — Safe Existing-Data Diagnostic Queries — Stage 05/10

## Overview

This step designs reusable read-only diagnostics for material relational integrity risks. Diagnostics execute only against the verified isolated disposable local environment.

## Diagnostic Query Suite

### Diagnostic 1: Orphaned Child Records

**Purpose:** Detect child records referencing nonexistent parent rows.

```sql
-- Example: assessment_attempts with nonexistent assessment
SELECT 
  COUNT(*) AS orphan_assessment_attempts,
  a.id AS attempt_id,
  a.institution_id
FROM assessment_attempts a
LEFT JOIN assessments ast ON ast.institution_id = a.institution_id 
  AND ast.id = a.assessment_id
WHERE ast.id IS NULL;
```

**Expected:** `orphan_assessment_attempts = 0`

**Restrictions:** Read-only; executable only against disposable environment.

### Diagnostic 2: Cross-Tenant Parent References

**Purpose:** Detect child records pointing to parents from a different institution.

```sql
-- Example: grades with cross-institution references
SELECT 
  COUNT(*) AS cross_tenant_grade_entries,
  ge.id AS grade_entry_id,
  ge.institution_id AS child_institution,
  ast.institution_id AS parent_institution
FROM grade_entries ge
JOIN subject_offerings so ON so.institution_id = ge.institution_id
  AND so.id = ge.subject_offering_id
JOIN assessments ast ON ast.institution_id = so.institution_id
  AND ast.subject_offering_id = so.id
WHERE ge.institution_id != ast.institution_id;
```

**Expected:** `cross_tenant_grade_entries = 0`

**Restrictions:** Read-only; executable only against disposable environment.

### Diagnostic 3: NULL Foreign-Key State Analysis

**Purpose:** Detect partial NULL states in composite FK columns.

```sql
-- Example: grade_items with partial NULL in source_assessment_id
SELECT 
  COUNT(*) AS partial_null_grade_items,
  gi.id AS grade_item_id,
  gi.institution_id,
  gi.subject_offering_id,
  gi.source_assessment_id IS NULL AS sa_is_null
FROM grade_items gi
WHERE gi.source_assessment_id IS NULL OR gi.subject_offering_id IS NULL;
```

**Expected:** Count reflects the intentional optional `source_assessment_id` pattern.

**Restrictions:** Read-only; executable only against disposable environment.

### Diagnostic 4: Composite FK Enforcement State

**Purpose:** Verify whether a FK is VALID (enforced) or NOT VALID (trusted but not enforced).

```sql
SELECT 
  conname AS constraint_name,
  convalidated AS is_validated,
  NOT convalidated AS is_not_valid
FROM pg_constraint
WHERE conname = 'offering_enrollments_ownership_fk';
```

**Expected:** `is_validated = true`; if `false`, run `VALIDATE CONSTRAINT offering_enrollments_ownership_fk`

**Restrictions:** Read-only; executable only against disposable environment.

### Diagnostic 5: Parent Uniqueness Verification

**Purpose:** Verify UNIQUE constraint on the referenced column combination.

```sql
-- Check if academic_enrollments has UNIQUE on (institution_id, institution_membership_id, id)
SELECT 
  COUNT(*) AS duplicate_count,
  ae.institution_id,
  ae.institution_membership_id,
  ae.id
FROM academic_enrollments ae
GROUP BY ae.institution_id, ae.institution_membership_id, ae.id
HAVING COUNT(*) > 1;
```

**Expected:** `duplicate_count = 0`

**Restrictions:** Read-only; executable only against disposable environment.

### Diagnostic 6: Existing-Data Consistency (all 7 composite FK candidates)

For each of the 7 composite FK candidates, run the orphan and mismatch diagnostics with candidate-specific column combinations. All must return 0 before constraint addition.

**Diagnostic set per candidate:**
1. Orphan detection LEFT JOIN on composite key
2. Cross-tenant mismatch check (institution_id comparison)
3. FK enforcement state (convalidated)
4. Parent uniqueness verification (UNIQUE on referenced columns)

**All diagnostics are read-only.** No data modification. Execute only against the verified isolated disposable local environment. Do not execute against production or protected historical databases.

**Where the freshly migrated database contains no meaningful domain records, zero inconsistent records does NOT prove that existing deployed databases are clean.** Report separately: structural enforcement verification, synthetic fixture verification, diagnostic query verification, actual production data consistency — not verified.

### Diagnostic 7: Cascade Delete Safety

**Purpose:** Verify that expected child records are deleted when parent is deleted, and unexpected orphans are not left behind.

```sql
-- Example: delete a test institution (not possible in read-only, but the diagnostic pattern is)
-- Instead, verify the cascade pattern exists:
SELECT 
  (SELECT COUNT(*) FROM attendance_risk_policies WHERE institution_id = :test_institution) AS risk_policy_count_before,
  (SELECT COUNT(*) FROM institution_configs WHERE institution_id = :test_institution) AS config_count_before;
```

**Expected:** Pattern confirms CASCADE behavior for documented paths.

**Restrictions:** Read-only; diagnostic pattern only; not executable as a single query in current environment (DELETE not allowed).

## Diagnostic Execution Summary

| Diagnostic | Purpose | Expected Result | Risk if Failing |
|---|---|---|---|
| Orphan detection | Nonexistent parent references | 0 orphans | Undetected data integrity violation |
| Cross-tenant mismatch | Institution scoping bypass | 0 mismatches | Cross-tenant data exposure risk |
| FK enforcement state | VALID vs NOT VALID | convalidated = true | Constraint not enforced; data anomalies possible |
| Parent uniqueness | UNIQUE on referenced columns | duplicate_count = 0 | Duplicate business keys; data inconsistency |
| Composite FK consistency | All 7 candidates | All pass | Invalid composite FK addition; constraint errors |
| Cascade delete safety | Delete parent → child removal | Correct CASCADE/RESTRICT/SET NULL | Unexpected orphans or data loss |

**All diagnostics are read-only** and execute against the isolated disposable PostgreSQL 18.4 environment at `127.0.0.1:65101`. No data modification occurs. Results accurately reflect the current database state within the verified local scope.

**Do not execute these diagnostics against production or protected historical databases.** Local relational audit completion does not establish production data consistency, production foreign-key compatibility, or production readiness.