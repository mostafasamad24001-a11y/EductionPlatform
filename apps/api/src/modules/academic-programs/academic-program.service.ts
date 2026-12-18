import { getDb } from "../../lib/db/database.js";
import { academicProgramRepository, type DbExecutor } from "./academic-program.repository.js";
import type { NewAcademicProgram } from "@education-template/database";
import { AcademicProgramNotFoundError } from "../../lib/errors/app-errors.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { academicEntityMetadata } from "../audit-logs/audit-log.metadata.js";

export const academicProgramService = {
  async listAcademicPrograms(institutionId: string) {
    const db = getDb();
    return academicProgramRepository.listForInstitution(db, institutionId);
  },

  async getAcademicProgram(id: string, institutionId: string) {
    const db = getDb();
    const program = await academicProgramRepository.findByIdForInstitution(db, id, institutionId);
    if (!program) {
      throw new AcademicProgramNotFoundError();
    }
    return program;
  },

  async createAcademicProgram(
    data: { code?: string | null; name: string; description?: string | null; status?: "active" | "archived" },
    institutionId: string,
    actor: ActorContext,
  ) {
    const db = getDb();
    try {
      return await db.transaction(async (tx: DbExecutor) => {
        const insertData: NewAcademicProgram = {
          institution_id: institutionId,
          code: data.code ?? null,
          name: data.name,
          description: data.description ?? null,
          status: data.status ?? "active",
        };
        const entity = await academicProgramRepository.create(tx, insertData);

        await appendAuditEvent(tx, actor, {
          action: "academic_program.create",
          targetEntity: "academic_program",
          targetEntityId: entity.id,
          targetLabel: entity.name ?? null,
          metadata: academicEntityMetadata(entity.name ?? undefined),
        });

        return entity;
      });
    } catch (error) {
      mapPgError(error);
    }
  },

  async updateAcademicProgram(
    id: string,
    institutionId: string,
    data: { code?: string | null; name?: string; description?: string | null; status?: "active" | "archived" },
    actor: ActorContext,
  ) {
    const db = getDb();
    try {
      return await db.transaction(async (tx: DbExecutor) => {
        const program = await academicProgramRepository.update(tx, id, institutionId, {
          ...(data.code !== undefined && { code: data.code }),
          ...(data.name !== undefined && { name: data.name }),
          ...(data.description !== undefined && { description: data.description }),
          ...(data.status !== undefined && { status: data.status }),
        });
        if (!program) {
          throw new AcademicProgramNotFoundError();
        }

        const name = data.name ?? null;
        await appendAuditEvent(tx, actor, {
          action: "academic_program.update",
          targetEntity: "academic_program",
          targetEntityId: id,
          targetLabel: name,
          metadata: academicEntityMetadata(name ?? undefined),
        });

        return program;
      });
    } catch (error) {
      if (error instanceof AcademicProgramNotFoundError) throw error;
      mapPgError(error);
    }
  },

  async deleteAcademicProgram(id: string, institutionId: string, actor: ActorContext) {
    const db = getDb();
    try {
      return await db.transaction(async (tx: DbExecutor) => {
        const existing = await academicProgramRepository.findByIdForInstitution(tx, id, institutionId);
        const deleted = await academicProgramRepository.delete(tx, id, institutionId);
        if (!deleted) {
          throw new AcademicProgramNotFoundError();
        }

        await appendAuditEvent(tx, actor, {
          action: "academic_program.delete",
          targetEntity: "academic_program",
          targetEntityId: id,
          targetLabel: existing?.name ?? null,
          metadata: academicEntityMetadata(existing?.name ?? undefined),
        });

        return true;
      });
    } catch (error) {
      if (error instanceof AcademicProgramNotFoundError) throw error;
      mapPgError(error);
    }
  },
};