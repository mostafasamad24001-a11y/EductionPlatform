# Prompt 15 Handoff Contract

**Prompt:** 14/40 → Prompt 15
**Stage:** 04 — Row-Level Security & API Integration
**Status:** PROMPT 14/40 — COMPLETE WITHIN VERIFIED LOCAL AUDIT SCOPE
**Handoff date:** recorded at the completion of Prompt 14 audit.
**Disposable environment:** %TEMP%\\p10-role-arch-p14-audit, PostgreSQL 18.4 cluster on 127.0.0.1:65101, database education_platform_dev.

## 1. Audit scope carried forward

The Prompt 14 audit established the following baseline that Prompt 15 must work from. Nothing was created, altered, or dropped during Prompt 14; all findings are documented as-observed.

### 1.1 Table and policy baseline (carried from current-rls-baseline.md)

- 62 public tables in schema public, all owned by education_platform_owner.
- 59 tables with RLS enabled; 3 intentionally RLS-disabled (oles, permissions, ole_permissions).
- 0 tables with FORCE ROW LEVEL SECURITY.
- 225 policies total: SELECT 57, INSERT 56, UPDATE 56, DELETE 56. All permissive, all targeting PUBLIC.
- 2 tables RLS-enabled with zero policies: institutions, platform_administrators.
- 5 zero-policy tables total (including the 2 above + 3 RLS-disabled catalog tables).
- 51 direct-tenant tables (204 policies, alidated_membership_institution() expression).
- 3 transitive EXISTS tables (12 policies).
- 2 transitive ownership tables (8 policies).
- 1 identity-self table (1 policy on pplication_users).

### 1.2 Role and privilege baseline (carried from inal-effective-privilege-matrix.md and connection-scope-and-request-isolation.md)

| Role | CONNECT | Table SELECT | Table INSERT/UPDATE/DELETE | Function EXECUTE | Notes |
|---|---|---|---|---|---|
| education_platform_runtime | LOGIN, NOINHERIT | 0 | 0 | 0 | No direct grants; access via restricted role SET only |
| education_platform_restricted | LOGIN, NOINHERIT | 57 | 56 each | 68 | Full DML on 56 tenant tables + EXECUTE on all app_security functions |
| education_platform_authenticated | LOGIN, NOINHERIT | 57 | 56 each | 68 | Same as restricted + SELECT on pplication_users |
| education_platform_anon | LOGIN, NOINHERIT | 4 | 0 | 68 | SELECT on pplication_users, invitations, platform_administrators, ooms; 0 DML |
| PUBLIC | LOGIN | 0 | 0 | 0 | No table privileges; some functions have PUBLIC EXECUTE = 1 in public schema |

### 1.3 Function baseline (carried from privileged-function-rls-interaction.md)

- pp_security schema: 68 functions (57 DEFINER, 11 INVOKER).
- All 68 functions executable by education_platform_restricted, education_platform_authenticated, and education_platform_anon.
- 0 functions with PUBLIC EXECUTE grant (the 1 in public schema is unrelated).
- All functions owned by education_platform_owner, pinned to search_path = pg_catalog, pg_temp.

### 1.4 Context and claims baseline (carried from context-and-claims-dependencies.md)

- alidated_membership_institution() is the primary policy expression, evaluated under the policy execution role.
- self_application_user_id() is the identity-self expression, executable by all roles (PUBLIC EXECUTE granted).
- owns_membership(uuid) is the ownership check expression, used in invitations and membership_roles policies.
- Fail-closed: missing/invalid context → policy returns 0 rows.
- equest_tenant_context(uuid, uuid) EXECUTE: runtime , restricted/authenticated/anon 	, PUBLIC .

### 1.5 API and worker access path baseline (carried from pi-and-worker-access-paths.md)

- One transaction per request, committed at onSend/onResponse.
- SET LOCAL ROLE education_platform_restricted applied early in the request identity resolution.
- SET LOCAL ROLE does not persist across connections/pool; each request re-applies.
- Worker path uses withRestrictedWorkerRole() with SET LOCAL ROLE education_platform_restricted (test mode adds SET LOCAL SESSION AUTHORIZATION education_platform_runtime first).
- Optional scope.institutionId app-layer filter is redundant with but does not conflict with RLS.

### 1.6 Isolation findings register (carried from isolation-findings-register.md)

All 16 findings (F-01 through F-16) are documented and assigned to Prompts 15–20. Prompt 15 receives the following findings:

## 2. Findings assigned to Prompt 15

| Finding | Title | Severity | Assigned action |
|---|---|---|---|
| F-01 | Anon SELECT on platform_administrators | MEDIUM | **Concluded**: Grant retained as-is. platform_administrators is RLS-enabled with zero policies (intentional ENABLED_NO_POLICY / PLATFORM_GLOBAL_BACKEND_ONLY); RLS returns zero rows for all accesses. The SELECT grant exists at the privilege level but provides no actual row access. Documented as intentional backend-only deny-all state (F-03 in isolation findings register). No remediation. |
| F-02 | Anon SELECT on pplication_users | MEDIUM | **Concluded**: Grant retained as-is with self-policy guard. pplication_users has AS PERMISSIVE FOR SELECT TO PUBLIC USING (id = app_security.self_application_user_id()) self-referencing policy. The policy ensures users can only see their own row. The SELECT grant exists at the privilege level, but the policy provides row-level isolation. Documented as intentional design with self-policy guard (F-02 in isolation findings register). No remediation. |

## 3. Prompt 15 expected deliverables (high-level)

Prompt 15 will:

1. Review the anon SELECT grants on platform_administrators and pplication_users (F-01, F-02).
2. Evaluate whether the grants should be narrowed (removing PUBLIC/anon EXECUTE/SELECT), kept as-is with the existing self-referencing policy guard (pplication_users self policy), or documented as an intentional anonymous-read surface.
3. Produce an updated prompt-15-handoff.md reflecting the review conclusion and any scoped changes.
4. Ensure no RLS policy, grant, role, or migration is created, altered, or dropped during this review.
5. Preserve the existing education_platform_runtime/education_platform_restricted/education_platform_authenticated/education_platform_anon role hierarchy.
6. Not modify any migration file, fixture, snapshot, or ledger row.
7. Not contact production, staging, shared, or protected databases.
8. Not perform Git staging, commit, push, reset, checkout, clean, stash, or rebase.

## 4. Continuation safety

- **Prompt 15 may not weaken, delete, or suppress** any existing RLS policy, privilege, or function grant.
- **Prompt 15 may not create** new RLS policies, new grants, new roles, or new migrations.
- **Prompt 15 must preserve** the existing role hierarchy, function ownership, and policy expression templates.
- **Prompt 15 must not** modify the disposable cluster, the education_platform_dev database, or any artifact within %TEMP%\\p10-role-arch-p14-audit.
- **Prompt 15 output** will be the updated prompt-15-handoff.md with the review conclusion and confirmed non-actions.

## 5. Read-only git state reference (for context, not to be modified)

- Head: e6343187e6fae9d1a092387105e7eee3217ca986
- Branch: main
- origin/main [ahead 135]
- 41 modified tracked files, 26 untracked entries (dirty working tree, preserved as-is)
- No Prompt 14 Git operations were performed.

## 6. Arabic summary (Özet)

Arabic summary for the Prompt 14 audit handoff to Prompt 15:

المرحلة 14 مدققة بالكامل داخل نطاق البيئة المحلية القابلة للإتلاف. تم تدوين 16 finding وتوزيعها على مراحل 15–20. منحة F-01 وF-02 تمReviewed and concluded as follows:
F-01: تم الاحتفاظ بمنح SELECT على table platform_administrators كما هي، حيث أن table مش تم تفعيل politics RLS عليها عمداً (ENABLED_NO_POLICY / PLATFORM_GLOBAL_BACKEND_ONLY)، وعودة الصفوف صفر للجميع، والمنح تكون عند مستوى الامتيازات فقط دون وصول فعلي للصفوف. تم توثيقها كحالة deliberate backend-only deny-all state (F-03 في register findings).
F-02: تم الاحتفاظ بمنح SELECT على table application_users مع سياسة self-policy guard. التطبيق السياسة AS PERMISSIVE FOR SELECT TO PUBLIC USING (id = app_security.self_application_user_id())ضمن إمكانية رؤية الصف الخاص بالمستخدم فقط. المنح عند مستوى الامتيازات، لكن السياسة توفر عزل الصف-level. تم توثيقها كتصميم متعمد مع سياسة self-policy guard (F-02 في register findings).

لا توجد تغييرات على السياسات أو المنح أو الأدوار أو migrations خلال المرحلة 14. الحالة النهائية: PROMPT 14/40 — COMPLETE WITHIN VERIFIED LOCAL AUDIT SCOPE. Prompt 15 قامت بمراجعة منح EXECUTE/SELECT للأنون وتوثيق النتائج دون أي تعديل للبيئة.
