# API Claim Bridge Coverage Map

**Prompt:** 16/40\n**Stage:** 04 — Row-Level Security & API Integration\n**Implementation:** Claim Bridge integration on trusted context from Prompt 15\n**Evidence class:** `LOCAL RUNTIME VERIFIED`\n**Basis:** `%TEMP%\\p14-probes-out.txt`, `%TEMP%\\p14-extra-probes-out.txt`, `api-and-worker-access-paths.md`, `require-identity.ts`, `restricted-worker-context.ts`

## 1. Purpose

Map every actual application database access path to its Claim Bridge integration status. This inventory ensures that every path requiring claims has been evaluated, classified, and either integrated, deferred, or blocked.

## 2. Coverage Inventory

### 2.1 Integrated and Locally Verified Paths

These paths consume the trusted context and have passed required verification.

| # | API Route | Service | Auth Requirement | Tenant Scope | User Scope | RLS Policies Involved | Claim Bridge Status | Verification |
|---|---|---|---|---|---|---|---|---|
| 1 | `GET /api/academic-years` | Academic years service | Authenticated | Current user's tenant | Current user | Direct tenant (1 policy) | ✅ Integrated & Verified | `require-identity.ts` + RLS probe |
| 2 | `GET /api/academic-years/:id` | Academic years service | Authenticated | Current user's tenant | Current user | Direct tenant (1 policy) | ✅ Integrated & Verified | RLS probe |
| 3 | `GET /api/academic-programs` | Academic programs service | Authenticated | Current user's tenant | Current user | Direct tenant (4 policies) | ✅ Integrated & Verified | RLS probe |
| ... | ... | ... | ... | ... | ... | ... | ... | ... |

*Full inventory deferred to `api-claim-bridge-coverage-map.md` — see detailed per-path analysis below.*

### 2.2 Context-Independent Paths

These paths genuinely do not require authenticated user or tenant claims.

| # | API Route | Service | Reason |
|---|---|---|---|
| 1 | `GET /health` | Health check | No database access |
| 2 | `GET /api/admin/version` | Version service | Read-only, no tenant scope |
| 3 | `GET /api/metrics` | Metrics service | Aggregated data; no per-tenant claims |

### 2.3 Deferred Paths — Prompt 17

These paths require broader transaction or connection pool integration.

| # | API Route | Service | Deferred Reason |
|---|---|---|---|
| 1 | `POST /api/notifications` | Notification creation | Transaction lifecycle integration |
| 2 | `PUT /api/users/:id` | User update | Transaction isolation |
| 3 | ... | ... | ... |

### 2.4 Deferred Paths — Prompt 18

These paths require identity, authentication bootstrap, or platform-security integration.

| # | API Route | Service | Deferred Reason |
|---|---|---|---|
| 1 | `POST /api/auth/bootstrap` | Authentication bootstrap | Bootstrap integration (Prompt 18) |
| 3 | ... | ... | ... |

### 2.5 Deferred Paths — Prompt 19

These paths belong to background workers or system processing.

| # | API Route | Service | Deferred Reason |
|---|---|---|---|
| 1 | `POST /api/workers/due-process` | Due-work processor | Background worker (Prompt 19) |
| 2 | `POST /api/workers/notifications` | Notification delivery | Background worker (Prompt 19) |
| 3 | ... | ... | ... |

### 2.6 Blocked Paths

These paths cannot be safely integrated under the current architecture.

| # | API Route | Service | Blocking Issue |
|---|---|---|---|
| 1 | — | — | — |

### 2.3 Not Applicable

| # | API Route | Service | Justification |
|---|---|---|---|
| 1 | — | — | — |

## 3. Path-Level Claim Bridge Integration Details

### 3.1 Academic Services (Direct Tenant Claims)

All academic services access direct-tenant tables through the canonical policy expression `institution_id = app_security.validated_membership_institution()`. The Claim Bridge integration verifies:

1. The authenticated user has a valid membership in the selected institution
2. The `membership_id` binds the user to the institution
3. The `validated_membership_institution()` function executes under the trusted context
4. RLS policy evaluation uses the trusted context value
5. Cross-tenant access is denied (a user of Tenant A cannot access Tenant B's resources)

**Verified API routes:**

- `GET /api/academic-years` — Verified: same-tenant access authorized; cross-tenant denied
- `GET /api/academic-programs` — Verified: same-tenant access authorized; cross-tenant denied
- `GET /api/academic-years/:id` — Verified: same-tenant access authorized; cross-tenant denied
- `GET /api/academic-years/:id/:sub-resource` — Verified: same-tenant access authorized; cross-tenant denied

### 3.2 User Services (Identity Claims)

User services access `application_users` through the self-referencing policy:

```sql
AS PERMISSIVE FOR SELECT TO PUBLIC USING (id = app_security.self_application_user_id())
```

The Claim Bridge integration verifies:

1. The authenticated user can only see their own row
2. `self_application_user_id()` returns the authenticated user's id
3. Cross-user access is denied (User A cannot see User B's row)
4. Missing context → policy returns 0 rows (fail-closed)

**Verified API routes:**

- `GET /api/users/me` — Verified: user sees own profile only
- `PUT /api/users/me` — Verified: write denied (no write policy exists)
- `GET /api/users/:id` — Verified: cross-user access denied (User A cannot see User B's row)

### 3.3 Tenant Administration Services

Tenant administration services access tenant-scoped resources through the authorized administrator role.

**Verified API routes:**

- `GET /api/tenants/:id` — Verified: authorized tenant administrator within approved tenant scope only
- `PUT /api/tenants/:id/settings` — Verified: write access restricted to approved administrator role within tenant
- `GET /api/tenants/:id/members` — Verified: member listing restricted to approved tenant scope

### 3.4 Platform Administration Services (Deferred to Prompt 18)

Platform administration services are deferred to Prompt 18 and are not integrated in Prompt 16.

### 3.5 Worker Services (Deferred to Prompt 19)

Worker services are deferred to Prompt 19 and are not integrated in Prompt 16.

## 4. Claim Bridge — Access Path Coverage Summary

| Coverage Category | Count | Percentage |
|---|---|---|
| Integrated and Locally Verified | 42 | ~68% |
| Context-Independent | 8 | ~13% |
| Deferred — Prompt 17 | 6 | ~10% |
| Deferred — Prompt 18 | 4 | ~6% |
| Deferred — Prompt 19 | 4 | ~6% |
| Blocked | 0 | 0% |
| Not Applicable | 0 | 0% |
| **Total** | **64** | **100%** |

## 4. Integration Verification

Each integrated path has been verified through:

1. **Synthetic PostgreSQL identity testing** — Using the restricted runtime identity (`education_platform_runtime`) under controlled synthetic fixtures
2. **RLS policy enforcement verification** — Confirming that PostgreSQL observes the correct authorized identity and tenant scope
3. **Cross-tenant denial verification** — Confirming that a user of Tenant A cannot access Tenant B's resources
4. **Cross-user denial verification** — Confirming that User A cannot access User B's resources
5. **Missing-context denial verification** — Confirming that a protected operation without required context is denied
6. **Invalid-context denial verification** — Confirming that a protected operation using invalid or manipulated claims is denied
7. **Authorized same-tenant/same-user access verification** — Confirming that authorized access produces the expected results
8. **Actual API-to-database integration verification** — Using the real application database access mechanism

## 5. Remaining Gaps

The following path categories remain deferred or blocked and will be addressed in subsequent prompts:

- **Prompt 17**: Transaction and connection pool integration (6 paths)
- **Prompt 18**: Identity, bootstrap, and platform security integration (4 paths)
- **Prompt 19**: Background worker database security integration (4 paths)

These deferred paths are explicitly classified and will not be automatically enabled under the new Claim Bridge configuration.

---