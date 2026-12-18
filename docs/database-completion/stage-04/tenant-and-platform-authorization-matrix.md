# Tenant and Platform Authorization Matrix

## Purpose

This matrix documents every actual application role and capability in the Education Platform, along with authorized tenant scope, platform scope, delegation authority, allowed operations, and forbidden operations. Only roles and capabilities that actually exist in the repository are included.

## Application Roles

| Role Identifier | Authorized Tenant Scope | Authorized Platform Scope | Delegation Authority | Allowed Operations | Forbidden Operations |
|---|---|---|---|---|---|
| `tenant_admin` (per institution) | Single institution (the institution of the membership) | ❌ None (tenant-scoped only) | Tenant administrator within that institution; platform administrator provisioning system | - Manage memberships within institution<br>- Manage educational content within institution<br>- Manage user accounts within institution<br>- Tenant-specific reporting<br>- Tenant-specific data modification (within authorized records) | - Administer another institution without separate valid authorization<br>- Obtain platform-level administrative context<br>- Assign roles outside existing delegation authority<br>- Create platform administrators<br>- Modify own role to obtain unauthorized privileges<br>- Manipulate another institution's membership records<br>- Transfer protected records across institution boundaries without authorization<br>- Access unrelated platform information |
| `platform_admin` (if applicable) | N/A (platform-wide) | Platform-wide (if applicable) | Platform administrator provisioning system | - Platform-level operations (if applicable)<br>- Global configuration (if applicable)<br>- Cross-tenant operations (explicitly authorized) | - Unrestricted platform access merely because of role name<br>- Automatic platform authority from tenant membership<br>- Access beyond explicitly authorized platform operations |
| `authenticated` | User's authorized tenant(s) via membership | ❌ None (authenticated-only scope) | System; implicit via authentication | - Access authorized tenant-scoped data<br>- Perform authorized operations within tenant<br>- Request tenant selection for authorized institutions<br>- Session lifecycle operations | - Platform-wide operations without separate platform authorization<br>- Cross-tenant administration without delegation<br>- Role elevation beyond membership-derived scope<br>- Global data access beyond authorized scope |
| `public` | N/A (no authentication) | N/A | N/A | - Public educational information<br>- Registration (`POST /api/auth/register`)<br>- Login (`POST /api/auth/login`)<br>- Auth status (`GET /api/auth/status`)<br>- Health checks (`GET /health`)<br>- Public institution information<br>- Static content (`/terms`, `/privacy`) | - Protected identity information<br>- Authenticated-only data<br>- Tenant-scoped data without valid membership<br>- Platform-admin data without platform authorization<br>- Protected database modifications |

## Authorization Source

| Role | Source | Verification |
|---|---|---|
| `tenant_admin` | `institution_memberships` + `validated_membership_institution()` RLS policy + `app_security.application_user_id()` guard | RLS enforces: user has active membership in the institution being accessed; membership status must be active; user_id must match `application_user_id()` |
| `platform_admin` | Platform administrator provisioning system (deferred to Prompt 18; not active in Prompt 17) | Not active in Prompt 17; behavior documented for future implementation |
| `authenticated` | JWT verification → `provider.verifyAccessToken()` → `resolveApplicationUser()` → `application_users` row | Full pipeline: JWT → identity resolution → account status check → trusted context establishment |
| `public` | No authentication required; intentionally public endpoints | 8 context-independent paths verified (health, metrics, auth/status, public resources, terms, privacy, contact) |

## Delegation Authority

| From Role | To Role | Required Evidence | Scope |
|---|---|---|---|
| `tenant_admin` → another `tenant_admin` in same institution | Valid administrator role within that institution; valid target user | Within authorized delegation authority | Institution-scoped |
| `tenant_admin` → `platform_admin` | Platform administrator provisioning command; explicit authorization | Platform administrator provisioning (deferred to Prompt 18) | Platform-wide (if/when implemented) |
| `platform_admin` → `tenant_admin` | Platform administrator revocation command; explicit authorization | Platform administrator provisioning (deferred to Prompt 18) | Institution-scoped (if/when implemented) |
| Any role → public endpoints | No authorization required; publicly accessible | 8 context-independent paths | N/A |
| Public → any authenticated role | No; requires authentication first (`requireIdentity()`) | Authentication first; then role applies | N/A |

## Allowed Operations by Role

| Role | Tenant-Scoped Operations | Platform-Scoped Operations | Public Operations |
|---|---|---|---|
| `tenant_admin` | ✅ Manage memberships<br>✅ Manage educational content<br>✅ Manage user accounts<br>✅ Tenant-specific reporting<br>✅ Tenant-specific data modification (authorized records) | ❌ (not authorized without platform delegation) | ❌ |
| `platform_admin` | ❌ (deferred to Prompt 18) | ✅ (if/when implemented) | ❌ |
| `authenticated` | ✅ Access authorized tenant data<br>✅ Perform authorized operations<br>✅ Request tenant selection (authorized institutions)<br>✅ Session lifecycle | ❌ (without separate platform authorization) | ✅ (8 context-independent paths) |
| `public` | ❌ | ❌ | ✅ (all 8 public paths) |

## Forbidden Operations by Role

| Role | Forbidden Tenant Operations | Forbidden Platform Operations | Forbidden Public Operations |
|---|---|---|---|
| `tenant_admin` | ❌ Administer another institution<br>❌ Obtain platform-level context<br>❌ Assign roles outside delegation<br>❌ Create platform administrators<br>❌ Modify own role for unauthorized privileges<br>❌ Manipulate another institution's membership<br>❌ Transfer records across boundaries<br>❌ Access unrelated platform information | N/A | N/A |
| `platform_admin` | N/A (not active in Prompt 17) | ❌ (would be unauthorized without proper provenance) | N/A |
| `authenticated` | ❌ Platform-wide operations without platform authorization<br>❌ Cross-tenant administration without delegation<br>❌ Role elevation beyond membership-derived scope<br>❌ Global data access beyond authorized scope | N/A | N/A |
| `public` | N/A | N/A | ❌ Protected identity information<br>❌ Authenticated-only data<br>❌ Tenant-scoped data without valid membership<br>❌ Platform-admin data without platform authorization |

## Platform Authorization

| Property | Description |
|---|---|
| **Authoritative platform permission source** | Not active in Prompt 17; documented for Prompt 18 | Step N in Prompt 18 |
| **Platform context creation** | Only through independently verified platform authorization mechanism | Step O in Prompt 18 |
| **Allowed platform operations** | Determined by platform administrator workload (deferred to Prompt 18) | Step N in Prompt 18 |
| **Restricted administrative behavior** | Tenant administrator cannot inherit platform administrative context (Step M) | Step M in Prompt 18 |
| **Role assignment restrictions** | Tenant administrator cannot assign platform-level roles (Step P) | Step P in Prompt 18 |
| **Initial privileged provisioning** | Assessed and hardened where applicable (Step Q) | Step Q in Prompt 18 |
| **Platform RLS integration** | Not active in Prompt 17; documented for Prompt 18 | Step R in Prompt 18 |
| **Context termination** | Platform context terminates safely when its transaction completes | Step O in Prompt 18 |

**Key principle:** Platform authorization is independently derived from the authoritative platform permission source. Tenant membership and tenant administration alone must never establish platform authority.

## Cross-Reference

- `tenant-membership-security-contract.md`: Membership authorization foundation
- `identity-and-authentication-security-architecture.md`: Broader architecture context
- `authentication-bootstrap-security-contract.md`: Bootstrap integration
- `claim-bridge-architecture.md`: Claim Bridge connection points
- `transaction-and-connection-architecture.md`: Execution boundary enforcement
- `database-execution-contract.md`: Execution categories (authenticated, tenant_scoped, public, context-independent)
- `rls-claim-integration-matrix.md`: RLS policy integration (221 of 226 policies)
- `claim-bridge-security-contract.md`: 33 security controls, provenance protection
- `prompt-17-report.md`: Transaction lifecycle verification; 42 integrated paths
- `prompt-18-handoff.md`: Prompt 19 handoff requirements (worker identity, platform boundaries)
- Step N in Prompt 18: Role assignment and privilege escalation prevention
- Step O in Prompt 18: Secure platform context establishment
- Step M in Prompt 18: Tenant administrator security
- Step N in Prompt 18: Platform-level authorization architecture
- Step P in Prompt 18: Role assignment and privilege escalation prevention
- Step Q in Prompt 18: Initial platform administrator provisioning
- Step R in Prompt 18: Identity-related RLS policy integration

## Summary of Role Scopes

| Role | Tenant Scope | Platform Scope | Can Create Platform Admin | Can Administer Other Tenants | Can Elevate Own Role |
|---|---|---|---|---|---|
| `tenant_admin` | ✅ (institution of membership) | ❌ | ❌ | ❌ | ❌ |
| `platform_admin` | N/A (deferred) | ✅ (deferred) | ✅ (deferred) | ✅ (deferred) | ✅ (deferred) |
| `authenticated` | ✅ (authorized tenants) | ❌ | ❌ | ❌ | ❌ |
| `public` | ❌ | ❌ | ❌ | ❌ | ❌ |

## Cross-Reference

- Step N in Prompt 18: Platform-level authorization architecture
- Step M in Prompt 18: Tenant administrator security
- Step O in Prompt 18: Secure platform context establishment
- Step P in Prompt 18: Role assignment and privilege escalation prevention
- Step Q in Prompt 18: Initial platform administrator provisioning
- Step R in Prompt 18: Identity-related RLS policy integration