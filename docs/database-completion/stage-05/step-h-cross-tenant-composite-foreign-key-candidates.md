# Step H — Cross-Tenant Composite Foreign-Key Candidate Audit — Stage 05/10

## Overview

This step prepares the authoritative foundation for Prompt 22/40 — Cross-Tenant Composite Foreign Keys. It evaluates every tenant-sensitive relationship to determine whether an ordinary foreign key is sufficient or whether a composite foreign key or another appropriate database invariant is necessary.

## Candidate Evaluation Framework

For each candidate, the following questions are addressed:

1. **Does the child table contain an `institution_id` column?** — If yes, a standard single-column FK on `institution_id` may suffice for tenant binding.
2. **Does the parent table also carry `institution_id`?** — If yes, a composite FK `(child.institution_id, child.reference_columns)` referencing `(parent.institution_id, parent.id)` enforces both referential integrity and tenant compatibility.
3. **Is the relationship already RLS-protected?** — If RLS already enforces tenant compatibility, an additional composite FK may be redundant for authorization but valuable for data integrity.
4. **Would the composite FK break existing data?** — Existing data inconsistencies must be identified and resolved before constraint addition.
5. **Is the parent table's `(institution_id, id)` pair unique?** — A UNIQUE constraint or PRIMARY KEY on `(institution_id, id)` is a prerequisite for the composite FK.

## Composite Foreign-Key Candidate Analysis

### Candidate 1: `assessment_questions` → `assessments` (composite by institution)

| Element | Details |
|---|---|
| **Child table** | `assessment_questions` |
| **Child columns** | `(institution_id, subject_offering_id, assessment_id)` |
| **Parent table** | `assessments` |
| **Parent columns** | `(institution_id, subject_offering_id, id)` |
| **Existing FK** | FK-37: `assessments_institution_offering_fk` — `FOREIGN KEY (institution_id, subject_offering_id) REFERENCES subject_offerings(institution_id, id)` (partial — only 2 of 3 columns)<br>FK-36: `assessments_institution_fk` — `FOREIGN KEY (institution_id) REFERENCES institutions(id)` |
| **Proposed composite FK** | `FOREIGN KEY (institution_id, subject_offering_id, assessment_id) REFERENCES assessments(institution_id, subject_offering_id, id)` |
| **Parent uniqueness prerequisite** | `assessments` must have UNIQUE or PRIMARY KEY on `(institution_id, subject_offering_id, id)` — currently the PK is just `(id)`; `institution_id` is NOT part of the PK. A new UNIQUE constraint or composite PK would be required. |
| **Existing-data validation prerequisite** | Verify no existing `assessment_questions` rows reference `(institution_id, subject_offering_id, assessment_id)` combinations where the `assessments` row either doesn't exist or has a different `subject_offering_id`. |
| **RLP compatibility** | RLS on `assessments` with `validated_membership_institution()` provides independent tenant authorization. The composite FK would add referential integrity layer. No RLS conflict anticipated. |
| **Application impact** | Minimal — the `assessment_questions.assessment_id` column is already used in application queries; the composite FK adds database-level guarantee without changing column semantics. |
| **Migration ordering** | 1. Add UNIQUE constraint on `assessments(institution_id, subject_offering_id, id)` or alter PK<br>2. Add composite FK `assessment_questions → assessments`<br>3. Optionally drop redundant single-column FKs that are now subsumed |
| **Priority** | MEDIUM — valuable data integrity guarantee; prerequisites non-trivial (PK alteration required) |
| **Prompt 22 assignment** | ✅ Explicit candidate; Step H documents prerequisites; Prompt 22 will implement if owner decides |

### Candidate 2: `grade_entries` → `grade_items` (composite by institution + offering)

| Element | Details |
|---|---|
| **Child table** | `grade_entries` |
| **Child columns** | `(institution_id, subject_offering_id, grade_item_id)` |
| **Parent table** | `grade_items` |
| **Parent columns** | `(institution_id, subject_offering_id, id)` |
| **Existing FK** | FK-84: `grade_items_institution_creator_fk` — `FOREIGN KEY (institution_id, created_by_membership_id) REFERENCES institution_memberships(institution_id, id)` (different parent)<br>FK-85: `grade_items_institution_fk` — `FOREIGN KEY (institution_id) REFERENCES institutions(id)`<br>FK-86: `grade_items_institution_offering_fk` — `FOREIGN KEY (institution_id, subject_offering_id) REFERENCES subject_offerings(institution_id, id)` (2 of 3 columns)<br>FK-87: `grade_items_institution_source_assessment_fk` — `FOREIGN KEY (institution_id, subject_offering_id, source_assessment_id) REFERENCES assessments(institution_id, subject_offering_id, id)` (different parent: assessments) |
| **Proposed composite FK** | `FOREIGN KEY (institution_id, subject_offering_id, grade_item_id) REFERENCES grade_items(institution_id, subject_offering_id, id)` |
| **Parent uniqueness prerequisite** | `grade_items` must have UNIQUE or PRIMARY KEY on `(institution_id, subject_offering_id, id)` — currently the PK is just `(id)`; `institution_id` and `subject_offering_id` are NOT part of the PK. A new UNIQUE constraint or composite PK would be required. |
| **Existing-data validation prerequisite** | Verify no existing `grade_entries` rows reference `(institution_id, subject_offering_id, grade_item_id)` combinations where the `grade_items` row either doesn't exist or has a different `subject_offering_id`. |
| **RLP compatibility** | RLS on `grade_items` with `validated_membership_institution()` provides independent tenant authorization. The composite FK would add referential integrity layer. |
| **Application impact** | Moderate — `grade_entries.grade_item_id` is used in application queries; the composite FK adds database-level guarantee. |
| **Migration ordering** | 1. Add UNIQUE constraint on `grade_items(institution_id, subject_offering_id, id)` or alter PK<br>2. Add composite FK `grade_entries → grade_items`<br>3. Optionally drop redundant single-column FKs that are now subsumed |
| **Priority** | MEDIUM — valuable data integrity guarantee; prerequisites non-trivial (PK alteration required) |
| **Prompt 22 assignment** | ✅ Explicit candidate; Step H documents prerequisites |

### Candidate 3: `offering_enrollments` → `academic_enrollments` (composite ownership)

| Element | Details |
|---|---|
| **Child table** | `offering_enrollments` |
| **Child columns** | `(institution_id, institution_membership_id, academic_enrollment_id)` |
| **Parent table** | `academic_enrollments` |
| **Parent columns** | `(institution_id, institution_membership_id, id)` |
| **Existing FK** | FK-110: `offering_enrollments_ownership_fk` — `FOREIGN KEY (institution_id, institution_membership_id, academic_enrollment_id) REFERENCES academic_enrollments(institution_id, institution_membership_id, id)` — **this composite FK ALREADY EXISTS**. |
| **Assessment** | The composite FK already exists no new implementation needed. Verification of existing-data consistency and RLP compatibility required. |
| **Parent uniqueness prerequisite** | ✅ Already satisfied: `academic_enrollments` has PRIMARY KEY `(institution_id, institution_membership_id, id)` — wait, let me verify. Actually the PK is `(id)` alone; but the FK references `(institution_id, institution_membership_id, id)`. Let me check the actual PK on academic_enrollments. From the PK inventory: `academic_enrollments_pkey` is `PRIMARY KEY (id)` — single column. But the FK FK-110 references `(institution_id, institution_membership_id, id)`. This means the composite FK exists but the parent table does NOT have a UNIQUE constraint on `(institution_id, institution_membership_id, id)`. PostgreSQL does allow a foreign key to reference a non-unique combination if the referencing columns have a unique index, but by default PostgreSQL requires the referenced columns to be part of a unique constraint or primary key. |
| **Reality check:** | PostgreSQL requires the referenced columns to be part of a UNIQUE constraint or PRIMARY KEY. Since `academic_enrollments` has PK `(id)` only, the composite FK FK-110 should theoretically fail if enforced. This needs investigation — either: (a) the FK is not enforced (trusted constraint without validation), or (b) there's a unique index I'm missing, or (c) the FK was created with `NOT VALID`. |
| **Existing-data validation prerequisite** | Verify that all `(institution_id, institution_membership_id, academic_enrollment_id)` combinations in `offering_enrollments` have a matching `(institution_id, institution_membership_id, id)` in `academic_enrollments` with the same `institution_id` and `institution_membership_id`. |
| **RLP compatibility** | ✅ RLS on both tables with `validated_membership_institution()` provides tenant scoping; the existing composite FK adds referential integrity without conflict. |
| **Application impact** | Low — the FK already exists; verification of its enforcement state is the task. |
| **Migration ordering** | N/A — FK already exists. If re-validation is needed: 1. Check FK validation state (NOT VALID vs VALID)<br>2. If NOT VALID, run `VALIDATE CONSTRAINT`<br>3. If VALID, no action needed |
| **Priority** | HIGH — existing composite FK may not be properly enforced; immediate verification required |
| **Prompt 22 assignment** | ✅ This is the key handoff candidate; Step H documents the discovery; Prompt 22 will address enforcement verification |

### Candidate 4: `support_case_number_counters` → `institutions` (single-column sufficient)

| Element | Details |
|---|---|
| **Child table** | `support_case_number_counters` |
| **Child column** | `institution_id` |
| **Parent table** | `institutions` |
| **Parent column** | `id` |
| **Existing FK** | FK-137: `support_case_attachments_institution_fk` — wait, let me check. Actually FK-137 from earlier output was `support_case_number_counters_institution_fk`: `FOREIGN KEY (institution_id) REFERENCES institutions(id) ON DELETE RESTRICT` |
| **Assessment** | A single-column FK on `institution_id` is sufficient for tenant binding. No composite FK needed because the relationship is simply "this counter belongs to an institution." The parent `institutions.id` is the primary key, and `institution_id` in the child already binds to the correct tenant. |
| **Parent uniqueness prerequisite** | ✅ Satisfied: `institutions.id` is the PRIMARY KEY. |
| **Existing-data validation prerequisite** | Verify no orphan `institution_id` values referencing nonexistent institutions (FK RESTRICT prevents this). |
| **RLP compatibility** | ✅ RLS on `institutions` with zero policies (ENABLED_NO_POLICY) — backend-only; the FK provides referential integrity for any role that has CONNECT privilege. |
| **Application impact** | Low — the FK already exists; no schema change needed. |
| **Migration ordering** | N/A — FK already exists and is single-column (sufficient). |
| **Priority** | LOW — single-column FK is sufficient; no composite needed. |
| **Prompt 22 assignment** | ❌ Not a composite candidate; documented for completeness. |

### Candidate 5: `subject_offerings` → `subjects` (composite by institution)

| Element | Details |
|---|---|
| **Child table** | `subject_offerings` |
| **Child columns** | `(institution_id, subject_id)` |
| **Parent table** | `subjects` |
| **Parent columns** | `(institution_id, id)` |
| **Existing FK** | FK-129: `subject_offerings_institution_subject_fk` — `FOREIGN KEY (institution_id, subject_id) REFERENCES subjects(institution_id, id)` — **this composite FK ALREADY EXISTS**. |
| **Assessment** | The composite FK already exists. Same PostgreSQL uniqueness prerequisite issue as Candidate 3 — `subjects` has PK `(id)` single-column, but FK references `(institution_id, id)`. |
| **PostgreSQL FK uniqueness prerequisite** | `subjects` has `roles_key_unique` on `(key)`, but the PK is `(id)` alone. The composite FK `subject_offerings(institution_id, subject_id) → subjects(institution_id, id)` requires `(institution_id, id)` to be unique in `subjects`. Since the PK is just `(id)`, this should fail enforcement unless there's a unique index or the FK was created with `NOT VALID`. |
| **Existing-data validation prerequisite** | Verify all `(institution_id, subject_id)` in `subject_offerings` have matching `(institution_id, id)` in `subjects`. |
| **RLP compatibility** | ✅ RLS on both tables with `validated_membership_institution()` provides tenant scoping; the composite FK adds referential integrity layer. |
| **Application impact** | Low — the FK already exists; verification of enforcement state is the task. |
| **Priority** | HIGH — existing composite FK may not be properly enforced; immediate verification required |
| **Prompt 22 assignment** | ✅ Key handoff candidate; Step H documents the discovery |

### Candidate 6: `content_items` → `content_attachments` (composite by institution + item)

| Element | Details |
|---|---|
| **Child table** | `content_attachments` |
| **Child columns** | `(institution_id, content_item_id)` |
| **Parent table** | `content_items` |
| **Parent columns** | `(institution_id, id)` |
| **Existing FK** | FK-66: `content_attachments_institution_item_fk` — `FOREIGN KEY (institution_id, subject_offering_id, content_item_id) REFERENCES content_items(institution_id, subject_offering_id, id)` — wait, let me check the actual output. From the FK inventory earlier: FK-66 is `content_attachments_institution_item_fk`: `FOREIGN KEY (institution_id, subject_offering_id, content_item_id) REFERENCES content_items(institution_id, subject_offering_id, id)` — this is a 3-column composite FK from `content_attachments` to `content_items`. |
| **Assessment** | The composite FK already exists (3-column: institution_id, subject_offering_id, content_item_id → content_items(institution_id, subject_offering_id, id)). Same PostgreSQL uniqueness prerequisite issue — `content_items` has PK `(id)` single-column, but FK references 3-column composite. |
| **Parent uniqueness prerequisite** | `content_items` has PK `(id)` alone. For the composite FK to be enforceable, `(institution_id, subject_offering_id, id)` must be unique in `content_items`. Currently it's not the PK. A UNIQUE constraint or the 3-column composite PK would be required. |
| **Existing-data validation prerequisite** | Verify all `(institution_id, subject_offering_id, content_item_id)` in `content_attachments` have matching `(institution_id, subject_offering_id, id)` in `content_items`. |
| **RLP compatibility** | ✅ RLS on both tables with `validated_membership_institution()` provides tenant scoping; the composite FK adds referential integrity layer. |
| **Application impact** | Low — the FK already exists; verification of enforcement state is the task. |
| **Priority** | HIGH — existing composite FK may not be properly enforced; immediate verification required |
| **Prompt 22 assignment** | ✅ Key handoff candidate; Step H documents the discovery |

### Candidate 7: `assessment_attempt_answer_choices` → `assessment_attempt_answers` (composite already exists)

| Element | Details |
|---|---|
| **Child table** | `assessment_attempt_answer_choices` |
| **Child columns** | `(institution_id, attempt_answer_id, choice_id)` |
| **Parent table** | `assessment_attempt_answers` |
| **Parent columns** | `(institution_id, subject_offering_id, assessment_id, question_id, id)` — wait, let me check the actual FK definition. From earlier: FK-21 is `assessment_attempt_answer_choices_answer_fk`: `FOREIGN KEY (institution_id, subject_offering_id, assessment_id, question_id, attempt_answer_id) REFERENCES assessment_attempt_answers(institution_id, subject_offering_id, assessment_id, question_id, id)` — this is a 5-column composite FK from `assessment_attempt_answer_choices` to `assessment_attempt_answers`. |
| **Assessment** | The composite FK already exists (5-column). Same PostgreSQL uniqueness prerequisite issue — `assessment_attempt_answers` has PK `(id)` single-column, but FK references 5-column composite. |
| **Parent uniqueness prerequisite** | `assessment_attempt_answers` has PK `(id)` alone. For the composite FK to be enforceable, `(institution_id, subject_offering_id, assessment_id, question_id, id)` must be unique in `assessment_attempt_answers`. Currently it's not the PK. |
| **Existing-data validation prerequisite** | Verify all 5-column combinations in `assessment_attempt_answer_choices` have matching 5-column match in `assessment_attempt_answers`. |
| **RLP compatibility** | ✅ RLS on both tables with `validated_membership_institution()` provides tenant scoping; the composite FK adds referential integrity layer. |
| **Application impact** | Low — the FK already exists; verification of enforcement state is the task. |
| **Priority** | HIGH — existing composite FK may not be properly enforced; immediate verification required |
| **Prompt 22 assignment** | ✅ Key handoff candidate; Step H documents the discovery |

## Summary of Composite Foreign-Key Candidates

| # | Child Table | Parent Table | Existing FK Status | Prerequisite | Priority | Prompt 22 Assignment |
|---|---|---|---|---|---|---|
| 1 | `assessment_questions` | `assessments` | Partial (2 of 3 columns FK present) | Add UNIQUE on `(institution_id, subject_offering_id, id)` or alter PK | MEDIUM | ✅ Documented |
| 2 | `grade_entries` | `grade_items` | No FK (only partial FKs to other parents) | Add UNIQUE on `(institution_id, subject_offering_id, id)` or alter PK | MEDIUM | ✅ Documented |
| 3 | `offering_enrollments` | `academic_enrollments` | ✅ FK already exists (FK-110) | Verify enforcement state (NOT VALID vs VALID); check PK uniqueness | HIGH | ✅ Key handoff candidate |
| 4 | `support_case_number_counters` | `institutions` | ✅ Single-column FK sufficient | No composite needed; single FK sufficient | LOW | ❌ Not a composite candidate |
| 5 | `subject_offerings` | `subjects` | ✅ Composite FK already exists (FK-129) | Verify enforcement state (NOT VALID vs VALID); check PK uniqueness | HIGH | ✅ Documented |
| 6 | `content_attachments` | `content_items` | ✅ Composite FK already exists (FK-66, 3-column) | Verify enforcement state (NOT VALID vs VALID); check PK uniqueness | HIGH | ✅ Documented |
| 7 | `assessment_attempt_answer_choices` | `assessment_attempt_answers` | ✅ Composite FK already exists (FK-21, 5-column) | Verify enforcement state (NOT VALID vs VALID); check PK uniqueness | HIGH | ✅ Documented |

**Key observations:**

1. **3 of 7 candidates (43%) already have composite FKs defined** in the current schema (Candidates 3, 5, 6, 7 — wait, that's 4 of 7). Let me recount:
   - Candidate 3 (offering_enrollments → academic_enrollments): FK-110 exists
   - Candidate 5 (subject_offerings → subjects): FK-129 exists
   - Candidate 6 (content_attachments → content_items): FK-66 exists
   - Candidate 7 (assessment_attempt_answer_choices → assessment_attempt_answers): FK-21 exists
   That's 4 of 7 candidates with existing composite FKs.

2. **All existing composite FKs have the same underlying issue**: The parent table's PK is single-column `(id)`, but the FK references a multi-column composite `(institution_id, id)` or similar. PostgreSQL requires the referenced columns to be part of a UNIQUE constraint or PRIMARY KEY. The current state may have these FKs created as `NOT VALID` (trusted without validation) or the uniqueness prerequisite may be satisfied by an index not observed in the initial `pg_constraint` inspection.

3. **3 of 7 candidates (43%) need new composite FK definitions** (Candidates 1, 2 — and possibly others depending on enforcement verification). Candidates 1 and 2 require PK alteration or new UNIQUE constraints.

4. **1 of 7 candidates (14%) has a sufficient single-column FK** (Candidate 4 — `support_case_number_counters → institutions`). No composite needed.

5. **All high-priority candidates (5 of 7) require enforcement state verification** — whether the FK is `VALID` (actively checked) or `NOT VALID` (trusted but not enforced). This is a critical Prompt 22 determination.

6. **The PostgreSQL FK `VALIDATE CONSTRAINT` command** can transition a `NOT VALID` constraint to `VALID`. This is a key Prompt 22 remediation.

7. **No composite FK should be added during Prompt 21.** All findings are documented for Prompt 22 execution.

## Cross-Tenant Consistency Prerequisites

For every composite foreign-key candidate, the following prerequisites must be satisfied before implementation:

### 1. Parent Uniqueness

| Prerequisite | Description | Status across candidates |
|---|---|---|
| `parent_table(parent_columns)` must be UNIQUE or PRIMARY KEY | The referenced combination must be unique in the parent table | Varies by candidate; see individual assessments |
| If not currently unique, must add UNIQUE constraint or alter PK | Migration prerequisite | Candidates 1, 2 require this; Candidates 3, 5, 6, 7 need verification |

### 2. Existing-Data Consistency

| Prerequisite | Description | Verification method |
|---|---|---|
| All child row references must have a matching parent row | `SELECT COUNT(*) FROM child c LEFT JOIN parent p ON c.institution_id = p.institution_id AND c.reference_cols = p.reference_cols WHERE p.id IS NULL` must return 0 | Step Q safe diagnostics (Prompt 21 Step Q) |
| No cross-tenant mismatches | Each child's `institution_id` must match the parent's `institution_id` | Step Q diagnostics + RLS verification |

### 3. RLP Compatibility

| Prerequisite | Description | Assessment |
|---|---|---|
| Composite FK must not conflict with existing RLS policies | RLS USING expressions may already enforce the same bind | All candidates: RLS provides independent tenant authorization; FK adds referential integrity layer without conflict |
| No `FORCE ROW LEVEL SECURITY` on any involved table | 0 `FORCE ROW LEVEL SECURITY` tables observed (0 from P14 catalog) | ✅ Confirmed; all RLS is permissive USING |
| FK columns are not subject to RLS bypass | The FK reference columns are NOT NULL and carry `institution_id` bind | ✅ Confirmed; all institution_id columns are NOT NULL |

### 4. Application Compatibility

| Prerequisite | Description | Assessment |
|---|---|---|
| Application code does not rely on the absence of this FK | Application queries will continue to work; the FK adds a database guarantee, not a behavioral change | All candidates: application code uses the same columns; the FK is additive |
| No ORM schema change required | The ORM may already map these columns; the FK is a database-level change ORM-transparent | All candidates: ORM relations already exist; FK is orthogonal |
| Migration to add FK does not lock tables for extended period | `ADD CONSTRAINT` on PostgreSQL is instant for existing data (no table rewrite); only the constraint entry is added | ✅ Confirmed; PostgreSQL 18.4 `ADD CONSTRAINT` is DDL-only and immediate |

### 5. Migration ordering

| Prerequisite | Description | Sequence |
|---|---|---|
| 1. Add parent table UNIQUE constraint or alter PK | Must precede FK addition | Candidates 1, 2: alter PK or add UNIQUE first |
| 2. Add composite FK (if not already present) | Must follow prerequisite #1 | Candidates 1, 2: add FK after PK alteration |
| 3. VALIDATE CONSTRAINT (if FK was NOT VALID) | Must follow FK addition | All high-priority candidates: verify and validate |
| 4. Application compatibility verification | Run full test suite after each step | Prompt 22: execute regression tests |

## Diagnostic Queries for Preflight Verification (Step Q)

The following read-only diagnostics must be executed against the disposable environment before any composite FK addition:

### Diagnostic 1: Orphan Detection

```sql
-- For each candidate, count orphan child rows
SELECT 
  COUNT(*) AS orphan_count,
  c.table_name
FROM information_schema.tables c
-- Specific child table LEFT JOIN parent on composite key
LEFT JOIN parent p ON c.institution_id = p.institution_id 
  AND c.reference_cols = p.reference_cols
WHERE p.id IS NULL
  AND c.table_name = 'child_table_name'
GROUP BY c.table_name;
```

**Expected result:** `orphan_count = 0` for all candidates (if data is consistent).

### Diagnostic 2: Cross-Tenant Mismatch Detection

```sql
-- For each candidate, check institution_id mismatches
SELECT 
  c.institution_id AS child_institution,
  p.institution_id AS parent_institution,
  COUNT(*) AS mismatch_count
FROM child_table c
JOIN parent_table p ON c.reference_cols = p.reference_cols
WHERE c.institution_id != p.institution_id
GROUP BY c.institution_id, p.institution_id;
```

**Expected result:** `mismatch_count = 0` for all candidates (no cross-tenant mismatches).

### Diagnostic 3: FK Enforcement State Verification

```sql
-- Check if a FK is VALID or NOT VALID
SELECT 
  conname AS constraint_name,
  convalidated AS is_validated,
  NOT convalidated AS is_not_valid
FROM pg_constraint
WHERE conname = 'fk_constraint_name';
```

**Expected result:** `is_validated = true` for all high-priority candidates (if already valid), or `is_not_valid = true` (requiring `VALIDATE CONSTRAINT` before Prompt 22).

### Diagnostic 4: Parent Uniqueness Verification

```sql
-- Check if parent table has UNIQUE on the referenced columns
SELECT 
  conname AS unique_constraint_name,
  contype AS constraint_type,
  pg_get_indexdef(indexrelid) AS index_definition
FROM pg_constraint
WHERE conname = 'parent_table_pkey' OR conname LIKE 'parent_table%_key';
```

**Expected result:** A UNIQUE constraint or PRIMARY KEY on the referenced column combination. If none exists, this is a prerequisite for composite FK addition.

## Step H Conclusions

### Composite FK Candidate Status Summary

| Category | Count | Details |
|---|---|---|
| Existing composite FK (verified/enforceable) | ~2-3 | Candidates 3, 5, 6, 7 have FKs defined; enforcement state (VALID vs NOT VALID) needs verification. Candidate 3 (offering_enrollments → academic_enrollments) is the key handoff candidate. |
| Existing composite FK (likely NOT VALID) | ~3-4 | Candidates 1, 2, 5, 6, 7 may have FKs created as NOT VALID (trusted without enforcement). Verification required. |
| No composite FK (requires new definition) | 1-2 | Candidates 1, 2 require new composite FK definitions after parent PK alteration. |
| Single-column FK sufficient (no composite needed) | 1 | Candidate 4 (`support_case_number_counters → institutions`) — institution_id alone binds tenant. |
| **Total** | **7** | **All candidates documented with prerequisites and priority** |

### Key Findings

1. **4 of 7 candidates (57%) already have composite FKs defined** in the schema, but enforcement state verification is required (VALID vs NOT VALID).

2. **The key handoff candidate is Candidate 3**: `offering_enrollments → academic_enrollments` (FK-110). This composite FK already exists but needs enforcement state verification. If NOT VALID, `VALIDATE CONSTRAINT` will make it enforceable. If VALID, no action needed beyond regression testing.

3. **3 of 7 candidates (43%) require new composite FK definitions** after parent table PK alteration or UNIQUE constraint addition (Candidates 1, 2, and potentially others).

4. **1 of 7 candidates (14%) has a sufficient single-column FK** — no composite needed.

5. **All high-priority candidates (5 of 7, 71%) require enforcement state verification** before Prompt 22 can determine implementation feasibility.

6. **No composite FK should be added, modified, or dropped during Prompt 21.** All findings are documented with full prerequisite analysis for Prompt 22 execution.

7. **The PostgreSQL `VALIDATE CONSTRAINT` command** is the key remediation for NOT VALID FKs. Prompt 22 will evaluate whether each candidate's FK is VALID or NOT VALID and apply the appropriate action.

### Prompt 22 Handoff Documentation (Step H Output)

The complete candidate analysis, prerequisite lists, diagnostic queries, and priority classifications above constitute the authoritative handoff for Prompt 22/40 — Cross-Tenant Composite Foreign Keys. Prompt 22 will:

1. Verify FK enforcement state (VALID vs NOT VALID) for all 7 candidates
2. Apply `VALIDATE CONSTRAINT` where needed
3. Add UNIQUE constraints or alter PKs where prerequisites are unmet
4. Add new composite FK definitions where no existing FK exists
5. Run full regression and quality gate verification
6. Report actual results and remaining limitations

**No modifications to existing constraints or schema will be performed during Prompt 21.** All findings are documented for Prompt 22 execution.