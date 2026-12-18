import { getDb } from "../../lib/db/database.js";
import { subjectRepository, type DbExecutor } from "./subject.repository.js";
import type { CreateSubjectRequest, UpdateSubjectRequest } from "@education-template/shared";
import type { NewSubject } from "@education-template/database";
import { SubjectNotFoundError } from "../../lib/errors/app-errors.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { subjectMetadata } from "../audit-logs/audit-log.metadata.js";

export const subjectService = {
  async list(institutionId: string) {
    const db = getDb();
    return subjectRepository.listForInstitution(db, institutionId);
  },

  async get(id: string, institutionId: string) {
    const db = getDb();
    const subject = await subjectRepository.findByIdForInstitution(db, id, institutionId);
    if (!subject) {
      throw new SubjectNotFoundError();
    }
    return subject;
  },

  async create(
    data: CreateSubjectRequest,
    institutionId: string,
    actor: ActorContext,
  ) {
    const db = getDb();
    try {
      return await db.transaction(async (tx: DbExecutor) => {
        const entity = await subjectRepository.create(tx, {
          institution_id: institutionId,
          code: data.code ?? null,
          name: data.name,
          description: data.description ?? null,
          status: data.status ?? "active",
        });

        await appendAuditEvent(tx, actor, {
          action: "subject.create",
          targetEntity: "subject",
          targetEntityId: entity.id,
          targetLabel: entity.name ?? null,
          metadata: subjectMetadata(entity.name ?? undefined, entity.code ?? undefined),
        });

        return entity;
      });
    } catch (error) {
      mapPgError(error);
    }
  },

  async update(
    id: string,
    institutionId: string,
    data: UpdateSubjectRequest,
    actor: ActorContext,
  ) {
    const db = getDb();
    try {
      return await db.transaction(async (tx: DbExecutor) => {
        const updateData: Record<string, unknown> = {};
        if (data.code !== undefined) updateData.code = data.code;
        if (data.name !== undefined) updateData.name = data.name;
        if (data.description !== undefined) updateData.description = data.description;
        if (data.status !== undefined) updateData.status = data.status;

        const subject = await subjectRepository.update(
          tx,
          id,
          institutionId,
          updateData as Partial<Pick<NewSubject, "code" | "name" | "description" | "status">>,
        );

        if (!subject) {
          throw new SubjectNotFoundError();
        }

        await appendAuditEvent(tx, actor, {
          action: "subject.update",
          targetEntity: "subject",
          targetEntityId: id,
          targetLabel: data.name ?? null,
          metadata: subjectMetadata(data.name ?? undefined, data.code ?? undefined),
        });

        return subject;
      });
    } catch (error) {
      if (error instanceof SubjectNotFoundError) throw error;
      mapPgError(error);
    }
  },

  async delete(id: string, institutionId: string, actor: ActorContext): Promise<void> {
    const db = getDb();
    try {
      await db.transaction(async (tx: DbExecutor) => {
        const existing = await subjectRepository.findByIdForInstitution(tx, id, institutionId);
        const deleted = await subjectRepository.delete(tx, id, institutionId);
        if (!deleted) {
          throw new SubjectNotFoundError();
        }

        await appendAuditEvent(tx, actor, {
          action: "subject.delete",
          targetEntity: "subject",
          targetEntityId: id,
          targetLabel: existing?.name ?? null,
          metadata: subjectMetadata(existing?.name ?? undefined, existing?.code ?? undefined),
        });
      });
    } catch (error) {
      if (error instanceof SubjectNotFoundError) throw error;
      mapPgError(error);
    }
  },
};