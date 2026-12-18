import { and, eq, sql } from "drizzle-orm";
import { getDb } from "../../lib/db/database.js";
import type { CreateAssessmentRequest } from "@education-template/shared";
import { assessments, teaching_assignments } from "@education-template/database/schema";
import {
  AssessmentNotFoundError,
  AssessmentNotDeletableError,
} from "./assessment-errors.js";
import { resolveAssessmentAccessPolicy } from "./assessment-policy.js";
import { appendAuditEvent } from "../audit-logs/audit-log.service.js";
import type { ActorContext } from "../audit-logs/audit-log.types.js";
import { assessmentMetadata } from "../audit-logs/audit-log.metadata.js";
import { toDate, validateDeadlines } from "./assessment-time.js";
import {
  countAttemptsForAssessment,
  findIdentitySummaries,
  findOfferingSummary,
  findOfferingSummaryForUpdate,
  getAssessmentRow,
  hasAttempts,
  lockAssessmentForUpdate,
  type AssessmentRow,
} from "./assessment.repository.js";
import { questionRepository } from "./assessment-question.repository.js";
import { patchHandler } from "./assessment-management.service.patch.js";

export const crudHandlers = {
  async getDetail(
    institutionId: string,
    callerMembershipId: string,
    permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
    assessmentId: string,
  ) {
    const db = getDb();
    const policy = resolveAssessmentAccessPolicy(callerMembershipId, permissions);
    const row = await getAssessmentRow(db, institutionId, assessmentId, policy);
    if (!row) throw new AssessmentNotFoundError();
    const offering = await findOfferingSummary(db, institutionId, row.subject_offering_id);
    if (!offering) throw new AssessmentNotFoundError();
    const attemptCount = await countAttemptsForAssessment(db, institutionId, assessmentId);
    const identityMap = await findIdentitySummaries(db, institutionId, [
      row.created_by_membership_id,
      row.updated_by_membership_id,
    ]);
    return { row, offering, attemptCount, identityMap };
  },

  async create(
    institutionId: string,
    callerMembershipId: string,
    permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
    request: CreateAssessmentRequest,
    actor: ActorContext,
  ) {
    const db = getDb();
    const policy = resolveAssessmentAccessPolicy(callerMembershipId, permissions);
    return db.transaction(async (tx) => {
      const offering = await findOfferingSummaryForUpdate(tx, institutionId, request.subjectOfferingId);
      if (!offering) throw new AssessmentNotFoundError();
      if (!policy.broad) {
        const hasTa = await tx
          .select({ id: teaching_assignments.id })
          .from(teaching_assignments)
          .where(
            and(
              eq(teaching_assignments.institution_id, institutionId),
              eq(teaching_assignments.subject_offering_id, request.subjectOfferingId),
              eq(teaching_assignments.institution_membership_id, callerMembershipId),
            ),
          )
          .limit(1)
          .for("update");
        if (hasTa.length === 0) throw new AssessmentNotFoundError();
      }
      const opensAt = toDate(request.opensAt) ?? null;
      const dueAt = toDate(request.dueAt) ?? null;
      const closesAt = toDate(request.closesAt) ?? null;
      validateDeadlines(opensAt, dueAt, closesAt);
      const inserted = await tx
        .insert(assessments)
        .values({
          institution_id: institutionId,
          subject_offering_id: request.subjectOfferingId,
          title: request.title,
          instructions: request.instructions ?? null,
          status: "draft",
          opens_at: opensAt,
          due_at: dueAt,
          closes_at: closesAt,
          time_limit_minutes: request.timeLimitMinutes ?? null,
          max_attempts: request.maxAttempts ?? 1,
          shuffle_questions: request.shuffleQuestions ?? false,
          created_by_membership_id: callerMembershipId,
          updated_by_membership_id: callerMembershipId,
        })
        .returning();
      const created = inserted[0] as unknown as AssessmentRow;
      const identityMap = await findIdentitySummaries(tx, institutionId, [callerMembershipId]);

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "assessment.create",
          targetEntity: "assessment",
          targetEntityId: created.id,
          targetLabel: created.title ?? null,
          metadata: assessmentMetadata(created.title ?? undefined),
        });
      }

      return { row: created, offering, attemptCount: 0, identityMap };
    });
  },

  patch: patchHandler,

  async delete(
    institutionId: string,
    callerMembershipId: string,
    permissions: ReadonlySet<"assessments.manage" | "academics.manage" | "academics.read">,
    assessmentId: string,
    actor: ActorContext,
  ) {
    const db = getDb();
    const policy = resolveAssessmentAccessPolicy(callerMembershipId, permissions);
    await db.transaction(async (tx) => {
      const locked = await lockAssessmentForUpdate(tx, institutionId, assessmentId);
      if (!locked) throw new AssessmentNotFoundError();

      if (actor) {
        await appendAuditEvent(tx, actor, {
          action: "assessment.delete",
          targetEntity: "assessment",
          targetEntityId: assessmentId,
          targetLabel: locked.title ?? null,
          metadata: assessmentMetadata(locked.title ?? undefined),
        });
      }

      if (!policy.broad) {
        const hasTa = await tx
          .select({ id: teaching_assignments.id })
          .from(teaching_assignments)
          .where(
            and(
              eq(teaching_assignments.institution_id, institutionId),
              eq(teaching_assignments.subject_offering_id, locked.subject_offering_id),
              eq(teaching_assignments.institution_membership_id, callerMembershipId),
            ),
          )
          .limit(1)
          .for("update");
        if (hasTa.length === 0) throw new AssessmentNotFoundError();
      }
      if (locked.status !== "draft") throw new AssessmentNotDeletableError();
      const existingAttempts = await hasAttempts(tx, institutionId, assessmentId);
      if (existingAttempts) throw new AssessmentNotDeletableError();
      const questions = await questionRepository.list(tx, institutionId, assessmentId);
      for (const q of questions) {
        await tx.execute(sql`DELETE FROM assessment_question_choices WHERE institution_id = ${institutionId} AND question_id = ${q.id}`);
      }
      await tx.execute(sql`DELETE FROM assessment_questions WHERE institution_id = ${institutionId} AND assessment_id = ${assessmentId}`);
      await tx
        .delete(assessments)
        .where(and(eq(assessments.institution_id, institutionId), eq(assessments.id, assessmentId)));
    });
  },
};
