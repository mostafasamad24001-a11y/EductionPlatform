import { getDb } from "../../lib/db/database.js";
import { academicLevelRepository, type DbExecutor } from "./academic-level.repository.js";
import { academicProgramRepository } from "../academic-programs/academic-program.repository.js";
import type { AcademicLevelRecord } from "./academic-level.repository.js";
import {
  AcademicLevelNotFoundError,
  AcademicProgramNotFoundError,
  ConflictError,
} from "../../lib/errors/app-errors.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { academicEntityMetadata } from "../audit-logs/audit-log.metadata.js";

/**
 * Academic level service — business logic for academic level CRUD.
 *
 * Responsibilities ONLY:
 * - Validation and orchestration
 * - Throwing domain errors when resources are not found
 * - Domain validation: program existence, archived-parent
 *
 * Does NOT:
 * - Handle HTTP concerns (use routes)
 * - Query database directly (use repository)
 */
export const academicLevelService = {
  /**
   * List academic levels for an institution.
   * Optionally filter by academic program.
   */
  async list(
    institutionId: string,
    academicProgramId?: string,
  ): Promise<AcademicLevelRecord[]> {
    const db = getDb();
    if (academicProgramId) {
      return academicLevelRepository.listByProgram(db, institutionId, academicProgramId);
    }
    return academicLevelRepository.listForInstitution(db, institutionId);
  },

  /**
   * Get a single academic level by ID, scoped to an institution.
   */
  async get(
    id: string,
    institutionId: string,
  ): Promise<AcademicLevelRecord> {
    const db = getDb();
    const level = await academicLevelRepository.findByIdForInstitution(db, id, institutionId);
    if (!level) {
      throw new AcademicLevelNotFoundError();
    }
    return level;
  },

  /**
   * Create a new academic level.
   * Validates: program existence, archived-parent.
   */
  async create(
    data: {
      institution_id: string;
      academic_program_id: string;
      sequence: number;
      name: string;
      description?: string | null;
      status?: "active" | "archived";
    },
    actor: ActorContext,
  ): Promise<AcademicLevelRecord> {
    const status = data.status ?? "active";

    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      // Load referenced program
      const program = await academicProgramRepository.findByIdForInstitution(
        tx,
        data.academic_program_id,
        data.institution_id,
      );
      if (!program) {
        throw new AcademicProgramNotFoundError();
      }

      // Archived parent check — active level cannot reference archived program
      if (status === "active" && program.status === "archived") {
        throw new ConflictError(
          "Active level cannot reference an archived program",
          "ACADEMIC_ARCHIVED_PARENT",
        );
      }

      try {
        const entity = await academicLevelRepository.create(tx, {
          institution_id: data.institution_id,
          academic_program_id: data.academic_program_id,
          sequence: data.sequence,
          name: data.name,
          description: data.description ?? null,
          status,
        });

        await appendAuditEvent(tx, actor, {
          action: "academic_level.create",
          targetEntity: "academic_level",
          targetEntityId: entity.id,
          targetLabel: entity.name ?? null,
          metadata: academicEntityMetadata(entity.name ?? undefined),
        });

        return entity;
      } catch (error) {
        mapPgError(error);
      }
    });
  },

  /**
   * Update an existing academic level.
   * Validates effective state = existing + patch.
   */
  async update(
    id: string,
    institutionId: string,
    data: {
      academic_program_id?: string;
      sequence?: number;
      name?: string;
      description?: string | null;
      status?: "active" | "archived";
    },
    actor: ActorContext,
  ): Promise<AcademicLevelRecord> {
    const db = getDb();
    return db.transaction(async (tx: DbExecutor) => {
      const existing = await academicLevelRepository.findByIdForInstitution(tx, id, institutionId);
      if (!existing) {
        throw new AcademicLevelNotFoundError();
      }

      // Build effective state
      const effectiveProgramId = data.academic_program_id ?? existing.academicProgramId;
      const effectiveStatus = data.status ?? existing.status;

      // Load referenced program
      const program = await academicProgramRepository.findByIdForInstitution(
        tx,
        effectiveProgramId,
        institutionId,
      );
      if (!program) {
        throw new AcademicProgramNotFoundError();
      }

      // Archived parent check — active level cannot reference archived program
      if (effectiveStatus === "active" && program.status === "archived") {
        throw new ConflictError(
          "Active level cannot reference an archived program",
          "ACADEMIC_ARCHIVED_PARENT",
        );
      }

      try {
        const updated = await academicLevelRepository.update(tx, id, institutionId, data);
        if (!updated) {
          throw new AcademicLevelNotFoundError();
        }

        const name = data.name ?? null;
        await appendAuditEvent(tx, actor, {
          action: "academic_level.update",
          targetEntity: "academic_level",
          targetEntityId: id,
          targetLabel: name,
          metadata: academicEntityMetadata(name ?? undefined),
        });

        return updated;
      } catch (error) {
        if (
          error instanceof ConflictError ||
          error instanceof AcademicLevelNotFoundError ||
          error instanceof AcademicProgramNotFoundError
        ) {
          throw error;
        }
        mapPgError(error);
      }
    });
  },

  /**
   * Delete an academic level.
   */
  async delete(id: string, institutionId: string, actor: ActorContext): Promise<void> {
    const db = getDb();
    try {
      await db.transaction(async (tx: DbExecutor) => {
        const existing = await academicLevelRepository.findByIdForInstitution(tx, id, institutionId);
        const deleted = await academicLevelRepository.delete(tx, id, institutionId);
        if (!deleted) {
          throw new AcademicLevelNotFoundError();
        }

        await appendAuditEvent(tx, actor, {
          action: "academic_level.delete",
          targetEntity: "academic_level",
          targetEntityId: id,
          targetLabel: existing?.name ?? null,
          metadata: academicEntityMetadata(existing?.name ?? undefined),
        });
      });
    } catch (error) {
      mapPgError(error);
    }
  },
};