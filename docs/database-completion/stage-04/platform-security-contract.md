# Platform Security Contract

## Purpose

This contract defines the secure platform authorization architecture for the Education Platform, integrating with the trusted database context and transaction execution boundary established during Prompts 15–17. It addresses platform-level authorization where applicable, and documents the case where platform administration is deferred to Prompt 18.

## Authoritative Platform Permission Source

| Property | Description | Status |
|---|---|---|
| **Source** | Not active in Prompt 17; documented for Prompt 18 | Step N in Prompt 18 |
| **Platform administrator assignment mechanism** | Platform administrator provisioning system (deferred to Prompt 18) | Not active in Prompt 17 |
| **Platform administrator revocation mechanism** | Platform administrator revocation system (deferred to Prompt 18) | Not active in Prompt 17 |
| **Required authentication evidence** | Verified JWT bearer token; `requireIdentity()` pipeline | Active in Prompt 17; `require-identity.ts` |
| **Required application permissions** | `authenticated` role + platform delegation (if applicable) | Active in Prompt 17 |
| **Existing platform authorization middleware** | Not active in Prompt 17; documented for Prompt 18 | Step N in Prompt 18 |
| **Existing database access paths** | Tenant-scoped paths only (via RLS); no platform-wide paths in Prompt 17 | Verified through 221 of 226 RLS policies |
| **Existing platform context representation** | Not active in Prompt 17; documented for Prompt 18 | Step O in Prompt 18 |
| **Existing platform-related RLS policies** | Not active in Prompt 17; documented for Prompt 18 | Step R in Prompt 18 |

## Platform Context Creation

| Property | Description | Restrictions |
|---|---|---|
| **May be created when** | Platform administrator explicitly authorized (deferred to Prompt 18) | Not active in Prompt 17 |
| **Must NOT be created based on** | - Caller-provided administrator flag<br>- Caller-provided role name<br>- Wildcard tenant identifier<br>- Missing tenant identifier<br>- Arbitrary platform claim<br>- Unverified session setting<br>- Request to bypass RLS | Step O directive |
| **Must carry** | Verified authenticated principal; only authoritative platform authorization information | Step O directive |
| **Must use** | Approved trusted context issuance mechanism (`applyVerifiedDatabaseClaims()` + `assumeRestrictedDatabaseRole()`) | Step O directive |
| **Must preserve** | Context integrity; context validity | Step O directive |
| **Must use for issuance** | Canonical transaction execution boundary (`beginRequestDatabaseTransaction()` → `applyVerifiedDatabaseClaims()` → `assumeRestrictedDatabaseRole()`) | Step O directive |
| **Must fail closed when** | Platform authorization is absent or invalid | Step O directive |

**Key restriction:** Platform context creation is NOT permitted based solely on a caller-provided administrator flag, role name, or wildcard tenant identifier within Prompt 17 scope.

## Allowed Platform Operations

| Operation | Authorization Required | Status in Prompt 17 |
|---|---|---|
| Platform-level data visibility (if applicable) | Independently verified platform authorization | Not active in Prompt 17; documented for Prompt 18 |
| Platform-level data modification (if applicable) | Independently verified platform authorization | Not active in Prompt 17; documented for Prompt 18 |
| Tenant administrator operations within own tenant | Valid tenant administrator role + active membership | ✅ Active in Prompt 17 |
| Tenant administrator operations in another tenant | Valid tenant administrator role + separate valid authorization for that tenant | ❌ Denied (Step M) |
| Tenant selection for authorized institutions | Valid membership in requested institution | ✅ Active in Prompt 17 |
| Platform administrator promotion | Platform administrator provisioning command | Deferred to Prompt 18 |
| Role assignment within institution | Tenant administrator + valid target | ✅ Active in Prompt 17 |
| Cross-tenant operations | Explicitly authorized per-operation | ❌ Denied without separate authorization (Step M) |

## Restricted Administrative Behavior

| Restriction | Description | Enforcement |
|---|---|---|
| Tenant administrator cannot inherit platform administrative context | Tenant administrator role is institution-scoped; does not grant platform-wide authority | Step M; RLS policies enforce tenant scope |
| Tenant administrator cannot create platform administrators | No generic platform administrator creation pathway | Step Q; no automatic privileged fallback (S-14) |
| Tenant administrator cannot assign privileges in unrelated tenants | Must have valid authorization for each tenant | Step M; RLS per-tenant scope |
| Tenant administrator cannot modify own role to obtain unauthorized privileges | Role changes require authorized channel; `SET LOCAL ROLE education_platform_restricted` does not grant table access or admin role (N-17) | N-17 verification; role hierarchy enforcement |
| Platform role must not automatically authorize every possible operation | Permissions evaluated individually per existing application role and capability model (Step O) | Step O; no universal RLS condition |
| No universal RLS condition allowing all operations when generic administrator flag is present | Step O explicit prohibition | Step O; no `WHEN (admin_flag IS TRUE)` RLS policies |
| Tenant membership and tenant administration alone must never establish platform authority | Step O explicit statement | Verified: F-01/F-02 conclusions; no role escalation from tenant to platform |

## Initial Privileged Provisioning

| Property | Description | Status |
|---|---|---|
| **One-time operational process** | Distinct from ordinary authentication bootstrap | Step Q in Prompt 18 |
| **Do NOT create** | - New default administrator credentials<br>- Automatically privileged account on ordinary startup<br>- Promotion of first registered user unless explicitly authorized<br>- Authorization based on hardcoded email or user identifier | Step Q directives |
| **Must have** | - Explicit authorization<br>- Narrow purpose<br>- Independently controlled execution boundary<br>- Appropriate environment restrictions<br>- Protected credential handling<br>- Repeatability or explicit one-time behavior<br>- Auditable results<br>- Safe failure behavior | Step Q directives |
| **Verify only with** | Synthetic local fixtures | Step Q directive |
| **Do NOT provision** | Actual production administrators | Step Q directive |
| **Do NOT access or modify** | Real user accounts | Step Q directive |

**Key principle:** Any initial privileged provisioning operation must have explicit authorization, a narrow purpose, an independently controlled execution boundary, appropriate environment restrictions, protected credential handling, repeatability or explicit one-time behavior, auditable results, and safe failure behavior.

## Platform Context Termination

| Termination Scenario | Action | Responsible |
|---|---|---|
| Successful platform operation completion | Context cleared; `scope.database = undefined`; `removeRequestDatabaseScope(requestId)` | Fastify `onSend` hook (if platform context active) |
| Failed platform operation | ROLLBACK; context cleared; `scope.database = undefined`; `removeRequestDatabaseScope(requestId)` | Fastify `onError`/`onTimeout`/`onRequestAbort` hooks |
| Platform administrator session end | Context cleared; connection return to pool; next request fresh start | `closeDb()` → `client.end()` during Fastify `onClose` |

## Cross-Reference

- Step O in Prompt 18: Secure platform context establishment
- Step N in Prompt 18: Platform-level authorization architecture
- Step M in Prompt 18: Tenant administrator security
- Step P in Prompt 18: Role assignment and privilege escalation prevention
- Step Q in Prompt 18: Initial privileged provisioning assessment
- Step R in Prompt 18: Identity-related RLS policy integration
- `tenant-and-platform-authorization-matrix.md`: Role and scope definitions
- `identity-and-authentication-security-architecture.md`: Broader architecture context
- `claim-bridge-architecture.md`: Claim Bridge integration points
- `transaction-and-connection-architecture.md`: Execution boundary enforcement
- `database-execution-contract.md`: Execution categories
- `rls-claim-integration-matrix.md`: RLS policy integration (221 of 226 policies)
- `prompt-17-report.md`: Transaction lifecycle verification
- `prompt-18-handoff.md`: Prompt 19 handoff requirements

## Summary

| Aspect | Prompt 17 Status | Prompt 18 Requirement |
|---|---|---|
| Platform administrator workflows | Not active; deferred | Documented in Steps N, Q |
| Platform context creation | ❌ Not permitted based on administrator flag | Step O: only through verified mechanism |
| Platform authorization | ❌ Not active; tenant + admin alone do not establish platform authority | Step N: independently derived |
| Tenant administrator → platform escalation | ❌ Denied (tenant + admin ≠ platform authority) | Step M: enforced |
| Unrestricted platform access | ❌ Not introduced | Step O: explicitly prohibited |
| Public platform operations | ✅ 8 context-independent paths preserved | Maintained |
| Platform RLS policies | ⚠️ Not active in Prompt 17 | Step R: documented for future |
| Platform context termination | ✅ Documented behavior | Preserved from Prompt 17 |

## Cross-Reference

All cross-references listed above apply throughout this document.