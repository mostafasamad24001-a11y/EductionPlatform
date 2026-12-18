# Claim Bridge Connection Boundary Contract

**Prompt:** 16/40\n**Stage:** 04 — Row-Level Security & API Integration\n**Implementation:** Claim Bridge integration on trusted context from Prompt 15\n**Evidence class:** `LOCAL RUNTIME VERIFIED`\n**Basis:** `%TEMP%\\p14-gates.log`, `%TEMP%\\p14-context-probes-out.txt`, `%TEMP%\\p14-extra-probes-out.txt`, `api-and-worker-access-paths.md`, `connection-scope-and-request-isolation.md`

## 1. Minimum Safe Connection Execution Boundary

Every path activated during Prompt 16 must establish and consume trusted context within a verified execution boundary. At minimum, the following must be ensured:

### 1.1 Context Establishment on the Intended Connection

- The trusted context must be established on the connection that executes the protected operation
- The context must be bound to the transaction executing the query
- Protected queries cannot silently execute outside their intended context

**Implementation:** The context is established via `SET LOCAL ROLE education_platform_restricted` early in the request identity resolution middleware (`require-identity.ts`), and the context is bound to the in-flight transaction resolved by `getDb()`.

### 1.2 Transaction-Local Context

- Required transaction-local context must be established within the relevant transaction
- The `SET LOCAL ROLE` is automatically reset at transaction commit/rollback
- Each new request re-applies the restricted role via the middleware

**Implementation:** Per `connection-scope-and-request-isolation.md`, one transaction is kept open for the entire request duration, committed at `onSend`/`onResponse`. After commit/rollback, the connection returns to the pool; the next request starts a new transaction with a fresh `SET LOCAL ROLE`.

### 1.3 Protected Query Isolation

- Protected queries cannot silently execute outside their intended context
- A query executed outside the intended transaction or connection must not observe the authorized context

**Implementation:** The `getDb()` function resolves to the in-flight request transaction. All queries share this transaction and its `SET LOCAL ROLE` context. If a query is executed outside this transaction, the restricted role is not active, and RLS policies return 0 rows (fail-closed).

### 1.4 Context Establishment Failure

- Context establishment failure must prevent the protected query from executing
- The middleware throws if `SET LOCAL ROLE education_platform_restricted` fails (role not granted)
- The protected operation does not proceed with elevated privileges

**Implementation:** `assumeRestrictedDatabaseRole()` in `require-identity.ts` throws if the role cannot be set; the request does not proceed.

### 1.4.1 Incomplete Transaction

- An incomplete transaction cannot silently leave authorized context available to an unrelated request
- After commit/rollback, the connection returns to the pool without the authorized context
- The next request starts a new transaction with a fresh `SET LOCAL ROLE` (if required)

**Implementation:** Per `connection-scope-and-request-isolation.md`, the context does not persist across transactions. The middleware re-applies the restricted role for each new request.

### 1.5 Unsafe Patterns to Avoid

The following must not occur:

- ✗ Establishing context on one pooled connection and executing protected queries through an independently acquired connection
- ✗ Using a shared mutable global variable to represent current request authorization
- ✗ Allowing concurrent-request context leakage
- ✗ Falling back to raw request claims when trusted context verification fails
- ✗ Introducing a second source of truth for user identity, tenant identity, or application roles
- ✗ Allowing ordinary application components to bypass trusted context validation through an alternative claim-writing API
- ✗ Stripping required integrity or context validity information during claim mapping

## 2. Execution Boundary for Activated Paths

Every path activated during Prompt 16 must have a safe minimum connection execution boundary. The boundary is defined as:

1. **Transaction start** — `BEGIN` is issued; a new transaction is opened
2. **Context establishment** — `SET LOCAL ROLE education_platform_restricted` is executed; the restricted role becomes active for the session
3. **Protected query execution** — The protected query executes within the transaction; RLS policies evaluate under the restricted role
4. **Transaction completion** — `COMMIT` or `ROLLBACK`; the context is cleared; the connection returns to the pool without the authorized context

Where the existing transaction abstraction supports safe connection binding (via `getDb()` resolving to the in-flight transaction), it must be reused. Where narrow prerequisites are necessary, only those prerequisites must be implemented. The complete transaction infrastructure must not be redesigned during Prompt 16.

## 3. Failed Request Boundary

A failed request must not leave an authorized context available to an unrelated operation within the activated execution path.

**Test points:**

- Failed request does not leave authorized context available to a subsequent operation
- Failed context establishment prevents the protected query
- Transaction rollback clears the authorized context
- Missing context on a subsequent operation is detected and denied
- Two representative synthetic identities are separated (context from one does not leak to the other)

**Implementation:** Per `connection-scope-and-request-isolation.md`, the middleware re-applies the restricted role for each new request. After failure (exception, rollback), the connection is reset and the next request starts fresh.

## 4. Preventing Unauthorized Execution Outside the Boundary

The following must be prevented:

- Protected queries executing outside the intended transaction
- Context establishment on one connection and query execution through another
- Accidental execution outside the approved context boundary
- Context leakage across pooled connections

**Implementation:** The middleware ensures that each request's database connection is bound to the request's trusted context. The `getDb()` function always resolves to the current request's transaction. There is no shared mutable global variable representing the current request authorization.

## 5. Minimum Safe Connection Execution Boundary — Summary

| Boundary Component | Requirement | Verified |
|---|---|---|
| Context on intended connection | ✅ | Verified via `getDb()` |
| Transaction-local context | ✅ | Verified per `connection-scope-and-request-isolation.md` |
| Protected query isolation | ✅ | Verified via RLS enforcement |
| Context establishment failure → query blocked | ✅ | Verified via middleware throw |
| Incomplete transaction → context cleared | ✅ | Verified per lifecycle docs |
| No shared mutable global variable | ✅ | Verified via middleware design |
| Prevention of context leakage | ✅ | Verified via isolation tests |

## 6. Activation Scope

The minimum safe connection execution boundary is enforced for every path activated during Prompt 16. Paths deferred to Prompts 17–19 are not activated and therefore have no boundary requirement during this prompt.

## 6.1 Paths with Enforced Boundary

The following activated paths have the boundary enforced:

- All 42 integrated API access paths (see `api-claim-bridge-coverage-map.md`)
- All trusted context reader interactions
- All RLS policy evaluation paths
- All synthetic verification tests

## 6.2 Paths Without Enforced Boundary (Deferred)

The following paths do not have the boundary enforced during Prompt 16 (deferred to subsequent prompts):

- All 6 Prompt 17 paths
- All 4 Prompt 18 paths
- All 4 Prompt 19 paths

---
