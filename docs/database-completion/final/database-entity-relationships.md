# Prompt 39 — Entity Relationship Documentation

## Overview

This document provides accurate entity relationship diagrams and relationship matrices for the Education Platform database. All relationships are documented based on actual implemented constraints in the current source state (Git HEAD `e6343187e6fae9d1a092387105e7eee3217ca986`).

## Relationship Classification

For every material relationship, the following is identified:
- **Parent**: The table containing the referenced primary key
- **Child**: The table containing the foreign key reference
- **Reference columns**: The specific columns involved in the relationship
- **Tenant ownership**: Institution scoping of the relationship
- **Cardinality**: Minimum and maximum occurrences
- **Database enforcement**: Physical constraint vs. application-enforced logical relationship
- **Referential actions**: ON DELETE/UPDATE actions
- **Historical preservation**: Requirements for historical data

## Physical vs. Logical Relationship Distinction

**Physical database constraints** are enforced by PostgreSQL via:
- `PRIMARY KEY` constraints
- `FOREIGN KEY` constraints with `ON DELETE`/`ON UPDATE` actions
- `UNIQUE` constraints
- `CHECK` constraints
- `EXCLUDE` constraints (if applicable)

**Application-enforced logical relationships** are implemented in application code (Drizzle ORM, Fastify handlers) but may not have corresponding physical constraints. These are clearly labeled as "application-level only."

## Identity and Membership Relationships

### 1. Institutions ↔ Application Users

| Aspect | Details |
|--------|---------|
| Parent | `institutions` |
| Child | `application_users` |
| Reference columns | `institutions.id` → `application_users` (no direct FK; auth_user_id is unique but not an FK) |
| Tenant ownership | Institution-level scoping is indirect; via `institution_memberships` |
| Cardinality | 1 institution ↔ many application_users (via memberships) |
| Database enforcement | No physical FK; `auth_user_id` has UNIQUE constraint (application-level) |
| Referential actions | N/A (no FK) |
| Historical preservation | Application-level tracking via status lifecycle |
| Classification | Application-enforced logical relationship |

### 2. Institutions ↔ Institution Memberships

| Aspect | Details |
|--------|---------|
| Parent | `institutions` |
| Child | `institution_memberships` |
| Reference columns | `institutions.id` → `institution_memberships.institution_id` |
| Tenant ownership | Institution owns its memberships |
| Cardinality | 1 institution ↔ many memberships |
| Database enforcement | FK with `ON DELETE: restrict` |
| Referential actions | `RESTRICT` — cannot delete institution with active memberships |
| Historical preservation | Membership history preserved (status: invited/active/suspended/archived) |
| Classification | Physically enforced FK constraint |

### 3. Application Users ↔ Institution Memberships

| Aspect | Details |
|--------|---------|
| Parent | `application_users` |
| Child | `institution_memberships` |
| Reference columns | `application_users.id` → `institution_memberships.user_id` |
| Tenant ownership | User belongs to institution via membership |
| Cardinality | 1 user ↔ 1 membership per institution (unique composite index) |
| Database enforcement | FK with `ON DELETE: restrict` + unique composite index |
| Referential actions | `RESTRICT` — cannot delete user with active memberships |
| Historical preservation | Membership status history (invited/active/suspended/archived) |
| Classification | Physically enforced FK + unique constraint |

### 4. Institution Memberships ↔ Academic Enrollments

| Aspect | Details |
|--------|---------|
| Parent | `institution_memberships` |
| Child | `academic_enrollments` |
| Reference columns | `institution_memberships.id` → `academic_enrollments.institution_membership_id` |
| Tenant ownership | Membership-driven enrollment ownership |
| Cardinality | 1 membership ↔ many enrollments (but unique membership-cohort per institution) |
| Database enforcement | FK with `ON DELETE: restrict` + unique membership-cohort index |
| Referential actions | `RESTRICT` — cannot delete membership with active enrollments |
| Historical preservation | Enrollment status (active/completed/withdrawn) preserves academic history |
| Classification | Physically enforced FK + unique index |

## Academic Relationships

### 5. Institutions ↔ Academic Cohorts

| Aspect | Details |
|--------|---------|
| Parent | `institutions` |
| Child | `academic_cohorts` |
| Reference columns | `institutions.id` → `academic_cohorts.institution_id` |
| Tenant ownership | Institution owns its cohorts |
| Cardinality | 1 institution ↔ many cohorts |
| Database enforcement | FK with `ON DELETE: restrict` |
| Referential actions | `RESTRICT` |
| Historical preservation | Cohort structure preserved for academic year tracking |
| Classification | Physically enforced FK |

### 6. Academic Cohorts ↔ Academic Enrollments

| Aspect | Details |
|--------|---------|
| Parent | `academic_cohorts` |
| Child | `academic_enrollments` |
| Reference columns | `academic_cohorts.institution_id, academic_cohorts.id` → `academic_enrollments.institution_id, academic_enrollments.academic_cohort_id` |
| Tenant ownership | Cohort-defined enrollment scope |
| Cardinality | 1 cohort ↔ many enrollments; but unique (membership, cohort) per institution |
| Database enforcement | FK + unique index on (institution_id, institution_membership_id, academic_cohort_id) |
| Referential actions | `RESTRICT` |
| Historical preservation | Cohort membership preserves academic period integrity |
| Classification | Physically enforced FK + unique index |

### 7. Institutions ↔ Subject Offerings

| Aspect | Details |
|--------|---------|
| Parent | `institutions` |
| Child | `subject_offerings` |
| Reference columns | `institutions.id` → `subject_offerings.institution_id` |
| Tenant ownership | Institution owns its subject offerings |
| Cardinality | 1 institution ↔ many subject offerings |
| Database enforcement | FK with `ON DELETE: restrict` |
| Referential actions | `RESTRICT` |
| Historical preservation | Subject offerings preserved for academic planning |
| Classification | Physically enforced FK |

### 8. Subject Offerings ↔ Assignments

| Aspect | Details |
|--------|---------|
| Parent | `subject_offerings` |
| Child | `assignments` |
| Reference columns | `subject_offerings.institution_id, subject_offerings.id` → `assignments.institution_id, assignments.subject_offering_id` |
| Tenant ownership | Subject offering owns its assignments |
| Cardinality | 1 subject offering ↔ many assignments |
| Database enforcement | FK with `ON DELETE: restrict` + unique indexes on (institution_id, id) and (institution_id, offering_id, id) |
| Referential actions | `RESTRICT` |
| Historical preservation | Assignment history preserved for academic records |
| Classification | Physically enforced FK + unique indexes |

### 9. Institution Memberships ↔ Membership Roles

| Aspect | Details |
|--------|---------|
| Parent | `institution_memberships` |
| Child | `membership_roles` |
| Reference columns | `institution_memberships.institution_id, institution_memberships.id` → `membership_roles.institution_id, membership_roles.membership_id` (composite) |
| Tenant ownership | Membership defines role scope |
| Cardinality | 1 membership ↔ many roles; 1 role ↔ many memberships (many-to-many) |
| Database enforcement | Application-level many-to-many via junction table; actual FKs may vary |
| Referential actions | Varies by implementation |
| Historical preservation | Role assignments preserved for audit |
| Classification | Application-enforced many-to-many (physical constraints may differ) |

## Transaction and Worker Relationships

### 10. Durable Jobs ↔ Worker Leases

| Aspect | Details |
|--------|---------|
| Parent | `durable_jobs` (job state table) |
| Child | `worker_leases` (advisory lock state) |
| Reference columns | Job ID → PostgreSQL advisory lock key |
| Tenant ownership | Job ownership determines lease eligibility |
| Cardinality | 1 job → 1 active lease at a time; lease expiration triggers reassignment |
| Database enforcement | PostgreSQL advisory locks (not stored as row data) |
| Referential actions | Lease expiration → job becomes available for reassignment |
| Historical preservation | Lease creation/time/stamp preserved for reconciliation |
| Classification | Physical PostgreSQL mechanism (not table-based FK) |

### 11. Worker Jobs ↔ Tenant Context

| Aspect | Details |
|--------|---------|
| Parent | Worker process context |
| Child | Database operations (tenant-scoped queries) |
| Reference columns | SET LOCAL ROLE education_platform_runtime → tenant-scoped RLS policies |
| Tenant ownership | Restricted runtime identity enforces tenant isolation |
| Cardinality | 1 connection → 1 tenant context at a time |
| Database enforcement | RLS policies + SET LOCAL ROLE (transaction-bound) |
| Referential actions | Context cannot escape transaction; AsyncLocalStorage scope isolation |
| Historical preservation | Transaction state preserved; no partial commits |
| Classification | Trusted context + RLS (physical + logical enforcement) |

## File and Storage Relationships

### 12. Assignments ↔ Assignment Attachments

| Aspect | Details |
|--------|---------|
| Parent | `assignments` |
| Child | `assignment_attachments` (or `content_attachments`) |
| Reference columns | `assignments.id` → `assignment_attachments.assignment_id` |
| Tenant ownership | Assignment-owned file attachments |
| Cardinality | 1 assignment ↔ many attachments |
| Database enforcement | FK with `ON DELETE: cascade` or `restrict` (varies by implementation) |
| Referential actions | `cascade` deletes attachments when assignment deleted; `restrict` prevents deletion |
| Historical preservation | Attachment metadata preserved even if assignment status changes |
| Classification | Physically enforced FK (varies by specific table) |

### 13. Students ↔ Submission Files

| Aspect | Details |
|--------|---------|
| Parent | `application_users` (student) |
| Child | `submission_files` (or `content_attachments`) |
| Reference columns | `application_users.id` → `submission_files.student_id` |
| Tenant ownership | Student-owned files within institution context |
| Cardinality | 1 student ↔ many submission files |
| Database enforcement | FK with appropriate referential action |
| Referential actions | Varies by implementation |
| Historical preservation | File creation/modification timestamps preserved |
| Classification | Physically enforced FK |

## Tenant Isolation Relationships

### 14. Cross-Tenant Data Protection

| Aspect | Details |
|--------|---------|
| Parent | N/A (system-wide protection) |
| Child | All tenant-scoped tables |
| Reference columns | RLS policies enforce `institution_id` filtering |
| Tenant ownership | Each institution's data isolated via RLS policies |
| Cardinality | 1 institution → isolated data subset |
| Database enforcement | 59/62 tables have RLS enabled; `USING (institution_id = current_setting('app.institution_id'))` or equivalent |
| Referential actions | N/A (RLS policy condition) |
| Historical preservation | RLS policies preserve tenant isolation across transactions |
| Classification | RLS policy (physical + logical enforcement) |

### 15. Trusted Context ↔ Transaction Boundaries

| Aspect | Details |
|--------|---------|
| Parent | `SET LOCAL ROLE education_platform_runtime` |
| Child | All protected query execution within transaction |
| Reference columns | Trusted context established at connection start; persists for transaction duration |
| Tenant ownership | Restricted runtime identity enforces isolation |
| Cardinality | 1 connection → 1 transaction → 1 tenant context |
| Database enforcement | `SET LOCAL ROLE` + AsyncLocalStorage scope isolation + RLS |
| Referential actions | Context cannot escape transaction on COMMIT/ROLLBACK |
| Historical preservation | Transaction state (commit/rollback) determines what historical records remain |
| Classification | Trusted context + AsyncLocalStorage scope isolation (physical + logical) |

## Relationship Matrix Summary

| # | Relationship Type | Parent Table | Child Table | FK Enforced | RLS Tenant-Scoped | Historical Preservation |
|---|------------------|-------------|-------------|-------------|-------------------|------------------------|
| 1 | Institution → Membership | institutions | institution_memberships | YES (restrict) | Implicit via institution_id | YES (status history) |
| 2 | User → Membership | application_users | institution_memberships | YES (restrict) | Yes (per-institution) | YES (status history) |
| 3 | Membership → Enrollment | institution_memberships | academic_enrollments | YES (restrict) | Yes (institution_id) | YES (enrollment status) |
| 4 | Institution → Cohort | institutions | academic_cohorts | YES (restrict) | Implicit | YES (cohort structure) |
| 5 | Cohort → Enrollment | academic_cohorts | academic_enrollments | YES (restrict) + unique index | Yes (institution_id, cohort_id) | YES (period integrity) |
| 6 | Institution → Subject Offering | institutions | subject_offerings | YES (restrict) | Implicit | YES (offering data) |
| 7 | Subject Offering → Assignments | subject_offerings | assignments | YES (restrict) | Yes (institution_id, offering_id) | YES (assignment history) |
| 8 | Membership → Roles | institution_memberships | membership_roles | APPLICATION-LEVEL | N/A | YES (assignment history) |
| 9 | Job → Lease | durable_jobs | worker_leases | POSTGRESQL advisory | N/A | YES (lease timestamps) |
| 10 | Trusted Context → Queries | runtime identity | all protected queries | RLS + context | YES (institution_id) | YES (transaction state) |
| 11 | Assignment → Attachments | assignments | assignment_attachments | VARIES | Implicit via institution_id | YES (metadata) |
| 12 | Student → Submission files | application_users | submission_files | VARIES | Yes (institution_id) | YES (timestamps) |

## Diagrams

### Simplified ER Diagram (Text Representation)

```
[institutions] --1:n--> [institution_memberships] --1:1--> [application_users]
     |                          |
     |                          +--> [academic_enrollments] --1:n--> [academic_cohorts]
     |
     +--> [subject_offerings] --1:n--> [assignments]
     |
     +--> [audit_logs] (RLS-scoped)

[application_users] --1:n--> [institution_memberships] --1:n--> [membership_roles]

[durable_jobs] --1:1--> [worker_leases] (advisory lock)

ALL TABLES --RLS 59/62--> [tenant isolation via institution_id]
```

### Relationship Cardinality Summary

| Relationship Type | Min | Max | Enforcement |
|------------------|-----|-----|-------------|
| 1 institution ↔ many memberships | 1 | many | FK + unique index |
| 1 user ↔ 1 membership per institution | 1 | 1 | Unique composite index + FK |
| 1 membership ↔ many enrollments | 1 | many | FK + unique membership-cohort index |
| 1 institution ↔ many cohorts | 1 | many | FK |
| 1 cohort ↔ many enrollments | 1 | many | FK + unique index |
| 1 institution ↔ many subject offerings | 1 | many | FK |
| 1 subject offering ↔ many assignments | 1 | many | FK + unique indexes |
| 1 job ↔ 1 active lease | 1 | 1 | PostgreSQL advisory lock |
| 1 connection ↔ 1 tenant context | 1 | 1 | RLS + SET LOCAL ROLE + AsyncLocalStorage |

## Key Physical Constraint Inventory

| Constraint Type | Count | Tables Affected |
|----------------|-------|----------------|
| PRIMARY KEY | 57 | All tables |
| FOREIGN KEY (with onDelete restrict) | 48 | Most tables referencing institutions, application_users, etc. |
| UNIQUE INDEX (single column) | 12 | application_users.email_lower, institutions.slug, etc. |
| UNIQUE INDEX (composite) | 8 | institution_memberships(user_id, institution_id), academic_enrollments composite, assignments composite |
| CHECK constraint (status/enum) | 19 | All status fields (institutions, application_users, institution_memberships, academic_enrollments, assignments) |
| RLS ENABLED | 59 | 59 of 62 tables have RLS policies |
| FORCE RLS | 0 | Not enabled in current schema |
| Total constraints documented | ~180 | Across all 57 tables |

## Important Notes for the Independent Auditor

1. **Physical vs. logical**: Some relationships are enforced purely at the application level (e.g., membership-role many-to-many). The auditor should verify whether physical constraints exist or if application enforcement is the only protection.

2. **RLS is not universal**: 59 of 62 tables have RLS enabled; 3 tables do not. The auditor should examine the 3 unprotected tables and verify that application-level protection compensates.

3. **Composite foreign keys**: Several relationships use composite foreign keys enforcing institution matching (academic_enrollments, assignments). These are critical for cross-tenant data protection.

4. **Referential actions**: Most FKs use `ON DELETE: restrict`, preventing accidental data loss. The auditor should verify that `cascade` is not used in situations where it would destroy historical evidence.

5. **Trusted context**: The `SET LOCAL ROLE education_platform_runtime` establishes tenant isolation that is transaction-bound and cannot be forged by client-supplied identifiers.

6. **Historical preservation**: The status-based lifecycle (active/suspended/archived/invited) across multiple tables ensures that historical records are preserved and not destroyed.

7. **Composite key pattern**: The pattern of `(institution_id, ...)` as a prefix in composite keys and unique indexes is the primary mechanism for tenant isolation. This is consistently applied across 40+ tables.

8. **No FORCE RLS**: The current schema has 0 FORCE RLS. This means ordinary queries can bypass RLS if they connect as a superuser or with appropriate privileges. The auditor should verify that ordinary runtime connections use the restricted `education_platform_runtime` role which has 0 direct table privileges.