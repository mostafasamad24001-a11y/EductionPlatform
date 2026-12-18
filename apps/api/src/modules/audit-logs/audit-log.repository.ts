import {
  and,
  eq,
  desc,
  isNull,
  lt,
  or,
  sql,
  type ExtractTablesWithRelations,
} from "drizzle-orm";
import type { PostgresJsDatabase, PostgresJsTransaction } from "drizzle-orm/postgres-js";
import { audit_logs } from "@education-template/database/schema";
import * as schema from "@education-template/database/schema";

type DatabaseSchema = typeof schema;

export type DbExecutor =
  | PostgresJsDatabase<DatabaseSchema>
  | PostgresJsTransaction<DatabaseSchema, ExtractTablesWithRelations<DatabaseSchema>>;

export interface AuditLogRow {
  id: string;
  institutionId: string;
  actorMembershipId: string | null;
  actorDisplayName: string | null;
  actorRoles: string[];
  action: string;
  targetEntity: string;
  targetEntityId: string | null;
  targetLabel: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: Date;
}

function mapRow(row: typeof audit_logs.$inferSelect): AuditLogRow {
  return {
    id: row.id,
    institutionId: row.institution_id,
    actorMembershipId: row.actor_membership_id,
    actorDisplayName: row.actor_display_name,
    actorRoles: row.actor_roles,
    action: row.action,
    targetEntity: row.target_entity,
    targetEntityId: row.target_entity_id,
    targetLabel: row.target_label,
    metadata: row.metadata as Record<string, unknown> | null,
    createdAt: row.created_at,
  };
}

export const auditLogRepository = {
  async append(
    db: DbExecutor,
    data: {
      institutionId: string;
      actorMembershipId: string | null;
      actorPlatformAdministratorId: string | null;
      actorDisplayName: string | null;
      actorRoles: string[];
      action: string;
      targetEntity: string;
      targetEntityId: string | null;
      targetLabel: string | null;
      metadata: Record<string, unknown> | null;
    },
  ): Promise<string> {
    if (data.actorPlatformAdministratorId !== null) {
      if (data.targetEntityId === null) {
        throw new Error("Platform audit events require a target identifier");
      }
      const rows = (await db.execute(sql`
        SELECT "app_security"."platform_institution_audit_append"(
          ${data.institutionId}::uuid,
          ${data.actorPlatformAdministratorId}::uuid,
          ${data.actorDisplayName},
          ${data.action},
          ${data.targetEntityId}::uuid,
          ${data.targetLabel},
          ${data.metadata === null ? null : JSON.stringify(data.metadata)}::jsonb
        ) AS "id"
      `)) as unknown as Array<{ id: string }>;
      const id = rows[0]?.id;
      if (!id) throw new Error("Platform audit function returned no identifier");
      return id;
    }
    const [row] = await db
      .insert(audit_logs)
      .values({
        institution_id: data.institutionId,
        actor_membership_id: data.actorMembershipId,
        actor_platform_administrator_id: data.actorPlatformAdministratorId,
        actor_display_name: data.actorDisplayName,
        actor_roles: data.actorRoles,
        action: data.action,
        target_entity: data.targetEntity,
        target_entity_id: data.targetEntityId,
        target_label: data.targetLabel,
        metadata: data.metadata,
      })
      .returning({ id: audit_logs.id });
    return row!.id;
  },

  async findById(
    db: DbExecutor,
    institutionId: string,
    id: string,
  ): Promise<AuditLogRow | null> {
    const [row] = await db
      .select()
      .from(audit_logs)
      .where(
        and(
          eq(audit_logs.institution_id, institutionId),
          eq(audit_logs.id, id),
          // Tenant reads never see platform-actor rows.
          isNull(audit_logs.actor_platform_administrator_id),
        ),
      )
      .limit(1);
    return row ? mapRow(row) : null;
  },

  async list(
    db: DbExecutor,
    institutionId: string,
    filters: {
      action?: string;
      targetEntity?: string;
      actorMembershipId?: string;
      from?: Date;
      to?: Date;
      limit: number;
      cursor?: { createdAt: Date; id: string };
    },
  ): Promise<{ items: AuditLogRow[]; hasMore: boolean }> {
    const conditions = [
      eq(audit_logs.institution_id, institutionId),
      // Tenant reads never see platform-actor rows.
      isNull(audit_logs.actor_platform_administrator_id),
    ];

    if (filters.action) {
      conditions.push(eq(audit_logs.action, filters.action));
    }
    if (filters.targetEntity) {
      conditions.push(eq(audit_logs.target_entity, filters.targetEntity));
    }
    if (filters.actorMembershipId) {
      conditions.push(
        eq(audit_logs.actor_membership_id, filters.actorMembershipId),
      );
    }
    if (filters.from) {
      conditions.push(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (audit_logs.created_at as any).gte(filters.from),
      );
    }
    if (filters.to) {
      conditions.push(
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (audit_logs.created_at as any).lte(filters.to),
      );
    }
    if (filters.cursor) {
      // Strict keyset predicate over the full ORDER BY tuple
      // (created_at DESC, id DESC): rows are strictly before the cursor,
      // including deterministic tie-breaking on id for equal timestamps.
      conditions.push(
        or(
          lt(audit_logs.created_at, filters.cursor.createdAt),
          and(
            eq(audit_logs.created_at, filters.cursor.createdAt),
            lt(audit_logs.id, filters.cursor.id),
          ),
        )!,
      );
    }

    const rows = await db
      .select()
      .from(audit_logs)
      .where(and(...conditions))
      .orderBy(desc(audit_logs.created_at), desc(audit_logs.id))
      .limit(filters.limit + 1);

    const hasMore = rows.length > filters.limit;
    const items = (hasMore ? rows.slice(0, filters.limit) : rows).map(mapRow);

    return { items, hasMore };
  },
};
