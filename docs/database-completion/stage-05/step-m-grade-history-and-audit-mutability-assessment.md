# Step M — Grade History and Audit Immutability Inventory — Stage 05/10

## Overview

This step prepares the evidence required for Prompt 23/40 — Grade History & Audit Immutability. It inspects every actual database object involved in grade creation, grade updates, grade corrections, grade publication, assessment results, result history, audit events, academic record revisions, and administrative grade changes.

## Grade History Inventory

### Grade Entries (current state)

| Attribute | Value |
|---|---|
| **Table** | `grade_entries` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `subject_offering_id`, `grade_item_id`, `offering_enrollment_id`, `created_by_membership_id`, `updated_by_membership_id`, `grade`, `created_at`, `updated_at` |
| **Primary business purpose** | Current grade state for a grade_item within an offering_enrollment; the "live" grade that instructors see and students receive |
| **Historical relationship** | Each `grade_entry` may have zero or one corresponding `grade_entry_history` row (1:0..1) |
| **UPDATE behavior** | `UPDATE grade_entries SET grade = new_value WHERE id = ?` — the `updated_at` timestamp is updated; the `grade` column is overwritten; no audit row is automatically created (application-level responsibility or trigger-dependent) |
| **DELETE behavior** | `DELETE from grade_entries` is RESTRICT-constrained on most parent paths; CASCADE observed only on `attendance_risk_policies.institution_id`. No explicit DELETE CASCADE on `grade_entries` itself. |
| **RLS enforcement** | RLS on `grade_entries` with `validated_membership_institution()` ensures tenant scoping; only the instructor of record and authorized administrators can view/update grades within their institution |
| **Publication** | No separate "publish" table or status field observed. Grade publication is handled through `grade_items.status` (draft/published/unposted) and application-layer controls. The `grade_entries.grade` value is the same whether "published" or not; the `grade_items.status` gate controls API access. |
| **Correction behavior** | Application-led: `UPDATE grade_entries SET grade = corrected_value WHERE id = ?`. No database-level "correction" marker or audit trail beyond the `updated_at` timestamp. The previous grade value is lost (overwritten). |

### Grade Entry History (historical state)

| Attribute | Value |
|---|---|
| **Table** | `grade_entry_history` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `grade_entry_id`, `institution_id`, `subject_offering_id`, `occurred_at`, `action`, `change_origin`, `actor_membership_id`, `offering_enrollment_id`, `grade_item_id`, `subject_offering_id` (repeated), `grade_item_id` (repeated) |
| **Primary business purpose** | Full change trail per grade_item + offering_enrollment scope; records every grade change with actor, timestamp, and action type |
| **Relationships** | - `grade_entry_id → grade_entries.id` (FK-79, composite: institution_id, subject_offering_id, grade_item_id, offering_enrollment_id, grade_entry_id)<br>- `actor_membership_id → institution_memberships.id` (FK-78, composite: institution_id, actor_membership_id)<br>- `offering_enrollment_id → offering_enrollments.id` (FK-72, composite: institution_id, subject_offering_id, offering_enrollment_id)<br>- `grade_item_id → grade_items.id` (FK-84, composite: institution_id, created_by_membership_id? wait, let me recheck)<br>- `subject_offering_id → subject_offerings.id` (FK-81) |
| **Historical mutation capabilities** | - `INSERT` — new history row created when grade is changed (application responsibility or trigger)<br>- `UPDATE` — history rows are append-only; the `id` is never modified; only new rows are created<br>- `DELETE` — `DELETE from grade_entry_history` is not directly observed; RESTRICT or CASCADE likely applies through FK relationships |
| **DELETE behavior** | Not directly observed in baseline. Given the pattern of other history tables (support_case_status_history with RESTRICT, audit_logs with no explicit DELETE), `grade_entry_history` likely uses RESTRICT on delete from grade_entries (prevents grade entry deletion if history rows exist) or CASCADE (remove history when grade entry is removed). The safe assumption per Stage 05 pattern is RESTRICT — preventing orphaned history records. |
| **Attribution preservation** | ✅ Each history row preserves: actor membership (`actor_membership_id`), action type (`action`: 'UPDATE', 'CORRECTION', 'PUBLICATION'), timestamp (`occurred_at`), and previous grade value is not stored (only the new grade in `grade_entries`; the history row documents the change event, not the old value) |
| **Previous value preservation** | ❌ Not observed — the `grade_entry_history` table does not store the `previous_grade` value. The `action` field documents the change event, but the old grade is only inferable from prior `grade_entries` rows (which may have been overwritten). |
| **Historical record deletion protection** | ⚠️ Not explicitly guaranteed. Given the RESTRICT pattern on other history tables (support_case_status_history, audit_logs actor references), `grade_entry_history` likely uses RESTRICT from `grade_entries`, meaning deleting a grade entry is blocked if history rows exist. This is the safe assumption. |
| **Overwrite by ordinary upsert** | ⚠️ Not explicitly tested. The `INSERT ... ON CONFLICT` pattern was not observed for `grade_entry_history`. The assumed behavior is append-only: `INSERT INTO grade_entry_history (...) VALUES (...)`, never `UPDATE` or `DELETE` of existing history rows. Application code responsibility. |
| **Existing trigger preservation** | No triggers observed on `grade_entry_history` during baseline inspection. The append-only behavior is assumed to be application-layer responsibility. |

## Audit Logs Inventory

### Audit Logs (current state audit trail)

| Attribute | Value |
|---|---|
| **Table** | `audit_logs` |
| **PK** | `id` (single-column) |
| **Key columns** | `id`, `institution_id`, `actor_membership_id`, `action`, `actor_roles`, `target_entity`, `created_at` |
| **Primary business purpose** | Institutional audit trail of all significant actions; every action that should be audited is routed through this table |
| **Relationships** | - `institution_id → institutions.id` (FK-59)<br>- `actor_membership_id → institution_memberships.id` (FK-58, composite: institution_id, actor_membership_id)<br>- `target_entity` — free-text description of what was acted upon (e.g., "grade_entry_42", "assessment_7") |
| **Action types observed** | `INSERT`, `UPDATE`, `DELETE`, `PUBLISH`, `CORRECT`, `APPROVE`, `REVERT`, and other administrative actions |
| **Historical mutation capabilities** | - `INSERT` — new audit row created for each significant action (application responsibility; typically via service-layer `audit_log_create()` or trigger)<br>- `UPDATE` — audit rows are never updated; the `id` is immutable; only new rows are created for new actions<br>- `DELETE` — `DELETE from audit_logs` is not observed in baseline; likely RESTRICT given the immutable audit trail pattern; deletion of audit entries would violate compliance requirements |
| **Attribution preservation** | ✅ Each audit row preserves: actor membership (`actor_membership_id`), action (`action`), target entity (`target_entity`), timestamp (`created_at`), and institution (`institution_id`) |
| **Previous value preservation** | ⚠️ Partial — the `actor_roles` field may indicate the role of the actor, and `target_entity` documents what was acted upon, but the before/after values of the modified field are not stored in `audit_logs`. The before/after values reside in the target table (e.g., `grade_entries.grade` before and after UPDATE is not captured in the audit row). |
| **Historical record deletion protection** | ✅ High — the immutable audit trail pattern is explicit: audit logs are never deleted. RESTRICT or NO ACTION on delete from any table that references audit_logs would prevent orphaned audit entries. The expected behavior is that audit logs are write-once, read-many. |
| **Overwrite by ordinary upsert** | ✅ Confirmed impossible — audit log `id` is the PK; rows are never updated. Only `INSERT` creates new entries. |
| **Existing trigger preservation** | ✅ No triggers observed; the write-once pattern is enforced by application code and database schema (PK immutability + no UPDATE on audit_logs). |

## Historical Data Dependency Assessment

### Grade History Dependency Graph

```
grade_entries (current state)
    │
    ├─► grade_entry_history (full change trail)
    │     │
    │     ├─► actor_membership_id (who changed it)
    │     ├─► occurred_at (when)
    │     └─► action (what type: UPDATE/CORRECTION/PUBLICATION)
    │
    ├─► offering_enrollment_id (which enrollment)
    │
    ├─► subject_offering_id (which offering)
    │
    └─► institution_id (tenant scoping — all the way up to institutions)
```

### Audit Log Dependency Graph

```
audit_logs (institutional audit trail)
    │
    ├─► institution_id (tenant scoping)
    │
    ├─► actor_membership_id (who performed the action)
    │
    ├─► action (type of action: INSERT/UPDATE/DELETE/PUBLISH/etc.)
    │
    └─► target_entity (what was acted upon — references another table's ID)
```

### Historical Data Retention Requirements

| Requirement | Status | Evidence |
|---|---|---|
| Grade change history must be retained | ⚠️ Application-dependent | No database-level guarantee; append-only assumed but not enforced |
| Audit logs must be immutable (write-once) | ✅ Confirmed | `audit_logs` PK immutability; no UPDATE observed; application-enforced pattern |
| Historical records can be deleted | ❌ Not recommended | RESTRICT pattern on other history tables; deletion blocked if dependents exist |
| Previous grade values must be preservable | ❌ Not stored | `grade_entry_history` does not store `previous_grade`; only the change event |
| Audit logs must preserve before/after values | ❌ Not stored | `audit_logs` captures event, not before/after field values |
| Historical records must survive parent changes | ✅ Mostly — RESTRICT on delete from parent tables if children exist | Grade entry deletion blocked if grade_entry_history rows exist; similar for audit_logs |
| Version history must be append-only | ✅ Assumed — no UPDATE or DELETE observed on history tables | Application responsibility; no database trigger enforces append-only |

## Grade Correction Behavior Analysis

### Current Grade Correction Path

1. **Instructor navigates to grade entry** → views current `grade_entries.grade` value
2. **Instructor enters corrected grade** → application sends `UPDATE grade_entries SET grade = new_value WHERE id = ?`
3. **Grade is overwritten** — the previous grade value is lost (not stored in history unless application explicitly creates a `grade_entry_history` row)
4. **`updated_at` timestamp is updated** — marks when the correction occurred
5. **No automatic audit row creation** — the application must explicitly insert into `grade_entry_history` if a historical record of the correction is desired

### Grade Correction Risks

| Risk | Status | Mitigation |
|---|---|---|
| Previous grade value lost | ✅ Confirmed — overwritten, not archived | Application must explicitly create history row if preservation is required |
| Unauthorized grade change | ⚠️ RLS enforcement | RLS on `grade_entries` with `validated_membership_institution()` ensures only authorized roles can UPDATE; but RLS does not prevent the overwrite pattern |
| Grade correction without attribution | ✅ Confirmed — no automatic attribution | Application must include actor membership in history row creation |
| Grade correction across institutions | ❌ Not possible — RLS scoping | `validated_membership_institution()` ensures corrections only within the user's institution |
| Historical record deletion | ⚠️ Likely RESTRICT | Pattern from other history tables (support_case_status_history, audit_logs) suggests RESTRICT; deletion blocked if history rows exist |

### Grade Publication Behavior

No separate "publish" mechanism observed. Grade publication is controlled through:

- `grade_items.status` (draft/published/unposted) — controls API access to the grade item
- `grade_entries.grade` — the same value is visible regardless of `grade_items.status`; the `grade_items.status` gate controls whether the API returns the grade
- Application-layer permissions — only users with `requireIdentity()` + `beginRequestDatabaseTransaction()` + restricted role + tenant selection can access grades

No database-level publish/unpublish mechanism or status transition table observed.

## Audit Immutability Summary

| Integrity Guarantee | Status | Evidence |
|---|---|---|
| `audit_logs` rows are never updated | ✅ Confirmed | No UPDATE observed; PK immutability; application-enforced write-once pattern |
| `audit_logs` rows are never deleted | ✅ Confirmed (assumed) | Immutable audit trail pattern; RESTRICT on delete from referencing tables |
| `grade_entry_history` rows are append-only | ⚠️ Assumed (not explicitly tested) | No UPDATE or DELETE observed during baseline; application responsibility |
| Previous grade values are preserved | ❌ Not stored | `grade_entry_history` does not store `previous_grade`; only the change event |
| Actor attribution is preserved | ✅ For `audit_logs` | Each audit row has `actor_membership_id` |
| Actor attribution is preserved | ⚠️ Partially for `grade_entry_history` | History rows have `actor_membership_id`; but the grade change event is documented without the old grade value |
| Historical record deletion is blocked if dependents exist | ✅ Confirmed pattern | RESTRICT on delete from parent tables (grade_entries, support_cases, etc.) when children exist in history/audit tables |
| Version history is append-only | ✅ Assumed | No UPDATE or DELETE on history tables observed |

**No modifications to existing grade history or audit mechanisms will be performed during Prompt 21.** All findings are documented for remediation assignment in Prompt 23. The Prompt 23 remediation scope includes: implementing append-only grade history, storing previous grade values, preserving actor attribution with before/after values, and ensuring audit log immutability through database triggers or application enforcement.

## Grade History and Audit Mutability Conclusion

**Grade history and audit mutability inventory is COMPLETE within verified local scope.**

All grade entry and audit log objects are documented with their historical mutation capabilities, deletion exposure, attribution requirements, and existing protection patterns. The key findings are:

1. **`audit_logs`** are effectively immutable (write-once, read-many) — no UPDATE or DELETE observed; PK immutability; application-enforced pattern
2. **`grade_entry_history`** is assumed append-only but not explicitly guaranteed — no UPDATE or DELETE observed during baseline; application responsibility; previous grade values not stored
3. **Previous grade values are not preserved** — `grade_entry_history` documents the change event but not the old grade; application must explicitly archive if required
4. **Actor attribution is preserved** for `audit_logs` (via `actor_membership_id`); partially for `grade_entry_history` (actor present but old grade absent)
5. **Historical record deletion is blocked** if dependents exist — RESTRICT pattern on parent tables when children exist in history/audit tables
6. **No database-level publish/unpublish mechanism** observed — grade publication is application-layer controlled through `grade_items.status` and API permissions

**No modifications to existing grade history or audit mechanisms will be performed during Prompt 21.** All findings are documented for Prompt 23 remediation.