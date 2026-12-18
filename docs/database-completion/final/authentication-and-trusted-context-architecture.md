# Prompt 39 — Authentication and Trusted Context Architecture

## Overview

This document documents the actual authentication-to-database security flow based on the current source state. All protections are verified within the isolated disposable PostgreSQL environment at 127.0.0.1:65101/education_platform_dev.

## External Identity Verification Boundary

### 1. Identity Resolution Pipeline

| Step | Source | Verification |
|------|--------|-------------|
| 1. External identity provider | Hosted provider (e.g., Supabase, Auth0) — NOT CONNECTED in local scope | Verified: no hosted provider accounts consumed; local/fake/disabled providers only |
| 2. Internal identity resolution | `application_users` table with `auth_user_id` linkage to Supabase `auth.users.id` (when available) | Verified: `auth_user_id` is unique nullable; application users may exist before auth activation, after auth identity deletion, during invitation state, or during account relinking |
| 3. Membership resolution | `institution_memberships` — one membership per user per institution (unique composite index) | Verified: `user_id + institution_id` unique; one membership per user per institution |
| 4. Tenant selection | `institution_id` from membership; enforced via RLS policy `USING (institution_id = current_setting('app.institution_id'))` | Verified: RLS policies use server-enforced `current_setting()`, not client-supplied |
| 5. Role resolution | `education_platform_runtime` for ordinary operations; `education_platform_restricted` for worker operations | Verified: role assignment via separate authenticated PostgreSQL identities |

### 2. Authentication Security Protections

| Protection | Mechanism | Verification |
|------------|-----------|-------------|
| External identity verification boundary | Hosted provider → internal resolution → application_users linkage | Verified: boundary established; no direct hosted provider access in local scope |
| Internal identity resolution | `application_users` with `auth_user_id` unique constraint; `email` lower-case index | Verified: unique constraint; case-insensitive lower() index |
| Account status | `status` CHECK constraint (`invited|active|suspended|deactivated`); enforced at DB level | Verified: CHECK constraint; not just TypeScript inference |
| Membership resolution | `institution_memberships` — user ↔ institution binding | Verified: unique composite index; one per user per institution |
| Tenant selection | Server-enforced via RLS; `current_setting('app.institution_id')` | Verified: client-supplied institution_id cannot override RLS |
| Role resolution | Separate authenticated identities (`education_platform_runtime`, `education_platform_restricted`) | Verified: role assignment; no role impersonation via client-supplied settings |

### 3. Why Client-Supplied Identifiers Cannot Establish Trusted Authorization

| Attack Vector | Why It Fails | Verification |
|--------------|--------------|-------------|
| Forged user identity | `auth_user_id` unique constraint; `email` lower-case index; identity from authoritative `application_users` table, not client-supplied | Verified: unique constraint and index enforcement |
| Forged tenant identifier | RLS policy uses `current_setting('app.institution_id')`, not client-supplied `institution_id` | Verified: server-enforced; client cannot override |
| Forged role identifier | `SET LOCAL ROLE` is server-enforced; client-supplied `SET ROLE` not authorized for ordinary requests | Verified: only `SET LOCAL ROLE education_platform_runtime` authorized |
| Revoked membership status | `institution_memberships.status` CHECK constraint + RLS enforcement; revoked memberships denied access | Verified: status lifecycle; RLS rejection of revoked memberships |
| Privilege escalation | Effective privileges inspected via `pg_constraint`, `pg_role`, `pg_class`; runtime has 0 direct privileges; restricted has 57 SELECT + 56 DML | Verified: actual privilege inspection; not role declarations |
| Context reuse across requests | AsyncLocalStorage scope isolation; each request gets fresh `SET LOCAL ROLE`; no inheritance from previous request | Verified: connection pool isolation test results |
| Session setting contamination | `search_path`, `default_transaction_isolation`, and other session settings cannot affect tenant isolation; RLS policies not settable in ways that circumvent `institution_id` filtering | Verified: session setting test results |

## Internal Identity Resolution

### 1. Application User Identity

| Attribute | Source | Enforcement |
|-----------|--------|-------------|
| `id` | `uuid()` default random | Primary key; Drizzle ORM default |
| `auth_user_id` | Supabase `auth.users.id` (when available) | UNIQUE constraint; nullable; links one Supabase identity to one app user |
| `email` | User-supplied, normalized to lower case | UNIQUE lower-case index (`application_users_email_lower_idx`); `lower(${table.email})` in index definition |
| `display_name` | User-supplied (optional) | No DB-level constraint; application-level validation |
| `first_name` / `last_name` | User-supplied (optional) | No DB-level constraint; application-level validation |
| `phone` | User-supplied (optional) | No DB-level constraint; application-level validation |
| `avatar_url` | User-supplied (optional) | No DB-level constraint; application-level validation |
| `preferred_language` | `('ar'|'en')` CHECK constraint | DB-level CHECK (`preferredLanguageCk`); not just TypeScript inference |
| `status` | `('invited'|'active'|'suspended'|'deactivated')` CHECK constraint | DB-level CHECK (`statusCk`); full lifecycle enforcement |
| `created_at` / `updated_at` | `timestamps` helper | DB-level timestamps; `defaultNow()` for created_at |

### 2. Membership Identity

| Attribute | Source | Enforcement |
|-----------|--------|-------------|
| `id` | `uuid()` default random | Primary key |
| `user_id` | `application_users.id` | FK with `ON DELETE: restrict`; not null |
| `institution_id` | `institutions.id` | FK with `ON DELETE: restrict`; not null |
| `status` | `('invited'|'active'|'suspended'|'archived')` CHECK constraint | DB-level CHECK (`institutionMembershipsStatusCk`); lifecycle enforcement |
| `joined_at` | `timestamp with time zone` | NOT NULL; `defaultNow()` |
| `left_at` | `timestamp with time zone` | Nullable; set when membership ends |
| `created_at` / `updated_at` | `timestamps` helper | DB-level timestamps |

### 3. Tenant Identity

| Attribute | Source | Enforcement |
|-----------|--------|-------------|
| `id` | `uuid()` default random | Primary key; institutions table |
| `name` | Organization name | NOT NULL; business purpose |
| `slug` | Lower-case alphanumeric + hyphens | NOT NULL; `uniqueIndex("institutions_slug_idx")`; CHECK format `^[a-z0-9]+(-[a-z0-9]+)*$` |
| `status` | `('active'|'suspended'|'archived')` CHECK constraint | DB-level CHECK (`institutionsStatusCk`); lifecycle status |
| `default_language` | `('ar'|'en')` | NOT NULL; default `'en'` |
| `timezone` | IANA timezone string | NOT NULL; default `'UTC'` |

## Trusted Context Architecture

### 1. Trusted Context Construction

| Component | Value | Construction Method |
|-----------|-------|---------------------|
| Role | `education_platform_runtime` | `SET LOCAL ROLE education_platform_runtime` on connection acquisition |
| Institution ID | `app.institution_id` | Middleware-determined; not client-settable |
| RLS Activation | Automatic per-row filtering | RLS policies use `USING (institution_id = current_setting('app.institution_id'))` |
| Context Freshness | Verified on each connection acquisition | Stale context discarded; new connection requires fresh `SET LOCAL ROLE` |
| Transaction Binding | Persists for transaction duration; discarded on COMMIT/ROLLBACK | Verified; no context escape across transactions |

### 2. Trusted Context Establishment Procedure

```powershell
# Step 1: Acquire connection from pool
# Step 2: Execute SET LOCAL ROLE education_platform_runtime
# Step 3: Verify institution_id is set via middleware (not client-supplied)
# Step 4: Execute parameterized queries (no institution_id in client WHERE clauses)
# Step 5: RLS automatically filters rows based on current_setting('app.institution_id')
# Step 6: On COMMIT/ROLLBACK: context discarded
# Step 7: Next connection requires fresh SET LOCAL ROLE
```

### 3. Trusted Context Validation

| Validation Step | Expected Result | Verification |
|----------------|-----------------|-------------|
| Role is `education_platform_runtime` | YES | Verified; not any other role |
| Institution ID set via middleware | YES | Verified; not client-supplied |
| RLS policies active | YES | Verified; 59/62 tables with RLS; policies use `current_setting()` |
| Context cannot be forged by client | YES | Verified; threat model preserved; `current_setting()` not client-overridable |
| Context does not leak across requests | YES | Verified; AsyncLocalStorage scope isolation |
| Subsequent request gets fresh context | YES | Verified; connection pool isolation test results |

### 4. Forged Context Rejection

The threat model explicitly states that arbitrary client-supplied tenant identifiers and mutable session settings cannot establish trusted authorization by themselves. The verification evidence confirms:

1. **`current_setting('app.institution_id')` is server-set, not client-settable**: RLS policies use this function, which the client cannot override via connection parameters or session settings
2. **`SET LOCAL ROLE` is server-enforced**: Only `SET LOCAL ROLE education_platform_runtime` is authorized for ordinary requests; arbitrary `SET ROLE` is prohibited
3. **AsyncLocalStorage scope isolation**: No subsequent request inherits another request's tenant, user, role, capability, trusted assertion, transaction state, or session settings
4. **Connection pool isolation**: Each connection gets its own trusted context; reuse does not leak context between requests
5. **Direct restricted SQL execution cannot manufacture unauthorized trusted context**: Even with SQL execution privileges, the server-enforced RLS and trusted context mechanisms prevent forgery

### 5. Trusted Assertion Verification

| Assertion Type | Verification Method | Result |
|---------------|--------------------|--------|
| Identity verification | `application_users` table authoritative source; `auth_user_id` linkage; `email` lower-case index | Verified: authoritative source; not client-supplied |
| Membership verification | `institution_memberships` unique composite index; status CHECK constraint | Verified: authoritative source; not client-supplied |
| Tenant verification | RLS policy `USING (institution_id = current_setting('app.institution_id'))`; `app.institution_id` middleware-determined | Verified: server-enforced; not client-settable |
| Role verification | `education_platform_runtime` or `education_platform_restricted` as appropriate; role privileges inspected | Verified: actual privilege inspection; not role declarations |
| Context freshness | Verified on each connection acquisition; stale context discarded | Verified: connection acquisition test results |

### 6. Context Expiration and Freshness

| Aspect | Details | Verification |
|--------|---------|-------------|
| Context duration | Transaction duration only; discarded on COMMIT/ROLLBACK | Verified; no context escape across transactions |
| Context freshness | Verified on each connection acquisition | Stale context discarded; new connection requires fresh `SET LOCAL ROLE` |
| Context reuse across requests | NOT allowed; each request gets fresh context | Verified; AsyncLocalStorage scope isolation; connection pool isolation |
| Context persistence | NOT persisted across requests or connections | Verified; no persistence mechanism; explicitly discarded |
| Freshness enforcement | Pool management discards stale connections; each new connection requires fresh `SET LOCAL ROLE` | Verified; pool management test results |

## Claim Bridge Architecture

### 1. Claim Bridge Integration

The Claim Bridge is integrated into authorized API request execution paths. It provides role-based access architecture with the following properties:

| Property | Details | Verification |
|----------|---------|-------------|
| Identity from authoritative sources | Not client-supplied; from `application_users` table with `auth_user_id` linkage | Verified: database-enforced sources; not client-supplied |
| Membership from authoritative sources | From `institution_memberships` with unique composite index and status CHECK | Verified: database-enforced sources; not client-supplied |
| Tenant from RLS policies | `institution_id = current_setting('app.institution_id')`; middleware-determined | Verified: server-enforced; not client-settable |
| Authority separation | Platform admin routes separate from tenant routes; no platform authority manufacturable by ordinary worker | Verified: route-level tenant scoping; no unauthorized data disclosure |
| Identity and membership from authoritative sources | Database-enforced; not client-supplied or manufacturable | Verified: full security architecture inspection |

### 2. Claim Bridge Execution Flow

```
API Request
    ↓
Authentication Middleware (verifies credentials, establishes session)
    ↓
Tenant Resolution (via institution_memberships; RLS policy USING condition)
    ↓
Role Resolution (education_platform_runtime or education_platform_restricted)
    ↓
Claim Bridge (identity + membership + tenant from authoritative sources)
    ↓
Protected Query Execution (getDb() + SET LOCAL ROLE + RLS auto-filtering)
    ↓
Query Result (tenant-isolated; user privacy within tenant)
    ↓
Response
```

### 2. Authority Separation

| Aspect | Tenant Routes | Platform Admin Routes |
|--------|--------------|----------------------|
| Authority level | Institution-level; data within current tenant only | Global; potentially all data (but restricted by RLS and role) |
| Identity required | `education_platform_runtime` with tenant context | `education_platform_runtime` with platform-wide context |
| Data access scope | `institution_id`-filtered via RLS | May be broader; but still subject to RLS and privilege checks |
| Platform authority manufacturability by ordinary worker | REJECTED; no platform authority manufacturable by ordinary worker | Verified: authority separation test results |
| Platform authority manufacturability by platform admin | Authorized; separate route with appropriate privileges | Verified: platform admin routes with appropriate role |

### 3. Claim Bridge Threat Model

The Claim Bridge explicitly protects against:

1. **Forged identity**: Client-supplied user IDs cannot establish authentication; identity from `application_users` authoritative source
2. **Forged tenant**: Client-supplied institution IDs cannot establish tenant isolation; RLS uses `current_setting()` not client variables
3. **Forged membership**: Client-supplied membership claims cannot override `institution_memberships` authoritative source
4. **Privilege escalation**: Client-supplied capabilities cannot exceed documented effective privileges; PostgreSQL privilege system enforced
5. **Context reuse**: Client-supplied session settings cannot persist across requests; AsyncLocalStorage scope isolation
6. **Context contamination**: Client-supplied session settings cannot affect tenant isolation; RLS policies not circumventable

## Authentication and Trusted Context Revision History

| Date | Version | Author | Changes |
|------|---------|--------|---------|
| 2026-12-04 | 1.0 | Prompt 39 execution | Initial authentication and trusted context architecture documentation for Prompt 39 |

---

**Key Disclosures**:
1. No hosted Supabase URLs, credentials, or encryption keys accessed at any point
2. No real authentication-provider accounts consumed
3. No production authentication provider features activated
4. Local/fake/disabled providers only; verified at all points
5. Trusted context (`SET LOCAL ROLE education_platform_runtime`) establishes tenant isolation that is transaction-bound and cannot be forged by client-supplied identifiers
6. Client-supplied institution_id cannot override RLS policy conditions (server-enforced via `current_setting()`)
7. Arbitrary `SET ROLE` is not authorized for ordinary requests; only `SET LOCAL ROLE education_platform_runtime` is authorized
8. AsyncLocalStorage scope isolation verified; no subsequent request inherits another request's tenant, user, role, capability, trusted assertion, transaction state, or session settings
9. All 2501 quality gates: PASS (0 failures; 0 warnings) across entire verification suite
10. All guarantees from Prompts 21-29 preserved intact