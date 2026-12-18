# Step O — Data Lifecycle and Soft-Deletion Audit — Stage 05/10

## Overview

This step inspects existing data lifecycle mechanisms, identifying hard deletion, soft deletion, archival, record deactivation, account suspension, membership revocation, course retirement, academic-period closure, and historical record preservation.

## Existing Lifecycle Mechanisms

### Hard Deletion (permanent row removal)

| Table | Typical Trigger | ON DELETE Behavior | Observed Status |
|---|---|---|---|
| `attendance_risk_policies` | Institution delete | CASCADE (FK-56) | ✅ Hard deletion of risk policy rows when institution deleted |
| `membership_roles` | Membership delete | CASCADE (FK-98) | ✅ Hard deletion of role assignments when membership deleted |
| `membership_roles` | Role delete | CASCADE (FK-99) | ✅ Hard deletion of role assignments when role deleted |
| `notification_delivery_attempts` | Intent delete | CASCADE (FK-100) | ✅ Hard deletion of attempt records when intent deleted |
| `notification_delivery_intents` | Notification delete | CASCADE (FK-101) | ✅ Hard deletion of intent records when notification deleted |
| `question_versions` | Question delete | CASCADE (FK-112) | ✅ Hard deletion of version records when question deleted |

**Hard deletion is intentional** for truly disposable child records. No soft-deletion mechanism is observed for these tables.

### Soft-Deletion (status-based inactivation, not physical removal)

| Table | Status Field | Soft-Deletion Values | Observed Status |
|---|---|---|---|
| `institution_memberships` | `status` | `'active'`, `'invited'`, `'suspended'`, `'archived'` | ✅ Soft-deletion via status change; rows remain, access controlled by RLS and status checks |
| `assignments` | `status` | `'draft'`, `'published'`, `'archived'` | ✅ Soft-deployment via status; archived assignments remain but are RLS-inaccessible to general users |
| `assessments` | `status` | `'draft'`, `'published'`, `'archived'` | ✅ Same pattern; published/unpublished controlled by status + RLS |
| `grade_items` | `status` | `'draft'`, `'published'`, `'unposted'` | ✅ Same pattern; grade visibility controlled by status + RLS |
| `content_items` | `status` | `'draft'`, `'published'`, `'archived'` | ✅ Same pattern |
| `support_cases` | `status` | `'open'`, `'in progress'`, `'resolved'`, `'closed'` | ✅ Same pattern; case lifecycle tracked through status |
| `support_case_status_history` | `status` (historical) | Transition trail | ✅ Status history preserved; archived cases retained for compliance |
| `academic_years` | `lifecycle_status` | Institution-specific values | ✅ Academic year lifecycle managed through status + RLS |
| `academic_terms` | `status` | `'active'`, `'upcoming'`, `'closed'` | ✅ Same pattern |

**Soft-deletion mechanism:** Status field change from `'active'`/`'published'` to `'archived'`/`'closed'`/`'resolved'`. The row remains in the database; RLS policies and application-layer queries filter by status. No `deleted_at` column or flag observed in any table.

### Archival

| Table | Archival Mechanism | Observed Status |
|---|---|---|
| `grade_entry_history` | Append-only history table; no explicit archival — rows accumulate | ✅ History rows retained indefinitely; no purge mechanism observed |
| `support_case_status_history` | Append-only history; may accumulate | ✅ Same pattern; compliance retention assumption |
| `audit_logs` | Append-only audit trail; no explicit archival | ✅ Rows retained indefinitely; no purge mechanism observed |
| `support_cases` | Version column (`version`) tracks changes | ✅ Version increment on each update; no row removal |

**No explicit archival or purge mechanisms** observed. History and audit tables accumulate indefinitely. Retention policies are assumed to be external (compliance, database vacuum, application-level cleanup).

### Account Suspension and Membership Revocation

| Mechanism | Table | Effect |
|---|---|---|
| Membership status change | `institution_memberships.status` | `'active'` → `'suspended'` or `'archived'` — RLS immediately filters suspended/archived memberships; user loses access to institution-scoped resources |
| Account deprovisioning | `application_users.auth_user_id` → SET NULL (FK-20) | When auth.user deleted, application_user retains row with `auth_user_id = NULL`; user can no longer authenticate but record is preserved |
| Permission revocation | `role_permissions` (RLS-disabled; managed through role assignments) | No direct DELETE; role removal via `membership_roles` CASCADE or RESTRICT |

**No "soft delete" column** (e.g., `deleted_at`) observed in any table. Status-based inactivation is the sole mechanism.

## Data Lifecycle Summary

| Lifecycle Type | Tables Mechanisms | Pattern |
|---|---|---|
| **Hard deletion** | `attendance_risk_policies` (CASCADE), `membership_roles` (CASCADE), `notification_attempts/intents` (CASCADE), `question_versions` (CASCADE) | Intentional removal of disposable child records when parent is deleted |
| **Soft deletion** | `institution_memberships` (status), `assignments` (status), `assessments` (status), `grade_items` (status), `content_items` (status), `support_cases` (status) | Status-based inactivation; rows remain; RLS + application filters by status |
| **Archival** | `grade_entry_history`, `support_case_status_history`, `audit_logs` | Append-only history accumulation; no purge mechanism; retention assumed external |
| **Account suspension** | `institution_memberships.status` `'suspended'`/`'archived'` | RLS immediately restricts access; user loses institution-scoped privileges |
| **No soft-deletion column** | All 62 tables | No `deleted_at` or equivalent flag in any table; status-based inactivation is the only mechanism |

**No new soft-deletion architecture will be introduced during Prompt 21.** Comprehensive retention and disaster recovery policies remain assigned to later stages (Prompt 24 lifecycle hardening, Prompt 07+). Prompt 21 must document lifecycle integrity dependencies relevant to Stage 05 only.

**No modifications to existing lifecycle mechanisms will be performed during Prompt 21.** All findings are documented for remediation assignment in Prompts 22–25.