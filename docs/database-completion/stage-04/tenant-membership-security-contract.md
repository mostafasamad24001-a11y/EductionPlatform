# Tenant Membership Security Contract

## Purpose

This contract defines the secure tenant membership resolution and administration architecture for the Education Platform, integrating with the trusted database context and transaction execution boundary established during Prompts 15–17.

## Authoritative Membership Relationships

| Relationship | Description | Verification |
|---|---|---|
| `application_users` ↔ `institution_memberships` | One user may have multiple memberships across institutions | 62 application tables; 59 RLS-enabled; `application_users.id` primary key |
| `institution_memberships` ↔ `institutions` | One membership belongs to one institution | `institution_memberships.institution_id` → `institutions.institution_id` |
| `application_users` ↔ `institutions` (via membership) | User → institution access via their memberships | RLS policies enforce: `validated_membership_institution()`, `owns_membership()` |
| Tenant administrator ↔ their tenant | Tenant administrator has restricted scope within their institution | Tenant admin role derived from membership; NOT platform-wide |

**Key invariant:** Membership always belongs to the authenticated application user and the requested tenant. No membership can be used outside its authorized user+tenant combination.

## Membership Validation

| Validation Step | Function | Input | Output | Error if Failed |
|---|---|---|---|---|
| 1. Parse institution ID | `parseInstitutionId(headerValue)` | `X-Institution-Id` header string | Normalized lowercase UUID or error | `InstitutionContextRequiredError` if missing; `InvalidInstitutionContextError` if not valid UUID |
| 2. Resolve tenant context | `resolveTenantContext(applicationUserId, institutionId)` | `applicationUserId` string; `institutionId` normalized UUID | `TenantContext` (active institution + active membership) or error | `InstitutionAccessDeniedError` if no matching membership; status checks for institution/membership |
| 3. Validate membership status | Internal to `resolveTenantContext` | `membership_status` from query result | Membership active or specific error | `MembershipInvitedError` if `invited`; `MembershipSuspendedError` if `suspended`; `MembershipArchivedError` if `archived` |
| 4. Validate institution status | Internal to `resolveTenantContext` | `institution_status` from query result | Institution active or specific error | `InstitutionSuspendedError` if `suspended`; `InstitutionArchivedError` if `archived` |
| 5. Apply validated context | `applyValidatedTenantContext(db, validated)` | `validated` from `validateTenantContext()` | Session-scoped tenant context | Context attached to `request.tenant`; downstream code may rely on `institution is active` and `membership is active` |

**Validation order:** Institution status checked after membership is confirmed. Both must be active for tenant access to succeed.

## Membership Status Values

| Status | Value | Authentication | Session Renew | Trusted Context | Tenant Selection | Membership Access | Admin Operations |
|---|---|---|---|---|---|---|---|
| `active` | ✅ | ✅ Granted | ✅ Granted | ✅ Granted | ✅ Granted | ✅ Granted | ✅ Granted (tenant-admin scope) |
| `invited` | ❌ | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied |
| `suspended` | ❌ | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied |
| `archived` | ❌ | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied | ❌ Denied |

## Tenant Selection

| Property | Description |
|---|---|
| **Mechanism** | `X-Institution-Id` HTTP header; route parameter; session-stored active tenant |
| **Validation** | Requested institution must match user's verified membership via `resolveTenantContext()` |
| **Authorization** | User may only select a tenant they have an active membership in |
| **Error Handling** | `InstitutionAccessDeniedError` if user has no membership in requested institution; same error for "nonexistent institution" or "no membership" (prevents tenant enumeration) |
| **Freshness** | Context re-established each request; per-request via `onRequest` → `enterRequestDatabaseScope()` + `beginRequestDatabaseTransaction()` |
| **Switching** | New request establishes fresh context; previous tenant context cleared (L-05 in sequential reuse verification) |

## Tenant Switching

| Property | Description |
|---|---|
| **Mechanism** | Client sends `X-Institution-Id` header with new institution UUID; application route switches tenant |
| **Validation** | `resolveTenantContext(applicationUserId, newInstitutionId)` must succeed; user must have active membership in new institution |
| **Context Clearance** | Previous tenant context cleared; new context established for the new request<br>`scope.database = undefined`; `removeRequestDatabaseScope(requestId)` in finally block |
| **Unauthorized Switch** | User without membership in requested institution → `InstitutionAccessDeniedError`; no context established |
| **Multi-Membership** | User with multiple memberships receives only roles applicable to the selected tenant (memberships A→A and A→B; selecting Tenant A → only roles from membership A→A) |
| **Switching During Request** | Not supported; tenant selection is per-request, not mid-request (Step K directive) |

## Membership Revocation Behavior

| Trigger | Behavior | Context Impact |
|---|---|---|
| Membership status changed from `active` to `suspended` | `MembershipSuspendedError` thrown; pending tenant operations denied; new requests denied | Active transaction may complete; new requests denied |
| Membership status changed from `active` to `archived` | `MembershipArchivedError` thrown; pending tenant operations denied; new requests denied | Active transaction may complete; new requests denied |
| Membership status changed from `active` to `invited` | `MembershipInvitedError` thrown; pending tenant operations denied; new requests denied | Active transaction may complete; new requests denied |
| Membership row deleted | Subsequent `resolveTenantContext()` → no row → `InstitutionAccessDeniedError` | Active transaction may complete; new requests denied |
| Account status changed to `deactivated` | `AccountDeactivatedError` thrown in `resolveApplicationUser()`; all access denied | All subsequent operations denied |

**Key principle:** Revoked/inactive/archived membership cannot authorize newly established protected context. Active transactions in progress may complete based on state at commit time.

## Membership Creation Process

| Step | Description | Authorization |
|---|---|---|
| 1. User registers | `POST /api/auth/register` → `application_users` INSERT; status → `invited` | Unauthenticated; no role assignment |
| 2. Account verification | User verifies email/phone; status may change from `invited` to `active` | Typically admin or self-service workflow |
| 3. Membership assignment | User added to institution membership; status → `active` | Requires authorized delegation (tenant admin or platform admin) |
| 4. Immediate access | After membership creation, user can select institution and receive authorized context | New membership → new `resolveTenantContext()` → authorized TenantContext |

**Key principle:** Membership creation requires authorized delegation; ordinary users cannot create their own memberships.

## Membership Administration

| Operation | Authorized Caller | Required Evidence | Scope |
|---|---|---|---|
| Create membership | Tenant administrator or platform administrator | Valid administrator role; valid target user; valid target institution | Within authorized delegation authority |
| Update membership | Tenant administrator or platform administrator | Valid administrator role; valid target membership; valid field changes | Within authorized delegation authority |
| Revoke membership | Tenant administrator or platform administrator | Valid administrator role; valid target membership | Within authorized delegation authority |
| Membership role assignment | Tenant administrator | Valid administrator role; valid target; valid role within tenant scope | Tenant-scoped; NOT platform-wide |

**Key principle:** Tenant administrators can administer membership within their own tenant; platform administrators can administer across tenants. Ordinary users cannot administer memberships.

## Cross-Membership Behavior

| Scenario | Behavior | Authorization |
|---|---|---|
| User with memberships A→A and A→B, selecting Tenant A | Only roles from membership A→A applicable; membership A→B excluded | Tenant-scoped role derivation |
| User with memberships A→A and A→B, selecting Tenant B | Only roles from membership A→B applicable; membership A→A excluded | Tenant-scoped role derivation |
| User with memberships A→A and B→B (different tenants), selecting Tenant A | Only roles from membership A→A applicable; membership B→B excluded | Tenant-scoped role derivation; no cross-tenant role injection |
| User with single membership A→A, selecting Tenant B (no membership) | `InstitutionAccessDeniedError`; no access | Unauthorized tenant access denied |

**Key principle:** Role derivation is tenant-scoped; memberships from other tenants do not inject roles when a different tenant is selected.

## Membership-Derived Role and Capability Matrix

| Role/Capability | Derived From | Applicable Scope | Revocation Authority |
|---|---|---|---|
| Tenant administrator role | Active membership + `validated_membership_institution()` RLS | Tenant-scoped (the institution of the membership) | Tenant administrator or platform administrator within that tenant |
| Platform administrator role | Not derived from membership; independently verified | Platform-wide (if applicable) | Platform administrator provisioning system |
| User-specific capability | Membership-derived + role-authorization system | Tenant-scoped + user-specific | Role assignment system |
| Public/wildcard capability | Not derived from membership or roles | N/A | N/A |

**Key principle:** All role and capability claims originate from trusted authorization records (membership + RLS policies) or another already approved authoritative source. Client-provided role values are NOT trusted.

## Cross-Reference

- `parseInstitutionId()`: institution ID validation (Step K in Prompt 18)
- `resolveTenantContext()`: tenant membership resolution (Step J in Prompt 18)
- `validateTenantContext()`: trusted context validation (Prompt 15/16)
- `applyValidatedTenantContext()`: context application (Prompt 16/17)
- `request_tenant_context()`: PostgreSQL trusted function (RLS policy integration)
- `claim-bridge-architecture.md`: Claim Bridge integration points
- `rls-claim-integration-matrix.md`: 221 of 226 RLS policies integrate with trusted readers
- `transaction-and-connection-architecture.md`: transaction boundary enforcement
- `identity-and-authentication-security-architecture.md`: broader architecture context
- `authentication-bootstrap-security-contract.md`: bootstrap contract integration
- `prompt-17-report.md`: transaction lifecycle verification evidence