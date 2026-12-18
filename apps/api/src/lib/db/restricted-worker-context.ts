import { sql } from "drizzle-orm";
import { clearTransactionSecurityContext } from "@education-template/database";
import type { DbExecutor } from "./db-executor.js";

async function clearWorkerTransactionContext(tx: DbExecutor): Promise<void> {
  // Worker transactions must never inherit request/user security context from a
  // pooled connection. Clear both local and session-level values; transaction
  // end also clears LOCAL settings, but explicit reset prevents leaks on reused
  // connections and before any worker SECURITY DEFINER call executes.
  const executor = tx as unknown as Parameters<typeof clearTransactionSecurityContext>[0] & {
    execute: (query: unknown) => PromiseLike<unknown>;
  };
  await clearTransactionSecurityContext(executor);
  await executor.execute(
    sql`select set_config('request.jwt.claims', '', true),
                set_config('app_security.jwt_claims', '', true),
                set_config('app_security.tenant_source', '', true)`,
  );
  await executor.execute(sql`reset app_security.auth_subject`);
  await executor.execute(sql`reset app_security.application_user_id`);
  await executor.execute(sql`reset app_security.institution_id`);
  await executor.execute(sql`reset app_security.membership_id`);
  await executor.execute(sql`reset app_security.platform_admin`);
  await executor.execute(sql`reset app_security.tenant_source`);
  await executor.execute(sql`reset app_security.jwt_claims`);
  await executor.execute(sql`reset request.jwt.claims`);
  await executor.execute(sql`reset role`);
}

/**
 * Run one fixed database worker operation under the non-login restricted role.
 *
 * Worker operations use narrow SECURITY DEFINER functions for cross-tenant
 * claims; this role switch does not grant table access or alter the request
 * identity used by HTTP handlers. Each call is isolated in its own transaction
 * so the role cannot leak through the shared connection pool.
 */
export async function withRestrictedWorkerRole<T>(
  db: DbExecutor,
  work: (tx: DbExecutor) => Promise<T>,
): Promise<T> {
  const candidate = db as unknown as {
    transaction?: <R>(callback: (tx: DbExecutor) => Promise<R>) => Promise<R>;
  };
  if (typeof candidate.transaction !== "function") {
    throw new Error("Restricted worker operations require a root database executor.");
  }
  return candidate.transaction(async (tx) => {
    // Defense in depth: workers never act as an end-user request.
    await clearWorkerTransactionContext(tx);
    if (
      process.env["NODE_ENV"] === "test" &&
      process.env["TEST_DATABASE_URL"]?.trim()
    ) {
      const identity = await tx.execute<{ session_user: string }>(
        sql`SELECT session_user`,
      );
      if (identity[0]?.session_user !== "education_platform_runtime") {
        // Database integration fixtures connect with the test database owner.
        // Assume the real runtime login only inside the guarded disposable
        // test database so the function sees the same identity as production.
        await tx.execute(
          sql`SET LOCAL SESSION AUTHORIZATION education_platform_runtime`,
        );
      }
    }
    await tx.execute(sql`SET LOCAL ROLE education_platform_restricted`);
    try {
      return await work(tx);
    } finally {
      // Best effort: ensure no worker/request identity survives before commit.
      await clearWorkerTransactionContext(tx).catch(() => undefined);
    }
  });
}
