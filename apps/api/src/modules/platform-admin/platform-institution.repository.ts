import { sql } from "drizzle-orm";
import type {
  PostgresJsDatabase,
  PostgresJsTransaction,
} from "drizzle-orm/postgres-js";
import type { ExtractTablesWithRelations } from "drizzle-orm";
import * as schema from "@education-template/database/schema";
import type { InstitutionSortBy, InstitutionSortDirection } from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";

type DatabaseSchema = typeof schema;

export type PlatformDbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<
      DatabaseSchema,
      ExtractTablesWithRelations<DatabaseSchema>
    >;

export type PlatformInstitutionRow = {
  id: string;
  name: string;
  slug: string;
  status: "active" | "suspended" | "archived";
  defaultLanguage: "en" | "ar";
  timezone: string;
  createdAt: Date;
  updatedAt: Date;
};

export type PlatformInstitutionListRow = PlatformInstitutionRow & {
  configReady: boolean;
};

export type ListPlatformInstitutionsFilter = {
  readonly limit: number;
  readonly offset: number;
  readonly status?: "active" | "suspended" | "archived";
  readonly search?: string;
  readonly sortBy: InstitutionSortBy;
  readonly sortDirection: InstitutionSortDirection;
};

export type CreateInstitutionInput = {
  readonly name: string;
  readonly slug: string;
  readonly defaultLanguage: "en" | "ar";
  readonly timezone: string;
};

type InstitutionRecord = {
  id: string;
  name: string;
  slug: string;
  status: PlatformInstitutionRow["status"];
  default_language: PlatformInstitutionRow["defaultLanguage"];
  timezone: string;
  created_at: Date | string;
  updated_at: Date | string;
  config_ready?: boolean;
};

function toInstitutionRecord(row: InstitutionRecord): PlatformInstitutionRow {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    defaultLanguage: row.default_language,
    timezone: row.timezone,
    createdAt: row.created_at instanceof Date ? row.created_at : new Date(row.created_at),
    updatedAt: row.updated_at instanceof Date ? row.updated_at : new Date(row.updated_at),
  };
}

function executeRows<T>(result: unknown): T[] {
  return result as T[];
}

export const platformInstitutionRepository = {
  async count(filter: {
    readonly status?: "active" | "suspended" | "archived";
    readonly search?: string;
  }): Promise<number> {
    const rows = executeRows<{ value: string | number }>(
      await getDb().execute(sql`
        SELECT "app_security"."platform_institution_count"(
          ${filter.status ?? null}, ${filter.search?.trim() || null}
        ) AS "value"
      `),
    );
    return Number(rows[0]?.value ?? 0);
  },

  async list(
    filter: ListPlatformInstitutionsFilter,
  ): Promise<PlatformInstitutionListRow[]> {
    const rows = executeRows<InstitutionRecord>(
      await getDb().execute(sql`
        SELECT * FROM "app_security"."platform_institution_page"(
          ${filter.status ?? null},
          ${filter.search?.trim() || null},
          ${filter.sortBy},
          ${filter.sortDirection},
          ${filter.limit},
          ${filter.offset}
        )
      `),
    );
    return rows.map((row) => ({
      ...toInstitutionRecord(row),
      configReady: Boolean(row.config_ready),
    }));
  },

  async findById(id: string): Promise<PlatformInstitutionListRow | null> {
    const rows = executeRows<InstitutionRecord>(
      await getDb().execute(sql`
        SELECT * FROM "app_security"."platform_institution_find"(${id}::uuid)
      `),
    );
    const row = rows[0];
    return row
      ? { ...toInstitutionRecord(row), configReady: Boolean(row.config_ready) }
      : null;
  },

  async hasConfig(db: PlatformDbExecutor, institutionId: string): Promise<boolean> {
    const rows = executeRows<{ value: boolean }>(
      await db.execute(sql`
        SELECT "app_security"."platform_institution_has_config"(${institutionId}::uuid) AS "value"
      `),
    );
    return Boolean(rows[0]?.value);
  },

  async create(
    db: PlatformDbExecutor,
    input: CreateInstitutionInput,
  ): Promise<PlatformInstitutionRow> {
    const rows = executeRows<InstitutionRecord>(
      await db.execute(sql`
        SELECT * FROM "app_security"."platform_institution_create"(
          ${input.name}, ${input.slug}, ${input.defaultLanguage}, ${input.timezone}
        )
      `),
    );
    if (!rows[0]) throw new Error("Institution create function returned no row");
    return toInstitutionRecord(rows[0]);
  },

  async findByIdForUpdate(
    db: PlatformDbExecutor,
    id: string,
  ): Promise<PlatformInstitutionRow | null> {
    const rows = executeRows<InstitutionRecord>(
      await db.execute(sql`
        SELECT * FROM "app_security"."platform_institution_find_for_update"(${id}::uuid)
      `),
    );
    return rows[0] ? toInstitutionRecord(rows[0]) : null;
  },

  async transitionStatus(
    db: PlatformDbExecutor,
    id: string,
    from: PlatformInstitutionRow["status"],
    to: PlatformInstitutionRow["status"],
  ): Promise<PlatformInstitutionRow | null> {
    const rows = executeRows<InstitutionRecord>(
      await db.execute(sql`
        SELECT * FROM "app_security"."platform_institution_transition"(
          ${id}::uuid, ${from}, ${to}, ${new Date()}
        )
      `),
    );
    return rows[0] ? toInstitutionRecord(rows[0]) : null;
  },
};
