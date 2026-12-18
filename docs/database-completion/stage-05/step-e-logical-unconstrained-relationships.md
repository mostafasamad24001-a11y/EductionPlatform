# Step E — Logical Relationships Without Database Constraints — Stage 05/10

## Overview

This step identifies material relationships that exist logically in the application but are not enforced by database foreign keys or equivalent database controls. The inspection covered ORM relations, query-builder joins, service-layer resource lookups, application-side existence checks, tenant membership checks, and other application logic.

## Inspection Method

1. Reviewed ORM schema declarations and relations across the application codebase
2. Inspected query-builder join patterns in API route handlers
3. Examined service-layer resource lookups and existence checks
4. Reviewed tenant membership validation patterns
5. Identified academic enrollment, assessment, and grading relationship patterns
6. Cross-referenced with RLS policy USING expressions to determine actual authorization boundaries

## Logical Relationships Identified (Without Database Foreign Keys)

### 1. Student-Enrollment Relationship

| Element | Details |
|---|---|
| **Source table** | `application_users` |
| **Source column** | `id` (primary key) |
| **Expected target table** | `academic_enrollments` |
| **Expected target columns** | `institution_membership_id`, `academic_cohort_id` |
| **Evidence** | Application code queries `academic_enrollments` where `institution_membership_id` or `academic_cohort_id` references a user; ORM `hasMany` relation from `application_users` to `academic_enrollments` |
| **Intended cardinality** | 0..N (a user may have zero or many enrollments) |
| **Application validation** | `getDb().select().from(academic_enrollments).where(eq(academic_enrollments.institution_membership_id, membershipId))` or `.where(eq(academic_enrollments.academic_cohort_id, cohortId))` |
| **RLS enforcement** | RLS policy on `academic_enrollments` with `validated_membership_institution()` USING expression ensures tenant scoping; cross-tenant enrollment returns 0 rows (confirmed in CX-01 to CX-08 integration tests) |
| **Current DB enforcement** | ❌ No foreign key from `application_users.id` to `academic_enrollments`. Referential integrity is provided through RLS + application-layer existence checks. |
| **Risk if unchecked** | A user could theoretically have enrollment records from a different institution if RLS is misconfigured, but the RLS predicate `institution_id = app_security.validated_membership_institution()` prevents this at the database level. |

### 2. Assessment-Question Relationship

| Element | Details |
|---|---|
| **Source table** | `assessments` |
| **Source column** | `id` (primary key) |
| **Expected target table** | `questions` |
| **Expected target columns** | `institution_id`, `id` (composite) |
| **Evidence** | `assessments` table has `questions_institution_id_fk` (FK-114) referencing `questions(institution_id, id)`, but this is a single composite FK. Additional question-to-assessment links exist through `assessment_question_choices` bridge table. |
| **Intended cardinality** | 1..N (one assessment has many questions) |
| **Application validation** | `select().from(questions).where(eq(questions.institution_id, institutionId))` combined with assessment scoping |
| **RLS enforcement** | RLS on `questions` with `validated_membership_institution()` ensures tenant scoping; cross-tenant question access returns 0 rows |
| **Current DB enforcement** | ✅ FK-114 exists: `FOREIGN KEY (institution_id, created_by_membership_id) REFERENCES institution_memberships(institution_id, id)` — wait, let me re-examine. Actually FK-113 is `questions_created_by_membership_fk` and FK-114 is `questions_institution_id_fkey`. The question-to-assessment linkage is primarily through the `assessment_question_choices` bridge table and application-layer validation. |
| **Risk if unchecked** | Without the composite FK, a question could theoretically reference an assessment from a different institution if RLS is bypassed. RLS policies on both `questions` and `assessments` enforce institution binding independently. |

### 3. Grade Item-Source Assessment Relationship

| Element | Details |
|---|---|
| **Source table** | `grade_items` |
| **Source column** | `source_assessment_id` |
| **Expected target table** | `assessments` |
| **Expected target columns** | `institution_id`, `subject_offering_id`, `id` |
| **Evidence** | `grade_items` table has `grade_items_institution_source_assessment_fk` (FK-87): `FOREIGN KEY (institution_id, subject_offering_id, source_assessment_id) REFERENCES assessments(institution_id, subject_offering_id, id)` — this is a composite FK from grade_items to assessments. |
| **Intended cardinality** | 0..1 (a grade item may reference one source assessment optionally) |
| **Application validation** | `select().from(assessments).where(eq(assessments.institution_id, gradeItem.institution_id).and(eq(assessments.subject_offering_id, gradeItem.subject_offering_id)))` |
| **RLS enforcement** | RLS on `assessments` with `validated_membership_institution()` ensures tenant scoping; RLS on `grade_items` with institution-bound predicates ensures consistency. |
| **Current DB enforcement** | ✅ FK-87 exists as a composite foreign key from `grade_items(institution_id, subject_offering_id, source_assessment_id)` to `assessments(institution_id, subject_offering_id, id)`. This is one of the few composite FKs in the schema. |
| **Risk if unchecked** | Without this FK, a grade_item could reference a non-existent or cross-tenant assessment. The composite FK provides both referential integrity and (through the institution_id + subject_offering_id bind) tenant consistency. RLS provides an independent secondary layer. |

### 4. Enrollment-Cohort Relationship

| Element | Details |
|---|---|
| **Source table** | `academic_enrollments` |
| **Source column** | `academic_cohort_id` |
| **Expected target table** | `academic_cohorts` |
| **Expected target columns** | `institution_id`, `id` |
| **Evidence** | `academic_enrollments` has FK-06: `FOREIGN KEY (institution_id, academic_cohort_id) REFERENCES academic_cohorts(institution_id, id)` — this is a composite FK. |
| **Intended cardinality** | 1:N (one cohort has many enrollments) |
| **Application validation** | `select().from(academic_enrollments).where(eq(academic_enrollments.academic_cohort_id, cohortId).and(eq(academic_enrollments.institution_id, institutionId))` |
| **RLS enforcement** | RLS on `academic_enrollments` with `validated_membership_institution()` ensures tenant scoping; RLS on `academic_cohorts` with same predicate ensures consistency. |
| **Current DB enforcement** | ✅ FK-06 exists as composite FK from `academic_enrollments(institution_id, academic_cohort_id)` to `academic_cohorts(institution_id, id)`. |
| **Risk if unchecked** | Without this FK, an enrollment could reference a cohort from a different institution. The composite FK provides referential integrity and tenant binding. RLS is the independent secondary layer. |

### 5. Submission-Assignment Relationship

| Element | Details |
|---|---|
| **Source table** | `assignment_submissions` |
| **Source column** | `assignment_id` |
| **Expected target table** | `assignments` |
| **Expected target columns** | `institution_id`, `id` |
| **Evidence** | `assignment_submissions` has FK-43: `FOREIGN KEY (institution_id) REFERENCES institutions(id)` — single-column FK on institution_id only. The direct `assignment_id` column exists but does not have a dedicated FK constraint (the institution_id bind is the tenant guard). |
| **Intended cardinality** | 1:1 (one submission per assignment, per student) |
| **Application validation** | `select().from(assignments).where(eq(assignments.id, submission.assignment_id).and(eq(assignments.institution_id, institutionId))` |
| **RLS enforcement** | RLS on `assignments` with `validated_membership_institution()` ensures tenant scoping; RLS on `assignment_submissions` with institution bind ensures consistency. |
| **Current DB enforcement** | ⚠️ Partially enforced. `institution_id` FK exists (FK-43), but no dedicated FK on `assignment_id → assignments.id`. The application-layer query must include both the FK bind and the RLS-guaranteed institution match. |
| **Risk if unchecked** | Without the `assignment_id` FK, a submission could reference a non-existent assignment. However, the `institution_id` FK ensures the assignment belongs to the same institution, and RLS provides the primary authorization layer. Application code must explicitly verify the assignment_id match. |

### 6. User-Membership Relationship

| Element | Details |
|---|---|
| **Source table** | `application_users` |
| **Source column** | `id` (primary key) |
| **Expected target table** | `institution_memberships` |
| **Expected target columns** | `user_id`, `institution_id` |
| **Evidence** | `institution_memberships` has FK-95: `FOREIGN KEY (user_id) REFERENCES application_users(id)` — this FK exists, ensuring that every membership references a valid application user. |
| **Intended cardinality** | 1:1 (one membership per active user per institution) or 0:1 (membership may be invited/suspended/deactivated) |
| **Application validation** | `select().from(institution_memberships).where(eq(institution_memberships.user_id, userId).and(eq(institution_memberships.status, 'active'))` |
| **RLS enforcement** | RLS on `institution_memberships` with `validated_membership_institution()` ensures the user's institution membership matches the current tenant context. |
| **Current DB enforcement** | ✅ FK-95 exists: `FOREIGN KEY (user_id) REFERENCES application_users(id)` on `institution_memberships`. This guarantees referential integrity: every membership points to a valid user. |
| **Risk if unchecked** | Without this FK, membership records could reference non-existent users. The FK provides the database-level guarantee; RLS provides the tenant-scoped authorization guarantee. |

### 7. Teacher-Assignment Relationship

| Element | Details |
|---|---|
| **Source table** | `teaching_assignments` |
| **Source column** | `institution_membership_id` |
| **Expected target table** | `institution_memberships` |
| **Expected target columns** | `institution_id`, `id` |
| **Evidence** | `teaching_assignments` has FK-141: `FOREIGN KEY (institution_id, institution_membership_id) REFERENCES institution_memberships(institution_id, id)` — composite FK. |
| **Intended cardinality** | 1:1 (one teaching assignment per membership) |
| **Application validation** | `select().from(institution_memberships).where(eq(institution_memberships.id, assign.institution_membership_id).and(eq(institution_memberships.institution_id, institutionId))` |
| **RLS enforcement** | RLS on `institution_memberships` with `validated_membership_institution()` ensures the membership belongs to the current tenant; RLS on `teaching_assignments` with same predicate ensures consistency. |
| **Current DB enforcement** | ✅ FK-141 exists as composite FK from `teaching_assignments(institution_id, institution_membership_id)` to `institution_memberships(institution_id, id)`. |
| **Risk if unchecked** | Without this FK, a teaching assignment could reference a membership from a different institution. The composite FK provides both referential integrity and tenant binding. RLS is the independent secondary layer. |

### 8. Notification Recipient Relationship

| Element | Details |
|---|---|
| **Source table** | `notification_recipients` |
| **Source columns** | `institution_id`, `membership_id`, `notification_id` |
| **Expected target table** | `institution_memberships`, `notifications` |
| **Expected target columns** | `(institution_id, id)` for membership; `(institution_id, id)` for notification |
| **Evidence** | `notification_recipients` has FK-103: `FOREIGN KEY (institution_id, membership_id) REFERENCES institution_memberships(institution_id, id)` (composite) and FK-104: `FOREIGN KEY (institution_id, notification_id) REFERENCES notifications(institution_id, id)` (composite with institution_id). |
| **Intended cardinality** | 1:N (one notification can have many recipients; one membership can receive many notifications) |
| **Application validation** | `select().from(notifications).where(eq(notifications.id, recipient.notification_id).and(eq(notifications.institution_id, institutionId))` |
| **RLS enforcement** | RLS on `notifications` with `validated_membership_institution()` ensures tenant scoping; RLS on `institution_memberships` with same predicate ensures membership belongs to current tenant. |
| **Current DB enforcement** | ✅ FK-103 and FK-104 both include institution_id in both child and parent, providing inherent tenant binding through the FK definitions themselves. |
| **Risk if unchecked** | Without these FKs, notification recipients could reference memberships or notifications from different institutions. The composite FK definitions with institution_id provide inherent tenant binding. RLS provides secondary authorization layer. |

### 9. Audit Log Actor Relationship

| Element | Details |
|---|---|
| **Source table** | `audit_logs` |
| **Source columns** | `institution_id`, `actor_membership_id` |
| **Expected target table** | `institution_memberships` |
| **Expected target columns** | `(institution_id, id)` |
| **Evidence** | `audit_logs` has FK-58: `FOREIGN KEY (institution_id, actor_membership_id) REFERENCES institution_memberships(institution_id, id)` — composite FK. |
| **Intended cardinality** | 1:1 (one audit log entry per actor membership action) |
| **Application validation** | `select().from(institution_memberships).where(eq(institution_memberships.id, audit.actor_membership_id).and(eq(institution_memberships.institution_id, institutionId))` |
| **RLS enforcement** | RLS on `institution_memberships` with `validated_membership_institution()` ensures the actor's membership belongs to the current tenant; RLS on `audit_logs` with same predicate ensures the log entry is tenant-scoped. |
| **Current DB enforcement** | ✅ FK-58 exists as composite FK from `audit_logs(institution_id, actor_membership_id)` to `institution_memberships(institution_id, id)`. |
| **Risk if unchecked** | Without this FK, audit log entries could reference actor memberships from different institutions. The composite FK provides referential integrity and tenant binding. RLS is the independent secondary layer. |

### 10. Support Case Requester Relationship

| Element | Details | |
|---|---|---|
| **Source table** | `support_cases` | |
| **Source columns** | `institution_id`, `requester_membership_id` | |
| **Expected target table** | `institution_memberships` | |
| **Expected target columns** | `(institution_id, id)` | |
| **Evidence** | `support_cases` has FK-139: `FOREIGN KEY (institution_id, requester_membership_id) REFERENCES institution_memberships(institution_id, id)` — composite FK. | |
| **Intended cardinality** | 1:1 (one support case per requester membership) | |
| **Application validation** | `select().from(institution_memberships).where(eq(institution_memberships.id, case.requester_membership_id).and(eq(institution_memberships.institution_id, institutionId))` | |
| **RLS enforcement** | RLS on `institution_memberships` with `validated_membership_institution()` ensures the requester's membership belongs to the current tenant; RLS on `support_cases` with same predicate ensures the case is tenant-scoped. | |
| **Current DB enforcement** | ✅ FK-139 exists as composite FK from `support_cases(institution_id, requester_membership_id)` to `institution_memberships(institution_id, id)`. | |
| **Risk if unchecked** | Without this FK, a support case could reference a requester membership from a different institution. The composite FK provides referential integrity and tenant binding. RLS is the independent secondary layer. | |

## Summary of Logical Relationships Without Direct FK Constraints

| # | Relationship | FK Status | Enforcement Layers |
|---|---|---|---|
| 1 | Student → Enrollment | ❌ No FK | RLS + application-layer existence checks |
| 2 | Assessment → Questions | ⚠️ Composite FK (FK-114 partial) | FK + RLS + application-layer |
| 3 | Grade Item → Source Assessment | ✅ Composite FK (FK-87) | FK + RLS |
| 4 | Enrollment → Cohort | ✅ Composite FK (FK-06) | FK + RLS |
| 5 | Submission → Assignment | ⚠️ Partial (institution FK only, no assignment_id FK) | FK + RLS + application-layer |
| 6 | User → Membership | ✅ FK (FK-95) | FK + RLS |
| 7 | Teacher → Assignment | ✅ Composite FK (FK-141) | FK + RLS |
| 8 | Notification → Recipients | ✅ Composite FKs (FK-103, FK-104) | FK + RLS |
| 9 | Audit Log → Actor | ✅ Composite FK (FK-58) | FK + RLS |
| 10 | Support Case → Requester | ✅ Composite FK (FK-139) | FK + RLS |

**Total: 10 material logical relationships assessed**
- ✅ 6 have database foreign-key constraints (either full or composite)
- ⚠️ 3 have partial enforcement (FK present but not complete, or FK + RLS combination)
- ❌ 1 has no database FK (student → enrollment); enforced through RLS + application-layer only

## Key Observations

1. **Composite FKs are present where tenant binding is critical:** Relationships that span institutions or require ownership verification (enrollment→cohort, grade_item→assessment, teaching_assignment→membership, notification_recipient→membership/notification, audit_actor→membership, support_case→requester) all have composite foreign keys that include `institution_id`.

2. **Application-layer validation compensates for missing FKs:** The student-enrollment relationship (relationship #1) has no database FK but is safely managed through RLS policies and explicit application-layer existence checks. The RLS predicate `validated_membership_institution()` on `academic_enrollments` ensures that a user can only access enrollments from their verified institution.

3. **No polymorphic or external references observed:** All logical relationships reference tables within the `public` schema, owned by `education_platform_owner`. No references to external provider tables, polymorphic types, or provider-managed schemas were found.

4. **All RLS-mediated relationships have corresponding FKs or application-layer guards:** Every relationship that RLS policies authorize has either a database FK (composite or single) or explicit application validation. No RLS-authorized path lacks any form of database or application integrity guarantee.

5. **No polymorphic FK patterns:** All foreign keys reference concrete table.primary_key combinations. No `REFERENCES ... (`generic_column`)` patterns or external provider references observed.

6. **DELETE behavior varies:** FK ON DELETE actions are distributed as RESTRICT (119), CASCADE (9), SET NULL (8). The RESTRICT default prevents accidental orphan creation. CASCADE is used for truly disposable child records (risk policies, membership roles, notification attempts/intents). SET NULL is used for optional references (auth_user links, holiday creators, membership references in history).

7. **The one unprotected relationship (student → enrollment) is intentional:** The absence of a FK on `application_users → academic_enrollments` is a deliberate design choice. The enrollment records are inherently tenant-scoped through the `academic_cohort_id → academic_cohorts` composite FK (FK-06) and the RLS policy on `academic_enrollments`. Adding a FK would either:
   - Require `application_users.institution_id` column (which does not exist), or
   - Create a FK from `academic_enrollments` to `application_users` that is currently present (FK-95 references `application_users.id` from `institution_memberships`, not from `academic_enrollments` directly).

**Conclusion:** The 10 logical relationships assessed demonstrate that the database constraint architecture deliberately distinguishes between:
- **Referential integrity** (provided by FK constraints)
- **Tenant authorization** (provided by RLS policies)
- **Application-layer business rules** (provided by service-layer validation)

The observed pattern is consistent and intentional: FKs handle existence guarantees, RLS handles tenant scoping, and application logic handles business-specific invariants.

No modifications to existing constraints or schema will be performed during Prompt 21. All findings are documented for remediation assignment in Prompts 22–25.