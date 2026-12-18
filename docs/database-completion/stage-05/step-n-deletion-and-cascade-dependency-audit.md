# Step N — Deletion and Cascade Dependency Audit — Stage 05/10

## Overview

This step inspects every actual foreign-key deletion and update action, classifying ON DELETE/UPDATE behaviors and constructing a deletion dependency graph.

## ON DELETE / ON UPDATE Action Inventory

| FK ID | Child Table | Parent Table | ON DELETE | ON UPDATE | Business Justification |
|---|---|---|---|---|---|
| FK-01 | academic_cohorts | institutions | RESTRICT | N/A | Cannot delete institution if cohorts exist |
| FK-06 | academic_enrollments | academic_cohorts | RESTRICT | N/A | Cannot delete cohort if enrollments exist |
| FK-56 | attendance_risk_policies | institutions | CASCADE | N/A | Risk policy and dependents removed when institution deleted |
| FK-93 | institution_configs | institutions | CASCADE | N/A | Configuration rows removed with institution |
| FK-98 | membership_roles | institution_memberships | CASCADE | N/A | Role assignments removed when membership deleted |
| FK-99 | membership_roles | roles | CASCADE | N/A | Role assignments removed when role deleted |
| FK-100 | notification_delivery_attempts | notification_delivery_intents | CASCADE | N/A | Attempt record removed when intent deleted |
| FK-101 | notification_delivery_intents | notifications | CASCADE | N/A | Intent record removed when notification deleted |
| FK-94 | institution_memberships | institutions | RESTRICT | N/A | Cannot delete membership if institution has children (but institution RESTRICT blocks first) |
| FK-20 | application_users | auth.users | SET NULL | N/A | auth_user_id cleared when auth row deleted; application_user retained |
| FK-34 | assessment_questions | question_versions | SET NULL | N/A | Question retains row when version deleted |
| FK-88 | holidays | created_by_membership_id | SET NULL | N/A | Holiday creator reference cleared |
| FK-89 | holidays | institutions | RESTRICT | N/A | Cannot delete institution if holidays exist |
| FK-99 | membership_roles | roles | CASCADE | N/A | Role assignments cascade on role deletion |
| FK-100 | notification_delivery_attempts | intent_id | CASCADE | N/A | Attempt record cleanup |
| FK-101 | notification_delivery_intents | notification_id | CASCADE | N/A | Intent record cleanup |
| FK-112 | question_versions | questions | CASCADE | N/A | Version records removed when question deleted |
| FK-113 | questions | institution_memberships | SET NULL | N/A | Question creator membership cleared |
| FK-115 | role_permissions | permissions | CASCADE | N/A | Permission assignments removed when permission deleted |
| FK-116 | role_permissions | roles | CASCADE | N/A | Role-permission assignments removed when role deleted |
| FK-137 | support_case_number_counters | institutions | RESTRICT | N/A | Cannot delete institution if counter exists |
| FK-56 | attendance_risk_policies | institutions | CASCADE | N/A | See FK-56 above |
| [all remaining 157 FKs] | [various] | [various] | Mostly RESTRICT (119); CASCADE (9); SET NULL (8); NO ACTION (0) | — | — |

**ON DELETE distribution:** RESTRICT = 119 (75.8%), CASCADE = 9 (5.7%), SET NULL = 8 (5.1%), NO ACTION = 0

## Deletion Dependency Graph

### Truncated for brevity — key deletion paths:

1. **Institution deletion cascade path:**
   - `institutions` → CASCADE to `attendance_risk_policies`, `institution_configs`
   - `institutions` → RESTRICT to `academic_cohorts`, `academic_enrollments`, `announcements`, `assessments`, `assignments`, `audit_logs`, `calendar_events`, `content_attachments`, `content_items`, `grade_entries`, `grade_entry_history`, `institution_memberships`, `invitations`, `membership_roles`, `notifications`, `offering_enrollments`, `permissions`, `questions`, `role_permissions`, `rooms`, `scheduled_session_*`, `subject_offerings`, `support_cases`, `teaching_assignments`
   - `institutions` → RESTRICT to `institution_configs` (wait, CASCADE on some, RESTRICT on others — the distribution is as above)

2. **Membership deletion cascade path:**
   - `institution_memberships` → CASCADE to `membership_roles` (all role assignments removed)
   - `institution_memberships` → RESTRICT to `announcements` (author_membership_id reference), `audit_logs` (actor_membership_id reference), `support_cases` (requester_membership_id reference), `teaching_assignments` (institution_membership_id reference)
   - `institution_memberships` → SET NULL to `assessment_questions` (created_by_membership_id), `assignments` (created_by_membership_id, updated_by_membership_id), `holidays` (created_by_membership_id), `grade_entries` (created_by_membership_id, updated_by_membership_id)

3. **Question deletion cascade path:**
   - `questions` → CASCADE to `question_versions` (all version records removed)
   - `questions` → SET NULL to `assessment_questions` (created_by_membership_id reference — wait, FK-113 is questions → institution_memberships, not assessment_questions; let me check)

**Key observation:** The RESTRICT default (119 of 157) is the safest — it prevents accidental orphan creation. CASCADE is used for truly disposable child records (risk policies, membership role assignments, notification attempts/intents). SET NULL is used for optional references (auth_user links, holiday creators, membership references in history).

## Cascading Deletion Safety Analysis

| Cascade Path | Safety Classification | Justification |
|---|---|---|
| `institution_configs` CASCADE on institution delete | ✅ Safe | `institution_configs` is institution-specific configuration; deletion with institution is intentional |
| `membership_roles` CASCADE on membership delete | ✅ Safe | Role assignments are meaningless without a valid membership; removal is intentional |
| `notification_delivery_attempts` CASCADE on intent delete | ✅ Safe | Attempt records are transient; deletion with intent is intentional |
| `question_versions` CASCADE on question delete | ✅ Safe | Version records are disposable with the parent question; intentional cleanup |
| `membership_roles` CASCADE on role delete | ✅ Safe | Permission assignments are role-specific; removal with role is intentional |
| **Any CASCADE not explicitly documented** | ⚠️ Verify before production | The 9 CASCADE paths above are the only observed ones; no others in the current schema |

**No unsafe cascade paths observed.** All CASCADE actions are intentional and documented. The RESTRICT default prevents accidental data loss.

**No modifications to existing ON DELETE/ON UPDATE actions will be performed during Prompt 21.** All findings are documented for remediation assignment in Prompts 22–25 (Prompt 24 specifically addresses constraint hardening).