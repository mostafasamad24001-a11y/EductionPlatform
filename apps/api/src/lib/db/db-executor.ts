import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import type * as schema from "@education-template/database/schema";

type DatabaseSchema = typeof schema;

/**
 * Executor for database operations. Either the global database handle (outside
 * a transaction) or the transaction handle provided by `db.transaction(...)`.
 *
 * Repository methods participating in a create/update/delete transaction receive
 * `tx` as their first argument so every statement (advisory locks, conflict
 * checks, SELECT FOR UPDATE, writes) executes on the SAME PostgreSQL connection
 * and remains visible/holdable for the full transaction lifetime.
 */
export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

// NOTE (Prompt 6): a `timestampParam` helper used to live here for binding JS
// `Date` values through raw `sql` templates (the postgres-js encoder rejects
// `Date` instances). All Prompt-6 scheduling statements now go through the
// drizzle query builder, which binds dates correctly, so the helper was
// removed rather than left orphaned. Raw `sql` claims still bind instants as
// ISO strings inline - see due-work.processor.ts.
