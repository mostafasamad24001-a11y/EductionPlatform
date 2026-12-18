import type { FastifyInstance, FastifyRequest } from "fastify";
import { sql } from "drizzle-orm";
import { clearTransactionSecurityContext } from "@education-template/database";
import { getDb } from "./database.js";
import {
  allRequestDatabaseScopes,
  currentRequestDatabaseScope,
  enterRequestDatabaseScope,
  removeRequestDatabaseScope,
  requestDatabaseScopeById,
} from "./request-db-context.js";

class RequestDatabaseRollback extends Error {
  constructor() {
    super("Request database transaction rolled back");
    this.name = "RequestDatabaseRollback";
  }
}

/**
 * Vitest route tests use mocked database objects that are not PostgreSQL
 * transactions. Keep the real request-context path enabled in development and
 * production; tests that exercise it against a live isolated database can opt
 * in explicitly.
 */
export function isRequestDatabaseLifecycleEnabled(): boolean {
  return (
    process.env["NODE_ENV"] !== "test" ||
    process.env["REQUEST_DATABASE_CONTEXT_IN_TESTS"] === "true"
  );
}

async function clearRequestDatabaseContext(tx: unknown): Promise<void> {
  // No authorization context may survive into a pooled connection, commit,
  // rollback, timeout, cancellation, or error path. SET LOCAL already ends at
  // transaction end; this also clears anything set without LOCAL inside the
  // transaction and restores the pre-request database role.
  const executor = tx as Parameters<typeof clearTransactionSecurityContext>[0] & {
    execute: (query: unknown) => PromiseLike<unknown>;
  };
  await clearTransactionSecurityContext(executor);
  await executor.execute(
    sql`select set_config('request.jwt.claims', '', true),
                set_config('app_security.jwt_claims', '', true),
                set_config('app_security.tenant_source', '', true)`,
  );
  // RESET session-level values as well: SET inside a transaction can persist
  // on COMMIT unless explicitly reset, and pooled connections must be clean.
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

function deferred<T>(): {
  promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
} {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

/**
 * Register isolated request scopes. A transaction is opened only when an
 * authenticated pre-handler needs the database; public and health routes keep
 * their existing behavior.
 */
export function registerRequestDatabaseLifecycle(
  app: FastifyInstance,
): void {
  if (!isRequestDatabaseLifecycleEnabled()) return;

  app.addHook("onRequest", async (request) => {
    enterRequestDatabaseScope(request.id);
  });

  app.addHook("onSend", async (request, reply, payload) => {
    await finishRequestDatabaseTransaction(
      request.id,
      reply.statusCode < 400,
    );
    return payload;
  });

  app.addHook("onError", async (request) => {
    await finishRequestDatabaseTransaction(request.id, false);
  });

  app.addHook("onRequestAbort", async (request) => {
    await finishRequestDatabaseTransaction(request.id, false);
  });

  app.addHook("onTimeout", async (request) => {
    await finishRequestDatabaseTransaction(request.id, false);
  });

  app.addHook("onResponse", async (request, reply) => {
    await finishRequestDatabaseTransaction(
      request.id,
      reply.statusCode < 400,
    );
  });

  app.addHook("onClose", async () => {
    await Promise.allSettled(
      allRequestDatabaseScopes().map((scope) =>
        finishRequestDatabaseTransaction(scope.requestId, false),
      ),
    );
  });
}

/**
 * Begin the request transaction after a token has been verified and before
 * any application-user or tenant query is issued.
 */
export async function beginRequestDatabaseTransaction(
  request: Pick<FastifyRequest, "id">,
): Promise<void> {
  const scope = currentRequestDatabaseScope();
  if (!scope || scope.requestId !== request.id) {
    throw new Error("Request database scope is not available");
  }
  if (scope.transaction) {
    await scope.finishPromise;
    return;
  }

  const ready = deferred<void>();
  const complete = deferred<boolean>();
  scope.finish = (commit) => complete.resolve(commit);
  scope.finishPromise = complete.promise.then(() => undefined);

  const rootDatabase = getDb() as unknown as {
    transaction?: <T>(cb: (tx: unknown) => Promise<T>) => Promise<T>;
    execute?: (query: unknown) => PromiseLike<unknown>;
  };

  // Real runtime path: bind request to a real DB transaction for isolation.
  // Test doubles may mock getDb() as a query builder without transaction();
  // in that case preserve compatibility by using the mock executor directly.
  if (typeof rootDatabase.transaction !== "function") {
    scope.database = rootDatabase as never;
    ready.resolve();
    await complete.promise;
    // Best-effort cleanup for mock/executor surfaces that support execute().
    if (typeof rootDatabase.execute === "function") {
      await clearRequestDatabaseContext(rootDatabase).catch(() => undefined);
    }
    // Mock executor path is not a real DB transaction; do not throw rollback
    // control-flow into real route logic (it would turn auth success into 500).
    return;
  }

  const transaction = rootDatabase.transaction(async (tx) => {
    scope.database = tx;
    // Start clean even if a prior borrower left session-level state on a
    // reused pool connection. Context is established only after verified auth.
    await (tx as { execute: (q: unknown) => PromiseLike<unknown> }).execute(sql`reset role`);
    await clearRequestDatabaseContext(tx);
    ready.resolve();
    const shouldCommit = await complete.promise;
    // Clear before COMMIT/ROLLBACK so no context can leak into pool reuse.
    // If the transaction is already aborted, do not issue more SQL; PostgreSQL
    // rollback restores session state and SET LOCAL state automatically. The
    // restricted cleanup is mandatory before COMMIT, best-effort before ROLLBACK.
    if (shouldCommit) {
      await clearRequestDatabaseContext(tx);
    } else {
      await clearRequestDatabaseContext(tx).catch(() => undefined);
    }
    if (!shouldCommit) {
      throw new RequestDatabaseRollback();
    }
  });

  scope.transaction = transaction
    .catch((error: unknown) => {
      if (error instanceof RequestDatabaseRollback) return;
      throw error;
    });
  // Keep the transaction promise observed until the response hook finalizes it.
  void scope.transaction.catch(() => undefined);

  try {
    await ready.promise;
  } catch (error) {
    complete.resolve(false);
    throw error;
  }
}

/**
 * Commit only successful responses. Errors, disconnects, and application
 * failures roll the whole request transaction back.
 */
export async function finishRequestDatabaseTransaction(
  requestId: string,
  commit: boolean,
): Promise<void> {
  const scope = requestDatabaseScopeById(requestId);
  if (!scope) return;
  if (scope.finished) return scope.transaction;

  scope.finished = true;
  scope.finish?.(commit);
  try {
    await scope.transaction;
  } finally {
    scope.database = undefined;
    removeRequestDatabaseScope(requestId);
  }
}
