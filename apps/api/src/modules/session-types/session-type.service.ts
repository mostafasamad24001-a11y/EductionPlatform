import type {
  CreateSessionTypeRequest,
  ListSessionTypesQuery,
  UpdateSessionTypeRequest,
} from "@education-template/shared";
import { getDb } from "../../lib/db/database.js";
import { AppError } from "../../lib/errors/app-errors.js";
import type { DbExecutor } from "../../lib/db/db-executor.js";
import { SessionTypeArchivedError, SessionTypeNotFoundError } from "./session-type-errors.js";
import { mapSessionTypePgError } from "./session-type-pg-error.js";
import { sessionTypeRepository } from "./session-type.repository.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { sessionTypeMetadata } from "../audit-logs/audit-log.metadata.js";

function normalizeInput<T extends CreateSessionTypeRequest | UpdateSessionTypeRequest>(input: T): T {
  return {
    ...input,
    ...(input.name !== undefined ? { name: input.name.trim() } : {}),
    ...(input.code !== undefined ? { code: input.code?.trim() || null } : {}),
  } as T;
}

export async function requireActiveSessionType(
  db: DbExecutor,
  institutionId: string,
  id: string,
) {
  const value = await sessionTypeRepository.find(db, institutionId, id);
  if (!value) throw new SessionTypeNotFoundError();
  if (value.status !== "active") throw new SessionTypeArchivedError();
  return value;
}

export async function requireActiveSessionTypeLocked(
  db: DbExecutor,
  institutionId: string,
  id: string,
) {
  const value = await sessionTypeRepository.findForShare(db, institutionId, id);
  if (!value) throw new SessionTypeNotFoundError();
  if (value.status !== "active") throw new SessionTypeArchivedError();
  return value;
}

export const sessionTypeService = {
  async list(institutionId: string, query: ListSessionTypesQuery) {
    const rows = await sessionTypeRepository.list(getDb(), institutionId, query);
    return { sessionTypes: rows.slice(0, query.limit), hasMore: rows.length > query.limit };
  },

  async get(institutionId: string, id: string) {
    const value = await sessionTypeRepository.find(getDb(), institutionId, id);
    if (!value) throw new SessionTypeNotFoundError();
    return value;
  },

  async create(institutionId: string, input: CreateSessionTypeRequest, actor: ActorContext) {
    const normalized = normalizeInput(input);
    try {
      const db = getDb();
      return await db.transaction(async (tx) => {
        const sessionType = await sessionTypeRepository.create(tx, {
          institution_id: institutionId,
          name: normalized.name,
          code: normalized.code ?? null,
          status: "active",
        });
        if (actor) {
          await appendAuditEvent(tx, actor, {
            action: "session_type.create",
            targetEntity: "session_type",
            targetEntityId: sessionType.id,
            targetLabel: sessionType.name,
            metadata: sessionTypeMetadata(sessionType.name),
          });
        }
        return sessionType;
      });
    } catch (error) {
      if (error instanceof AppError) throw error;
      return mapSessionTypePgError(error);
    }
  },

  async update(institutionId: string, id: string, input: UpdateSessionTypeRequest, actor: ActorContext) {
    const normalized = normalizeInput(input);
    const current = await this.get(institutionId, id);
    const changed = (Object.keys(normalized) as Array<keyof UpdateSessionTypeRequest>)
      .some((key) => current[key] !== normalized[key]);
    if (!changed) return current;
    try {
      const db = getDb();
      return await db.transaction(async (tx) => {
        const updated = await sessionTypeRepository.update(tx, institutionId, id, normalized);
        if (!updated) throw new SessionTypeNotFoundError();
        if (actor) {
          await appendAuditEvent(tx, actor, {
            action: "session_type.update",
            targetEntity: "session_type",
            targetEntityId: id,
            targetLabel: updated.name,
            metadata: sessionTypeMetadata(updated.name),
          });
        }
        return updated;
      });
    } catch (error) {
      if (error instanceof AppError) throw error;
      return mapSessionTypePgError(error);
    }
  },
};

