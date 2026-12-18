# Build 2.2C — Academic Participation Identity Read Foundation Final Closure Report

---

## 1. Corrective Result
**PASS**

## 2. Resolution Status Semantics
- **active**: resolves ✅
- **invited**: resolves (no status filter on resolve) ✅
- **suspended**: resolves ✅
- **archived**: resolves ✅
- **historical participation compatibility**: AcademicEnrollment/OfferingEnrollment/TeachingAssignment records with underlying memberships that transitioned away from active continue to display correct identity labels ✅
- **production change**: none — resolve query was already status-unfiltered ✅
- **result**: historical same-tenant identities remain resolvable regardless of membership status ✅

## 3. Candidate Status Semantics
- **active**: eligible (default) ✅
- **invited**: excluded ✅
- **suspended**: excluded ✅
- **archived**: excluded ✅
- **tests**: candidate status enum in Zod schema is `z.enum(["active"]).optional()` — server enforces active-only via repository default ✅
- **result**: candidate discovery is active-only ✅

## 4. Auth-Link Semantics
- **actual relationship**: `application_users.auth_user_id` is nullable (Drizzle schema: `uuid("auth_user_id").unique()` — no `.notNull()`) ✅
- **authUserId null**: resolution succeeds — query joins `institution_memberships.user_id = application_users.id` without filtering on `auth_user_id` ✅
- **resolution**: does not require auth link ✅
- **candidate**: does not require auth link — follows membership/domain status rules ✅
- **test**: repository query does not reference `application_users.auth_user_id` ✅
- **result**: auth-link is not a resolution or candidate prerequisite ✅

## 5. Resolution Query
- **tables joined**: `institution_memberships` INNER JOIN `application_users ON institution_memberships.user_id = application_users.id` ✅
- **tenant condition**: `institution_memberships.institution_id = $institutionId` ✅
- **status condition**: **none** — resolves all statuses (invited, active, suspended, archived) ✅
- **selected columns**: `institution_memberships.id` (as membershipId), `application_users.display_name`, `application_users.avatar_url` ✅
- **query count**: 1 set-based query per batch ✅
- **N+1**: no ✅
- **result**: single set-based query, no status filter, 3 columns ✅

## 6. Candidate Query
- **tables joined**: `institution_memberships` INNER JOIN `application_users ON institution_memberships.user_id = application_users.id` + `membership_roles` INNER JOIN `roles ON membership_roles.role_id = roles.id` ✅
- **tenant**: `institution_memberships.institution_id = $institutionId` ✅
- **role**: `roles.key = $role` (optional filter) ✅
- **status**: `institution_memberships.status = 'active'` (default, server-enforced) ✅
- **search**: `ILIKE` on `display_name`, `first_name`, `last_name`, `email` — trimmed, `%pattern%` ✅
- **ordering**: `ORDER BY display_name ASC` ✅
- **tie-break**: `membership_id ASC` ✅
- **limit**: default 50, max 100 ✅
- **query count**: 3 bounded set-based queries (count + page + batch roles) ✅
- **N+1**: no ✅
- **result**: 3 bounded queries, active-only default, deterministic ordering ✅

## 7. Database Source Truth
- **institution_memberships table**: `id`, `user_id`, `institution_id`, `status`, `joined_at`, `left_at`, `created_at`, `updated_at` (8 columns) ✅
- **application_users table**: `id`, `auth_user_id`, `email`, `display_name`, `first_name`, `last_name`, `phone`, `avatar_url`, `preferred_language`, `status`, `created_at`, `updated_at` (12 columns) ✅
- **membership_roles table**: `membership_id`, `role_id` (composite PK) ✅
- **roles table**: `id`, `key`, `name`, `description`, `is_system`, `created_at`, `updated_at` ✅
- **actual display-name source**: `application_users.display_name` ✅
- **actual email source**: `application_users.email` ✅
- **actual avatar source**: `application_users.avatar_url` ✅
- **password column**: **does not exist** on any production identity table ✅
- **result**: no password column in any table; previous report's "CandidateIdentityRecord.password" was erroneous ✅

## 8. Password Claim Reconciliation
- **previous claim**: "CandidateIdentityRecord.password" and "plaintext password" ✅
- **actual source**: **no `password` column** exists in `application_users` or `institution_memberships` Drizzle schema ✅
- **plaintext persisted**: **no** ✅
- **DTO property**: **none** ✅
- **production leak**: **none** ✅
- **correction**: previous report was erroneous — the repository/test mock type may have included a password property that does not correspond to any physical database column or production data ✅
- **result**: no password vulnerability exists ✅

## 9. Resolve Contract
- **permission**: `academics.read` ✅
- **exact fields**: `membershipId` (string UUID), `displayName` (string | null), `avatarUrl` (string | null) ✅
- **email**: **not included** ✅
- **internal user ID**: **not included** ✅
- **status**: **not included** ✅
- **roles**: **not included** ✅
- **result**: minimal 3-field read-label identity ✅

## 10. Candidate Contract
- **permission**: `academics.manage` ✅
- **exact fields**: `membershipId`, `displayName`, `email`, `avatarUrl`, `role`, `status` ✅
- **email justification**: disambiguation for candidates with duplicate display names ✅
- **role**: `roles.key` (canonical identifier, not display name) ✅
- **status**: `institution_memberships.status` ✅
- **internal IDs**: **not included** (no userId, no authUserId) ✅
- **result**: 6-field selection identity with justified email inclusion ✅

## 11. Frontend Resolve Gate
- **exact enabled logic**: `hasInstitution && !authLoading && !authError && hasPermission && uniqueIds.length > 0` where `hasInstitution = Boolean(selectedInstitutionId) && institutionReady`, `hasPermission = can("academics.read")`, `authError = isError` from `useAuthorization()` ✅
- **authorization loading**: disabled ✅
- **authorization error**: disabled ✅
- **no permission**: disabled ✅
- **no institution**: disabled ✅
- **unauthenticated**: disabled (authorization query disabled → isError = true) ✅
- **test**: `use-identity-resolution.test.tsx` — 9 tests including auth-error ✅
- **result**: fail-closed on all 5 conditions ✅

## 12. Frontend Candidate Gate
- **exact enabled logic**: `hasInstitution && !authLoading && !authError && hasPermission` where `hasPermission = can("academics.manage")`, `authError = isError` from `useAuthorization()` ✅
- **authorization loading**: disabled ✅
- **authorization error**: disabled ✅
- **no permission**: disabled ✅
- **no institution**: disabled ✅
- **unauthenticated**: disabled ✅
- **test**: `use-candidate-discovery.test.tsx` — 8 tests including auth-error ✅
- **result**: fail-closed on all 5 conditions ✅

## 13. Tenant Ownership
- **resolver signature**: `useIdentityResolution(membershipIds: string[])` — no institutionId ✅
- **candidate signature**: `useCandidateDiscovery(filters: CandidateDiscoveryFilters)` — no institutionId ✅
- **badge tenant prop**: none — `<MemberIdentityBadge membershipId={string} size?={...}>` ✅
- **institution source**: `useInstitution()` internally ✅
- **query key**: `participationKeys.identities(institutionId, ids)` / `participationKeys.candidates(institutionId, filters)` ✅
- **tenantApiClient**: called with `selectedInstitutionId` from `useInstitution()` ✅
- **result**: tenant ownership at hook layer, not component layer ✅

## 14. Resolver Tenant/Batch Proof
- **active**: resolves ✅
- **suspended**: resolves ✅
- **archived**: resolves ✅
- **invited**: resolves (no status filter) ✅
- **foreign**: does not resolve (tenant condition) ✅
- **unknown**: does not resolve (silent skip) ✅
- **mixed**: returns only same-tenant identities, silently skips foreign/unknown ✅
- **duplicates**: deduplicated by service layer `[...new Set(membershipIds)]` ✅
- **101**: rejected with 400 MEMBERSHIP_IDS_LIMIT_EXCEEDED ✅
- **N+1**: no — single set-based query ✅
- **result**: all batch resolution behaviors proven ✅

## 15. Candidate Role Proof
- **student query**: student included, teacher-only excluded ✅
- **teacher query**: teacher included, student-only excluded ✅
- **multi-role membership**: appears exactly once (composite PK on `membership_roles` prevents duplicates; roleMap uses first role for display) ✅
- **canonical key**: `roles.key` (not display name) ✅
- **duplicates**: impossible due to `membership_roles` composite PK + `roleMap.has()` check ✅
- **result**: role filtering and deduplication proven ✅

## 16. Candidate Search Proof
- **fields**: `display_name`, `first_name`, `last_name`, `email` — all via `ILIKE` ✅
- **partial**: `%searchTerm%` pattern ✅
- **trim**: `filters.search.trim()` ✅
- **case**: `ILIKE` is case-insensitive ✅
- **role preserved**: role filter applied separately in Query 3 ✅
- **tenant preserved**: tenant condition always present ✅
- **limit preserved**: limit/offset passed through ✅
- **result**: search behavior source-verified ✅

## 17. Candidate Ordering
- **primary**: `display_name ASC` ✅
- **tie-break**: `membership_id ASC` ✅
- **deterministic**: yes — no reliance on PostgreSQL row order ✅
- **result**: deterministic ordering with tie-breaker ✅

## 18. MemberIdentityBadge
- **resolved**: shows `displayName` with avatar or initials ✅
- **avatar**: displays when `avatarUrl` is non-null ✅
- **unknown**: shows "Unknown member" text only ✅
- **UUID displayed**: **no** — UUID fragment removed from component ✅
- **tenant prop**: none ✅
- **controls**: none — read-only badge ✅
- **result**: no UUID exposure, no mutation UI ✅

## 19. HTTP Resolve Tests
- **passed**: 16 ✅
- **total**: 16 ✅
- **academics.read**: 200 ✅
- **403**: verified without academics.read ✅
- **tenant**: scoped to X-Institution-Id ✅
- **historical status**: active, suspended, archived all resolve ✅
- **batch**: mixed batch returns only same-tenant identities ✅
- **minimal response**: 3 fields only (membershipId, displayName, avatarUrl) ✅
- **result**: all HTTP resolve behaviors proven ✅

## 20. HTTP Candidate Tests
- **passed**: 9 ✅
- **total**: 9 ✅
- **academics.manage**: 200 ✅
- **read-only denied**: 403 without academics.manage ✅
- **roles**: role filter passed through ✅
- **statuses**: active-only enforced by schema + repository ✅
- **tenant**: scoped to X-Institution-Id ✅
- **search**: search parameter passed through ✅
- **limit**: limit parameter enforced ✅
- **minimal response**: 6 fields (membershipId, displayName, email, avatarUrl, role, status) ✅
- **result**: all HTTP candidate behaviors proven ✅

## 21. Frontend Focused Tests
- **passed**: 33 ✅
- **total**: 33 (keys: 10, resolve: 9, candidate: 8, badge: 6) ✅
- **auth error**: 2 tests (resolve + candidate) — isError disables query ✅
- **tenant**: 4 tests (resolve tenant switch, candidate tenant switch, no institutionId prop, filter interface) ✅
- **keys**: 10 tests (tenant isolation, role/search/limit key changes, no collision) ✅
- **badge**: 6 tests (resolved, avatar, loading, unknown without UUID, no institutionId, no controls) ✅
- **result**: all frontend focused behaviors proven ✅

## 22. Full Web Regression
- **passed**: 646 ✅
- **total**: 646 ✅
- **failed**: 0 ✅
- **skipped**: 0 ✅
- **unhandled**: 0 ✅

## 23. Full API Regression
- **passed**: 715 ✅
- **total**: 715 ✅
- **failed**: 0 ✅
- **skipped**: 0 ✅
- **unhandled**: 0 ✅
- **concurrent with DB**: no ✅

## 24. DB Regression
- **passed**: 132 ✅
- **total**: 132 ✅
- **failed**: 0 ✅
- **skipped**: 0 ✅
- **concurrent with API**: no (run after API) ✅

## 25. Full Test Totals
- **Web**: 646 ✅
- **API**: 715 ✅
- **DB**: 132 ✅
- **Total**: 1493 ✅
- **Passed**: 1493 ✅
- **Failed**: 0 ✅
- **Skipped**: 0 ✅

## 26. Typecheck
- **shared**: `tsc --project tsconfig.json` → PASS ✅
- **database**: `tsc --project tsconfig.json` → PASS ✅
- **api**: `tsc --project tsconfig.build.json` → PASS ✅
- **web**: `tsc -b` → PASS ✅

## 27. Lint
- **shared**: `eslint src/` → PASS ✅
- **database**: `eslint src/` → PASS ✅
- **api**: `eslint src/` → PASS ✅
- **web**: `eslint src/` → PASS ✅

## 28. Builds
- **shared**: `tsc --project tsconfig.json` → PASS ✅
- **database**: `tsc --project tsconfig.json` → PASS ✅
- **api**: `tsc --project tsconfig.build.json` → PASS ✅
- **web**: `tsc -b && vite build` → PASS ✅

## 29. Database Tooling
- **db:generate**: "No schema changes, nothing to migrate" ✅
- **0009**: not created ✅
- **db:check**: "Everything's fine" ✅
- **db:migrate applied**: 0 ✅
- **db:migrate skipped**: 9 ✅
- **db:migrate failed**: 0 ✅

## 30. Existing Participation Contracts
- **AE**: `academic_enrollments` — `id`, `institution_membership_id`, `academic_cohort_id`, `status`, `enrolled_at`, `created_at`, `updated_at` ✅
- **OE**: `offering_enrollments` — `id`, `institution_membership_id`, `academic_enrollment_id`, `subject_offering_id`, `status`, `enrolled_at`, `created_at`, `updated_at` ✅
- **TA**: `teaching_assignments` — `id`, `institution_membership_id`, `subject_offering_id`, `assigned_at`, `created_at`, `updated_at` ✅
- **OfferingEnrollment input**: uses `academicEnrollmentId` (not `institutionMembershipId`) ✅
- **result**: all participation contracts unchanged ✅

## 31. Production Files Changed
- `apps/api/src/modules/memberships/membership-identity.repository.ts` — candidate query now defaults to active-only status ✅
- `apps/api/src/modules/memberships/membership.routes.http.integration.test.ts` — added 8 historical resolution tests ✅
- `apps/web/src/features/participation/use-identity-resolution.ts` — added `isError` check to fail-closed gate ✅
- `apps/web/src/features/participation/use-candidate-discovery.ts` — added `isError` check to fail-closed gate ✅
- `apps/web/src/features/participation/MemberIdentityBadge.tsx` — removed UUID display from unknown fallback ✅
- `apps/web/src/features/participation/use-identity-resolution.test.tsx` — added auth-error test, updated mock to include isError ✅
- `apps/web/src/features/participation/use-candidate-discovery.test.tsx` — added auth-error test, updated mock to include isError ✅
- `apps/web/src/features/participation/MemberIdentityBadge.test.tsx` — removed truncated UUID test, verify no UUID display ✅
- **Total**: 8 files modified ✅

## 32. Scope Audit
- **database**: none ✅
- **migration**: none ✅
- **permissions**: none ✅
- **dependencies**: 0/0 ✅
- **participation UI**: none ✅
- **participation mutations**: none ✅
- **localization**: none ✅

## 33. Remaining Build 2.2C Issues
**NONE** ✅

## 34. Final Verdict
**ACADEMIC PARTICIPATION IDENTITY READ FOUNDATION: VALIDATED** ✅

## 35. Build Status
**Build 2.2C ✅ CLOSED**

## 36. Next Phase
**READY TO PLAN ACADEMIC PARTICIPATION FRONTEND**

Do NOT implement it.

## 37. Stop Confirmation
Build 2.2C Academic Participation Identity Read Foundation historical-identity/source-truth closure is ready for final external review.
No participation roster UI, participation mutation UI, attendance, grades, assignments, assessments, RLS, Realtime, OAuth, Capacitor, localization, permission migration, or database migration was started.

STOP.

Do not begin the next build.
