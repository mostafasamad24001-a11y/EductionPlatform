import type {
  ListPlatformAuditEventsQuery,
  ListPlatformAuditEventsResponse,
  PlatformAuditEventDetail,
  PlatformAuditEventDetailResponse,
  PlatformAuditEvent,
  PlatformAuditMetadata,
} from "@education-template/shared";
import { AuditLogNotFoundError } from "../audit-logs/audit-log-errors.js";
import { projectAuditMetadata } from "../audit-logs/audit-log.read.js";
import { platformAuditRepository } from "./platform-audit.repository.js";
import { getDb } from "../../lib/db/database.js";

function toEvent(row: PlatformAuditRow): PlatformAuditEvent {
  return {
    id: row.id,
    occurredAt: row.occurredAt.toISOString(),
    scope: row.scope,
    action: row.action,
    institution: { id: row.institutionId, name: row.institutionName },
    actor: {
      kind: row.scope,
      applicationUserId: row.actorUserId,
      displayName: row.actorUserDisplayName ?? row.actorDisplayName,
      roles: [...row.actorRoles],
    },
    target: {
      type: row.targetEntity,
      id: row.targetEntityId,
      label: row.targetLabel,
    },
  };
}

function toEventDetail(
  row: PlatformAuditRow,
  metadata: PlatformAuditMetadata | undefined,
): PlatformAuditEventDetail {
  return metadata !== undefined
    ? { ...toEvent(row), metadata }
    : toEvent(row);
}

export const platformAuditService = {
  async list(
    query: ListPlatformAuditEventsQuery,
  ): Promise<ListPlatformAuditEventsResponse> {
    const db = getDb();
    const filter = {
      limit: query.limit,
      offset: query.offset,
      scope: query.scope,
      institutionId: query.institutionId,
      actorUserId: query.actorUserId,
      action: query.action,
      targetEntity: query.targetEntity,
      targetId: query.targetId,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
      sortDirection: query.sortDirection ?? "desc",
    };

    const [rows, total] = await Promise.all([
      platformAuditRepository.page(db, filter),
      platformAuditRepository.count(db, filter),
    ]);

    const items = rows.map((row: PlatformAuditRow) => {
      projectAuditMetadata(row.action, row.metadata);
      return toEvent(row);
    });

    return {
      items,
      total,
      limit: query.limit,
      offset: query.offset,
      hasMore: query.offset + items.length < total,
    };
  },

  async getById(auditId: string): Promise<PlatformAuditEventDetailResponse> {
    const db = getDb();
    const row = await platformAuditRepository.findById(db, auditId);
    if (!row) throw new AuditLogNotFoundError();
    const metadata = projectAuditMetadata(row.action, row.metadata) as
      | PlatformAuditMetadata
      | null;
    return { event: toEventDetail(row, metadata ?? undefined) };
  },
};

type PlatformAuditRow = NonNullable<Awaited<ReturnType<typeof platformAuditRepository.findById>>>;