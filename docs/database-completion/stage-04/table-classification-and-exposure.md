# Table Classification and Exposure

**Prompt:** 14/40
**Evidence class:** `LOCAL RUNTIME VERIFIED`
**Basis:** `pg_class`, `pg_policy`, privilege catalogs, and the source-of-truth
registries `packages/database/src/security/tenant-ownership.ts` and
`packages/database/src/security/global-exposure.ts`.

## 1. Classification rules

Every `public` table falls into exactly one class:

| Class | Meaning | Policy shape |
|---|---|---|
| `DIRECT_TENANT` | Row carries `institution_id`; policy compares it to the validated membership institution. | 4 policies (S/I/U/D) |
| `TRANSITIVE_TENANT_EXISTS` | No trusted tenant column; tenant is derived through an `EXISTS` join to a tenant-owned parent. | 4 policies |
| `TRANSITIVE_TENANT_OWNERSHIP` | Membership-scoped rows; access derives from `owns_membership(...)`. | 4 policies |
| `IDENTITY_SELF` | Identity row; access derives from the caller's own application-user id. | 1 `SELECT` policy |
| `TENANT_ROOT_BACKEND_ONLY` | Tenant root; no request-role grant. | RLS enabled, 0 policies |
| `PLATFORM_GLOBAL_BACKEND_ONLY` | Platform-wide administration; no request-role grant. | RLS enabled, 0 policies |
| `SYSTEM_CATALOG_BACKEND_ONLY` | Static RBAC catalog metadata; no request-role grant. | RLS disabled, 0 policies |

"Backend-only" means the table is reachable only through the owner/privileged
application path; a future accidental request-role grant would resolve to zero
rows for the RLS-enabled tables, and would need a deliberate grant-and-policy
change for the RLS-disabled catalogs.

## 2. Class totals

| Class | Tables | Policies |
|---|---:|---:|
| `DIRECT_TENANT` | **51** | 204 |
| `TRANSITIVE_TENANT_EXISTS` | **3** | 12 |
| `TRANSITIVE_TENANT_OWNERSHIP` | **2** | 8 |
| `IDENTITY_SELF` | **1** | 1 |
| `TENANT_ROOT_BACKEND_ONLY` | **1** | 0 |
| `PLATFORM_GLOBAL_BACKEND_ONLY` | **1** | 0 |
| `SYSTEM_CATALOG_BACKEND_ONLY` | **3** | 0 |
| **Total** | **62** | **225** |

## 3. Full table inventory

`Pol` is the policy count; `Ctx` is the context function used by the policy
expression.

### 3.1 Direct tenant — 51 tables

| Table | RLS | Pol | Ctx |
|---|---|---:|---|
| `academic_cohorts` | on | 4 | `validated_membership_institution()` |
| `academic_enrollments` | on | 4 | `validated_membership_institution()` |
| `academic_levels` | on | 4 | `validated_membership_institution()` |
| `academic_programs` | on | 4 | `validated_membership_institution()` |
| `academic_terms` | on | 4 | `validated_membership_institution()` |
| `academic_year_rollovers` | on | 4 | `validated_membership_institution()` |
| `academic_years` | on | 4 | `validated_membership_institution()` |
| `announcements` | on | 4 | `validated_membership_institution()` |
| `assessment_attempt_answer_choices` | on | 4 | `validated_membership_institution()` |
| `assessment_attempt_answers` | on | 4 | `validated_membership_institution()` |
| `assessment_attempts` | on | 4 | `validated_membership_institution()` |
| `assessment_question_choices` | on | 4 | `validated_membership_institution()` |
| `assessment_questions` | on | 4 | `validated_membership_institution()` |
| `assessments` | on | 4 | `validated_membership_institution()` |
| `assignment_attachments` | on | 4 | `validated_membership_institution()` |
| `assignment_submissions` | on | 4 | `validated_membership_institution()` |
| `assignments` | on | 4 | `validated_membership_institution()` |
| `attendance_alerts` | on | 4 | `validated_membership_institution()` |
| `attendance_records` | on | 4 | `validated_membership_institution()` |
| `attendance_risk_policies` | on | 4 | `validated_membership_institution()` |
| `audit_logs` | on | 4 | `validated_membership_institution()` |
| `calendar_events` | on | 4 | `validated_membership_institution()` |
| `content_attachments` | on | 4 | `validated_membership_institution()` |
| `content_items` | on | 4 | `validated_membership_institution()` |
| `grade_entries` | on | 4 | `validated_membership_institution()` |
| `grade_entry_history` | on | 4 | `validated_membership_institution()` |
| `grade_items` | on | 4 | `validated_membership_institution()` |
| `holidays` | on | 4 | `validated_membership_institution()` |
| `institution_configs` | on | 4 | `validated_membership_institution()` |
| `institution_memberships` | on | 4 | `validated_membership_institution()` |
| `notification_recipients` | on | 4 | `validated_membership_institution()` |
| `notification_reminder_schedules` | on | 4 | `validated_membership_institution()` |
| `notifications` | on | 4 | `validated_membership_institution()` |
| `offering_enrollments` | on | 4 | `validated_membership_institution()` |
| `questions` | on | 4 | `validated_membership_institution()` |
| `rooms` | on | 4 | `validated_membership_institution()` |
| `scheduled_session_recurrence_exceptions` | on | 4 | `validated_membership_institution()` |
| `scheduled_session_recurrence_rule_teachers` | on | 4 | `validated_membership_institution()` |
| `scheduled_session_recurrence_rule_weekdays` | on | 4 | `validated_membership_institution()` |
| `scheduled_session_recurrence_rules` | on | 4 | `validated_membership_institution()` |
| `scheduled_session_teachers` | on | 4 | `validated_membership_institution()` |
| `scheduled_sessions` | on | 4 | `validated_membership_institution()` |
| `session_types` | on | 4 | `validated_membership_institution()` |
| `subject_offerings` | on | 4 | `validated_membership_institution()` |
| `subjects` | on | 4 | `validated_membership_institution()` |
| `support_case_attachments` | on | 4 | `validated_membership_institution()` |
| `support_case_messages` | on | 4 | `validated_membership_institution()` |
| `support_case_number_counters` | on | 4 | `validated_membership_institution()` |
| `support_case_status_history` | on | 4 | `validated_membership_institution()` |
| `support_cases` | on | 4 | `validated_membership_institution()` |
| `teaching_assignments` | on | 4 | `validated_membership_institution()` |

Direct-tenant expression template (all 204 policies):

```sql
-- SELECT / DELETE
USING (institution_id = app_security.validated_membership_institution())
-- INSERT
WITH CHECK (institution_id = app_security.validated_membership_institution())
-- UPDATE
USING (institution_id = app_security.validated_membership_institution())
WITH CHECK (institution_id = app_security.validated_membership_institution())
```

### 3.2 Transitive tenant via `EXISTS` — 3 tables

| Table | RLS | Pol | Tenant derivation |
|---|---|---:|---|
| `notification_delivery_attempts` | on | 4 | `EXISTS` → `notification_delivery_intents` → `notifications.institution_id` |
| `notification_delivery_intents` | on | 4 | `EXISTS` → `notifications.institution_id` |
| `question_versions` | on | 4 | `EXISTS` → `questions.institution_id` |

These tables have no `institution_id` column of their own in the owning
registry; the policy walks to a tenant-owned parent. The parent join itself
runs under the policy expression role, and the parent is also RLS-governed.

### 3.3 Transitive tenant via membership ownership — 2 tables

| Table | RLS | Pol | Expression |
|---|---|---:|---|
| `invitations` | on | 4 | `owns_membership(membership_id) AND owns_membership(created_by_membership_id)` |
| `membership_roles` | on | 4 | `owns_membership(membership_id)` |

`invitations` requires **both** the invited membership and the creating
membership to belong to the caller. This is stricter than a single membership
check and prevents a caller from creating an invitation on behalf of another
membership.

### 3.4 Identity self — 1 table

| Table | RLS | Pol | Expression |
|---|---|---:|---|
| `application_users` | on | 1 (`SELECT`) | `id = self_application_user_id()` |

No `INSERT`/`UPDATE`/`DELETE` policy exists, and the request roles hold no
write privilege on this table. Writes are denied twice: by privilege and by
the absence of a policy.

### 3.5 Backend-only and intentional states — 5 tables

| Table | Class | RLS | Pol | Request-role grant | Rationale |
|---|---|---|---:|---|---|
| `institutions` | `TENANT_ROOT_BACKEND_ONLY` | on | 0 | none | Tenant root is read through `app_security.request_tenant_context()`; an accidental grant yields zero rows. |
| `platform_administrators` | `PLATFORM_GLOBAL_BACKEND_ONLY` | on | 0 | none | Platform administration is backend-only; accidental grant yields zero rows. |
| `roles` | `SYSTEM_CATALOG_BACKEND_ONLY` | **off** | 0 | none | Static RBAC catalog; protected solely by absent privilege. |
| `permissions` | `SYSTEM_CATALOG_BACKEND_ONLY` | **off** | 0 | none | Static RBAC catalog; protected solely by absent privilege. |
| `role_permissions` | `SYSTEM_CATALOG_BACKEND_ONLY` | **off** | 0 | none | Static RBAC mapping; protected solely by absent privilege. |

`institutions` and `platform_administrators` are **not** missing policies.
`ENABLE ROW LEVEL SECURITY` with no policy is the intended deny-all state for a
backend-only table. Likewise, `roles`/`permissions`/`role_permissions` being
RLS-disabled is intentional because no request role can read them.

## 4. Exposure decisions and current state

The `global-exposure.ts` registry contains six non-tenant exposure decisions:

| Registry entry | Expected state | Observed |
|---|---|---|
| `application_users` — `SELF_ONLY` | RLS on, self policy | matches |
| `platform_administrators` — `PLATFORM_BACKEND_ONLY` | RLS on, no policy | matches |
| `institutions` — `TENANT_ROOT_BACKEND_ONLY` | RLS on, no policy | matches |
| `roles` — `SYSTEM_CATALOG_BACKEND_ONLY` | RLS off, no grant | matches |
| `permissions` — `SYSTEM_CATALOG_BACKEND_ONLY` | RLS off, no grant | matches |
| `role_permissions` — `SYSTEM_CATALOG_BACKEND_ONLY` | RLS off, no grant | matches |

No table is `UNCLASSIFIED` and no registry entry is missing from the catalog.

## 5. Exposure observations (not remediated here)

1. **Anon has `SELECT` on `platform_administrators` and
   `application_users`.** RLS returns zero rows today, and the self policy is
   bound to the caller's identity. The grant still widens the anonymous
   privilege surface and is recorded as `P14-01`.
2. **`institutions` is reachable only through a SECURITY DEFINER resolver.**
   The resolver is executable by anon (granted) but returns zero rows without
   an authenticated membership; this is recorded under the overbroad-EXECUTE
   finding `P14-02`.
3. **RLS-disabled catalogs depend entirely on privilege denial.** There is no
   row-level backstop if a future grant is added. Recorded as `P14-08`.
4. **Tenant consistency is not database-enforced for 45 direct-tenant tables.**
   Recorded as `P14-05` and assigned to Stage 05 (Prompts 21–22), not fixed in
   this audit.

## 6. Classification evidence

- `docs/database-completion/stage-04/rls-coverage-matrix.csv` — one row per
  table with class, RLS state, command counts, context dependency, and grants.
- `docs/database-completion/stage-04/rls-policy-inventory.json` — full policy
  and privilege inventory.
- `%TEMP%\p14-catalog-audit-dev.txt` sections P14-B, P14-D, P14-F, P14-G,
  P14-H, P14-I, P14-L, P14-Z.
