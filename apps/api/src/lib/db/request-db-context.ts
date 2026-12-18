import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Mutable request scope shared by Fastify hooks and database callers.
 *
 * The API keeps one PostgreSQL transaction open from the first verified
 * identity lookup through response serialization. Security settings are
 * transaction-local, so a pooled connection cannot retain one request's
 * identity for another request.
 */
export interface RequestDatabaseScope {
  readonly requestId: string;
  database?: unknown;
  transaction?: Promise<void>;
  finish?: (commit: boolean) => void;
  finishPromise?: Promise<void>;
  finished?: boolean;
}

const requestDatabaseStorage = new AsyncLocalStorage<RequestDatabaseScope>();
const activeScopes = new Map<string, RequestDatabaseScope>();

export function enterRequestDatabaseScope(requestId: string): void {
  const scope: RequestDatabaseScope = { requestId };
  activeScopes.set(requestId, scope);
  requestDatabaseStorage.enterWith(scope);
}

export function currentRequestDatabase<TDatabase>():
  | TDatabase
  | undefined {
  const database = requestDatabaseStorage.getStore()?.database;
  return database as TDatabase | undefined;
}

export function currentRequestDatabaseScope():
  | RequestDatabaseScope
  | undefined {
  return requestDatabaseStorage.getStore();
}

export function requestDatabaseScopeById(
  requestId: string,
): RequestDatabaseScope | undefined {
  return activeScopes.get(requestId);
}

export function removeRequestDatabaseScope(
  requestId: string,
): void {
  activeScopes.delete(requestId);
}

export function allRequestDatabaseScopes(): RequestDatabaseScope[] {
  return [...activeScopes.values()];
}
