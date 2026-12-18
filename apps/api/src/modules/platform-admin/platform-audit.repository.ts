import { sql } from "drizzle-orm";
import type { PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "@education-template/database/schema";

type DatabaseSchema = typeof schema;
export type DbExecutor = PostgresJsDatabase<DatabaseSchema>;

export interface PlatformAuditRow {
  id: string;
  occurredAt: Date;
  scope: "tenant" | "platform";
  action: string;
  institutionId: string;
  institutionName: string;
  actorMembershipId: string | null;
  actorPlatformAdministratorId: string | null;
  actorDisplayName: string | null;
  actorRoles: string[];
  actorUserId: string | null;
  actorUserDisplayName: string | null;
  targetEntity: string;
  targetEntityId: string | null;
  targetLabel: string | null;
  metadata: Record<string, unknown> | null;
}

type AuditFilter = {
  scope?: "tenant" | "platform";
  institutionId?: string;
  actorUserId?: string;
  action?: string;
  targetEntity?: string;
  targetId?: string;
  from?: Date;
  to?: Date;
};

type RawAuditRow = {
  id: string;
  occurred_at: Date | string;
  action: string;
  institution_id: string;
  institution_name: string;
  actor_membership_id: string | null;
  actor_platform_administrator_id: string | null;
  actor_display_name: string | null;
  actor_roles: string[];
  actor_user_id: string | null;
  target_entity: string;
  target_entity_id: string | null;
  target_label: string | null;
  metadata: Record<string, unknown> | null;
};

function rowsOf<T>(value: unknown): T[] {
  return value as T[];
}

function mapRow(row: RawAuditRow): PlatformAuditRow {
  return {
    id: row.id,
    occurredAt: row.occurred_at instanceof Date ? row.occurred_at : new Date(row.occurred_at),
    scope: row.actor_platform_administrator_id ? "platform" : "tenant",
    action: row.action,
    institutionId: row.institution_id,
    institutionName: row.institution_name,
    actorMembershipId: row.actor_membership_id,
    actorPlatformAdministratorId: row.actor_platform_administrator_id,
    actorDisplayName: row.actor_display_name,
    actorRoles: row.actor_roles,
    actorUserId: row.actor_user_id,
    actorUserDisplayName: null,
    targetEntity: row.target_entity,
    targetEntityId: row.target_entity_id,
    targetLabel: row.target_label,
    metadata: row.metadata,
  };
}

function filterArguments(filter: AuditFilter) {
  return [
    filter.scope ?? null,
    filter.institutionId ?? null,
    filter.actorUserId ?? null,
    filter.action ?? null,
    filter.targetEntity ?? null,
    filter.targetId ?? null,
    filter.from?.toISOString() ?? null,
    filter.to?.toISOString() ?? null,
  ] as const;
}

export const platformAuditRepository = {
  async page(
    db: DbExecutor,
    filter: AuditFilter & {
      limit: number;
      offset: number;
      sortDirection: "asc" | "desc";
    },
  ): Promise<PlatformAuditRow[]> {
    const [
      scope,
      institutionId,
      actorUserId,
      action,
      targetEntity,
      targetId,
      from,
      to,
    ] = filterArguments(filter);
    const rows = rowsOf<RawAuditRow>(
      await db.execute(sql`
        SELECT * FROM "app_security"."platform_audit_page"(
          ${scope}, ${institutionId}, ${actorUserId}, ${action},
          ${targetEntity}, ${targetId}, ${from}, ${to},
          ${filter.sortDirection}, ${filter.limit}, ${filter.offset}
        )
      `),
    );
    return rows.map(mapRow);
  },

  async count(
    db: DbExecutor,
    filter: AuditFilter,
  ): Promise<number> {
    const [scope, institutionId, actorUserId, action, targetEntity, targetId, from, to] =
      filterArguments(filter);
    const rows = rowsOf<{ value: string | number }>(
      await db.execute(sql`
        SELECT "app_security"."platform_audit_count"(
          ${scope}, ${institutionId}, ${actorUserId}, ${action},
          ${targetEntity}, ${targetId}, ${from}, ${to}
        ) AS "value"
      `),
    );
    return Number(rows[0]?.value ?? 0);
  },

  async findById(db: DbExecutor, id: string): Promise<PlatformAuditRow | null> {
    const rows = rowsOf<RawAuditRow>(
      await db.execute(sql`
        SELECT * FROM "app_security"."platform_audit_find"(${id}::uuid)
      `),
    );
    return rows[0] ? mapRow(rows[0]) : null;
  },
};
