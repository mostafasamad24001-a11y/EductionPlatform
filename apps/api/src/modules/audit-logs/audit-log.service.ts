import { getDb } from "../../lib/db/database.js";
import { auditLogRepository, type DbExecutor } from "./audit-log.repository.js";
import {
  isPlatformActor,
  type AuditActor,
  type AuditEventInput,
} from "./audit-log.types.js";
import { AuditLogNotFoundError } from "./audit-log-errors.js";
import { sanitizeMetadata } from "./audit-log.metadata.js";
import { projectAuditMetadata } from "./audit-log.read.js";
import { auditLogCursorPayloadSchema } from "@education-template/shared";

/**
 * Append one audit event. Must be called inside the same transaction
 * as the business mutation for atomicity.
 *
 * The writer owns metadata sanitization (plan §10 allowlist): every payload
 * is passed through the per-family allowlist before persistence. Arbitrary
 * or forbidden fields never reach the database.
 *
 * @param executor - the current DB or transaction handle
 * @param actor - authenticated actor context (tenant or platform)
 * @param event - the audit event to record
 * @returns the inserted audit log ID
 */
export async function appendAuditEvent(
  executor: DbExecutor,
  actor: AuditActor,
  event: AuditEventInput,
): Promise<string> {
  if (isPlatformActor(actor)) {
    return auditLogRepository.append(executor, {
      institutionId: actor.institutionId,
      actorMembershipId: null,
      actorPlatformAdministratorId: actor.platformAdministratorId,
      actorDisplayName: actor.actorDisplayName,
      actorRoles: [...actor.actorRoles],
      action: event.action,
      targetEntity: event.targetEntity,
      targetEntityId: event.targetEntityId,
      targetLabel: event.targetLabel ?? null,
      metadata: sanitizeMetadata(event.action, event.metadata ?? null),
    });
  }
  return auditLogRepository.append(executor, {
    institutionId: actor.institutionId,
    actorMembershipId: actor.actorMembershipId,
    actorPlatformAdministratorId: null,
    actorDisplayName: actor.actorDisplayName,
    actorRoles: [...actor.actorRoles],
    action: event.action,
    targetEntity: event.targetEntity,
    targetEntityId: event.targetEntityId,
    targetLabel: event.targetLabel ?? null,
    metadata: sanitizeMetadata(event.action, event.metadata ?? null),
  });
}

/**
 * List audit logs for an institution with keyset pagination.
 */
export async function listAuditLogs(
  institutionId: string,
  filters: {
    action?: string;
    targetEntity?: string;
    actorMembershipId?: string;
    from?: string;
    to?: string;
    limit: number;
    cursor?: string;
  },
) {
  const db = getDb();

  let parsedCursor: { createdAt: Date; id: string } | undefined;
  if (filters.cursor) {
    // Cursor payload = base64(JSON{createdAt, id}) — validated after decoding
    // with the shared Zod schema. Any malformed base64 / JSON / timestamp /
    // UUID produces a ZodError, which the central error handler maps to the
    // canonical 400 VALIDATION_ERROR envelope (never a 500).
    let decoded: unknown;
    try {
      decoded = JSON.parse(
        Buffer.from(filters.cursor, "base64").toString("utf-8"),
      );
    } catch {
      decoded = null;
    }
    const payload = auditLogCursorPayloadSchema.parse(decoded);
    parsedCursor = { createdAt: new Date(payload.createdAt), id: payload.id };
  }

  const result = await auditLogRepository.list(db, institutionId, {
    action: filters.action,
    targetEntity: filters.targetEntity,
    actorMembershipId: filters.actorMembershipId,
    from: filters.from ? new Date(filters.from) : undefined,
    to: filters.to ? new Date(filters.to) : undefined,
    limit: filters.limit,
    cursor: parsedCursor,
  });

  const nextCursor =
    result.hasMore && result.items.length > 0
      ? Buffer.from(
          JSON.stringify({
            createdAt: result.items[result.items.length - 1]!.createdAt,
            id: result.items[result.items.length - 1]!.id,
          }),
        ).toString("base64")
      : null;

  return {
    entries: result.items.map((row) => ({
      id: row.id,
      institutionId: row.institutionId,
      actorMembershipId: row.actorMembershipId,
      actorDisplayName: row.actorDisplayName,
      actorRoles: row.actorRoles,
      action: row.action,
      targetEntity: row.targetEntity,
      targetEntityId: row.targetEntityId,
      targetLabel: row.targetLabel,
      metadata: projectAuditMetadata(row.action, row.metadata),
      createdAt: row.createdAt.toISOString(),
    })),
    nextCursor,
  };
}

/**
 * Get a single audit log entry by ID.
 */
export async function getAuditLogById(
  institutionId: string,
  auditLogId: string,
) {
  const db = getDb();
  const row = await auditLogRepository.findById(db, institutionId, auditLogId);
  if (!row) throw new AuditLogNotFoundError();
  return {
    id: row.id,
    institutionId: row.institutionId,
    actorMembershipId: row.actorMembershipId,
    actorDisplayName: row.actorDisplayName,
    actorRoles: row.actorRoles,
    action: row.action,
    targetEntity: row.targetEntity,
    targetEntityId: row.targetEntityId,
    targetLabel: row.targetLabel,
    metadata: projectAuditMetadata(row.action, row.metadata),
    createdAt: row.createdAt.toISOString(),
  };
}
