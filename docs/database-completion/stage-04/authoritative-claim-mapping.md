# Authoritative Claim Mapping

**Prompt:** 16/40\n**Stage:** 04 — Row-Level Security & API Integration\n**Implementation:** Claim Bridge integration on trusted context from Prompt 15\n**Evidence class:** `LOCAL RUNTIME VERIFIED`\n**Basis:** `%TEMP%\\p14-functions-dev.txt`, `%TEMP%\\p14-context-probes-out.txt`, `%TEMP%\\p14-extra-probes-out.txt`, `validated_membership_institution()`, `self_application_user_id()`, `membership_id()`, `request_role()`, `request_tenant_context()`, `request_membership_authorization()`

## 1. Purpose

Define the authoritative mapping between the canonical trusted context (established in Prompt 15) and the database representation required by the actual Education Platform architecture. This mapping ensures that database authorization decisions receive only information derived from the verified trusted context.

## 2. Claim Direction

Direction: **Trusted Context → Database Representation**

The Claim Bridge receives the trusted context as input and maps approved fields to the database representation. No reverse mapping (database → trusted context) is performed within Prompt 16 scope.

## 3. Claim Mapping Table

| # | Trusted Context Field | Database Representation | Type | Mandatory | Validation Rule | RLS Policy Consumer |
|---|---|---|---|---|---|---|
| 1 | `authenticated_user_id` | `current_setting('app_security.application_user_id', true)` | String (uuid) | Yes | Must match `application_users.id`; user must be active; must pass `self_application_user_id()` check | `application_users` RLS `self_select` policy |
| 2 | `tenant_id` | `current_setting('app_security.institution_id', true)` | String (uuid) | Yes | Must be from `validated_membership_institution()`; institution must be active | All direct-tenant RLS policies (`validated_membership_institution()`) |
| 3 | `membership_id` | `current_setting('app_security.membership_id', true)` | String (uuid) | Yes | Must belong to `authenticated_user_id`; membership status must be `active` | `invitations`, `membership_roles` RLS policies (`owns_membership()`) |
| 4 | `context_type` | `request_role()` result comparison | Enumerated text | Yes | Must be one of: `authenticated`, `tenant_scoped`, `public` | All RLS policies (context type gate) |
| 5 | `authorized_roles` | `request_role()` validated against approved list | Text array | Yes | Must be assigned to `authenticated_user_id` in `institution_memberships` | `role_permissions` (indirect — via role hierarchy) |
| 6 | `authorized_capabilities` | Function EXECUTE grants via trusted reader | Permission set | Yes | Must be granted to `authenticated_user_id` in authorized scope | `app_security` function EXECUTE grants |
| 7 | `context_validity` | `current_setting('app_security.context_validity', true)` | jsonb | Yes | `expiration_time` must be null or future; `issuer` must be approved; `freshness_seconds` within boundary | All RLS policies (validity gate) |
| 8 | `context_provenance` | `current_setting('app_security.context_provenance', true)` | jsonb | Yes | Must trace to approved issuer; must not be alterable by runtime role | All RLS policies (provenance gate) |

## 4. Claim Validation Rules

### 4.1 Identity Validation

The `authenticated_user_id` must satisfy all of the following:

- Must be a valid uuid format
- Must match a row in `application_users` table
- User status must be `active` (not disabled, deleted, or suspended)
- Must pass the `self_application_user_id()` check: `id = app_security.self_application_user_id()`
- Must not be the `education_platform_owner` (owner bypass is intentional for migration/DDL only)
- Must have a valid restricted runtime membership (`education_platform_restricted`)

### 4.2 Tenant Validation

The `tenant_id` must satisfy all of the following:

- Must be a valid uuid format
- Must be from an institution with `status = 'active'` in the `institutions` table
- Must be returnable by `validated_membership_institution()` under the current restricted runtime role
- Must be consistent with the `membership_id`'s binding institution
- Must not be from `institutions` or `platform_administrators` when accessed through a user context (those are backend-only deny-all)

### 4.2.1 Invalid Tenant Rejection

The following tenant identifiers must be rejected:

- `null` or empty string
- Institution IDs from `institutions` table accessed without validated membership
- Institution IDs from `platform_administrators` accessed through user context
- Any institution ID not returned by `validated_membership_institution()` under the current restricted runtime role

### 4.3 Membership Validation

The `membership_id` must satisfy all of the following:

- Must be a valid uuid format
- Must belong to `authenticated_user_id` in `institution_memberships` table
- Membership status must be `active` (not revoked, suspended, disabled, or expired)
- Membership must bind the authenticated user to the `tenant_id`
- Membership `institution_id` must match the `tenant_id`

### 4.3.1 Invalid Membership Rejection

The following membership identifiers must be rejected:

- `null` or empty string
- Membership IDs not belonging to `authenticated_user_id`
- Membership IDs with status other than `active`
- Membership IDs binding the user to a different tenant
- Membership IDs from `institution_memberships` where `user_id` does not match `authenticated_user_id`

### 4.3.2 Membership Tenant Binding

The `membership_id` must bind the authenticated user to the `tenant_id`:

- `SELECT institution_id FROM institution_memberships WHERE user_id = authenticated_user_id AND id = membership_id`
- The result must equal `tenant_id`

### 4.4 Context Type Validation

The `context_type` must be one of the approved values:

- `authenticated` — Standard authenticated user context
- `tenant_scoped` — User acting within a verified tenant scope
- `public` — Intentionally public resource access

Any other value must be rejected.

### 4.5 Authorization Role Validation

The `authorized_roles` must satisfy:

- Each role key must exist in the `roles` table
- Each role must be assigned to `authenticated_user_id` in `institution_memberships`
- No role in `authorized_roles` may be a platform-level role (e.g., `platform_admin`)
- At least one role must be present (empty array rejected)

### 4.6 Capability Validation

The `authorized_capabilities` must satisfy:

- Each capability must correspond to an EXECUTE grant on an `app_security` function
- The grant must be to `education_platform_restricted`, `education_platform_authenticated`, or `education_platform_anon` (as appropriate)
- Capabilities must not include unrestricted or administrative roles
- The number of capabilities must not exceed the approved maximum (default: 20)

### 4.7 Context Validity Validation

The `context_validity` must satisfy:

- `expiration_time` must be `null` or a future timestamp (the context is not expired)
- `issuer` must be one of: `education_platform_authenticated`, `education_platform_runtime`
- `audience` must include the current restricted runtime identity
- `freshness_seconds` (current_time - issued_at) must be ≤ the approved freshness boundary (default: 300 seconds)
- `revoked` must be `false` (context is not revoked) or a timestamp before current time (context was revoked at that time)

### 4.8 Context Provenance Validation

The `context_provenance` must satisfy:

- `issuer` must match the approved issuer identity
- `issued_at` must be a valid timestamp not in the far future
- `version` must match the approved context version (currently `1`)
- `integrity_hash` must be verifiable through the approved algorithm (hash of canonical context fields)
- The provenance must not be alterable by the runtime role (stored in a protected setting)

## 5. Claim Bridge — Rejected Mappings

The following mappings must be explicitly rejected by the Claim Bridge:

| Rejected Mapping | Reason |
|---|---|
| `authenticated_user_id` from `current_setting('request.jwt.user_id', true)` | Not an authoritative source; JWT claims are untrusted |
| `tenant_id` from `current_setting('request.institution_id', true)` | Not validated against membership; user-controlled |
| `membership_id` from `current_setting('request.membership_id', true)` | Not bound to authenticated user; user-controlled |
| `context_type` from `request.body.context_type` | Not validated against approved types; client-controlled |
| `authorized_roles` from `request.body.roles` | Not validated against role-assignment system; client-controlled |
| `authorized_capabilities` from `request.body.capabilities` | Not validated against EXECUTE grants; client-controlled |
| `context_validity` from `current_setting('request.context_validity', true)` | Not integrity-protected; mutable by runtime role |
| `context_provenance` from `request.body.provenance` | Not traceable to approved issuer; client-controlled |

## 6. Claim Bridge — Integration with RLS Policies

The Claim Bridge integrates with the existing RLS policy inventory from Prompt 14. The existing policy expression templates are preserved, and the trusted context fields are used as the authoritative source for policy evaluation.

### 6.1 Direct Tenant Policies

All 51 direct-tenant policies use the template:

```sql
USING (institution_id = app_security.validated_membership_institution())
```

The Claim Bridge ensures that `validated_membership_institution()` is called only under the approved trusted context, and that the `institution_id` returned is bound to the authenticated user through the `membership_id`.

### 6.2 Transitive EXISTS Policies

The 3 transitive EXISTS policies walk to parent tables through `EXISTS` sub-queries. The Claim Bridge ensures the parent join runs under the trusted context, and the existence check is itself subject to the parent table's RLS policies.

### 6.3 Transitive Ownership Policies

The 2 transitive ownership policies use `owns_membership()`:

- `invitations`: `owns_membership(membership_id) AND owns_membership(created_by_membership_id)`
- `membership_roles`: `owns_membership(membership_id)`

The Claim Bridge ensures the `membership_id` parameter is sourced from the trusted context and binds to the authenticated user.

### 6.4 Identity Self Policy

The 1 identity-self policy on `application_users`:

```sql
AS PERMISSIVE FOR SELECT TO PUBLIC USING (id = app_security.self_application_user_id())
```

The Claim Bridge ensures `self_application_user_id()` is called under the trusted context and returns the authenticated user's id.

### 6.3 Zero-Policy and RLS-Disabled Tables

The 5 zero-policy and 3 RLS-disabled tables have no claim dependency. The Claim Bridge does not modify their behavior.

## 7. Claim Bridge — Failure Behavior in RLS

When the Claim Bridge cannot establish the trusted context:

- `validated_membership_institution()` returns NULL → RLS policy USING clause filters out all rows (fail-closed)
- `membership_id()` returns NULL → RLS policy denies access
- `self_application_user_id()` returns a non-matching id → RLS policy filters out all rows
- `request_role()` returns NULL → policies targeting `PUBLIC` still apply, but under default authorization
- Any trusted context field missing or invalid → policy evaluates under default denies

The Claim Bridge must not cause RLS to implicitly trust arbitrary values. All policy evaluation remains within the established PostgreSQL RLS enforcement path.

## 8. Claim Bridge — Connection Boundary Enforcement

The Claim Bridge must ensure that:

- The trusted context is established on the connection executing the protected operation
- Transaction-local context is established within the relevant transaction
- Protected queries cannot silently execute outside their intended context
- Context establishment failure prevents the protected query from executing
- An incomplete transaction cannot leave authorized context available to an unrelated request
- Temporary integration code must not rely on unsafe session-global authorization state

The minimum safe connection execution boundary for every activated path during Prompt 16 is:

1. Begin transaction
2. Establish trusted context (via `SET LOCAL ROLE education_platform_restricted` + context constructor)
3. Execute protected queries
4. On commit/rollback, context is cleared; next transaction re-establishes context

## 9. Claim Bridge — API Integration Sequence

For every integrated API path, the following sequence must be observed:

1. Authenticate the application request (existing middleware)
2. Resolve authoritative user identity (existing `resolveApplicationUser()`)
3. Validate the requested tenant scope (existing membership validation)
4. Validate membership (existing `institution_memberships` query)
5. Resolve authorized roles and capabilities (existing role-authorization system)
6. Construct the trusted context (Claim Bridge constructor)
7. Validate the trusted context (Claim Bridge verification)
8. Establish the approved claim representation (Claim Bridge mapping)
9. Execute the authorized database operation (via `getDb()` — resolves to in-flight transaction)
10. Complete the defined context lifecycle (commit/rollback clears context)

A failure during any required context establishment step (steps 1–7) must prevent the protected operation from proceeding (step 9).

## 9.1 Sequence Diagrams

### 9.1.1 Successful Request Flow

```
Client → Authenticate → Resolve User → Validate Tenant → Validate Membership
   ↓                                   ↓                   ↓                   ↓
Trusted Context Constructor → Claim Bridge → Map Claims → RLS Policy Evaluation
   ↓                                           ↓                   ↓
PostgreSQL RLS → Authorized Result → API Response → Context Cleared
```

### 9.1.2 Failed Context Flow

```
Client → Authenticate → [Fail: Missing Context] → Denied → API 403/RLS error
   ↓
Context Constructor → [Abort] → No database query executed
```

## 10. Claim Bridge — Summary

The Claim Bridge is the controlled integration point between the trusted database authorization context and the actual application database access architecture. It:

- Consumes the canonical trusted context from Prompt 15
- Maps approved fields to the database representation
- Rejects all untrusted or mutable input as authorization evidence
- Integrates with existing PostgreSQL RLS policies without modification
- Enforces the minimum safe connection execution boundary
- Preserves the existing RLS policy expression templates
- Fails closed when trusted context establishment fails
- Does not introduce a second independent authorization model
- Is compatible with the restricted PostgreSQL runtime identity
- Is compatible with the existing application authentication
- Is compatible with the existing application-level authorization
- Is compatible with the existing PostgreSQL RLS policies and their documented dependencies

---