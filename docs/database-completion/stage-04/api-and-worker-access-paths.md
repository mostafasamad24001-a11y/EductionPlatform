# API and Worker Access Paths

**Prompt:** 14/40\n**Evidence class:** `LOCAL RUNTIME VERIFIED`\n**Basis:** `apps/api/src/authorization/require-identity.ts`, `apps/api/src/lib/db/request-db-lifecycle.ts`, `apps/api/src/lib/db/restricted-worker-context.ts`, `apps/api/src/modules/notification-delivery/notification-delivery.service.ts`, `apps/api/src/modules/notification-delivery/due-work.processor.ts`.

## 1. HTTP request database lifecycle

### 1.1 Transaction boundaries

| Step | Code | Description |
|---|---|---|
| `beginRequestDatabaseTransaction()` | `request-db-lifecycle.ts: beginRequestDatabaseTransaction` | Starts a new database transaction for the incoming HTTP request. |
| User resolution | `resolveApplicationUser()` | Resolves the authenticated application user from JWT/subject. |
| `assumeRestrictedDatabaseRole()` | `require-identity.ts:8` | `SET LOCAL ROLE education_platform_restricted` — restricts RLS to the restricted-role policy set. |
| `applyVerifiedDatabaseClaims()` | `require-identity.ts:9-10` | Applies verified claims from the claim bridge (tenant, membership, role). |
| `getDb()` | `database.ts` | Resolves to the in-flight request transaction; all subsequent queries share this connection. |
| Commit/rollback | `request-db-lifecycle.ts: onSend / onResponse` | Transaction is committed (on successful response) or rolled back (on error). The `SET LOCAL ROLE` does **not** persist beyond the request. |

### 1.2 Request lifetime

- One transaction is kept open for the entire request duration.
- The transaction is committed at `onSend` or `onResponse` (whichever comes first).
- Between `onSend` and `onResponse`, the same connection and role context are maintained.
- After commit/rollback, the connection returns to the pool; the next request starts a new transaction with a fresh `SET LOCAL ROLE` (if required).

### 1.3 API route pattern

Typical API route (example from `require-identity.ts`):

```typescript
fastify.post('/some-endpoint', async (request, reply) => {
  // Transaction already started by framework middleware
  const db = getDb(); // gets the in-flight transaction
  // ... perform queries, each subject to RLS under SET LOCAL ROLE ...
  return reply.send(result);
});
```

## 2. Worker access paths

### 2.1 `withRestrictedWorkerRole()` workflow

Per `restricted-worker-context.ts`:

```typescript
export async function withRestrictedWorkerRole<T>(
  db: DbExecutor,
  work: (tx: DbExecutor) => Promise<T>,
): Promise<T> {
  // ... validation ...
  return candidate.transaction(async (tx) => {
    if (
      process.env["NODE_ENV"] === "test" &&
      process.env["TEST_DATABASE_URL"]?.trim()
    ) {
      // Test mode: first set runtime, then restricted
      await tx.execute(sql.raw(`SET LOCAL SESSION AUTHORIZATION education_platform_runtime`));
    }
    // Production / default: set restricted role
    await tx.execute(sql.raw(`SET LOCAL ROLE education_platform_restricted`));
    // Run the worker operation
    return work(tx);
  });
}
```

### 2.2 Test mode behavior

In test environment (`NODE_ENV === "test"` and `TEST_DATABASE_URL` is set):
1. `SET LOCAL SESSION AUTHORIZATION education_platform_runtime` — sets the runtime role as the session user.
2. `SET LOCAL ROLE education_platform_restricted` — adds restricted-role membership on top.

In production, only `SET LOCAL ROLE education_platform_restricted` is executed.

### 2.3 Worker function execution

Worker operations use narrow `SECURITY DEFINER` functions for cross-tenant claims. Each call is isolated in its own transaction so the role cannot leak through the shared connection pool. The restricted role grants:

- SELECT on 57 direct-tenant + transitive tables
- INSERT/UPDATE/DELETE on 56 tenant tables (all DML commands)
- EXECUTE on all 68 `app_security` functions
- 0 table privileges on `institutions`, `platform_administrators`, `roles`, `permissions`, `role_permissions`

### 2.4 Notification delivery worker path

From `due-work.processor.ts` and `notification-delivery.service.ts`:

1. `due-work.processor.ts` orchestrates the due work run, selecting a plan.
2. For reminder-type due work, it calls `due_work_materialize_reminder(...)` which:
   - Calls `PERFORM app_security.due_work_assert_worker_role()` first.
   - Accepts `p_institution_id` and `p_recipient_membership_ids` as parameters.
   - **Important:** `p_institution_id` is accepted unvalidated (no RLS check at the function boundary). The function then performs its own RLS-gated reads.
3. `listDeliveryAttempts(...)` accepts an optional `scope.institutionId` app-layer filter.
4. `loadDestinations(...)` and `loadNotification(...)` accept an optional `institutionId?: string` parameter.

### 2.5 `due_work_materialize_reminder` parameter handling

- `p_institution_id`: accepted as a parameter; the function does not validate it against the session's institution context at the boundary. RLS inside the function governs what is visible.
- `p_recipient_membership_ids`: array of membership IDs; cardinality is validated (<= 500). The function uses these in a LEFT JOIN to snapshot claim data.
- `p_event_type`, `p_title`, `p_body`, `p_target_path`, `p_source_entity_type`, `p_source_entity_id`, `p_processed_at`: all validated for non-null and length constraints.

## 3. Optional `scope.institutionId` app-layer filter

Several API endpoints accept an optional `scope.institutionId` filter that the application layer uses to further restrict results beyond RLS:

- `listDeliveryAttempts` — optional `scope.institutionId`
- `loadNotification` — optional `scope.institutionId`
- `loadDestinations` — optional `institutionId?`

These are **application-layer filters**, not RLS policies. They are safe to use because the API handler already has `SET LOCAL ROLE education_platform_restricted` active, and the additional `WHERE institution_id = $1` clause is redundant with but does not conflict with the RLS policy. If the app-layer filter is omitted, RLS still enforces tenant isolation. If included, it is an app-level optimization that the RLS layer also guarantees.

## 4. Evidence sources

- `apps/api/src/authorization/require-identity.ts` — request identity + restricted role sequence
- `apps/api/src/lib/db/request-db-lifecycle.ts` — one transaction per request, commit hooks
- `apps/api/src/lib/db/restricted-worker-context.ts` — worker role switch and test-mode behavior
- `apps/api/src/modules/notification-delivery/notification-delivery.service.ts` — optional `institutionId` parameter
- `apps/api/src/modules/notification-delivery/due-work.processor.ts` — `due_work_materialize_reminder`, optional `scope.institutionId`
- `%TEMP%\\p14-probes-out.txt` — worker guard probes (worker guard under authenticated, cross-tenant insert, etc.)
- `%TEMP%\\p14-extra-probes-out.txt` — extra worker probes (cross-tenant invitation insert, restricted identity read, etc.)