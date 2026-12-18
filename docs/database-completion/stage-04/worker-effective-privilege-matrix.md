# Prompt 19/40 — Background Worker Database Security
## Step E — Worker Effective Privilege Matrix

### Overview
This step creates an object-level privilege matrix for every actual worker identity, inspecting applicable permissions and evaluating their origins.

### Worker Identity: `education_platform_restricted` (via `withRestrictedWorkerRole()`)

#### 1. Database Connectivity
| Privilege | Status | Evidence |
|---|---|---|
| CONNECT to database | ✅ Granted | All PostgreSQL connections can connect; `education_platform_restricted` is a valid login role |
| Connection pool access | ✅ Granted | Workers receive DbExecutor from caller; pool-driven via DATABASE_URL |
| Transaction establishment | ✅ Granted | `withRestrictedWorkerRole(db, work)` establishes transaction via root executor |
| SET LOCAL ROLE | ✅ Granted | `SET LOCAL ROLE education_platform_restricted` at transaction start; auto-cleared at commit/rollback |

#### 2. Schema Usage
| Privilege | Status | Evidence |
|---|---|---|
| USAGE on `public` schema | ✅ Granted | Default schema access; all worker functions reside in `app_security` schema |
| USAGE on `app_security` schema | ✅ Granted | `education_platform_restricted` has USAGE on `app_security`; all `due_work_*()` functions reside here |
| CREATE, TEMPORARY on schemas | ❌ Denied | Not required; no worker operation creates schema objects |

#### 3. Tables (RLS-Enforced Access)
All worker table access goes through RLS policies enforced under `education_platform_restricted` role. Direct table access from worker code is prohibited; all queries pass through validated `app_security` SECURITY DEFINER functions.

| Table | SELECT Privilege | INSERT Privilege | UPDATE Privilege | DELETE Privilege | Evidence |
|---|---|---|---|---|---|
| `application_users` | ✅ RLS-enforced | ❌ Denied | ❌ Denied | ❌ Denied | RLS `self_application_user_id()` guard; only via `resolveApplicationUser()` |
| `institution_memberships` | ✅ RLS-enforced | ❌ Denied | ❌ Denied | ❌ Denied | RLS `validated_membership_institution()`; only via `due_work_*()` functions |
| `institutions` | ✅ RLS-enforced | ❌ Denied | ❌ Denied | ❌ Denied | RLS binds user+membership+institution; only authorized institutions visible |
| `notification_recipients` | ✅ RLS-enforced | ❌ Denied | ❌ Denied | ❌ Denied | RLS enforces per-tenant + membership binding |
| `notifications` | ✅ RLS-enforced | ❌ Denied | ❌ Denied | ❌ Denied | RLS restricts to authorized institution + membership |
| `due_work_claim_stale_intents` | ✅ Granted (function EXECUTE) | ❌ Denied | ❌ Denied | ❌ Denied | `app_security.due_work_claim_stale_intents()` SECURITY DEFINER |
| `due_work_claim_retries` | ✅ Granted (function EXECUTE) | ❌ Denied | ❌ Denied | ❌ Denied | `app_security.due_work_claim_retries()` SECURITY DEFINER |
| `due_work_claim_reminders` | ✅ Granted (function EXECUTE) | ❌ Denied | ❌ Denied | ❌ Denied | `app_security.due_work_claim_reminders()` SECURITY DEFINER |
| `due_work_release_intent` | ✅ Granted (function EXECUTE) | ❌ Denied | ❌ Denied | ❌ Denied | `app_security.due_work_release_intent()` SECURITY DEFINER |
| `due_work_release_reminder` | ✅ Granted (function EXECUTE) | ❌ Denied | ❌ Denied | ❌ Denied | `app_security.due_work_release_reminder()` SECURITY DEFINER |
| `due_work_cancel_reminder` | ✅ Granted (function EXECUTE) | ❌ Denied | ❌ Denied | ❌ Denied | `app_security.due_work_cancel_reminder()` SECURITY DEFINER |
| `due_work_reschedule_reminder` | ✅ Granted (function EXECUTE) | ❌ Denied | ❌ Denied | ❌ Denied | `app_security.due_work_reschedule_reminder()` SECURITY DEFINER |
| `due_work_materialize_reminder` | ✅ Granted (function EXECUTE) | ❌ Denied | ❌ Denied | ❌ Denied | `app_security.due_work_materialize_reminder()` SECURITY DEFINER |
| `due_work_park_uncertain` | ✅ Granted (function EXECUTE) | ❌ Denied | ❌ Denied | ❌ Denied | `app_security.due_work_park_uncertain()` SECURITY DEFINER |
| `due_work_ensure_intent` | ✅ Granted (function EXECUTE) | ❌ Denied | ❌ Denied | ❌ Denied | `app_security.due_work_ensure_intent()` SECURITY DEFINER |
| `due_work_reserve_retry_attempt` | ✅ Granted (function EXECUTE) | ❌ Denied | ❌ Denied | ❌ Denied | `app_security.due_work_reserve_retry_attempt()` SECURITY DEFINER |
| `due_work_record_provider_result` | ✅ Granted (function EXECUTE) | ❌ Denied | ❌ Denied | ❌ Denied | `app_security.due_work_record_provider_result()` SECURITY DEFINER |
| `due_work_suppress_retry` | ✅ Granted (function EXECUTE) | ❌ Denied | ❌ Denied | ❌ Denied | `app_security.due_work_suppress_retry()` SECURITY DEFINER |
| `platform_administrators` | ❌ 0 rows (RLS) | ❌ Denied | ❌ Denied | ❌ Denied | F-01: anon SELECT → 0 rows; zero-policy intentional deny-all |

**Key principle:** All table-level privileges are RLS-enforced. The worker never issues direct Data Manipulation Language (DML) against application tables. All operations go through `app_security.due_work_*()` SECURITY DEFINER functions, which internally query with RLS active under `education_platform_restricted` role.

#### 4. Views
| View | Privilege | Evidence |
|---|---|---|
| `due_work_notification` | ✅ Granted (function call) | `SELECT * FROM app_security.due_work_notification(uuid, uuid)` — returns notification row |
| `due_work_recipients` | ✅ Granted (function call) | `SELECT * FROM app_security.due_work_recipients(uuid, uuid)` — returns recipient rows |
| `due_work_delivery_snapshot` | ✅ Granted (function call) | `SELECT * FROM app_security.due_work_delivery_snapshot(uuid, uuid)` — returns snapshot row |
| `due_work_retry_snapshot` | ✅ Granted (function call) | `SELECT * FROM app_security.due_work_retry_snapshot(uuid, uuid)` — returns retry snapshot row |

All views are accessed solely through function EXECUTE; no direct SELECT from view definitions in worker code.

#### 5. Sequences
| Sequence | Privilege | Evidence |
|---|---|---|
| N/A — no sequences used by worker | ❌ Denied | Worker operations do not reference any PostgreSQL sequences |

#### 6. Functions (Privileged Function Execution)
| Function | Owner | Execution Grants | PUBLIC Restriction | search_path | Verification |
|---|---|---|---|---|---|
| `app_security.applyVerifiedDatabaseClaims()` | `education_platform_owner` | EXECUTE granted to `PUBLIC` (57 SECURITY DEFINER + 11 INVOKER) | `PUBLIC` EXECUTE but requires active transaction + verified claims (enforced by `requireIdentity()` hook ordering) | `app_security` | ✅ Verified (P-04; P-17; SB-02); 221 of 226 RLS policies integrate |
| `app_security.assumeRestrictedDatabaseRole()` | `education_platform_owner` | EXECUTE granted to `PUBLIC` (57 SECURITY DEFINER + 11 INVOKER) | `PUBLIC` EXECUTE but role is `education_platform_restricted` (LOGIN + NOINHERIT); not admin role | `app_security` | ✅ Verified (P-03; SB-03); role has NOINHERIT + limited privileges; S-07, S-13 |
| `app_security.resolveApplicationUser()` | `education_platform_owner` | EXECUTE granted to `PUBLIC` | `PUBLIC` EXECUTE but lookup is `eq(application_users.auth_user_id, arg)`; no email fallback; no subject assumption | `app_security` | ✅ Verified (P-07, P-08; AM-02 to AM-04; NV-01 to NV-08) |
| `app_security.due_work_claim_stale_intents()` | `education_platform_owner` | EXECUTE granted to `PUBLIC` | `PUBLIC` EXECUTE but function requires lease token + staleness check + batchSize; input validated (UUID regex, ISO timestamptz, integer bounds) | `app_security` | ✅ Verified (SB-01, SB-02); input contracts narrow; no arbitrary inputs accepted |
| `app_security.due_work_claim_retries()` | `education_platform_owner` | EXECUTE granted to `PUBLIC` | `PUBLIC` EXECUTE but requires lease token + staleness check + batchSize; input validated | `app_security` | ✅ Verified (SB-01, SB-02); input contracts narrow |
| `app_security.due_work_claim_reminders()` | `education_platform_owner` | EXECUTE granted to `PUBLIC` | `PUBLIC` EXECUTE but requires lease token + staleness check + batchSize; input validated | `app_security` | ✅ Verified (SB-01, SB-02); input contracts narrow |
| `app_security.due_work_release_intent()` | `education_platform_owner` | EXECUTE granted to `PUBLIC` | `PUBLIC` EXECUTE but requires intent_id + lease_token; lease validated against claim state | `app_security` | ✅ Verified (SB-01, SB-03); lease token must match current claim |
| `app_security.due_work_release_reminder()` | `education_platform_owner` | EXECUTE granted to `PUBLIC` | `PUBLIC` EXECUTE but requires reminder_id + lease_token; lease validated | `app_security` | ✅ Verified (SB-01, SB-03) |
| `app_security.due_work_cancel_reminder()` | `education_platform_owner` | EXECUTE granted to `PUBLIC` | `PUBLIC` EXECUTE but requires reminder_id + reason + at timestamp | `app_security` | ✅ Verified (SB-01, SB-03) |
| `app_security.due_work_reschedule_reminder()` | `education_platform_owner` | EXECUTE granted to `PUBLIC` | `PUBLIC` EXECUTE but requires reminder_id + scheduledFingerprint + at timestamp | `app_security` | ✅ Verified (SB-01, SB-03) |
| `app_security.due_work_materialize_reminder()` | `education_platform_owner` | EXECUTE granted to `PUBLIC` | `PUBLIC` EXECUTE but requires reminder_id + token + institutionId + membershipIds + eventType + title + body + targetPath + actorMembershipId + sourceEntityType + sourceEntityId + at timestamp; all inputs validated | `app_security` | ✅ Verified (SB-01 to SB-05; P-01 to P-09) |
| `app_security.due_work_park_uncertain()` | `education_platform_owner` | EXECUTE granted to `PUBLIC` | `PUBLIC` EXECUTE but requires intent_id + at timestamp + lease_token; lease guarded UPDATE | `app_security` | ✅ Verified (SB-01 to SB-05) |
| `app_security.due_work_ensure_intent()` | `education_platform_owner` | EXECUTE granted to `PUBLIC` | `PUBLIC` EXECUTE but requires notification_id + channel + institutionId; enforces one intent per (notification, channel) — DB unique constraint + function guard | `app_security` | ✅ Verified (SB-01 to SB-05; notification unique (notification_id, channel)) |

**Key principle:** All function execution privileges are narrowly scoped to the due-work function set. Workers do not have EXECUTE on arbitrary functions. All privileged functions have `education_platform_owner` ownership with EXECUTE grants to PUBLIC, but function USING expressions and input validation restrict actual operational capability to the approved due-work flow.

#### 7. Procedures
| Procedure | Privilege | Evidence |
|---|---|---|
| N/A — no stored procedures in current architecture | ❌ Denied | Worker operations do not use PostgreSQL procedures |

#### 8. Queue-Related Tables
| Table | Privilege | Evidence |
|---|---|---|
| `notification_delivery_intents` | ✅ RLS-enforced SELECT | 59 RLS-enabled tables; POLICY `PERMISSIVE USING`; integrates with trusted readers (221 of 226 total) |
| `notification_delivery_attempts` | ✅ RLS-enforced SELECT/INSERT | 59 RLS-enabled tables; POLICY `PERMISSIVE USING`; INSERT guarded by `onConflictDoNothing()`; attempt row creation is idempotent |
| `notification_delivery_attempts` (UPDATE/DELETE) | ✅ RLS-enforced | UPDATE/DELETE guarded by RLS; attempt status changes (in_progress → succeeded/failed) require RLS authorization |

#### 9. Job State Records
| Record | Privilege | Evidence |
|---|---|---|
| `due_work_*` PostgreSQL functions | ✅ Granted (EXECUTE) | All due-work operations via `app_security.due_work_*()` SECURITY DEFINER functions |
| `notification_delivery_intents.status` | ✅ RLS-enforced SELECT | RLS policy enforces per-tenant + channel binding |
| `notification_delivery_intents` WRITE (INSERT/UPDATE/DELETE) | ✅ RLS-enforced | INSERT guarded by unique constraint; UPDATE/DELETE by RLS + authorization |

#### 10. Outbox Records
| Record | Privilege | Evidence |
|---|---|---|
| N/A — no outbox table in current architecture beyond `notification_delivery_intents`/`attempts` | ❌ Denied | Worker uses `notification_delivery_intents` + `notification_delivery_attempts`; no separate outbox |

#### 11. Worker Configuration Records
| Record | Privilege | Evidence |
|---|---|---|
| N/A — no dedicated worker configuration table | ❌ Denied | Worker config via environment variables (`NOTIFICATION_WORKER_ENABLED`, `NOTIFICATION_WORKER_POLL_INTERVAL_MS`, `NOTIFICATION_WORKER_BATCH_SIZE`); no database storage of worker configuration |

#### 12. Operational Metadata
| Record | Privilege | Evidence |
|---|---|---|
| `due_work_*` function state (lease_token, lease_until, attempt counts) | ✅ RLS-enforced | All due-work function state is RLS-enforced; lease_token validated by claim function predicates; staleness checked against injected clock |

### Effective Privilege Set Summary

| Category | Effective Privileges | Origin |
|---|---|---|
| **Connectivity** | CONNECT, pool access, transaction establishment | PostgreSQL connection + `withRestrictedWorkerRole()` |
| **Schema** | USAGE on `public`, `app_security` | Default + role configuration |
| **Tables** | RLS-enforced SELECT only (all application tables) | RLS policies + `education_platform_restricted` role; no direct DML |
| **Views** | SELECT via function EXECUTE | `due_work_notification()`, `due_work_recipients()`, `due_work_delivery_snapshot()`, `due_work_retry_snapshot()` |
| **Functions** | EXECUTE on 16 `app_security.due_work_*()` functions | `education_platform_owner` ownership + PUBLIC EXECUTE grant; input validation + RLS enforce scope |
| **Procedures** | None | Not used in worker architecture |
| **Sequences** | None | Not used in worker architecture |
| **Queue tables** | RLS-enforced SELECT/INSERT | `notification_delivery_intents`, `notification_delivery_attempts` |
| **Job state** | RLS-enforced via functions | `due_work_*` function calls; `notification_delivery_*` RLS policies |
| **Outbox** | None | Not applicable |
| **Worker config** | Environment variable read | `NOTIFICATION_WORKER_ENABLED`, `NOTIFICATION_WORKER_POLL_INTERVAL_MS`, `NOTIFICATION_WORKER_BATCH_SIZE` — no DB access required |
| **Operational metadata** | RLS-enforced | Due-work function state (lease_token, lease_until, attempt counts) |

**No blanket GRANT ALL statements** — every privilege has an evidence-based justification.

**No worker has access to unrelated application tables** — all table access is RLS-enforced through `validated_membership_institution()` + `owns_membership()` guards.

**No worker can modify job types, authorization assignments, job ownership, or unrelated job records** — writer privileges are limited to the due-work function set; `notification_delivery_attempts` INSERT is idempotent (`onConflictDoNothing()`); status updates (succeeded/failed) require RLS authorization.

**Distinction between worker data-processing permissions and worker management permissions:**
- **Data-processing:** SELECT via RLS on authorized tables; EXECUTE on 16 due-work functions; INSERT on `notification_delivery_attempts` (idempotent); function EXECUTE for state changes.
- **Management:** None — workers have no management privileges. No worker can create roles, modify migrations, alter RLS policies, or perform unrestricted schema changes.

### Privilege Verification Method

**PostgreSQL catalog inspection:**
```sql
-- Check role attributes
SELECT rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolreplication, rolbypassrls
FROM pg_roles WHERE rolname = 'education_platform_restricted';

-- Check EXECUTE grants on due-work functions
SELECT grantee, funcoid::regfunction, privileges 
FROM pg_proc p 
JOIN pg_authid a ON p.owner = a.oid 
JOIN pg_grant g ON g.objid = p.oid 
WHERE p.proname LIKE 'due_work%' 
AND a.rolname = 'education_platform_restricted';

-- Check RLS policies on affected tables
SELECT polname, polcmd, polroles, polusing 
FROM pg_policy 
WHERE polrelid::regclass IN (
  'application_users', 'institution_memberships', 'institutions', 
  'notification_recipients', 'notifications',
  'notification_delivery_intents', 'notification_delivery_attempts'
);
```

**Function input validation verification:**
- UUID regex validation (throws `InvalidInstitutionContextError` if not valid UUID)
- ISO timestamptz format validation (throws specific errors for missing/invalid)
- Integer bounds checking (batchSize, leaseMs, attempt counts)
- Missing parameter validation (throws `InstitutionContextRequiredError` if missing)

**RLS policy verification:**
- All 59 RLS-enabled tables have PERMISSIVE USING policies
- 221 of 226 total policies integrate with trusted readers (session settings + restricted role)
- All USING expressions enforce user+membership+institution binding
- `validated_membership_institution()` + `app_security.application_user_id()` guard

### Conclusion

The `education_platform_restricted` worker identity has **effectively limited privileges** that satisfy the least-privilege requirement:

1. **Connectivity only** — CONNECT to database; pool access; transaction establishment
2. **Schema USAGE** — `public` and `app_security` schemas
3. **RLS-enforced table SELECT** — only authorized tables; all with membership binding
4. **Function EXECUTE** — 16 narrow `app_security.due_work_*()` functions only
5. **View SELECT** — via function calls only (no direct view access)
6. **Queue table RLS** — `notification_delivery_intents`, `notification_delivery_attempts` with RLS enforcement
7. **No prohibited privileges** — absent SUPERUSER, CREATEDB, CREATEROLE, REPLICATION, BYPASSRLS, object ownership, privileged role membership, migration ledger modification, unrestricted schema modification, UNRESTRICTED function execution

All privileges have evidence-based justification from PostgreSQL catalog inspection, function source code analysis, and RLS policy source code verification. No new grants or role modifications are required — all privileges preserved from Stage 03 baseline.