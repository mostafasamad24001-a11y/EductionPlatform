import {
  sql,
  type ExtractTablesWithRelations,
} from "drizzle-orm";
import type {
  PostgresJsDatabase,
  PostgresJsTransaction,
} from "drizzle-orm/postgres-js";
import * as schema from "@education-template/database/schema";
import { getDb } from "../../lib/db/database.js";

type DatabaseSchema = typeof schema;

/**
 * Executor for database operations — either the global handle (outside a
 * transaction) or the transaction handle supplied by `db.transaction(...)`.
 *
 * Every lifecycle statement of a grant/revoke transaction MUST receive `tx`
 * so the FOR SHARE / FOR UPDATE locks and the guarded UPDATEs all execute on
 * the same PostgreSQL connection for the whole transaction lifetime.
 */
export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

function exec(db?: DbExecutor): DbExecutor {
  return db ?? getDb();
}

export type PlatformAdministratorRow = {
  id: string;
  userId: string;
  status: "active" | "revoked";
  grantedAt: Date;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

/** Admin row joined with its owning application user (single query, no N+1). */
export type PlatformAdministratorWithUser = PlatformAdministratorRow & {
  user: {
    email: string;
    displayName: string | null;
    status: "invited" | "active" | "suspended" | "deactivated";
  };
};

export type ListPlatformAdministratorsFilter = {
  readonly limit: number;
  readonly offset: number;
  readonly status?: "active" | "revoked";
};

type RawPlatformAdministratorRow = {
  id: string;
  user_id: string;
  status: "active" | "revoked";
  granted_at: Date | string;
  revoked_at: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
};

type RawPlatformAdministratorWithUserRow = RawPlatformAdministratorRow & {
  user_email: string;
  user_display_name: string | null;
  user_status: "invited" | "active" | "suspended" | "deactivated";
};

function toAdminRecord(
  row: RawPlatformAdministratorRow,
): PlatformAdministratorRow {
  const asDate = (value: Date | string): Date =>
    value instanceof Date ? value : new Date(value);
  return {
    id: row.id,
    userId: row.user_id,
    status: row.status,
    grantedAt: asDate(row.granted_at),
    revokedAt: row.revoked_at === null ? null : asDate(row.revoked_at),
    createdAt: asDate(row.created_at),
    updatedAt: asDate(row.updated_at),
  };
}

function toAdminWithUser(
  row: RawPlatformAdministratorWithUserRow,
): PlatformAdministratorWithUser {
  return {
    ...toAdminRecord(row),
    user: {
      email: row.user_email,
      displayName: row.user_display_name,
      status: row.user_status,
    },
  };
}

export const platformAdminRepository = {
  /** Total matching rows for the list envelope (same predicate as list). */
  async count(db: DbExecutor | undefined, status?: "active" | "revoked") {
    const rows = await exec(db).execute<{ value: number | string }>(sql`
      select "app_security"."platform_admin_count"(${status ?? null}::text) as "value"`);
    return Number(rows[0]?.value ?? 0);
  },

  /**
   * Bounded list — one joined query (admins ⋈ application_users), ordered
   * `granted_at DESC, id DESC` per plan §19. Never scans unbounded.
   */
  async list(
    db: DbExecutor | undefined,
    filter: ListPlatformAdministratorsFilter,
  ): Promise<PlatformAdministratorWithUser[]> {
    const rows = await exec(db).execute<RawPlatformAdministratorWithUserRow>(
      sql`
        select *
          from "app_security"."platform_admin_list"(
            ${filter.status ?? null}::text,
            ${filter.limit}::integer,
            ${filter.offset}::integer
          )`,
    );

    return rows.map(toAdminWithUser);
  },

  /** Hydrated admin row by id (used to build the post-write response DTO). */
  async findById(
    db: DbExecutor | undefined,
    id: string,
  ): Promise<PlatformAdministratorWithUser | null> {
    const rows = await exec(db).execute<RawPlatformAdministratorWithUserRow>(
      sql`
        select *
          from "app_security"."platform_admin_find"(${id}::uuid)`,
    );

    const row = rows[0];
    return row ? toAdminWithUser(row) : null;
  },

  /** Raw admin row by id, locked `FOR UPDATE` (revoke target, §17.2 step 3). */
  async findByIdForUpdate(
    db: DbExecutor,
    id: string,
  ): Promise<PlatformAdministratorRow | null> {
    const rows = await db.execute<RawPlatformAdministratorRow>(sql`
      select *
        from "app_security"."platform_admin_find_for_update"(${id}::uuid)`);
    return rows[0] ? toAdminRecord(rows[0]) : null;
  },

  /** Raw admin row by owning user (one row per user — unique index). */
  async findByUserId(
    db: DbExecutor,
    userId: string,
  ): Promise<PlatformAdministratorRow | null> {
    const rows = await db.execute<RawPlatformAdministratorRow>(sql`
      select *
        from "app_security"."platform_admin_find_by_user"(${userId}::uuid)`);
    return rows[0] ? toAdminRecord(rows[0]) : null;
  },

  /**
   * Serialization boundary for revoke (plan §17.2 step 1).
   *
   * Locks every active admin row in deterministic `id` order so that two
   * concurrent revokes of *different* admins cannot both observe
   * `active count = 2` and commit — which would strand the platform with
   * zero active administrators. Deterministic ordering means both
   * transactions acquire locks in the same global order, so they queue
   * instead of deadlocking.
   */
  async lockActiveAdministratorIds(db: DbExecutor): Promise<string[]> {
    const rows = await db.execute<{ id: string }>(sql`
      select "app_security"."platform_admin_lock_active_ids"() as "id"`);
    return rows.map((row) => row.id);
  },

  /** Active count evaluated after the lifecycle locks are held (§17.2 step 6). */
  async countActive(db: DbExecutor): Promise<number> {
    const rows = await db.execute<{ value: number | string }>(sql`
      select "app_security"."platform_admin_count_active"() as "value"`);
    return Number(rows[0]?.value ?? 0);
  },

  /**
   * Target user read for grant — `FOR SHARE` inside the transaction so the
   * "target must be active" rule cannot be invalidated by a check-then-write
   * race (§17.5).
   */
  async findApplicationUserForShare(
    db: DbExecutor,
    applicationUserId: string,
  ): Promise<{ id: string; status: "invited" | "active" | "suspended" | "deactivated" } | null> {
    const rows = await db.execute<{
      id: string;
      status: "invited" | "active" | "suspended" | "deactivated";
    }>(sql`
      select *
        from "app_security"."platform_admin_user_for_share"(${applicationUserId}::uuid)`);
    return rows[0] ?? null;
  },

  /** INSERT — never-granted user becomes an active administrator (§9). */
  async insertAdministrator(
    db: DbExecutor,
    userId: string,
  ): Promise<PlatformAdministratorRow> {
    const rows = await db.execute<RawPlatformAdministratorRow>(sql`
      select *
        from "app_security"."platform_admin_insert"(${userId}::uuid)`);
    const row = rows[0] ? toAdminRecord(rows[0]) : null;
    if (!row) throw new Error("platform administrator insert returned no row");
    return row;
  },

  /**
   * Conditional revoked → active transition. Exactly one concurrent regrant
   * can match; the loser observes 0 rows and surfaces 409 (§9).
   */
  async reactivateAdministrator(
    db: DbExecutor,
    id: string,
  ): Promise<PlatformAdministratorRow | null> {
    const changedAt = new Date();
    const rows = await db.execute<RawPlatformAdministratorRow>(sql`
      select *
        from "app_security"."platform_admin_reactivate"(
          ${id}::uuid,
          ${changedAt}::timestamptz
        )`);
    return rows[0] ? toAdminRecord(rows[0]) : null;
  },

  /** Guarded active → revoked transition (§17.2 step 7). */
  async revokeAdministrator(
    db: DbExecutor,
    id: string,
  ): Promise<PlatformAdministratorRow | null> {
    const changedAt = new Date();
    const rows = await db.execute<RawPlatformAdministratorRow>(sql`
      select *
        from "app_security"."platform_admin_revoke"(
          ${id}::uuid,
          ${changedAt}::timestamptz
        )`);
    return rows[0] ? toAdminRecord(rows[0]) : null;
  },
};
