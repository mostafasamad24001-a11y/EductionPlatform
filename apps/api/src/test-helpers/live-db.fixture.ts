/**
 * Disposable auth.users fixture for live database integration tests.
 *
 * Creates temporary rows in auth.users so that application_users.auth_user_id
 * can reference a valid FK target. Each test file is responsible for calling
 * cleanupDisposableAuthUsers in its afterAll hook.
 *
 * Only the required id column is set; the API only needs the FK target and the
 * isolated auth schema used by tests does not expose the optional `aud` column.
 */

import {
  withRestrictedRequestContext,
  type ClaimBridgeClient,
  type ClaimBridgeExecutor,
  type RequestedTenantContext,
} from "@education-template/database";
import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";

type TestDatabase = PostgresJsDatabase<typeof schema>;

/**
 * Raw `sql` template parameters keep their JavaScript runtime type. The
 * postgres.js driver does not accept a `Date` as a bind parameter, so convert
 * those values to ISO instants before a trusted execute reaches the driver.
 * The production queries cast these parameters to `timestamptz`, so the wire
 * value is unchanged from PostgreSQL's perspective.
 */
function normalizeDateParameters(query: unknown): unknown {
  if (typeof query !== "object" || query === null) return query;

  const chunks = (query as { queryChunks?: unknown[] }).queryChunks;
  if (!Array.isArray(chunks)) return query;

  const normalizeChunks = (list: unknown[]): void => {
    list.forEach((chunk, index) => {
      if (chunk instanceof Date) {
        list[index] = chunk.toISOString();
        return;
      }
      if (Array.isArray(chunk)) {
        normalizeChunks(chunk);
        return;
      }
      if (typeof chunk !== "object" || chunk === null) return;

      const valueHolder = chunk as { value?: unknown; queryChunks?: unknown[] };
      if (valueHolder.value instanceof Date) {
        (valueHolder as { value: unknown }).value = valueHolder.value.toISOString();
      }
      if (Array.isArray(valueHolder.queryChunks)) {
        normalizeChunks(valueHolder.queryChunks);
      }
    });
  };

  normalizeChunks(chunks);
  return query;
}

function wrapTrustedExecutor(executor: ClaimBridgeExecutor): ClaimBridgeExecutor {
  return new Proxy(executor, {
    get(target, property) {
      if (property === "execute") {
        return (query: Parameters<ClaimBridgeExecutor["execute"]>[0]) =>
          Promise.resolve(
            target.execute(normalizeDateParameters(query) as Parameters<ClaimBridgeExecutor["execute"]>[0]),
          );
      }
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as ClaimBridgeExecutor;
}

export interface TrustedRequestIdentity {
  /** The auth.users subject mapped to the test application_users row. */
  readonly authUserId: string;
  /** Optional tenant that the trusted bridge must validate before use. */
  readonly tenant?: RequestedTenantContext;
}

/**
 * Wrap a fixture owner connection so every service-level `execute` runs in a
 * fresh trusted transaction with verified claims (and, when supplied, a bridge
 * validated tenant context). This mirrors the API request path; it never
 * disables RLS and never promotes the caller to an unrestricted role.
 */
export function createTrustedRequestDbProxy(
  ownerDb: TestDatabase,
  getIdentity: () => TrustedRequestIdentity,
): TestDatabase {
  const client = ownerDb as unknown as ClaimBridgeClient;

  function trustedExecute(query: unknown): Promise<unknown> {
    const identity = getIdentity();
    const context = {
      claims: { sub: identity.authUserId, role: "authenticated" as const },
      ...(identity.tenant ? { tenant: identity.tenant } : {}),
    };
    return withRestrictedRequestContext(client, context, (tx) =>
      Promise.resolve(
        tx.execute(normalizeDateParameters(query) as Parameters<ClaimBridgeExecutor["execute"]>[0]),
      ),
    );
  }

  function trustedTransaction(callback: unknown): Promise<unknown> {
    const identity = getIdentity();
    const context = {
      claims: { sub: identity.authUserId, role: "authenticated" as const },
      ...(identity.tenant ? { tenant: identity.tenant } : {}),
    };
    return withRestrictedRequestContext(client, context, (tx) =>
      (callback as (executor: ClaimBridgeExecutor) => Promise<unknown>)(
        wrapTrustedExecutor(tx),
      ),
    );
  }

  return new Proxy(ownerDb, {
    get(target, property) {
      if (property === "execute") return trustedExecute;
      if (property === "transaction") return trustedTransaction;
      const value = Reflect.get(target, property, target) as unknown;
      return typeof value === "function" ? value.bind(target) : value;
    },
  }) as TestDatabase;
}

/**
 * Create a disposable row in auth.users.
 * Returns the UUID that was inserted — use this as auth_user_id
 * when inserting application_users rows.
 */
export async function createDisposableAuthUser(
  client: { unsafe: (sql: string) => Promise<unknown> },
  id: string = crypto.randomUUID(),
): Promise<string> {
  await client.unsafe(`INSERT INTO auth.users (id) VALUES ('${id}')`);
  return id;
}

/**
 * Delete disposable auth.users rows created by createDisposableAuthUser.
 * Safe to call with an empty array.
 */
export async function cleanupDisposableAuthUsers(
  client: { unsafe: (sql: string) => Promise<unknown> },
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  const escaped = ids.map((id) => `'${id}'`).join(", ");
  await client.unsafe(`DELETE FROM auth.users WHERE id IN (${escaped})`);
}

/**
 * Create a disposable auth.users row through a Drizzle owner connection.
 * Use this in tests whose fixture handle exposes only `execute`.
 */
export async function insertDisposableAuthUser(
  db: ClaimBridgeClient,
  id: string = crypto.randomUUID(),
): Promise<string> {
  await db.execute(sql`INSERT INTO auth.users (id) VALUES (${id})`);
  return id;
}

/**
 * Delete disposable auth.users rows through a Drizzle owner connection.
 * Safe to call with an empty array.
 */
export async function cleanupDisposableAuthUsersFromDb(
  db: ClaimBridgeClient,
  ids: string[],
): Promise<void> {
  for (const id of ids) {
    await db.execute(sql`DELETE FROM auth.users WHERE id = ${id}`);
  }
}

/**
 * Assert that the FK constraint on application_users.auth_user_id exists.
 * Call this in an afterAll or a dedicated test to verify no test dropped it.
 */
export async function assertFKExists(
  client: { unsafe: (sql: string) => Promise<unknown> },
): Promise<void> {
  const rows = (await client.unsafe(`
    SELECT conname FROM pg_constraint
    WHERE conname = 'application_users_auth_user_id_users_id_fk'
    AND conrelid = 'application_users'::regclass
  `)) as Array<{ conname: string }>;

  if (!rows || rows.length === 0) {
    throw new Error(
      "FK constraint application_users_auth_user_id_users_id_fk is missing — " +
        "a test likely dropped it without restoring",
    );
  }
}
