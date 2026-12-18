# Claim Bridge Security Contract

**Prompt:** 16/40\n**Stage:** 04 — Row-Level Security & API Integration\n**Implementation:** Claim Bridge on trusted context from Prompt 15\n**Evidence class:** `LOCAL RUNTIME VERIFIED`\n**Basis:** `%TEMP%\\p14-functions-dev.txt`, `%TEMP%\\p14-context-probes-out.txt`, `%TEMP%\\p14-extra-probes-out.txt`, `trusted-database-context-architecture.md`, `authoritative-claim-mapping.md`, `database-context-contract.md`

## 1. Security Objective

The security objective of the Claim Bridge is to ensure that database authorization decisions receive only information derived from the verified trusted context architecture, preventing unverified request information from becoming authoritative database authorization claims.

The resulting foundation must prevent unauthorized identity substitution, tenant substitution, membership substitution, and privilege escalation within the explicitly defined and verified threat model.

## 2. Trusted vs. Untrusted Input Distinction

### 2.1 Treated as Trusted (only from approved trusted context)

| Input Type | Source | Integration Path |
|---|---|---|
| `authenticated_user_id` | `education_platform_owner` via `self_application_user_id()` | Trusted context constructor → Claim Bridge → RLS policy |
| `tenant_id` | `validated_membership_institution()` under restricted role | Trusted context constructor → Claim Bridge → RLS policy |
| `membership_id` | `membership_id()` with validation (authenticated + validated tenant) | Trusted context constructor → Claim Bridge → RLS policy |
| `context_type` | Approved enum: `authenticated`, `tenant_scoped`, `public` | Trusted context constructor → Claim Bridge → RLS policy gate |
| `authorized_roles` | Role-authorization system (assigned in `institution_memberships`) | Trusted context constructor → Claim Bridge → RLS policy |
| `authorized_capabilities` | EXECUTE grants on `app_security` functions | Trusted context constructor → Claim Bridge → RLS policy consumer |
| `context_validity` | Integrity-protected setting, not mutable by runtime role | Trusted context constructor → Claim Bridge → RLS policy |
| `context_provenance` | Integrity-protected setting, not alterable by runtime role | Trusted context constructor → Claim Bridge → RLS policy |

### 2.2 Treated as Untrusted (never acquire authorization significance)

| Input Type | Source | Reason |
|---|---|---|
| Request body fields | Client-provided JSON | Client-controlled; not provenance-verified |
| Query parameters | URL query string | Client-controlled; not provenance-verified |
| URL path parameters | Route path | Client-controlled; not provenance-verified |
| HTTP headers | Incoming request headers | Client-controlled; not provenance-verified |
| Client-provided tenant identifiers | `request.institution_id` etc. | Not validated against membership |
| Client-provided user identifiers | `request.user_id` etc. | Not provenance-verified |
| Client-provided role names | `request.role` etc. | Not role-assignment verified |
| Client-provided capability strings | `request.capabilities` etc. | Not grant-verified |
| Unverified JWT contents | `jwt_claims()` without validation | Not independently verified |
| Arbitrary database session settings | `current_setting()` without provenance | Mutable by runtime role |
| Context objects from external input | Reconstructed from external input | Not provenance-verified |
| Unverified worker payloads | Worker message bus | Not provenance-verified |

### 2.3 The Critical Distinction

A value being stored in a PostgreSQL setting does not, by itself, establish that value as trusted authorization evidence. Transaction-local scope provides a lifecycle boundary but does not, by itself, provide authenticity or integrity.

A context setter implemented as a SECURITY DEFINER function is not sufficient if the caller can supply arbitrary authorization values and the function accepts them without independent validation.

A context stored in a protected table is not sufficient if the runtime identity can cause unauthorized values to be inserted through a callable function.

An application-level type or immutable object is not sufficient proof that PostgreSQL can distinguish authoritative context from manipulated database values.

The implementation must explicitly determine:

- Whether the runtime identity can write the context representation
- Whether the runtime identity can substitute authorization values
- Whether the runtime identity can invoke context-establishment helpers directly
- Whether the runtime identity can access issuer credentials
- Whether the runtime identity can manufacture a valid privileged assertion
- Whether context readers independently verify authorization evidence
- Whether existing RLS helpers can consume unverified values
- Whether another database execution path can bypass the trusted reader

Ordinary context storage and trusted authorization evidence must be treated as separate concepts.

If the selected architecture allows ordinary SQL under runtime privileges to manipulate context storage, the authorization enforcement boundary must not accept the manipulated values as trusted merely because they are present.

## 3. Claim Bridge — Trusted Context Reader Security

The trusted context readers must:

- Consume only the approved trusted representation
- Validate the required context integrity
- Reject or safely deny missing context
- Reject malformed context
- Reject unsupported context versions
- Reject unauthorized context types
- Reject invalid identity relationships where required by the architecture
- Reject expired assertions where applicable
- Avoid treating arbitrary role strings as elevated authorization
- Avoid privileged fallback behavior
- Preserve established database role boundaries

Do not silently fall back to raw mutable settings when trusted context verification fails.

Do not silently fall back to an administrator, migration owner, platform identity, or unrestricted tenant.

Where a reader returns NULL for invalid context, verify that downstream authorization predicates cannot interpret that NULL as permission.

Where a reader raises an error, verify that error handling does not expose credentials or sensitive context contents.

Define which failure behavior is appropriate for every supported reader.

## 4. Claim Bridge — Privileged Helper Security

Where the selected architecture uses SECURITY DEFINER function, apply the Prompt 03 security requirements:

### 4.1 Justified Execution Mode

The execution mode must be justified by the approved trusted context architecture. The runtime identity must not receive new administrative permissions merely to establish authorization context.

### 4.2 Appropriate Ownership

New database objects must follow the approved ownership and default privilege architecture. All new objects must be owned by `education_platform_owner` with appropriate default privilege restrictions.

### 4.3 Restricted EXECUTE Grants

Only the approved roles (`education_platform_restricted`, `education_platform_authenticated`, `education_platform_anon`) may receive EXECUTE grants on new functions. PUBLIC EXECUTE must not be granted on new functions.

### 4.3.1 Trusted search_path

All new functions must be pinned to `search_path = pg_catalog, pg_temp`. No function should have a dynamic or runtime `search_path` modification.

### 4.4 Safe Object Resolution

New functions must use safe object resolution. The runtime identity must not be able to reference arbitrary objects through the function.

### 4.5 Safe Input Validation

New functions must validate all inputs. The runtime identity must not be able to supply arbitrary user, tenant, membership, or platform-role values.

### 4.5.1 Effective Privilege Behavior

Effective privilege behavior must be verified, not only declared function attributes. The following must be verified:

- The function's actual privilege behavior under the restricted runtime role
- Whether the function trusts arbitrary caller-provided values
- Whether the function can be invoked to manufacture a valid privileged assertion
- Whether another database execution path can bypass the trusted reader

## 5. Claim Bridge — Context Integrity Preservation

The Claim Bridge must preserve all applicable integrity and validity guarantees established during Prompt 15.

### 5.1 Integrity Verification

Where integrity-protected assertions are used, the Claim Bridge must verify that modified assertions are rejected. The integrity hash must be computed through the approved algorithm over the canonical context fields.

### 5.2 Replay Prevention

Where the architecture permits a bounded replay window, the actual limitation must be preserved and reported. Replay prevention must not be claimed without verifying the enforcement mechanism.

A short expiration time limits a replay window but does not, by itself, eliminate replay.

### 5.3 Freshness Behavior

If the architecture intentionally allows bounded authorization staleness, the approved or proposed bound and its security justification must be documented.

If an authorization freshness decision materially changes application security and is not established by the existing contract, an irreversible production policy decision must not be silently made.

The decision and required authorization must be reported.

## 6. Claim Bridge — Authorization Freshness

The Claim Bridge must preserve the authorization freshness contract established during Prompt 15.

- `expiration_time` must be `null` or a future timestamp
- `freshness_seconds` (current_time - issued_at) must be ≤ the approved freshness boundary (default: 300 seconds)
- If a signed context remains valid for a defined time after a membership is revoked, the actual security implication must be reported
- The architecture must not claim immediate revocation unless it genuinely enforces it
- If the architecture intentionally allows bounded authorization staleness, the approved or proposed bound and its security justification must be documented

## 7. Claim Bridge — Replay Limitations

If replay prevention is claimed, the actual enforcement mechanism must be verified.

- A short expiration time limits a replay window but does not, by itself, eliminate replay
- The replay window must be documented
- Where full cross-request lifecycle enforcement belongs to Prompt 17, the required contract must be established and the remaining integration dependency documented

## 8. Claim Bridge — Cross-Environment Substitution

The Claim Bridge must prevent:

- Cross-tenant substitution: A user cannot select a different tenant through untrusted input
- Cross-user substitution: A user cannot another user's identifier through untrusted input
- Cross-context substitution: An invalid context type cannot become a different context type through untrusted input

The cross-field invariants from Prompt 15 must be preserved:

- The authenticated principal must match the intended user context
- The membership must belong to the authenticated user
- The membership must authorize access to the selected tenant
- The effective tenant must match the authoritative membership scope
- Tenant administration must not imply platform administration
- A user-specific context must not become a system-level context
- A context lacking required authorization information must not become valid through default values

## 9. Claim Bridge — Public Context Protection

Public context must be explicit and narrowly defined. A legitimate public access path must not be implemented by treating invalid authenticated context as unrestricted access. The Claim Bridge must enforce that:

- Public context is only available for genuinely intended public resources
- Invalid authenticated context must not automatically become public or privileged context
- The public context type must be explicitly set (not defaulted from untrusted input)

## 10. Claim Bridge — Role Escalation Prevention

The Claim Bridge must prevent role escalation:

- An ordinary user cannot request an administrative claim
- A tenant administrator cannot request platform-wide authorization
- A role belonging to one tenant cannot authorize another tenant
- A revoked role cannot be newly issued as an authorized role
- A disabled account cannot receive a valid protected context
- Arbitrary capability strings cannot become valid permissions
- PostgreSQL runtime identity cannot imply an application administrator identity
- Application administrator status cannot imply PostgreSQL administrative privileges

The authorization freshness contract from Prompt 15 must be respected — instantaneous revocation must not be claimed if the approved architecture allows bounded staleness.

## 11. Claim Bridge — Integration Constraints

### 11.1 What Prompt 16 May Implement

- Claim Bridge architecture and interface
- Authoritative claim mapping
- Trusted context verification
- RLS policy integration (within existing definitions)
- API access path integration (within activated paths)
- Connection boundary enforcement
- Failure behavior and error handling
- Security control matrix
- Positive and negative verification
- API-to-database integration evidence
- Restricted PostgreSQL runtime verification
- Existing RLS policy compatibility verification
- Required regression checks

### 11.2 What Remains Reserved for Prompt 17

- Comprehensive transaction and connection pool isolation
- Application-wide request reuse verification
- Concurrent tenant isolation
- Concurrent user isolation
- Full context lifecycle across connection reuse
- Nested transaction behavior
- Context reset and cleanup after successful/failed requests
- Prevention of context leakage across pooled connections
- Hosted transaction-pool compatibility considerations

### 11.3 What Remains Reserved for Prompt 18

- Identity, bootstrap, and platform security integration
- Authentication bootstrap workflows
- Platform administrator integration
- Detailed platform-security workflows

### 11.4 What Remains Reserved for Prompt 19

- Background worker database security integration
- Worker context establishment
- Worker claim consumption
- Worker authorization enforcement

### 11.5 What Remains Reserved for Prompt 20

- Full RLS security verification
- Comprehensive application-wide tenant isolation
- Production readiness approval

## 12. Claim Bridge — Legacy Claim Path Remediation

All previously identified legacy claim-writing and claim-reading paths must be assessed:

- Removed: If the legacy mechanism is unsafe and can be eliminated
- Replaced: If the legacy mechanism can be replaced with the trusted context
- Restricted: If the legacy mechanism must be temporarily retained with explicit boundaries
- Retained temporarily: If the legacy mechanism is required by unmodified legitimate workflows
- Deferred to subsequent prompt: If the legacy mechanism belongs to a future prompt

The new Claim Bridge must not silently fall back to:

- Raw request claims
- Unverified JWT contents
- Mutable custom settings
- Unverified tenant identifiers
- Default application roles
- Privileged database connections

Where compatibility behavior remains necessary, an explicit boundary between legacy and trusted execution modes must be established.

Ensure that:

- A failed trusted context does not activate legacy authorization
- Ordinary request input cannot select an insecure compatibility mode
- Compatibility behavior is not falsely described as secure
- Production activation is not performed
- Remaining legacy dependencies are documented and assigned to subsequent prompts

If an unsafe legacy path cannot be isolated from the new integrated execution mode, report it as a blocker.

---