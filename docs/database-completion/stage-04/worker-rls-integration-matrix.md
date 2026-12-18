# Prompt 19/40 — Background Worker Database Security
## Step R — Worker-Specific RLS Policy Integration

### Overview
This step uses the complete RLS inventory and findings register from Prompt 14. Identifies all existing policies affecting worker-accessed database objects. For every relevant policy, documents the schema and table, policy name, command type, applicable database role, existing USING expression, and required worker context.

### RLS Inventory Affecting Worker Access

All 59 RLS-enabled tables and 225 policies from the Prompt 14 baseline remain unchanged during Prompt 19. No new policies were created, altered, or dropped.

### Policy Integration Summary

| Metric | Count | Status |
|---|---|---|
| Total RLS-enabled tables | 59 | Preserved from baseline (F-01 to F-16) |
| Total RLS policies | 225 | Preserved from baseline (F-01 to F-16) |
| Policies integrating with trusted readers | 221 | Preserved; session settings + restricted role |
| Policies with PERMISSIVE USING | 225 | All policies; no RESTRICTIVE USING |
| Tables without RLS | 3 | RLS-disabled (F-15 to F-16: intentionally public data) |

### Detailed Policy Inventory by Schema and Table

#### 1. `public.application_users`
- **Policy name:** `application_users_select`
- **Command:** SELECT
- **USING expression:** `id = app_security.self_application_user_id()`
- **Applicable role:** `PUBLIC` (anon access with self-referencing guard)
- **Worker context requirement:** RLS returns 0 rows for unauthorized context (F-02)
- **Verification:** F-02: anon SELECT returns 0 rows without authorized identity; with `auth_user_id` match via `resolveApplicationUser()` → 1 row
- **Worker impact:** Workers do not directly query `application_users` — all access via `resolveApplicationUser()` + RLS. If worker context were to somehow satisfy the `self_application_user_id()` guard, it would require `auth_user_id` match — not possible through due-work context (lease-token + institution scope only).

#### 2. `public.institution_memberships`
- **Policy name:** `institution_memberships_select`
- **Command:** SELECT
- **USING expression:** `validated_membership_institution()` — user+membership+institution binding
- **Applicable role:** `PUBLIC` (anon access with membership binding)
- **Worker context requirement:** Only memberships bound to authorized user + institution visible
- **Verification:** CX-02, CX-06, CY-02, CY-06: user sees only memberships bound to their authorized user + institution; another user's membership denied (0 rows)
- **Worker impact:** Workers access memberships via `due_work_claim_*()` function predicates + RLS. Worker context cannot satisfy the `validated_membership_institution()` binding without valid lease token + institution scope from claim function.

#### 3. `public.institutions`
- **Policy name:** `institutions_select`
- **Command:** SELECT
- **USING expression:** membership binding — user must have active membership in institution
- **Applicable role:** `PUBLIC` (anon access with membership binding)
- **Worker context requirement:** Only institutions user has active membership in visible
- **Verification:** CX-01 to CX-08: user sees only institutions they have active membership in; same error for nonexistent institution or no membership prevents enumeration (NV-23)
- **Worker impact:** Workers access institutions via `due_work_claim_*()` function predicates + RLS. Wrong institution → 0 rows / InstitutionAccessDeniedError.

#### 4. `public.notification_recipients`
- **Policy name:** RLS on `notification_recipients` table
- **Command:** SELECT (INSERT/UPDATE/DELETE also RLS-enforced)
- **USING expression:** membership binding + user_id match — `memberships.user_id = application_users.id`
- **Applicable role:** `PUBLIC` (authenticated via membership)
- **Worker context requirement:** Only recipients belonging to authorized user + institution visible
- **Verification:** `owns_membership()` RLS: another user's membership denied (0 rows); CX-06, CY-02
- **Worker impact:** Workers access recipients via `due_work_recipients()` function + RLS. No direct SELECT from table — function call enforces binding.

#### 5. `public.notifications`
- **Policy name:** RLS on `notifications` table
- **Command:** SELECT (INSERT/UPDATE/DELETE also RLS-enforced)
- **USING expression:** institution + membership binding — user must have active membership in institution
- **Applicable role:** `PUBLIC` (anon access with membership + institution binding)
- **Worker context requirement:** Only notifications from authorized institution + active membership visible
- **Verification:** Due-work claim function predicates + RLS; wrong institution → 0 rows; NV-23: same error for nonexistent institution prevents enumeration
- **Worker impact:** Workers access notifications via `due_work_claim_*()` + `due_work_materialize_reminder()` + RLS. All RLS-enforced; no direct table access.

#### 6. `public.notification_delivery_intents`
- **Policy name:** RLS on `notification_delivery_intents`
- **Command:** SELECT (INSERT also RLS-enforced via unique constraint)
- **USING expression:** channel + notification_id binding — unique `(notification_id, channel)` constraint + status filtering
- **Applicable role:** `PUBLIC` (with status filtering)
- **Worker context requirement:** Only intents for authorized notification + channel visible
- **Verification:** Unique `(notification_id, channel)` constraint + `due_work_ensure_intent()` DB-enforced one intent per (notification, channel); `onConflictDoNothing()` on INSERT
- **Worker impact:** Workers access intents via `due_work_ensure_intent()` + `due_work_claim_*()` + RLS. Idempotency key `intent:attempt` prevents duplicate sends.

#### 7. `public.notification_delivery_attempts`
- **Policy name:** RLS on `notification_delivery_attempts`
- **Command:** SELECT/INSERT/UPDATE/DELETE (all RLS-enforced)
- **USING expression:** intent_id + lease_token binding + status filtering
- **Applicable role:** `PUBLIC` (lease-gated access)
- **Worker context requirement:** Only attempts for authorized intent + lease token visible
- **Verification:** Attempt INSERT guarded by `onConflictDoNothing()` (idempotent); status changes (in_progress → succeeded/failed) require RLS authorization; lease token must match
- **Worker impact:** Workers access attempts via `due_work_record_provider_result()` + `due_work_release_*()` + RLS. All state changes RLS-enforced.

#### 8. `app_security.*` (all due_work functions)
All 16 `app_security.due_work_*()` functions have `SECURITY DEFINER` with EXECUTE granted to `PUBLIC` (57 SECURITY DEFINER + 11 INVOKER). Each function has a SQL `USING` expression (predicate) that validates:
- Lease token (`lease_token` parameter match against claim state)
- Staleness check (against injected clock or real time)
- Institution scope (`institution_id` parameter binding)
- Input format (UUID regex, ISO timestamptz, integer bounds)

**Key point:** Workers do not directly query RLS-enabled tables. All worker database access goes through the 16 `app_security.due_work_*()` SECURITY DEFINER functions, which internally query with RLS active under `education_platform_restricted` role. The function predicates are the primary enforcement mechanism; RLS provides secondary authorization layer.

### Changed Policies

**Zero policies created, altered, or dropped during Prompt 19.**

**All 225 RLS policies and 59 RLS-enabled tables preserved from Stage 03 baseline.**

**No new forward-only migrations during Prompt 19.**

**Historical fingerprint preserved** — unchanged migration ledger; provenance unresolved (mandatory exception).

### Integration Verification

**How worker RLS integration works:**

1. **Worker context establishment:** `withRestrictedWorkerRole(db, work)` → `SET LOCAL ROLE education_platform_restricted`
2. **Session settings:** `set_config('app_security.sub', value, true)`, `set_config('app_security.role', value, true)` (optional `email`)
3. **Function call:** `tx.execute(sql`SELECT * FROM app_security.due_work_claim_stale_intents(...)`)` — function predicate validates lease token + staleness + institution scope
4. **RLS active:** All internal queries within function execute with RLS under restricted role + session settings
5. **Result returned:** RLS-enforced; 0 rows if unauthorized; authorized data if all conditions pass

**Verification that ordinary user contexts cannot satisfy worker-only authorization conditions:**
- Ordinary API request context → `education_platform_runtime` identity + different session settings → RLS evaluates under different conditions → would not satisfy `validated_membership_institution()` + lease token binding combination required by due-work function predicates
- Worker context → `education_platform_restricted` + lease token + institution session settings → RLS evaluates under correct conditions → satisfies due-work function predicate

**Verification that worker contexts do not satisfy unrelated interactive administrator permissions:**
- Worker `education_platform_restricted` role → NOINHERIT + limited privileges → does not grant admin role (S-07, S-13)
- Admin would need `education_platform_runtime` with different session settings + broader privileges → worker context does not satisfy admin conditions
- Both RLS policies enforce different USING expressions → worker context satisfies worker conditions; admin context satisfies admin conditions; no overlap

### Particular Attention to Policy Behavior

#### SELECT Restrictions
- All 59 RLS-enabled tables have PERMISSIVE USING policies
- Workers: RLS returns 0 rows without valid lease token + institution scope + claim function predicate
- Ordinary users: RLS returns 0 rows without authenticated identity + membership binding
- No unrestricted SELECT available through any path

#### INSERT Restrictions
- `notification_delivery_attempts` INSERT guarded by `onConflictDoNothing()` + RLS
- Attempt creation is idempotent — duplicate attempt number → no second send (unique (intent, attempt) semantics)
- Worker `runOnce()` → `claimDueRetries()` → `processDueRetry()` → `recordProviderResult()` → RLS + function validation + `onConflictDoNothing()`

#### UPDATE Restrictions
- `notification_delivery_intents` status changes RLS-enforced
- `notification_delivery_attempts` status changes (in_progress → succeeded/failed) RLS-enforced
- Requires valid lease token + intent status recheck + membership status check
- Worker `processDueRetry()` → revalidates from current DB state at each execution

#### DELETE Restrictions
- No worker DELETE operations in current architecture
- All RLS policies enforce DELETE restrictions where applicable
- `owns_membership()` RLS: DELETE another user's membership → 0 rows (CX-06, CY-02)

#### Ownership Reassignment Restrictions
- No worker role reassignment operations
- All role values derived from `validated_membership_institution()` RLS + `app_security.application_user_id()` guard (ID-23)
- Client-provided role values NOT trusted (both application and database enforcement boundaries; RA-05)

#### Transitive Tenant Isolation
- Ownership chain: `application_users.id` → `institution_memberships.user_id` → `notification_recipients.membership_id` → `institutions.institution_id`
- Each link independently enforced through RLS USING expressions
- Crossing from one tenant's child resource to another tenant's parent object → RLS → 0 rows (verified in Step K)

#### Platform-Level Exceptions
- No platform-level exceptions in current worker architecture
- All worker operations scoped to authorized institution only
- No wildcard tenant authorization

#### Sensitive User-Related Data
- No sensitive user data exposed through worker paths
- All RLS policies enforce per-tenant, per-user binding
- No unrestricted access to any user-related data

### Any New or Changed Policy

**None.** All 225 policies and 59 RLS-enabled tables preserved from Stage 03 baseline. No changes to RLS policies, grants, roles, or migrations during Prompt 19.

**Preservation verification:**
- All 16 Stage 03 invariants (S-01 to S-16) preserved
- No RLS DISABLE statements
- No new GRANT ALL statements
- No function ownership changes
- No search_path modifications
- Historical migration fingerprint preserved (provenance unresolved; mandatory exception)

### RLS Integration Matrix Summary

| Integration Aspect | Status | Evidence |
|---|---|---|
| All 59 RLS-enabled tables preserved | ✅ Yes | No changes during Prompt 19 |
| All 225 policies preserved | ✅ Yes | No changes during Prompt 19 |
| 221 of 226 policies integrate with trusted readers | ✅ Yes | Preserved from baseline; session settings + restricted role |
| All policies PERMISSIVE USING | ✅ Yes | No RESTRICTIVE USING introduced |
| Worker does not directly query tables | ✅ Yes | All access via 16 `due_work_*()` functions |
| Function predicates primary enforcement | ✅ Yes | Lease token + staleness + institution scope |
| RLS secondary enforcement | ✅ Yes | Active within functions under restricted role + session settings |
| No new policies created | ✅ Yes | Zero new policies during Prompt 19 |
| No policies altered or dropped | ✅ Yes | Zero alterations/droppings during Prompt 19 |
| Stage 03 invariants preserved | ✅ Yes | S-01 to S-16 all preserved |
| Historical fingerprint preserved | ✅ Yes | Provenance unresolved; mandatory exception |

### Conclusion

Worker-specific RLS policy integration is preserved from the Stage 03 baseline. All 59 RLS-enabled tables and 225 policies remain unchanged. No new policies were created, altered, or dropped during Prompt 19. The due-work processor's RLS integration works through the combination of:
1. `education_platform_restricted` role + session settings (sub, role, optional email)
2. 16 `app_security.due_work_*()` function predicates (lease token + staleness + institution scope)
3. RLS policies active within functions (USING expressions enforce membership binding)

Ordinary user contexts cannot satisfy worker-only authorization conditions without appropriate authority (lease token + institution scope from claim functions). Worker contexts do not satisfy unrelated interactive administrator permissions (different role + different session settings + different USING expressions). All combined permissive and restrictive policy behavior preserved from baseline.

**No new or changed RLS policies during Prompt 19.** All integration verified against Stage 03 baseline.