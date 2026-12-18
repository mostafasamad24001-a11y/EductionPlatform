import type { ExtractTablesWithRelations } from "drizzle-orm";
import type {
  PostgresJsDatabase,
  PostgresJsTransaction,
} from "drizzle-orm/postgres-js";
import type * as schema from "@education-template/database/schema";
import { getDb } from "../../lib/db/database.js";

type DatabaseSchema = typeof schema;

/**
 * Executor accepted by the executor-aware invitation repository statements:
 * either the shared pooled connection or an already-open transaction.
 */
export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

/**
 * Resolve the connection a statement should run on.
 *
 * When an executor is supplied, the statement joins the caller's transaction so
 * the business write and the audit INSERT commit together (Audit Log plan §11
 * invitation atomicity). Without one it falls back to the pooled connection —
 * byte-for-byte the pre-Audit-Log behavior.
 */
export function executorOf(executor: DbExecutor | undefined): DbExecutor {
  return executor ?? getDb();
}
