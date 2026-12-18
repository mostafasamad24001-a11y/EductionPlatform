import { getDb } from "../../lib/db/database.js";
import { teachingAssignmentRepository } from "./teaching-assignment.repository.js";
import { institutionMembershipRepository } from "../memberships/institution-membership.repository.js";
import { subjectOfferingRepository } from "../subject-offerings/subject-offering.repository.js";
import { resolveMembershipAuthorization } from "../../authorization/authorization-context.js";
import {
  TeachingAssignmentNotFoundError,
  InstitutionMembershipNotFoundError,
  SubjectOfferingNotFoundError,
  ConflictError,
} from "../../lib/errors/app-errors.js";
import { mapPgError } from "../../lib/errors/map-pg-error.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { teachingAssignmentMetadata } from "../audit-logs/audit-log.metadata.js";

export const teachingAssignmentService = {
  async listTeachingAssignments(
    institutionId: string,
    filters?: {
      institutionMembershipId?: string;
      subjectOfferingId?: string;
    },
  ) {
    return teachingAssignmentRepository.listForInstitution(institutionId, filters);
  },

  async getTeachingAssignment(id: string, institutionId: string) {
    const assignment = await teachingAssignmentRepository.findByIdForInstitution(getDb(), id, institutionId);
    if (!assignment) {
      throw new TeachingAssignmentNotFoundError();
    }
    return assignment;
  },

  async createTeachingAssignment(
    data: {
      institutionMembershipId: string;
      subjectOfferingId: string;
    },
    institutionId: string,
    actor: ActorContext,
  ) {
    // 1. Load target membership tenant-scoped
    const membership = await institutionMembershipRepository.findByIdForInstitution(
      data.institutionMembershipId,
      institutionId,
    );
    if (!membership) {
      throw new InstitutionMembershipNotFoundError();
    }

    // 2. Require active membership
    if (membership.status !== "active") {
      throw new ConflictError(
        "Cannot create teaching assignment with inactive membership",
        "ACADEMIC_PARTICIPATION_MEMBERSHIP_INACTIVE",
      );
    }

    // 3. Resolve authorization for TARGET membership
    const targetAuth = await resolveMembershipAuthorization(membership.id);
    if (!targetAuth.roles.includes("teacher")) {
      throw new ConflictError(
        "Target membership does not have the teacher role",
        "TEACHING_ASSIGNMENT_MEMBERSHIP_NOT_TEACHER",
      );
    }

    // 4. Load subject offering tenant-scoped
    const subjectOffering = await subjectOfferingRepository.findByIdForInstitution(
      getDb(),
      data.subjectOfferingId,
      institutionId,
    );
    if (!subjectOffering) {
      throw new SubjectOfferingNotFoundError();
    }

    // 5. Offering must be active
    if (subjectOffering.status !== "active") {
      throw new ConflictError(
        "Cannot create teaching assignment with archived subject offering",
        "ACADEMIC_ARCHIVED_PARENT",
      );
    }

    // 6. Create — business write and audit write commit atomically
    // (same transaction; not a best-effort post-commit write).
    try {
      const db = getDb();
      return await db.transaction(async (tx) => {
        const entity = await teachingAssignmentRepository.create(tx, {
          institution_id: institutionId,
          institution_membership_id: data.institutionMembershipId,
          subject_offering_id: data.subjectOfferingId,
        });

        if (actor) {
          await appendAuditEvent(tx, actor, {
            action: "teaching_assignment.create",
            targetEntity: "teaching_assignment",
            targetEntityId: entity.id,
            targetLabel: null,
            metadata: teachingAssignmentMetadata(
              data.institutionMembershipId,
              data.subjectOfferingId,
            ),
          });
        }

        return entity;
      });
    } catch (error) {
      mapPgError(error);
    }
  },

  async deleteTeachingAssignment(id: string, institutionId: string, actor: ActorContext): Promise<void> {
    try {
      const db = getDb();
      await db.transaction(async (tx) => {
        const existing = await teachingAssignmentRepository.findByIdForInstitution(tx, id, institutionId);
        const deleted = await teachingAssignmentRepository.deleteForInstitution(tx, id, institutionId);
        if (!deleted) {
          throw new TeachingAssignmentNotFoundError();
        }

        if (actor) {
          await appendAuditEvent(tx, actor, {
            action: "teaching_assignment.delete",
            targetEntity: "teaching_assignment",
            targetEntityId: id,
            targetLabel: null,
            metadata: existing
              ? teachingAssignmentMetadata(
                  existing.institutionMembershipId,
                  existing.subjectOfferingId,
                )
              : null,
          });
        }
      });
    } catch (error) {
      if (error instanceof TeachingAssignmentNotFoundError) {
        throw error;
      }
      mapPgError(error);
    }
  },
};
