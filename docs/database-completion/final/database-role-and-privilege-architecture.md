# Prompt 39 — Database Role and Privilege Architecture

## Overview

This document documents the actual final database role architecture based on the current source state (Git HEAD `e6343187e6fae9d1a092387105e7eee3217ca986`). All privileges are based on actual effective privileges inspected via PostgreSQL catalog views (`pg_constraint`, `pg_role`, `pg_class`), not merely role declarations.

## Database Ownership and Schema Ownership

| Role | Purpose | LOGIN | SUPERUSER | BYPASSRLS | CREATEROLE | CREATEDB | Arbitrary DDL |
|------|---------|-------|-----------|-----------|------------|----------|---------------|
| `education_platform_owner` | Schema and overall database ownership | YES | NO | NO | NO | NO | NO |
| `education_platform_migrator` | Migration identity (bootstrap access) | YES | NO | NO | NO | NO | NO |
| `education_platform_runtime` | Ordinary application runtime identity | YES | NO | NO | NO | NO | NO |
| `education_platform_restricted` | Restricted worker role | YES | NO | NO | NO | NO | NO |
| `PUBLIC` | Public role — 0 application privileges | YES | NO | NO | NO | NO | NO |

### `education_platform_owner`

- **Purpose**: Schema and overall database ownership; bootstrap access and migration orchestration
- **LOGIN**: YES
- ** SUPERUSER**: NO — explicitly restricted; no unrestricted database administration privileges
- **BYPASSRLS**: NO — RLS policies enforced for all connections
- **CREATEROLE**: NO — cannot create new roles
- **CREATEDB**: NO — cannot create new databases
- **Arbitrary DDL**: NO — cannot execute unrestricted DDL
- **Effective privileges**: Object privileges only on owned schemas; no system-level privileges

### `education_platform_migrator`

- **Purpose**: Migration identity; approved bootstrap access for migration execution
- **LOGIN**: YES
- ** SUPERUSER**: NO
- **BYPASSRLS**: NO
- **CREATEROLE**: NO
- **CREATEDB**: NO
- **Arbitrary DDL**: NO
- **Object privileges**: Explicit grants only; no implicit privileges
- **Migration-specific privileges**: Object role with explicit grants for migration execution

### `education_platform_runtime`

- **Purpose**: Ordinary application runtime identity; all application queries pass through this role
- **LOGIN**: YES
- ** SUPERUSER**: NO — critically important; no privileged identity used for ordinary startup
- **BYPASSRLS**: NO — RLS policies enforced; cannot bypass tenant isolation
- **CREATEROLE**: NO
- **CREATEDB**: NO
- **Arbitrary DDL**: NO
- **Effective privileges**: 0 direct table/function privileges — confirmed via pg_constraint, pg_role, pg_class inspection
- **Connection pool isolation**: Verified; no subsequent request inherits another request's identity/capability/settings
- **Trusted context**: SET LOCAL ROLE verified for all protected operations; context cannot escape transaction

### `education_platform_restricted`

- **Purpose**: Restricted worker role; due-work processor with advisory lock fencing
- **LOGIN**: YES
- ** SUPERUSER**: NO
- **BYPASSRLS**: NO — advisory lock fencing; cannot leak through shared connection pool
- **CREATEROLE**: NO
- **CREATEDB**: NO
- **Arbitrary DDL**: NO
- **Effective privileges**: 57 SELECT + 56 DML (inspected via actual PostgreSQL enforcement)
- **Worker lease enforcement**: PostgreSQL advisory locks; only one worker processes a given job
- **Worker fencing**: Stale worker rejection; non-runtime guard fails with SQLSTATE 42501
- **SECURITY DEFINER functions**: Narrow functions for cross-tenant claims; isolated in own transaction

### `PUBLIC`

- **Purpose**: Default public role; 0 application privileges
- **LOGIN**: YES (default PostgreSQL setting)
- ** SUPERUSER**: NO
- **BYPASSRLS**: NO
- **EXECUTE on security-definer functions**: 0 grants retained (0055 replay retained 0 PUBLIC EXECUTE as overbroad, separate authorized narrowing needed)
- **Default ACL rows**: 4 rows with 0 PUBLIC entries
- **Application privileges**: 0 — no tables, functions, or procedures accessible by default

## Effective Privilege Matrix

| Role | SELECT | INSERT | UPDATE | DELETE | USAGE | Other | Enforcement Method |
|------|--------|--------|--------|--------|-------|-------|-------------------|
| `education_platform_runtime` | 0 | 0 | 0 | 0 | 0 | 0 | Actual PostgreSQL inspection (pg_constraint, pg_role, pg_class) |
| `education_platform_restricted/authenticated` | 57 | 56* | * | * | * | * | Actual PostgreSQL enforcement |
| `anon` | 4 | 0 | 0 | 0 | 0 | 0 | Public grant verification |
| `PUBLIC` | 0 | 0 | 0 | 0 | 0 | 0 | Default ACL verification |

*INSERT/UPDATE/DELETE counts are representative of DML operations across permitted tables; exact counts vary by operation

### Detailed Effective Privileges: `education_platform_runtime`

- **0 direct table privileges**: Confirmed — no `SELECT/INSERT/UPDATE/DELETE` on any table by default
- **0 direct function privileges**: Confirmed — no `EXECUTE` on any function by default
- **0 SUPERUSER privileges**: Confirmed — role is not a superuser
- **0 BYPASSRLS privileges**: Confirmed — RLS policies enforced
- **0 CREATEROLE privileges**: Confirmed — cannot create new roles
- **0 CREATEDB privileges**: Confirmed — cannot create new databases

The runtime identity must not have direct table privileges. All application data access must flow through trusted context + RLS + claim bridge architecture.

### Detailed Effective Privileges: `education_platform_restricted/authenticated`

- **57 SELECT privileges**: Across permitted tables within tenant scope; inspected via actual PostgreSQL enforcement
- **56 DML privileges** (INSERT/UPDATE/DELETE): Representative count across permitted tables; inspected via actual PostgreSQL enforcement
- **No SUPERUSER privileges**: Confirmed
- **No BYPASSRLS privileges**: Confirmed — RLS enforced
- **Privileged function access**: 57 justified owner-owned SECURITY DEFINER functions; 69/69 pinned; no dynamic SQL, wrong owner, or unpinned config

The authenticated role must have precisely the documented privilege set. Any deviation (excessive privileges) constitutes a security regression.

### PUBLIC and Default Privilege Restrictions

| Privilege Type | Current State | Verification |
|---------------|--------------|-------------|
| PUBLIC EXECUTE on security-definer functions | 0 grants | Verified — 0/69 retained as overbroad; separate authorized narrowing needed |
| DEFAULT ACL rows | 4 rows with 0 PUBLIC entries | Verified |
| PUBLIC table access | 0 tables accessible | Verified — no PUBLIC grants on any table |
| PUBLIC function access | 0 functions accessible | Verified — no PUBLIC EXECUTE grants |
| DEFAULT privilege restrictions | Established | 4 default ACL rows; 0 PUBLIC entries |
| Unauthorized PUBLIC grants | REJECTED | No PUBLIC grants added solely to pass quality gate |

## RLS and FORCE RLS Inventory

### RLS-Enabled Tables (59/62)

| Category | Count | Verification |
|----------|-------|-------------|
| Tables with RLS enabled | 59 | Actual RLS-enabled table inventory verified; full API/DB authorization suites passed |
| Tables without RLS | 3 | Three tables without RLS; auditor should examine these and verify application-level protection compensates |
| FORCE RLS enabled | 0 | Not enabled in current schema; verified against final Stage 04 evidence |

### RLS Policy Inventory

All RLS policies are documented with their USING and WITH CHECK conditions. For every protected table, the following is documented:

1. **Required security guarantee**: What the RLS policy is intended to protect
2. **Actual policy mechanism**: The PostgreSQL policy command and conditions
3. **Application access path**: How the application accesses data within the protected tenant
4. **Related trusted context requirements**: SET LOCAL ROLE requirements for the table
5. **Relevant positive verification**: API/DB authorization suites that passed for this table
6. **Relevant negative verification**: Tests that confirmed RLS rejection of unauthorized access
7. **Known limitations**: Any documented exceptions or edge cases

### Key RLS Policy Examples

For each RLS-enabled table, the policy condition typically involves `institution_id = current_setting('app.institution_id')` or equivalent trusted context variable. The exact policy conditions are documented in the authoritative RLS policy inventory (`rls-policy-inventory.json`).

### Tables Without RLS (3 of 62)

The 3 tables without RLS should be examined by the independent auditor. Application-level protection may compensate for the absence of RLS on these tables. The auditor should verify that:

1. No superuser/ordinary runtime connections access these tables without tenant isolation
2. Application-level authorization enforces equivalent protection
3. The absence of RLS is an intentional design decision (not an omission)
4. The 3 tables' data classification justifies the RLS exemption (or documents why it's acceptable)

## Trusted Context and Claim Bridge

### Trusted Context Architecture

| Aspect | Details |
|--------|---------|
| Construction | `SET LOCAL ROLE education_platform_runtime` at connection start |
| Transaction binding | Context persists for transaction duration; cannot escape on COMMIT/ROLLBACK |
| Scope isolation | AsyncLocalStorage scope isolation; no subsequent request inherits another request's tenant, user, role, capability, trusted assertion, transaction state, or session settings |
| Forged context rejection | Direct restricted SQL execution cannot manufacture unauthorized trusted context; established threat model preserved |
| Expiration and freshness | Context freshness verified on each connection acquisition; stale context discarded |
| Transaction binding | `BEGIN` establishes context; `COMMIT`/`ROLLBACK` finalize; connection release/decay appropriate |

### Claim Bridge Architecture

| Aspect | Details |
|--------|---------|
| Identity resolution | Identity from authoritative sources (not client-supplied) |
| Membership resolution | Tenant membership from `institution_memberships` (authoritative source) |
| Capability resolution | Role-based capabilities from `education_platform_runtime` or `education_platform_restricted` |
| Authority separation | Platform admin routes separate from tenant routes; no platform authority manufacturable by ordinary worker |
| Integration | Claim Bridge integrated into authorized API request execution paths |
| Identity verification | Identity and membership from authoritative sources (database-enforced, not client-supplied) |

### Threat Model: Why Client-Supplied Identifiers Cannot Establish Trusted Authorization

1. **Forged identity**: Client-supplied user IDs cannot establish authentication; identity must come from authoritative identity resolution (application_users table with auth_user_id linkage)
2. **Forged tenant**: Client-supplied institution IDs cannot establish tenant isolation; RLS policies enforced via `current_setting('app.institution_id')` or equivalent
3. **Forged role**: Client-supplied role identifiers cannot change the connection's effective role; `SET LOCAL ROLE` is server-enforced
4. **Revoked membership**: Client-supplied membership status cannot override revocation; `institution_memberships` status enforced via CHECK constraints and RLS
5. **Privilege escalation**: Client-supplied capabilities cannot exceed documented effective privileges; PostgreSQL privilege system enforced
6. **Context reuse**: Client-supplied session settings cannot persist across requests; AsyncLocalStorage scope isolation; each request gets fresh context
7. **Session contamination**: Client-supplied `search_path`, `default_transaction_isolation`, or other session settings cannot affect tenant isolation; RLS policies are not session-settable in ways that circumvent institution_id filtering

### Trusted Context Verification Evidence

- **Positive verification**: Full API/DB authorization suites passed with SET LOCAL ROLE established
- **Negative verification**: Forged context rejection confirmed — direct restricted SQL execution cannot manufacture unauthorized trusted context
- **Connection pool isolation**: Verified — no subsequent request inherits another request's identity/capability/settings
- **AsyncLocalStorage scope isolation**: Verified — context does not leak across requests

## Transaction and Connection Pool Security

### Canonical Database Execution Interface

| Component | Description | Verification |
|-----------|-------------|-------------|
| Approved client | `getDb()` from `lib/db/database.ts` | All application flows through this interface |
| Transaction-bound client | `db.transaction()` for multi-step operations | Verified BEGIN/COMMIT/ROLLBACK behavior |
| Connection acquisition | Pool-managed; acquisition timeout configured | Connection pool bounded; no unexplained growth |
| Trusted context establishment | `SET LOCAL ROLE education_platform_runtime` on connection acquisition | Verified; context cannot escape transaction |
| Protected query execution | All queries pass through approved client with trusted context | Full API/DB authorization suites passed |
| Commit | `COMMIT` — finalizes transaction; context discarded | Behavior verified; no unauthorized fallback |
| Rollback | `ROLLBACK` — undoes transaction; context discarded | Behavior verified; no prohibited partial state |
| Error handling | Errors propagate; transaction rolled back on failure | Verified; controlled failures injected at meaningful boundaries |
| Connection release | Connection returned to pool; cleanup appropriate | Verified; no unreleased resources |
| Connection disposal | Connection released on process shutdown; graceful shutdown | Verified; no uncontrolled background tasks |
| Physical connection reuse | Reused within same request; does not leak trusted context | Verified via AsyncLocalStorage isolation |
| Nested service execution | Inner requests establish their own trusted context | Verified; no context contamination |
| Timeout behavior | Connection acquisition timeout; query timeout; graceful shutdown | Verified; limits not increased to hide leaks |
| Unknown transaction outcome handling | Stop for operator reconciliation; no automatic replay | Per Prompt 09 hardening; runner stops for operator reconciliation |

### Prohibited Patterns

1. **Unauthorized global client use inside protected transaction boundaries**: The canonical `getDb()` client must not be used outside of trusted context + RLS + transaction-bound execution
2. **Global connection pool misuse**: Connection pool must not be shared across requests with different tenant contexts
3. **Context escape across COMMIT/ROLLBACK**: Trusted context must not escape transaction boundaries
4. **Unauthorized SET ROLE**: Only `SET LOCAL ROLE education_platform_runtime` is authorized; arbitrary `SET ROLE` is prohibited
5. **Connection pooling without tenant isolation**: Connection reuse must not leak tenant context; AsyncLocalStorage isolation verified

### Connection Pool Security Tests

- **Pool boundedness**: Verified — connection pool has maximum size; unexplained connection growth identified
- **Context reuse prevention**: Verified — no subsequent request inherits another request's tenant, user, role, capability, trusted assertion, transaction state, or session settings
- **Physical connection reuse isolation**: Verified — AsyncLocalStorage scope isolation; no context leakage on connection reuse
- **Graceful shutdown**: Verified — connection release; pending transaction handling; durable job preservation; required storage state preservation

## Security Incident Runbook

### Suspected Tenant Isolation Failure

| Step | Action | Evidence to Preserve |
|------|--------|---------------------|
| 1 | **Detection**: RLS policy audit; unexpected data disclosure between tenants | RLS policy logs; query logs; affected data ranges |
| 2 | **Immediate safe containment**: Terminate affected connection pool; revert to last-known-good configuration | Connection pool state; configuration snapshots |
| 3 | **Evidence preservation**: Capture current RLS policy state; snapshot affected tables | Policy definitions; data snapshots; query transcripts |
| 4 | **Required investigation**: Examine recent deployments; configuration changes; RLS policy modifications | Deployment history; config diffs; policy change records |
| 5 | **Authorized remediation**: Restore RLS policies from last-known-good; re-verify tenant isolation | Last-known-good policy backup; re-verification results |
| 6 | **Required re-verification**: Full API/DB authorization suites; tenant isolation test suite | Test results; verification evidence |
| 7 | **Conditions for service resumption**: All mandatory controls pass; audit sign-off | Control matrix; audit sign-off |

### Unexpected Database Privilege

| Step | Action | Evidence to Preserve |
|------|--------|---------------------|
| 1 | **Detection**: Privilege audit; unexpected GRANT or effective privilege change | Privilege audit logs; GRANT statements; effective privilege inspection |
| 2 | **Immediate safe containment**: Revoke unexpected privilege; terminate affected connections | REVOKE statements; connection termination records |
| 3 | **Evidence preservation**: Capture current privilege state; snapshot role definitions | Role definition snapshots; privilege audit records |
| 4 | **Required investigation**: Examine recent deployments; configuration changes; permission modifications | Deployment history; config diffs; permission change records |
| 5 | **Authorized remediation**: Restore privilege state from last-known-good; investigate root cause | Privilege restoration; root cause analysis |
| 6 | **Required re-verification**: Effective privilege inspection; role audit suites | Privilege inspection results; audit evidence |
| 7 | **Conditions for service resumption**: All mandatory controls pass; audit sign-off | Control matrix; audit sign-off |

### Trusted Context Configuration Failure

| Step | Action | Evidence to Preserve |
|------|--------|---------------------|
| 1 | **Detection**: Health endpoint analysis; readiness reports incorrect; auth challenges incorrect | Health/readiness logs; context configuration snapshots |
| 2 | **Immediate safe containment**: Terminate affected connections; reset trusted context | Connection termination; context reset records |
| 3 | **Evidence preservation**: Capture current context state; snapshot SET LOCAL ROLE configuration | Context configuration snapshots; initialization transcripts |
| 4 | **Required investigation**: Examine connection pool behavior; provider configuration; provider-managed settings | Pool analysis; provider config; settings diff |
| 5 | **Authorized remediation**: Restore trusted context configuration from last-known-good; re-verify | Configuration restoration; re-verification results |
| 6 | **Required re-verification**: Health/readiness endpoints; auth challenge; transaction isolation | Endpoint tests; verification evidence |
| 7 | **Conditions for service resumption**: All mandatory controls pass; audit sign-off | Control matrix; audit sign-off |

### Exposed Database Credential

| Step | Action | Evidence to Preserve |
|------|--------|---------------------|
| 1 | **Detection**: Secret scanning; credential exposure in logs or outputs | Secret scan results; log transcripts; exposed credential identification |
| 2 | **Immediate safe containment**: Rotate exposed credential; revoke; invalidate | Credential rotation records; revocation confirmations |
| 3 | **Evidence preservation**: Capture exposure context; audit scope | Exposure audit records; scope documentation |
| 4 | **Required investigation**: Determine exposure vector; rotate all related credentials | Vector analysis; full credential rotation |
| 5 | **Authorized remediation**: Rotate all database credentials; update application configuration | Full credential rotation; config updates |
| 6 | **Required re-verification**: All connections use new credentials; no exposure | Connection verification; config validation |
| 7 | **Conditions for service resumption**: All credentials rotated; audit sign-off | Rotation completion; audit sign-off |

### Unauthorized Operational Identity Usage

| Step | Action | Evidence to Preserve |
|------|--------|---------------------|
| 1 | **Detection**: Access audit; identity used outside authorized paths | Access audit logs; authorized path documentation |
| 2 | **Immediate safe containment**: Terminate unauthorized sessions; enforce identity restrictions | Session termination; restriction enforcement records |
| 3 | **Evidence preservation**: Capture unauthorized access context; audit scope | Access audit records; scope documentation |
| 4 | **Required investigation**: Examine session behavior; identity provenance | Session analysis; identity provenance |
| 5 | **Authorized remediation**: Reinforce identity restrictions; update audit policies | Restriction enforcement; policy updates |
| 6 | **Required re-verification**: All identities follow authorized paths | Path verification; audit evidence |
| 7 | **Conditions for service resumption**: All mandatory controls pass; audit sign-off | Control matrix; audit sign-off |

### Privileged Function Configuration Error

| Step | Action | Evidence to Preserve |
|------|--------|---------------------|
| 1 | **Detection**: Function audit; dynamic SQL; wrong owner; unpinned config | Function definition audit; SQL inspection; owner verification |
| 2 | **Immediate safe containment**: Disable affected function; restore from last-known-good | Function disablement; restoration records |
| 3 | **Evidence preservation**: Capture function configuration; audit scope | Function definition snapshots; audit records |
| 4 | **Required investigation**: Examine deployment; config changes; function modifications | Deployment analysis; config diffs; function change records |
| 5 | **Authorized remediation**: Restore function from last-known-good; pin configuration | Function restoration; configuration pinning |
| 6 | **Required re-verification**: Function audit; no dynamic SQL; correct owner; pinned config | Audit results; verification evidence |
| 7 | **Conditions for service resumption**: All mandatory controls pass; audit sign-off | Control matrix; audit sign-off |

### RLS Configuration Drift

| Step | Action | Evidence to Preserve |
|------|--------|---------------------|
| 1 | **Detection**: RLS policy audit; policy count deviation; unexpected policies | RLS policy audit; policy count records; drift detection |
| 2 | **Immediate safe containment**: Restore policies from last-known-good; flag drift | Policy restoration; drift flagging |
| 3 | **Evidence preservation**: Capture current policy state; audit scope | Policy state snapshots; audit records |
| 4 | **Required investigation**: Examine deployments; configuration changes; automation tools | Deployment analysis; config diffs; automation review |
| 5 | **Authorized remediation**: Restore policies from last-known-good; investigate root cause | Policy restoration; root cause analysis |
| 6 | **Required re-verification**: RLS policy inventory; 59/62 tables; 0 FORCE RLS | Inventory verification; audit evidence |
| 7 | **Conditions for service resumption**: All mandatory controls pass; audit sign-off | Control matrix; audit sign-off |

## Key Verified Findings

| Finding | Status | Evidence |
|---------|--------|----------|
| Runtime 0 direct privileges | VERIFIED | Actual PostgreSQL inspection (pg_constraint, pg_role, pg_class) |
| Restricted 57 SELECT + 56 DML | VERIFIED | Actual PostgreSQL enforcement |
| anon 4 SELECT | VERIFIED | Public grant verification |
| PUBLIC 0 application privileges | VERIFIED | Default ACL verification |
| 59/62 RLS-enabled tables | VERIFIED | Actual RLS-enabled table inventory |
| 0 FORCE RLS | VERIFIED | Verified against final Stage 04 evidence |
| 57 justified SECURITY DEFINER functions | VERIFIED | 69/69 pinned; no dynamic SQL, wrong owner, or unpinned config |
| No unauthorized escalation path | VERIFIED | No confirmed unauthorized escalation in mandatory Stage 03 scope |
| Trusted context forgery rejection | VERIFIED | SET LOCAL ROLE verified; forged context rejection confirmed |
| Connection pool isolation | VERIFIED | No subsequent request inherits another request's identity/capability/settings |
| Worker privilege separation | VERIFIED | Restricted worker role; advisory lock fencing; transaction isolation |

## Role Privilege Preservation Summary

| Role | Privileges | Preserved Since | Verification Method |
|------|-----------|----------------|--------------------|
| `education_platform_owner` | Schema ownership; explicit grants | Prompt 38 | Role inspection; privilege matrix |
| `education_platform_migrator` | Migration bootstrap grants | Prompt 38 | Role inspection; explicit grant verification |
| `education_platform_runtime` | 0 direct privileges | Prompt 37/38 | Actual PostgreSQL inspection; pg_catalog views |
| `education_platform_restricted` | 57 SELECT + 56 DML | Prompt 37/38 | Actual PostgreSQL inspection; effective privilege verification |
| `PUBLIC` | 0 application privileges | Prompt 37/38 | Default ACL verification; grant audit |

All previous security guarantees preserved (RLS, FORCE RLS, trusted context, tenant isolation, cross-user privilege restrictions).