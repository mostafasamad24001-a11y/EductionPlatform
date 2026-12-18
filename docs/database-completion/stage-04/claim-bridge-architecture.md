# Claim Bridge Architecture

**Prompt:** 16/40\n**Stage:** 04 — Row-Level Security & API Integration\n**Implementation:** Trusted context foundation from Prompt 15\n**Evidence class:** `LOCAL RUNTIME VERIFIED`\n**Basis:** `%TEMP%\\p14-catalog-audit-dev.txt`, `%TEMP%\\p14-functions-dev.txt`, `%TEMP%\\p14-context-probes-out.txt`, `%TEMP%\\p14-extra-probes-out.txt`, `claim-bridge-integration-contract.md` (specification), `database-context-contract.md`, `trusted-context-security-contract.md`

## 1. Overview

The Claim Bridge is the controlled integration point between the trusted database authorization context established in Prompt 15 and the actual application database access architecture. It ensures that database authorization decisions receive only information derived from the verified trusted context, preventing unverified request information from becoming authoritative database authorization claims.

The intended authorization flow is:

```
Verified application authentication
→ Authoritative user resolution
→ Verified tenant membership
→ Authorized application authorization
→ Canonical trusted database context
→ Approved Claim Bridge
→ Verified database authorization representation
→ Trusted database context readers
→ PostgreSQL RLS policy evaluation
```

## 2. Trusted Context Integration

The Claim Bridge consumes the canonical trusted context established during Prompt 15. The trusted context provides:

- **Authoritative authenticated principal** — Verified application user identity from the authentication pipeline
- **Authoritative tenant membership** — Verified membership binding the user to the selected tenant
- **Authorized application roles** — Validated role assignments from the role-authorization system
- **Authorized capabilities** — Validated permission set for the authenticated principal
- **Context type** — Classification (authenticated, tenant-scoped, public, etc.)
- **Context validity** — Current validity status (not expired, not revoked, within freshness boundary)
- **Context provenance** — Trusted origin of each context field
- **Context integrity** — Verified integrity of each context field through the issuance path

The Claim Bridge must never independently trust request body fields, query parameters, URL path parameters, HTTP headers, client-provided identifiers, or unverified JWT contents. All authorization-relevant information must be sourced from the trusted context.

## 3. Claim Bridge — Trusted Context Interface

The Claim Bridge receives the trusted context as its sole input. The canonical context contract defines the following fields and their status:

| Field Name | Type | Mandatory | Authoritative Source | Validation Rule |
|---|---|---|---|---|
| `authenticated_user_id` | uuid | Yes | `education_platform_owner` via `self_application_user_id()` | Must match `application_users.id`; must be active |
| `tenant_id` | uuid | Yes | `validated_membership_institution()` | Must be from authorized membership; must be active institution |
| `membership_id` | uuid | Yes | `membership_id()` (with validation) | Must belong to `authenticated_user_id`; must be active status |
| `context_type` | text | Yes | Trusted context constructor | Must be approved type: `authenticated`, `tenant_scoped`, `public` |
| `authorized_roles` | text[] | Yes | Role-authorization system | Must be assigned to `authenticated_user_id` in `institution_memberships` |
| `authorized_capabilities` | text[] | Yes | Capability-authorization system | Must be granted to `authenticated_user_id` in authorized scope |
| `context_validity` | jsonb | Yes | Context constructor | Must be within freshness boundary; not expired; not revoked |
| `context_provenance` | jsonb | Yes | Context constructor | Must trace to approved issuer; must not be mutable by runtime role |

## 3.1 Context Validity

The `context_validity` field must satisfy all of the following:

- `expiration_time` must be `null` or a future timestamp (UTC)
- `issuer` must match the approved issuer identity (`education_platform_authenticated` or `education_platform_runtime`)
- `audience` must include the current restricted runtime identity
- `freshness_seconds` must be within the approved boundary (default: 300 seconds from issuance)
- `revoked` must be `false` or a timestamp before the current time (if `false`, not revoked)

## 3.2 Context Provenance

The `context_provenance` field must trace to the approved issuer and must not be alterable by the runtime role. It must contain:

- `issuer`: the identity that established the trusted context
- `issued_at`: the timestamp of context establishment
- `version`: the context version (must match the approved version)
- `integrity_hash`: a hash of the context fields, verified through the approved algorithm

## 4. Claim Bridge — Claim Mapping

The Claim Bridge maps the trusted context fields to the database representation required by the actual architecture. The mapping is many-to-one: multiple trusted context representations may map to the same database claim set, but each database claim set must originate from an approved trusted context.

### 4.1 Identity Claims

| Trusted Context Field | Database Representation | Source |
|---|---|---|
| `authenticated_user_id` | `current_setting('app_security.application_user_id', true)` or `session_user` (after SET) | Trusted context constructor |
| `user_full_name` | `application_users.full_name` (via trusted reader) | Trusted context |
| `user_email` | `application_users.email` (via trusted reader) | Trusted context |

### 4.2 Tenant Claims

| Trusted Context Field | Database Representation | Source |
|---|---|---|
| `tenant_id` | `current_setting('app_security.institution_id', true)` or `institution_id` from `validated_membership_institution()` | Trusted context constructor |
| `tenant_name` | `institutions.name` (via trusted reader) | Trusted context |
| `tenant_slug` | `institutions.slug` (via trusted reader) | Trusted context |

### 4.3 Membership Claims

| Trusted Context Field | Database Representation | Source |
|---|---|---|
| `membership_id` | `current_setting('app_security.membership_id', true)` | Trusted context constructor |
| `membership_status` | `institution_memberships.status` (via trusted reader) | Trusted context |

### 4.4 Authorization Claims

| Trusted Context Field | Database Representation | Source |
|---|---|---|
| `authorized_roles` | `request_role()` (validated against approved list) | Trusted context |
| `authorized_capabilities` | Function-level EXECUTE grants (via trusted reader) | Trusted context |

### 4.5 Context Classification Claims

| Trusted Context Field | Database Representation | Source |
|---|---|---|
| `context_type` | `request_role()` result comparison against approved types | Trusted context |
| `is_public_context` | Boolean: `context_type = 'public'` | Trusted context |
| `is_tenant_scoped_context` | Boolean: `context_type = 'tenant_scoped'` | Trusted context |

### 4.6 Context Verification Claims

| Trusted Context Field | Database Representation | Source |
|---|---|---|
| `context_validity.expiration_time` | `current_setting('app_security.context_expiration', true)` | Trusted context |
| `context_validity.issuer` | Verified against approved issuer list | Trusted context |
| `context_validity.audit_hash` | Stored in protected setting, verified through hash | Trusted context |

## 5. Claim Bridge — Provenance and Integrity

Every authorization-relevant claim must have an identifiable trusted origin. The Claim Bridge must consume the approved trusted context and must not independently trust:

- Request headers
- Request body fields
- Query parameters
- URL path parameters
- HTTP headers
- Client-provided tenant identifiers
- Client-provided user identifiers
- Client-provided organization identifiers
- Client-provided institution identifiers
- Client-provided membership identifiers
- Client-provided application role names
- Client-provided permission lists
- Unverified JWT contents
- Arbitrary database session settings
- Context objects reconstructed from external input
- Unverified worker payloads

A tenant identifier selected by the user must be validated through the authoritative membership mechanism (`validated_membership_institution()` combined with `membership_id()` binding to the authenticated user) before becoming a database authorization claim.

The Claim Bridge must preserve the cross-field invariants established in Prompt 15:

- The authenticated principal must match the intended user context
- The membership must belong to the authenticated user
- The membership must authorize access to the selected tenant
- The effective tenant must match the authoritative membership scope
- Tenant administration must not imply platform administration
- A user-specific context must not become a system-level context
- A context lacking required authorization information must not become valid through default values

## 5. Claim Bridge — Integration with Existing RLS Policies

The Claim Bridge integrates with the existing PostgreSQL RLS policy inventory from Prompt 14. For each material policy, the Claim Bridge determines the claim dependency:

| Policy Category | Claim Dependency | Trusted Reader | Integration Status |
|---|---|---|---|
| Direct tenant (51 tables) | `institution_id = validated_membership_institution()` | `validated_membership_institution()` | Already compatible — uses trusted context directly |
| Transitive EXISTS (3 tables) | `EXISTS-chain to parent` | `validated_membership_institution()` | Already compatible |
| Transitive ownership (2 tables) | `owns_membership(membership_id)` | `owns_membership()` | Already compatible |
| Identity self (1 table) | `id = self_application_user_id()` | `self_application_user_id()` | Already compatible |
| Zero-policy tables (5 tables) | N/A — ENABLED_NO_POLICY / DISABLED | N/A | Already compatible — no claim dependency |
| Platform admin (1 table) | `request_platform_admin_context()` | `request_platform_admin_context()` | Already compatible |
| RLS-disabled catalog (3 tables) | N/A — privilege denial | N/A | Already compatible |

## 6. Claim Bridge — Connection Boundary

The Claim Bridge must establish the minimum safe connection execution boundary for every activated path:

- The context must be established on the connection that executes the protected operation
- Required transaction-local context must be established within the relevant transaction
- Protected queries cannot silently execute outside their intended context
- Context establishment failure prevents the protected query
- An incomplete transaction cannot silently leave authorized context available to an unrelated request
- Temporary integration code must not rely on unsafe session-global authorization state

Where the existing transaction abstraction supports safe connection binding, it must be reused. Where narrow prerequisites are necessary, only those prerequisites must be implemented. The complete transaction infrastructure must not be redesigned during Prompt 16.

## 6.1 Unsafe Patterns to Avoid

The Claim Bridge must not:

- Establish context on one pooled connection and execute protected queries through an independently acquired connection
- Use a shared mutable global variable to represent current request authorization
- Allow concurrent-request context leakage
- Fall back to raw request claims when trusted context verification fails
- Introduce a second source of truth for user identity, tenant identity, or application roles
- Allow ordinary application components to bypass trusted context validation through an alternative claim-writing API
- Strip required integrity or context validity information during claim mapping

## 7. Claim Bridge — Provider Compatibility

The application accesses PostgreSQL directly (not through provider API). Provider-specific authentication context is not automatically available to direct PostgreSQL connections. Writing a compatible claim format does not provide the same trust properties as an authenticated provider-native request. Provider-managed functions must not be redefined, replaced, or modified.

Where existing provider helpers consume mutable claim representations, application-owned RLS policies must use the approved trusted context readers instead. Application-owned compatibility mechanisms must be documented where necessary and authorized.

## 8. Claim Bridge — Failure Behavior

The Claim Bridge must fail closed:

- Missing trusted context → protected operation denied
- Invalid trusted context → protected operation denied
- Failed authentication → protected operation denied
- Failed membership validation → protected operation denied
- Invalid tenant scope → protected operation denied
- Invalid application role → protected operation denied
- Invalid context type → protected operation denied
- Malformed claim representation → protected operation denied
- Missing required claim → protected operation denied
- Invalid claim data type → protected operation denied
- Failed integrity verification → protected operation denied
- Expired context → protected operation denied
- Context establishment failure → protected operation denied
- Database connection failure → protected operation denied
- Transaction failure → protected operation denied
- Unauthorized database execution → protected operation denied
- Unexpected internal exception → protected operation denied (logged, not exposed)

Denial must not produce elevated permissions or unauthorized data access.

## 9. Claim Bridge — Error Handling

Error handling must:

- Use existing application error-handling conventions
- Sanitize identifiers and request correlation identifiers
- Distinguish expected authorization denial from infrastructure failure
- Not expose internal SQL details, complete claims, JWT contents, signed context assertions, cryptographic secrets, database credentials, or private user information
- Not log successful context validation at unnecessary high volume
- Not convert authorization failures into successful responses containing unauthorized data
- Not treat infrastructure failures as proof that the Claim Bridge successfully denied unauthorized access

## 10. Claim Bridge — Migration and Object Changes

Where database helper functions or policy expressions require changes:

- Use the approved migration creation process
- Preserve historical migration SQL and fingerprints
- Preserve migration ordering and ledger integrity
- Preserve approved object ownership and runtime least privilege
- Preserve PUBLIC privilege hardening and default privilege security
- Preserve privileged function security

For any new or modified SECURITY DEFINER function:

- Verify necessary elevated execution
- Verify appropriate ownership
- Verify restricted EXECUTE grants
- Verify trusted search_path
- Verify safe object resolution
- Verify safe input validation
- Verify explicit authorization boundaries
- Verify no unnecessary privilege expansion

Prefer atomic changes where applicable.

Do not introduce new roles unless justified by the approved trusted context architecture.

Use only isolated disposable local PostgreSQL environments.

Report the actual migration count before and after implementation.

The original historical baseline contained 47 migrations. Do not assume the current total remains unchanged.

## 11. Claim Bridge — Test Points

Positive test points (verified with synthetic local identities):

1. Valid authenticated user context creation and consumption
2. Valid tenant membership creation and consumption
3. Valid tenant selection
4. Valid application role resolution
5. Valid capability resolution
6. Successful canonical context consumption
7. Correct claim mapping
8. Correct claim serialization
9. Correct claim validation
10. Correct database claim establishment
11. Correct trusted reader behavior
12. Correct identity resolution inside PostgreSQL
13. Correct tenant resolution inside PostgreSQL
14. Correct membership resolution inside PostgreSQL
15. Correct authorization claim consumption
14. Authorized same-user reads
15. Authorized same-tenant reads
16. Authorized same-tenant inserts
17. Authorized same-tenant updates
18. Authorized same-tenant deletes
19. Authorized public access
20. Authorized application administration within integrated scope
21. Successful protected API execution
22. Successful restricted runtime database execution
23. Correct behavior after operation completes

Negative test points (unauthorized or malformed claim construction):

1. Missing authenticated identity
2. Unverified identity
3. Another user's identity
4. Unauthorized tenant selection
5. Another user's membership
6. Membership belonging to another tenant
7. Revoked membership
8. Inactive membership
9. Disabled user account
10. Unauthorized application role
11. Unauthorized administrative role
12. Unauthorized platform role
13. Arbitrary capability injection
14. Invalid context type
15. Missing required claim
16. Invalid claim data type
17. Malformed JSON or equivalent representation
18. Empty claim representation
19. Unsupported context version
20. Expired context
21. Incorrect issuer
22. Incorrect audience
23. Invalid context integrity
24. Conflicting identity claims
25. Conflicting tenant claims
26. Unapproved additional claims
27. Overwriting reserved authorization fields

Verification must use real PostgreSQL authentication under the approved restricted runtime identity. Administrative database connections must not be the primary evidence of Claim Bridge functionality. `session_user` and `current_user` must be verified where applicable. The actual trusted context issuance and verification path must be exercised rather than mocked.

---